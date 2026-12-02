# =====================================================================
# StudyML Production Search Gateway Container
# Location: backend/Dockerfile
# Multi-stage, non-root, production-hardened container for FastAPI
# =====================================================================

FROM python:3.11-slim as base

# System configuration & performance flags
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    FASTEMBED_CACHE_PATH=/app/.fastembed_cache \
    WORKSPACE_ROOT=/app \
    PORT=10000

WORKDIR /app

# Install system runtime dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Install python dependencies from pinned requirements
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Pre-cache FastEmbed ONNX weights to eliminate cold-start latency
RUN python -c "from fastembed import TextEmbedding, SparseTextEmbedding; from fastembed.rerank.cross_encoder import TextCrossEncoder; TextEmbedding('BAAI/bge-small-en-v1.5'); SparseTextEmbedding('Qdrant/bm25'); TextCrossEncoder('Xenova/ms-marco-MiniLM-L-6-v2')"

# Copy application code
COPY app ./app
COPY db ./db

# Create non-root user for security
RUN addgroup --system --gid 1001 studyml && \
    adduser --system --uid 1001 --ingroup studyml studyml && \
    chown -R studyml:studyml /app

USER studyml

EXPOSE 10000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -f http://localhost:${PORT:-10000}/health || exit 1

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-10000} --workers 1 --log-level info"]
