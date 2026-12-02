"""
StudyML Stage 2: Ephemeral Index Rebuilding Engine
Location: scripts/rebuild_index.py

Pulls all document chunks and question bank items directly from PostgreSQL 18
and populates the ephemeral Qdrant vector database (`studyml_corpus` and `semantic_cache`)
using FastEmbed ONNX dense embeddings (BAAI/bge-small-en-v1.5) and BM25 sparse vectors.
"""

import os
import sys
import uuid
import time
from pathlib import Path
from typing import List, Dict, Any

import psycopg
from psycopg.rows import dict_row
from qdrant_client import QdrantClient, models
from fastembed import TextEmbedding, SparseTextEmbedding

from dotenv import load_dotenv

# Single Source of Truth Namespace
STUDYML_NAMESPACE = uuid.UUID("6ba7b810-9dad-11d1-80b4-00c04fd430c8")

ROOT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(ROOT_DIR / ".env")

# PostgreSQL Database URL
DB_URL = os.environ.get("DATABASE_URL")
if not DB_URL:
    raise RuntimeError("DATABASE_URL environment variable is required.")

# Qdrant Configuration
QDRANT_URL = os.environ.get("QDRANT_URL")
QDRANT_API_KEY = os.environ.get("QDRANT_API_KEY")
LOCAL_STORAGE_PATH = ROOT_DIR / "backend" / "qdrant_storage"

CORPUS_COLLECTION = "studyml_corpus"
CACHE_COLLECTION = "semantic_cache"
BATCH_SIZE = 32


def get_qdrant_client() -> QdrantClient:
    """Connects to remote Qdrant Cloud / Docker or falls back to local disk storage."""
    if QDRANT_URL:
        print(f"-> Connecting to remote Qdrant cluster at {QDRANT_URL} (timeout=60.0s)...")
        return QdrantClient(url=QDRANT_URL, api_key=QDRANT_API_KEY, timeout=60.0)
    else:
        LOCAL_STORAGE_PATH.mkdir(parents=True, exist_ok=True)
        print(f"-> Connecting to local persistent Qdrant storage at {LOCAL_STORAGE_PATH}...")
        return QdrantClient(path=str(LOCAL_STORAGE_PATH))


def init_collections(client: QdrantClient, resume: bool = False):
    """Initializes or recreates Qdrant collections with dense and sparse vector configs."""
    if resume and client.collection_exists(CORPUS_COLLECTION) and client.collection_exists(CACHE_COLLECTION):
        print(f"-> Resuming incremental indexing on existing collections '{CORPUS_COLLECTION}' & '{CACHE_COLLECTION}'...", flush=True)
        return

    print("-> Initializing Qdrant collections...", flush=True)
    
    # 1. Corpus Collection: Dense 384-d + Sparse BM25
    if client.collection_exists(CORPUS_COLLECTION):
        print(f"   Recreating existing collection: {CORPUS_COLLECTION}")
        client.delete_collection(CORPUS_COLLECTION)
        
    client.create_collection(
        collection_name=CORPUS_COLLECTION,
        vectors_config={
            "dense": models.VectorParams(size=384, distance=models.Distance.COSINE)
        },
        sparse_vectors_config={
            "bm25": models.SparseVectorParams()
        }
    )
    
    # Create payload indexes for fast filtering
    client.create_payload_index(CORPUS_COLLECTION, "subject", models.PayloadSchemaType.KEYWORD)
    client.create_payload_index(CORPUS_COLLECTION, "unit", models.PayloadSchemaType.INTEGER)
    client.create_payload_index(CORPUS_COLLECTION, "doc_type", models.PayloadSchemaType.KEYWORD)
    client.create_payload_index(CORPUS_COLLECTION, "marks", models.PayloadSchemaType.INTEGER)
    print(f"   [CREATED] Collection '{CORPUS_COLLECTION}' ready.")
    
    # 2. Semantic Cache Collection: Dense 384-d for Master Guides
    if client.collection_exists(CACHE_COLLECTION):
        print(f"   Recreating existing collection: {CACHE_COLLECTION}")
        client.delete_collection(CACHE_COLLECTION)
        
    client.create_collection(
        collection_name=CACHE_COLLECTION,
        vectors_config={
            "dense": models.VectorParams(size=384, distance=models.Distance.COSINE)
        }
    )
    client.create_payload_index(CACHE_COLLECTION, "subject", models.PayloadSchemaType.KEYWORD)
    client.create_payload_index(CACHE_COLLECTION, "unit", models.PayloadSchemaType.INTEGER)
    client.create_payload_index(CACHE_COLLECTION, "topic_canonical_slug", models.PayloadSchemaType.KEYWORD)
    print(f"   [CREATED] Collection '{CACHE_COLLECTION}' ready.")


