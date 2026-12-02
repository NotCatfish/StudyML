"""
Sidecar Health Monitor for StudyML Services
Monitors localhost:8000 (FastAPI Gateway) and localhost:5173 (Vite React Frontend).
"""
import os
import time
import urllib.request
import sys

def check_health(url):
    try:
        with urllib.request.urlopen(url, timeout=3) as resp:
            return resp.status == 200
    except Exception as e:
        print(f"Health check probe failed for {url}: {e}", file=sys.stderr)
        return False

def main():
    backend_url = os.getenv("BACKEND_HEALTH_URL", "http://127.0.0.1:8000/health")
    frontend_url = os.getenv("FRONTEND_URL", "http://127.0.0.1:5173")
    servers = [
        ("FastAPI Gateway", backend_url),
        ("Vite Frontend", frontend_url)
    ]
    print("[Sidecar Monitor] Starting periodic health checks...")
    for name, url in servers:
        status = "ONLINE" if check_health(url) else "OFFLINE"
        print(f"[{name}] {url} -> {status}")

if __name__ == "__main__":
    main()
