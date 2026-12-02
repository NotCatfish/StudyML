"""
StudyML Decoupled Inference Client Architecture
Location: backend/app/services/inference_client.py

Decouples neural network inference from FastAPI web workers.
Under 50,000 concurrency, in-process CPU inference caps throughput at ~4 RPS.
This client routes inference requests:
1. To external Triton Inference Server / Ray Serve GPU cluster with dynamic batching (batch size 64-128)
2. Or falls back to warm in-process FastEmbed ONNX models via worker threads.
"""

import asyncio
import logging
from typing import List, Dict, Any, Tuple, Optional
import httpx
from app.core.config import settings

logger = logging.getLogger("studyml.inference")


class InferenceClient:
    """Decoupled Inference Client supporting Triton GPU Clusters with local FastEmbed fallback."""

    def __init__(
        self,
        triton_url: Optional[str] = None,
        dense_model=None,
        sparse_model=None,
        cross_encoder=None,
    ):
        self.triton_url = triton_url or settings.TRITON_INFERENCE_URL
        self.dense_model = dense_model
        self.sparse_model = sparse_model
        self.cross_encoder = cross_encoder
        self._http_client: Optional[httpx.AsyncClient] = None

        if self.triton_url:
            self._http_client = httpx.AsyncClient(
                base_url=self.triton_url,
                timeout=httpx.Timeout(10.0, connect=2.0),
                limits=httpx.Limits(max_connections=100, max_keepalive_connections=50),
            )
            logger.info(f"-> [INFERENCE CLIENT] Connected to external Triton cluster at {self.triton_url}")

    @property
    def is_decoupled(self) -> bool:
        return self._http_client is not None

    async def embed_dense(self, texts: List[str]) -> List[Any]:
        """Generates dense vector embeddings (BGE-Small)."""
        if self._http_client:
            try:
                # Triton KServe v2 Inference Protocol
                payload = {
                    "inputs": [
                        {
                            "name": "text",
                            "shape": [len(texts), 1],
                            "datatype": "BYTES",
                            "data": texts,
                        }
                    ]
                }
                resp = await self._http_client.post("/v2/models/bge-small/infer", json=payload)
                if resp.status_code == 200:
                    data = resp.json()
                    return data["outputs"][0]["data"]
            except Exception as e:
                logger.warning(f"Triton dense inference failed, falling back to local: {e}")

        # Local in-process FastEmbed fallback via worker thread pool
        if self.dense_model:
            return await asyncio.to_thread(lambda: list(self.dense_model.embed(texts)))
        raise RuntimeError("No dense embedding provider available.")

    async def embed_sparse(self, texts: List[str]) -> List[Any]:
        """Generates sparse vector embeddings (BM25)."""
        if self.sparse_model:
            return await asyncio.to_thread(lambda: list(self.sparse_model.embed(texts)))
        raise RuntimeError("No sparse embedding provider available.")

    async def rerank(self, query: str, candidate_texts: List[str]) -> List[float]:
        """Reranks candidate documents using Cross-Encoder (MiniLM)."""
        if self._http_client:
            try:
                payload = {
                    "inputs": [
                        {"name": "query", "shape": [1], "datatype": "BYTES", "data": [query]},
                        {"name": "passages", "shape": [len(candidate_texts)], "datatype": "BYTES", "data": candidate_texts},
                    ]
                }
                resp = await self._http_client.post("/v2/models/minilm-rerank/infer", json=payload)
                if resp.status_code == 200:
                    data = resp.json()
                    return data["outputs"][0]["data"]
            except Exception as e:
                logger.warning(f"Triton rerank inference failed, falling back to local: {e}")

        # Local in-process Cross-Encoder fallback
        if self.cross_encoder:
            pairs = [(query, text) for text in candidate_texts]
            return await asyncio.to_thread(lambda: list(self.cross_encoder.rerank(pairs)))
        return [0.0] * len(candidate_texts)

    async def close(self):
        if self._http_client:
            await self._http_client.aclose()
