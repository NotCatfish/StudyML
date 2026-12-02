"""
StudyMl Search & Hybrid RRF Retrieval Service
Location: backend/app/services/search_service.py

Implements:
1. L1 exact cache key deterministic hashing
2. Compound boolean Qdrant filter generation
3. SQL fallback hydration for vector chunks missing text
4. Multi-tier retrieval orchestration:
   - L1 In-process exact cache lookup
   - Local or distributed embedding generation
   - L2 Qdrant HNSW semantic cache lookup for Master Guides
   - L3 Native server-side Reciprocal Rank Fusion (RRF)
   - Deep Exam Mode Cross-Encoder reranking
   - Formatted citations and context synthesis
"""

import time
import asyncio
import hashlib
import logging
from typing import List, Optional, Dict, Any

from qdrant_client import models

from app.core.config import settings
from app.schemas.retrieve import (
    RetrieveRequest,
    RetrieveResponse,
    Citation,
    MasterGuideSummary,
    RetrieveMetrics,
)
from app.services.catalog_service import get_db_connection

logger = logging.getLogger("studyml.search")

SUBJECT_INTENT_MAP = [
    ("cc", ["cloud computing", "cloud infrastructure", "aws cloud", "nist cloud", "mobile cloud"]),
    ("bda", ["big data", "bda", "hadoop", "mapreduce", "hdfs", "spark"]),
    ("robotics", ["robotics", "kinematics", "denavit hartenberg", "dh parameters"]),
    ("dbms", ["database", "dbms", "relational database", "sql transaction", "acid properties", "b-tree"]),
    ("os", ["operating system", "operating systems", "process scheduling", "deadlock", "paging", "virtual memory"]),
    ("cn", ["computer network", "computer networks", "osi layer", "tcp/ip", "routing algorithm"]),
    ("ds", ["data structure", "data structures", "linked list", "binary search tree", "heap", "stack", "queue"]),
    ("adsa", ["advanced data structure", "adsa", "red black tree", "avl tree", "amortized analysis"]),
    ("ipcv", ["image processing", "computer vision", "ipcv", "edge detection", "histogram equalization"]),
    ("nlp", ["natural language processing", "nlp", "tokenization", "bert", "transformers", "named entity"]),
    ("dl", ["deep learning", "convolutional neural", "cnn", "rnn", "lstm", "backpropagation"]),
    ("llm", ["large language models", "llm", "prompt engineering", "rag", "attention mechanism"]),
    ("mlops", ["mlops", "devops", "model deployment", "pipeline", "ci/cd for ml"]),
    ("iot", ["internet of things", "iot", "mqtt", "coap", "sensors"]),
    ("hpc", ["high performance computing", "hpc", "cuda", "parallel computing", "openmp", "mpi"]),
    ("cs", ["cyber security", "cryptography", "rsa", "aes", "digital signature", "privacy laws"]),
    ("bct", ["blockchain", "smart contract", "ethereum", "consensus algorithm"]),
    ("ai", ["artificial intelligence", "adversarial search", "minimax", "alpha-beta"]),
    ("se", ["software engineering", "agile", "scrum", "software testing", "design patterns"]),
    ("coa", ["computer organization", "coa", "pipelining", "cache memory", "instruction set"]),
    ("dld", ["digital logic", "logic design", "k-map", "boolean algebra", "flip flop"]),
    ("em1", ["engineering mathematics 1", "engineering mathematics i", "maths 1", "em1", "matrices", "calculus"]),
    ("em2", ["engineering mathematics 2", "engineering mathematics ii", "maths 2", "em2", "differential equations"]),
    ("em3", ["engineering mathematics 3", "engineering mathematics iii", "maths 3", "em3", "laplace transform", "fourier series"]),
    ("em4", ["engineering mathematics 4", "engineering mathematics iv", "maths 4", "em4", "complex integration"]),
    ("uhv", ["universal human values", "uhv", "harmony in society", "human values"]),
    ("ml", ["machine learning", "supervised learning", "support vector machine", "decision tree", "random forest"]),
]

