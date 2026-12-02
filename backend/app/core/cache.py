"""
StudyML Unified Cache & Rate Limiting Engine
Location: backend/app/core/cache.py

Consolidates:
1. In-process thread-safe TTLCache and token-bucket limiter (sub-0.01ms local lookups)
2. Distributed Redis cluster cache and sliding-window rate limiting via Lua scripting
3. Reverse proxy IP validation (TRUSTED_PROXIES) and private benchmark token bypass
"""

import os
import time
import logging
import threading
from typing import Optional, Dict, Any, List

from cachetools import TTLCache
from fastapi import Request, HTTPException, status

from app.core.config import settings

logger = logging.getLogger("studyml.cache")

# Trusted reverse proxy IPs permitted to forward client headers (expandable via TRUSTED_PROXIES env)
def _get_trusted_proxies() -> set:
    raw = os.getenv("TRUSTED_PROXIES", "127.0.0.1,localhost,::1")
    return {p.strip() for p in raw.split(",") if p.strip()}

TRUSTED_PROXIES = _get_trusted_proxies()

# Local in-memory sliding window cache: maps IP -> list of request timestamps within the last 60s
_ip_request_history = TTLCache(maxsize=10000, ttl=60)
_limiter_lock = threading.Lock()

# Atomic Sliding-Window Token-Bucket Lua Script for Redis
LUA_SLIDING_WINDOW = """
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])

local clearBefore = now - window
redis.call('ZREMRANGEBYSCORE', key, '-inf', clearBefore)

local currentRequests = redis.call('ZCARD', key)
if currentRequests < limit then
    redis.call('ZADD', key, now, now)
    redis.call('EXPIRE', key, window)
    return 1
else
    return 0
end
"""


def check_rate_limit(request: Request):
    """Enforces thread-safe per-IP request rate limiting with proxy validation."""
    ci_secret = os.getenv("RATE_LIMIT_BYPASS_TOKEN")
    if ci_secret and request.headers.get("x-internal-benchmark") == ci_secret:
        return

    client_host = request.client.host if request.client else "127.0.0.1"
    forwarded = request.headers.get("x-forwarded-for")

    if forwarded and client_host in TRUSTED_PROXIES:
        client_ip = forwarded.split(",")[0].strip()
    else:
        client_ip = client_host

    now = time.time()
    with _limiter_lock:
        history = _ip_request_history.get(client_ip, [])
        history = [t for t in history if now - t < 60]

        if len(history) >= settings.RATE_LIMIT_PER_MINUTE:
            retry_after = int(60 - (now - history[0])) if history else 60
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Rate limit of {settings.RATE_LIMIT_PER_MINUTE} requests/minute exceeded. Try again in {retry_after}s.",
                headers={"Retry-After": str(max(1, retry_after))},
            )

        history.append(now)
        _ip_request_history[client_ip] = history


class DistributedCache:
    """Dual-Mode Cache supporting Redis Cluster with in-process TTLCache fallback."""

    def __init__(self, redis_url: Optional[str] = None):
        self.redis_url = redis_url or settings.REDIS_URL
        self._redis_client = None
        self._local_cache = TTLCache(maxsize=10000, ttl=300)
        self._lock = threading.Lock()

        if self.redis_url:
            try:
                import redis.asyncio as aioredis
                self._redis_client = aioredis.from_url(
                    self.redis_url,
                    encoding="utf-8",
                    decode_responses=True,
                    max_connections=50,
                )
                logger.info(f"-> [DISTRIBUTED CACHE] Connected to Redis cluster at {self.redis_url}")
            except Exception as e:
                logger.warning(f"Failed to initialize Redis client, falling back to local TTLCache: {e}")
                self._redis_client = None

    @property
    def is_distributed(self) -> bool:
        return self._redis_client is not None

    async def get(self, key: str) -> Optional[str]:
        if self._redis_client:
            try:
                return await self._redis_client.get(key)
            except Exception as e:
                logger.warning(f"Redis get failed for {key}: {e}")
        with self._lock:
            return self._local_cache.get(key)

    async def set(self, key: str, value: str, ttl: int = 300) -> bool:
        if self._redis_client:
            try:
                await self._redis_client.set(key, value, ex=ttl)
                return True
            except Exception as e:
                logger.warning(f"Redis set failed for {key}: {e}")
        with self._lock:
            self._local_cache[key] = value
            return True

    async def delete(self, key: str) -> bool:
        if self._redis_client:
            try:
                await self._redis_client.delete(key)
                return True
            except Exception as e:
                logger.warning(f"Redis delete failed for {key}: {e}")
        with self._lock:
            self._local_cache.pop(key, None)
            return True

    async def close(self):
        if self._redis_client:
            await self._redis_client.close()


class DistributedRateLimiter:
    """Sliding-window token-bucket limiter using Redis Lua scripts with local fallback."""

    def __init__(self, cache: DistributedCache):
        self.cache = cache
        self.limit = settings.RATE_LIMIT_PER_MINUTE
        self.window = 60
        self._local_history: Dict[str, List[float]] = {}
        self._lock = threading.Lock()

    async def check(self, request: Request):
        ci_secret = os.getenv("RATE_LIMIT_BYPASS_TOKEN")
        if ci_secret and request.headers.get("x-internal-benchmark") == ci_secret:
            return

        client_host = request.client.host if request.client else "127.0.0.1"
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded and client_host in TRUSTED_PROXIES:
            client_ip = forwarded.split(",")[0].strip()
        else:
            client_ip = client_host

        now = time.time()
        key = f"ratelimit:{client_ip}"

        if self.cache.is_distributed and self.cache._redis_client:
            try:
                allowed = await self.cache._redis_client.eval(
                    LUA_SLIDING_WINDOW, 1, key, now, self.window, self.limit
                )
                if not allowed:
                    raise HTTPException(
                        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                        detail=f"Distributed rate limit of {self.limit} requests/minute exceeded.",
                        headers={"Retry-After": "60"},
                    )
                return
            except HTTPException:
                raise
            except Exception as e:
                logger.warning(f"Redis rate limit check failed: {e}")

        # Local fallback
        with self._lock:
            history = self._local_history.get(client_ip, [])
            history = [t for t in history if now - t < self.window]
            if len(history) >= self.limit:
                retry_after = int(self.window - (now - history[0])) if history else self.window
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=f"Rate limit of {self.limit} requests/minute exceeded. Try again in {retry_after}s.",
                    headers={"Retry-After": str(max(1, retry_after))},
                )
            history.append(now)
            self._local_history[client_ip] = history