def _fetch_existing_ids(client: QdrantClient, collection_name: str) -> set:
    """Scrolls existing point IDs cleanly without downloading vectors or payloads."""
    existing = set()
    offset = None
    while True:
        pts, next_offset = client.scroll(
            collection_name=collection_name,
            limit=1000,
            offset=offset,
            with_payload=False,
            with_vectors=False,
        )
        for p in pts:
            existing.add(str(p.id))
        if next_offset is None:
            break
        offset = next_offset
    return existing


def index_corpus_records(
    client: QdrantClient,
    dense_model: TextEmbedding,
    sparse_model: SparseTextEmbedding,
    resume: bool = False,
):
    """Reads all chunks and PYQs from PostgreSQL and indexes them into studyml_corpus."""
    print("-> Fetching document chunks and PYQs from PostgreSQL 18...", flush=True)
    
    with psycopg.connect(DB_URL, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            # 1. Fetch document chunks
            cur.execute(
                """
                SELECT 
                    dc.point_id,
                    dc.document_id,
                    d.subject_slug,
                    d.unit_number,
                    d.doc_type,
                    d.title,
                    dc.chunk_index,
                    dc.chunk_text,
                    dc.token_count
                FROM document_chunks dc
                JOIN documents d ON dc.document_id = d.id
                ORDER BY d.unit_number, dc.chunk_index;
                """
            )
            chunks = cur.fetchall()
            
            # 2. Fetch PYQ questions
            cur.execute(
                """
                SELECT 
                    point_id,
                    subject_slug,
                    unit_number,
                    marks,
                    question_text,
                    official_answer,
                    has_answer
                FROM pyq_questions
                ORDER BY unit_number, marks;
                """
            )
            pyqs = cur.fetchall()
            
    print(f"   Retrieved {len(chunks)} theory chunks and {len(pyqs)} PYQs from SQL SSOT.")
    
    # Prepare unified list of items to index
    items = []
    
    for c in chunks:
        items.append({
            "point_id": str(c["point_id"]),
            "text": c["chunk_text"],
            "payload": {
                "point_id": str(c["point_id"]),
                "document_id": str(c["document_id"]),
                "subject": c["subject_slug"],
                "unit": c["unit_number"],
                "doc_type": c["doc_type"],
                "title": c["title"],
                "chunk_index": c["chunk_index"],
                "token_count": c["token_count"],
                "marks": None,
                "has_answer": False,
                "snippet": c["chunk_text"][:300],
                "text": c["chunk_text"],
            }
        })
        
    for q in pyqs:
        ans_text = f"\n\nOfficial Solution:\n{q['official_answer']}" if q["official_answer"] else ""
        full_text = f"Exam Question ({q['marks']} Marks - Unit {q['unit_number']}): {q['question_text']}{ans_text}"
        items.append({
            "point_id": str(q["point_id"]),
            "text": full_text,
            "payload": {
                "point_id": str(q["point_id"]),
                "subject": q["subject_slug"],
                "unit": q["unit_number"],
                "doc_type": "pyq",
                "title": f"PYQ - Unit {q['unit_number']} ({q['marks']} Marks)",
                "marks": q["marks"],
                "has_answer": q["has_answer"],
                "question_text": q["question_text"],
                "official_answer": q["official_answer"],
                "snippet": q["question_text"][:300],
                "text": full_text,
            }
        })
        
    if resume:
        existing_ids = _fetch_existing_ids(client, CORPUS_COLLECTION)
        if existing_ids:
            items = [it for it in items if it["point_id"] not in existing_ids]
            print(f"-> Resume mode: skipped {len(existing_ids)} already-indexed points; {len(items)} remaining.", flush=True)

    if not items:
        print(f"   [DONE] All points already indexed in '{CORPUS_COLLECTION}'.", flush=True)
        return

    # Sort by character length so Transformer ONNX batches minimize padding waste (~2x+ speedup)
    items.sort(key=lambda it: len(it["text"]))

    embed_batch = 64
    workers = max(1, min(4, (os.cpu_count() or 4) // 4))
    print(f"-> Generating dense (parallel={workers}) & sparse embeddings for {len(items)} items in batches of {embed_batch}...", flush=True)
    start_time = time.time()

    for i in range(0, len(items), embed_batch):
        batch = items[i:i + embed_batch]
        texts = [item["text"] for item in batch]

        # Dense forward pass (ONNX multi-worker + mini-batch padding)
        dense_embeds = list(dense_model.embed(texts, batch_size=16, parallel=workers))
        # Sparse BM25 pass
        sparse_embeds = list(sparse_model.embed(texts))

        points = []
        for idx, item in enumerate(batch):
            sparse_vec = sparse_embeds[idx]
            points.append(
                models.PointStruct(
                    id=item["point_id"],
                    vector={
                        "dense": dense_embeds[idx].tolist(),
                        "bm25": models.SparseVector(
                            indices=sparse_vec.indices.tolist(),
                            values=sparse_vec.values.tolist(),
                        ),
                    },
                    payload=item["payload"],
                )
            )

        # Upsert in 32-point HTTP slices with exponential backoff retry for network resilience
        for sub in range(0, len(points), BATCH_SIZE):
            sub_points = points[sub:sub + BATCH_SIZE]
            for attempt in range(4):
                try:
                    client.upsert(collection_name=CORPUS_COLLECTION, points=sub_points, wait=False)
                    break
                except Exception as err:
                    if attempt == 3:
                        raise
                    wait_sec = 2 * (attempt + 1)
                    print(f"      [RETRY] Upsert error ({err}), retrying in {wait_sec}s (attempt {attempt + 1}/3)...", flush=True)
                    time.sleep(wait_sec)

        done_so_far = min(i + embed_batch, len(items))
        elapsed_now = time.time() - start_time
        rate = done_so_far / elapsed_now if elapsed_now > 0 else 0
        eta_min = ((len(items) - done_so_far) / rate / 60.0) if rate > 0 else 0
        print(f"   Indexed batch {i // embed_batch + 1} / {(len(items) - 1) // embed_batch + 1} ({done_so_far}/{len(items)} items | {rate:.1f} items/s | ETA {eta_min:.1f}m)", flush=True)

    elapsed = time.time() - start_time
    total_indexed = client.count(CORPUS_COLLECTION).count
    print(f"   [DONE] Indexed {total_indexed} points into '{CORPUS_COLLECTION}' in {elapsed:.2f}s ({elapsed / len(items) * 1000:.1f}ms/item).", flush=True)


def index_master_guides_cache(
    client: QdrantClient, 
    dense_model: TextEmbedding
):
    """Indexes verified master study guides into semantic_cache."""
    print("-> Indexing Master Guides into semantic_cache...")
    
    with psycopg.connect(DB_URL, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT 
                    point_id,
                    subject_slug,
                    unit_number,
                    topic_canonical_slug,
                    guide_title,
                    markdown_content,
                    verification_score
                FROM master_guides;
                """
            )
            guides = cur.fetchall()
            
    if not guides:
        print("   No master guides found to index.")
        return
        
    texts = [f"{g['guide_title']}\n\n{g['markdown_content'][:1000]}" for g in guides]
    embeddings = list(dense_model.embed(texts))
    
    points = []
    for idx, g in enumerate(guides):
        points.append(
            models.PointStruct(
                id=str(g["point_id"]),
                vector={
                    "dense": embeddings[idx].tolist()
                },
                payload={
                    "point_id": str(g["point_id"]),
                    "subject": g["subject_slug"],
                    "unit": g["unit_number"],
                    "topic_canonical_slug": g["topic_canonical_slug"],
                    "guide_title": g["guide_title"],
                    "verification_score": float(g["verification_score"]),
                    "markdown_content": g["markdown_content"]
                }
            )
        )
        
    for attempt in range(4):
        try:
            client.upsert(collection_name=CACHE_COLLECTION, points=points)
            break
        except Exception as err:
            if attempt == 3:
                raise
            wait_sec = 2 * (attempt + 1)
            print(f"      [RETRY] Master guides upsert error ({err}), retrying in {wait_sec}s...")
            time.sleep(wait_sec)

    count = client.count(CACHE_COLLECTION).count
    print(f"   [DONE] Indexed {count} Master Guides into '{CACHE_COLLECTION}'.")


def main():
    resume = "--resume" in sys.argv
    print("=================================================================", flush=True)
    print(f"   StudyML Ephemeral Qdrant Rebuilding Engine ({'RESUME' if resume else 'FULL REBUILD'})", flush=True)
    print("=================================================================", flush=True)

    client = get_qdrant_client()
    init_collections(client, resume=resume)

    print("-> Loading local FastEmbed ONNX models...", flush=True)
    dense_model = TextEmbedding(model_name="BAAI/bge-small-en-v1.5")
    sparse_model = SparseTextEmbedding(model_name="Qdrant/bm25")

    index_corpus_records(client, dense_model, sparse_model, resume=resume)
    index_master_guides_cache(client, dense_model)
    
    client.close()
    print("=================================================================")
    print("   [SUCCESS] Ephemeral Vector Database Rebuild Completed!        ")
    print("=================================================================")


if __name__ == "__main__":
    main()