def detect_subject_from_query(query: str) -> Optional[str]:
    import re
    q_lower = query.lower()
    for slug, keywords in SUBJECT_INTENT_MAP:
        for kw in keywords:
            pattern = r"(^|\b|[^a-zA-Z0-9])" + re.escape(kw) + r"(\b|[^a-zA-Z0-9]|$)"
            if re.search(pattern, q_lower):
                return slug
    return None


def compute_l1_cache_key(req: RetrieveRequest) -> str:
    """Computes a deterministic SHA-256 hash for exact request caching."""
    normalized_query = " ".join(req.query.strip().lower().split())
    raw_key = f"{normalized_query}:{req.filters.model_dump_json()}:{req.mode}"
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()


def build_qdrant_filter(req: RetrieveRequest) -> Optional[models.Filter]:
    """
    Constructs compound boolean filters for Qdrant:
    Guarantees that theory notes and syllabi are not dropped when filtering by exam marks.
    """
    filters = req.filters
    must_conditions = []

    # 1. Subject constraint (supports single or multi-subject selection)
    if getattr(filters, "subjects", None) and len(filters.subjects) > 1:
        must_conditions.append(
            models.FieldCondition(key="subject", match=models.MatchAny(any=filters.subjects))
        )
    elif filters.subject:
        must_conditions.append(
            models.FieldCondition(key="subject", match=models.MatchValue(value=filters.subject))
        )

    # 2. Unit constraint (supports single or multi-unit selection)
    if getattr(filters, "units", None) and len(filters.units) > 1:
        must_conditions.append(
            models.FieldCondition(key="unit", match=models.MatchAny(any=filters.units))
        )
    elif filters.unit is not None and filters.unit > 0:
        must_conditions.append(
            models.FieldCondition(key="unit", match=models.MatchValue(value=filters.unit))
        )

    # 3. Document Type & Marks Compound Filter
    if filters.doc_type == "theory":
        must_conditions.append(
            models.FieldCondition(key="doc_type", match=models.MatchValue(value="theory"))
        )
    elif filters.doc_type == "syllabus":
        must_conditions.append(
            models.FieldCondition(key="doc_type", match=models.MatchValue(value="syllabus"))
        )
    elif filters.doc_type == "pyq":
        pyq_conditions = [
            models.FieldCondition(key="doc_type", match=models.MatchValue(value="pyq"))
        ]
        if filters.min_marks is not None or filters.max_marks is not None:
            pyq_conditions.append(
                models.FieldCondition(
                    key="marks",
                    range=models.Range(gte=filters.min_marks, lte=filters.max_marks)
                )
            )
        must_conditions.append(models.Filter(must=pyq_conditions))
    elif filters.doc_type == "all" and (filters.min_marks is not None or filters.max_marks is not None):
        range_cond = models.Range(gte=filters.min_marks, lte=filters.max_marks)
        must_conditions.append(
            models.Filter(
                should=[
                    models.FieldCondition(key="doc_type", match=models.MatchValue(value="theory")),
                    models.FieldCondition(key="doc_type", match=models.MatchValue(value="syllabus")),
                    models.Filter(
                        must=[
                            models.FieldCondition(key="doc_type", match=models.MatchValue(value="pyq")),
                            models.FieldCondition(key="marks", range=range_cond),
                        ]
                    ),
                ]
            )
        )

    return models.Filter(must=must_conditions) if must_conditions else None


def fetch_texts_by_point_ids_sync(point_ids: list, pool=None) -> Dict[str, str]:
    """Hydrates missing point text directly from PostgreSQL tables."""
    text_map = {}
    if not point_ids:
        return text_map

    with get_db_connection(pool) as conn:
        with conn.cursor() as cur:
            # 1. Fetch from document_chunks
            cur.execute(
                "SELECT point_id::text, chunk_text FROM document_chunks WHERE point_id::text = ANY(%s)",
                (point_ids,)
            )
            for r in cur.fetchall():
                text_map[r[0]] = r[1]

            # 2. Fetch from pyq_questions
            remaining = [pid for pid in point_ids if pid not in text_map]
            if remaining:
                cur.execute(
                    "SELECT point_id::text, marks, unit_number, question_text, official_answer FROM pyq_questions WHERE point_id::text = ANY(%s)",
                    (remaining,)
                )
                for r in cur.fetchall():
                    ans = f"\n\nOfficial Solution:\n{r[4]}" if r[4] else ""
                    text_map[r[0]] = f"Exam Question ({r[1]} Marks - Unit {r[2]}): {r[3]}{ans}"
    return text_map


