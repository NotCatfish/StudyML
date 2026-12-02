"""
StudyML High-Performance Search Gateway Application
Location: backend/app/main.py
"""

from contextlib import asynccontextmanager
import sys
import asyncio
import logging

logger = logging.getLogger("studyml.gateway")
logging.basicConfig(level=logging.INFO)

if sys.platform == "win32":
    try:
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    except Exception as e:
        logger.debug(f"Event loop policy set skipped: {e}")

from cachetools import TTLCache
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from psycopg_pool import ConnectionPool
from qdrant_client import QdrantClient
from fastembed import TextEmbedding, SparseTextEmbedding
from fastembed.rerank.cross_encoder import TextCrossEncoder

from app.core.config import settings
from app.api.endpoints import retrieve


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Lifespan Context Manager:
    Initializes warm in-memory models, connection pools, and in-process caches once at startup.
    Gracefully drains pools and closes file descriptors at shutdown.
    """
    logger.info("-> [STARTUP] Initializing StudyML Search Gateway resources...")

    # 1. Initialize In-Process L1 TTLCache (max 10,000 entries, 1-hour TTL)
    app.state.l1_cache = TTLCache(maxsize=10000, ttl=3600)

    # 2. Initialize PostgreSQL Connection Pool (Production-grade connection reuse)
    if settings.DATABASE_URL:
        logger.info("   Initializing PostgreSQL connection pool (min=1, max=5)...")
        app.state.db_pool = ConnectionPool(
            conninfo=settings.DATABASE_URL,
            min_size=1,
            max_size=5,
            timeout=10.0,
            open=True,
        )
    else:
        logger.warning("   DATABASE_URL is not set. Database pool initialization skipped.")
        app.state.db_pool = None

    # 3. Initialize Qdrant Client (Disk or Cloud)
    if settings.QDRANT_URL:
        logger.info(f"   Connecting to Qdrant Cloud at {settings.QDRANT_URL}...")
        app.state.qdrant_client = QdrantClient(
            url=settings.QDRANT_URL, api_key=settings.QDRANT_API_KEY
        )
    else:
        logger.info(f"   Connecting to local Qdrant storage at {settings.LOCAL_QDRANT_PATH}...")
        app.state.qdrant_client = QdrantClient(path=str(settings.LOCAL_QDRANT_PATH))

    # 4. FastEmbed Models initialization
    logger.info("   Loading local FastEmbed ONNX models (Dense + BM25 + Cross-Encoder)...")
    app.state.dense_model = TextEmbedding(model_name="BAAI/bge-small-en-v1.5")
    app.state.sparse_model = SparseTextEmbedding(model_name="Qdrant/bm25")
    app.state.reranker = TextCrossEncoder(model_name="Xenova/ms-marco-MiniLM-L-6-v2")
    logger.info("-> [READY] StudyML Search Gateway warm and accepting requests.")

    yield

    # Shutdown logic
    logger.info("-> [SHUTDOWN] Releasing StudyML Search Gateway resources...")
    if getattr(app.state, "db_pool", None) is not None:
        try:
            app.state.db_pool.close()
            logger.info("   PostgreSQL connection pool cleanly drained.")
        except Exception as e:
            logger.warning(f"   Error closing database pool: {e}")

    try:
        app.state.qdrant_client.close()
        logger.info("   Qdrant client cleanly closed.")
    except Exception as e:
        logger.warning(f"   Error closing Qdrant client: {e}")

    logger.info("   All connections cleanly closed.")


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

# CORS Configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

# Mount Routers
app.include_router(retrieve.router, prefix=settings.API_V1_PREFIX)


def _check_db(pool):
    if pool is None:
        return True
    try:
        with pool.connection(timeout=5.0) as conn:
            conn.execute("SELECT 1")
        return True
    except Exception as e:
        logger.warning(f"Health check DB probe failed: {e}")
        return False


def _check_qdrant(qclient):
    if qclient is None:
        return True
    try:
        qclient.get_collections()
        return True
    except Exception as e:
        logger.warning(f"Health check Qdrant probe failed: {e}")
        return False


@app.get("/health", status_code=status.HTTP_200_OK, tags=["System"])
@app.get("/api/health", status_code=status.HTTP_200_OK, tags=["System"])
async def health_check(request: Request):
    """System health check verifying database pool and vector store connectivity asynchronously without blocking event loop."""
    pool = getattr(request.app.state, "db_pool", None)
    qclient = getattr(request.app.state, "qdrant_client", None)

    try:
        db_ok, qdrant_ok = await asyncio.wait_for(
            asyncio.gather(
                asyncio.to_thread(_check_db, pool),
                asyncio.to_thread(_check_qdrant, qclient),
            ),
            timeout=8.0,
        )
    except asyncio.TimeoutError:
        logger.warning("Health check probe timed out after 8.0s")
        db_ok, qdrant_ok = False, False
    except Exception as e:
        logger.warning(f"Health check probe execution error: {e}")
        db_ok, qdrant_ok = False, False

    is_healthy = db_ok and qdrant_ok
    status_str = "healthy" if is_healthy else "degraded"
    
    return {
        "status": status_str,
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "database": "connected" if db_ok else "unreachable",
        "vector_engine": "connected" if qdrant_ok else "unreachable",
        "collections": {
            "corpus": settings.CORPUS_COLLECTION,
            "cache": settings.CACHE_COLLECTION,
        },
    }
