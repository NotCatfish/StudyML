"""
StudyML Core Application Configuration
Location: backend/app/core/config.py
"""

import os
import logging
import orjson
from pathlib import Path
from typing import List, Optional, Union
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger("studyml.config")

# Workspace root dynamically resolvable from environment or file location
WORKSPACE_ROOT = Path(
    os.getenv("WORKSPACE_ROOT", str(Path(__file__).resolve().parents[3]))
).resolve()


def _get_cors_origins() -> List[str]:
    """Dynamically parses allowed CORS origins from environment with local and production defaults."""
    default_origins = [
        "http://localhost:3000",
        "http://localhost:3001",
        "http://localhost:5173",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:5173",
        "https://studyml.vercel.app",
        "https://studyml-live.vercel.app",
        "https://frontend-seven-eta-87.vercel.app",
        "https://indraneelsamanta.vercel.app",
    ]
    raw = os.getenv("CORS_ORIGINS")
    if not raw:
        return default_origins
    custom = [origin.strip() for origin in raw.split(",") if origin.strip()]
    return list(dict.fromkeys(default_origins + custom))


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(WORKSPACE_ROOT / ".env"), 
        env_file_encoding="utf-8", 
        extra="ignore"
    )

    PROJECT_NAME: str = "StudyML"
    VERSION: str = "1.0.0"
    API_V1_PREFIX: str = "/api"

    # PostgreSQL Database Connection (Anchored to ENV)
    DATABASE_URL: str = os.getenv("DATABASE_URL", "")
    DATABASE_POOL_URL: Optional[str] = os.getenv("DATABASE_POOL_URL")

    # Distributed Redis / DragonflyDB Cluster (Optional, for 50k concurrency scale-out)
    REDIS_URL: Optional[str] = os.getenv("REDIS_URL")

    # Decoupled Inference Cluster (Triton / Ray Serve / vLLM, for GPU dynamic batching)
    TRITON_INFERENCE_URL: Optional[str] = os.getenv("TRITON_INFERENCE_URL")
    INFERENCE_BATCH_SIZE: int = int(os.getenv("INFERENCE_BATCH_SIZE", "64"))

    # Qdrant Vector Engine (Local Disk fallback or Remote Cloud/Docker)
    QDRANT_URL: Optional[str] = os.getenv("QDRANT_URL")
    QDRANT_API_KEY: Optional[str] = os.getenv("QDRANT_API_KEY")
    LOCAL_QDRANT_PATH: Path = WORKSPACE_ROOT / "backend" / "qdrant_storage"

    CORPUS_COLLECTION: str = "studyml_corpus"
    CACHE_COLLECTION: str = "semantic_cache"

    # In-Process Rate Limiter
    RATE_LIMIT_PER_MINUTE: int = 60

    # Syllabus physical notes storage directory (defaults to workspace DJSCE_AIML_Syllabus)
    SYLLABUS_DIR: Path = Path(
        os.getenv("SYLLABUS_DIR", str(WORKSPACE_ROOT / "DJSCE_AIML_Syllabus"))
    ).resolve()

    # CORS Allowed Origins (Dynamically expandable via CORS_ORIGINS env)
    CORS_ORIGINS: Union[List[str], str] = _get_cors_origins()

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, v):
        if isinstance(v, str):
            if v.startswith("[") and v.endswith("]"):
                try:
                    return orjson.loads(v)
                except orjson.JSONDecodeError as e:
                    logger.warning(f"Invalid JSON in CORS_ORIGINS, falling back to comma split: {e}")
            return [origin.strip() for origin in v.split(",") if origin.strip()]
        return v


settings = Settings()