async def execute_hybrid_retrieval(req: RetrieveRequest, app_state: Any) -> RetrieveResponse:
    """Executes the full multi-tier retrieval pipeline with cache fast-paths and ranking."""
    # Disambiguate subject intent if query explicitly mentions another curriculum subject
    detected_subject = detect_subject_from_query(req.query)
    if detected_subject and req.filters.subject != detected_subject:
        logger.info(f"Auto-aligning query subject from '{req.filters.subject}' to '{detected_subject}' based on explicit query intent")
        req.filters.subject = detected_subject
        req.filters.subjects = [detected_subject]

    t_start = time.perf_counter()

    # Step 1: L1 In-Process Exact Cache (<0.1ms)
    cache_key = compute_l1_cache_key(req)
    l1_cache = getattr(app_state, "l1_cache", None)

    if l1_cache is not None and cache_key in l1_cache:
        cached_resp: RetrieveResponse = l1_cache[cache_key]
        total_ms = (time.perf_counter() - t_start) * 1000
        resp_data = cached_resp.model_dump()
        resp_data["metrics"]["cache_lookup_ms"] = round(total_ms, 2)
        resp_data["metrics"]["total_ms"] = round(total_ms, 2)
        return RetrieveResponse(**resp_data)

    cache_lookup_ms = (time.perf_counter() - t_start) * 1000

    # Step 2: Model Inference via worker threads or decoupled inference client
    t_embed_start = time.perf_counter()
    dense_model = app_state.dense_model
    sparse_model = app_state.sparse_model
    qdrant_client = app_state.qdrant_client

    dense_embed, sparse_embed = await asyncio.gather(
        asyncio.to_thread(lambda: list(dense_model.embed([req.query]))[0]),
        asyncio.to_thread(lambda: list(sparse_model.embed([req.query]))[0]),
    )
    embed_ms = (time.perf_counter() - t_embed_start) * 1000

    # Step 3: L2 Semantic Cache Lookup for Master Guides (<1ms)
    master_guide: Optional[MasterGuideSummary] = None
    try:
        cache_conditions = []
        if req.filters.subject:
            cache_conditions.append(
                models.FieldCondition(key="subject", match=models.MatchValue(value=req.filters.subject))
            )
        if req.filters.unit is not None and req.filters.unit > 0:
            cache_conditions.append(
                models.FieldCondition(key="unit", match=models.MatchValue(value=req.filters.unit))
            )

        if cache_conditions:
            cache_filter = models.Filter(must=cache_conditions)
            cache_hits = await asyncio.to_thread(
                qdrant_client.query_points,
                collection_name=settings.CACHE_COLLECTION,
                query=dense_embed.tolist(),
                using="dense",
                query_filter=cache_filter,
                limit=1,
                score_threshold=0.88,
            )
            if cache_hits.points:
                top_guide = cache_hits.points[0].payload
                master_guide = MasterGuideSummary(
                    guide_title=top_guide.get("guide_title", ""),
                    topic_canonical_slug=top_guide.get("topic_canonical_slug", ""),
                    markdown_content=top_guide.get("markdown_content", ""),
                    verification_score=float(top_guide.get("verification_score", 1.0)),
                )
    except Exception as e:
        logger.warning(f"L2 semantic cache lookup degraded: {e}")
        master_guide = None

    # Step 4: L3 Native Server-Side Reciprocal Rank Fusion (RRF)
    t_rrf_start = time.perf_counter()
    query_filter = build_qdrant_filter(req)

    candidate_limit = 10 if req.mode == "deep_exam" else 5
    prefetch_limit = 20 if req.mode == "deep_exam" else 15

    rrf_results = await asyncio.to_thread(
        qdrant_client.query_points,
        collection_name=settings.CORPUS_COLLECTION,
        prefetch=[
            models.Prefetch(
                query=models.SparseVector(
                    indices=sparse_embed.indices.tolist(),
                    values=sparse_embed.values.tolist(),
                ),
                using="bm25",
                filter=query_filter,
                limit=prefetch_limit,
            ),
            models.Prefetch(
                query=dense_embed.tolist(),
                using="dense",
                filter=query_filter,
                limit=prefetch_limit,
            ),
        ],
        query=models.FusionQuery(fusion=models.Fusion.RRF),
        limit=candidate_limit,
    )
    rrf_ms = (time.perf_counter() - t_rrf_start) * 1000
    candidates = rrf_results.points

    # Hydrate missing texts from SQL SSOT if needed
    missing_ids = [str(p.id) for p in candidates if not p.payload.get("text")]
    if missing_ids:
        db_pool = getattr(app_state, "db_pool", None)
        text_map = await asyncio.to_thread(fetch_texts_by_point_ids_sync, missing_ids, db_pool)
        for p in candidates:
            pid = str(p.id)
            if pid in text_map and not p.payload.get("text"):
                p.payload["text"] = text_map[pid]

    # Step 5: Deep Exam Mode Cross-Encoder Reranking (<600ms)
    t_rerank_start = time.perf_counter()
    rerank_ms = 0.0

    if req.mode == "deep_exam" and candidates and hasattr(app_state, "reranker"):
        try:
            reranker = app_state.reranker
            candidate_texts = [p.payload.get("text", "") for p in candidates]

            scores = await asyncio.to_thread(
                lambda: list(reranker.rerank(req.query, candidate_texts))
            )

            scored_pairs = list(zip(candidates, scores))
            scored_pairs.sort(key=lambda x: x[1], reverse=True)
            final_points = [pair[0] for pair in scored_pairs[:5]]

            for p, s in scored_pairs[:5]:
                p.score = float(s)

            rerank_ms = (time.perf_counter() - t_rerank_start) * 1000
        except Exception as e:
            logger.warning(f"Reranker failed, falling back to RRF points: {e}")
            final_points = candidates[:5]
    else:
        final_points = candidates[:5]

    # Step 6: Construct Citations & Formatted Context
    citations: List[Citation] = []
    formatted_chunks: List[str] = []

    for rank, p in enumerate(final_points, 1):
        payload = p.payload
        doc_type = payload.get("doc_type", "theory")
        title = payload.get("title", f"Document Chunk {rank}")
        unit = payload.get("unit", 0)
        snippet = payload.get("snippet", payload.get("text", ""))[:400]

        citation = Citation(
            source_title=title,
            subject=payload.get("subject", req.filters.subject),
            unit=unit,
            page_or_section=f"Section {payload.get('chunk_index', rank)}",
            similarity_score=round(float(getattr(p, "score", 0.0) or 0.0), 4),
            snippet=snippet,
        )
        citations.append(citation)

        chunk_header = f"--- [Document: {title} | Subject: {req.filters.subject} | Unit: {unit}] ---"
        formatted_chunks.append(f"{chunk_header}\n{payload.get('text', '')}")

    formatted_context = "\n\n".join(formatted_chunks)
    total_ms = (time.perf_counter() - t_start) * 1000

    metrics = RetrieveMetrics(
        cache_lookup_ms=round(cache_lookup_ms, 2),
        embed_ms=round(embed_ms, 2),
        rrf_ms=round(rrf_ms, 2),
        rerank_ms=round(rerank_ms, 2),
        total_ms=round(total_ms, 2),
    )

    response = RetrieveResponse(
        query=req.query,
        canonical_query=req.query,
        mode_used=req.mode,
        is_degraded=False,
        master_guide=master_guide,
        citations=citations,
        formatted_context=formatted_context,
        metrics=metrics,
    )

    if l1_cache is not None:
        l1_cache[cache_key] = response

    return response
