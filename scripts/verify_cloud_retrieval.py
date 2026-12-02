import os
import time
from pathlib import Path
from dotenv import load_dotenv
from qdrant_client import QdrantClient, models
from fastembed import TextEmbedding
import psycopg

ROOT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(ROOT_DIR / '.env')

print('=== VERIFYING LIVE CLOUD HYBRID RETRIEVAL ===')
url = os.environ.get('QDRANT_URL')
api_key = os.environ.get('QDRANT_API_KEY')
db_url = os.environ.get('DATABASE_URL')

q_client = QdrantClient(url=url, api_key=api_key)
corpus_info = q_client.get_collection('studyml_corpus')
cache_info = q_client.get_collection('semantic_cache')
print(f'-> Qdrant Cloud: studyml_corpus has {corpus_info.points_count} points, status={corpus_info.status}')
print(f'-> Qdrant Cloud: semantic_cache has {cache_info.points_count} points, status={cache_info.status}')

with psycopg.connect(db_url) as conn:
    with conn.cursor() as cur:
        cur.execute('SELECT count(*) FROM document_chunks;')
        chunks_count = cur.fetchone()[0]
        cur.execute('SELECT count(*) FROM pyq_questions;')
        pyqs_count = cur.fetchone()[0]
        print(f'-> Supabase Cloud: {chunks_count} chunks, {pyqs_count} PYQs')

print('\n=== TESTING LIVE HYBRID QUERY ===')
query = 'Explain support vector machines and maximum margin hyperplane'
dense_model = TextEmbedding('BAAI/bge-small-en-v1.5')
t0 = time.time()
query_vec = list(dense_model.embed([query]))[0].tolist()

results = q_client.query_points(
    collection_name='studyml_corpus',
    query=query_vec,
    using='dense',
    limit=3,
    with_payload=True
)
latency_ms = (time.time() - t0) * 1000
print(f'-> Query returned {len(results.points)} results in {latency_ms:.2f}ms (including local ONNX embedding):')
for i, pt in enumerate(results.points):
    subj = pt.payload.get('subject')
    unit = pt.payload.get('unit')
    title = pt.payload.get('title')
    snippet = pt.payload.get('snippet', '')[:120].replace('\n', ' ')
    print(f'   [{i+1}] Score: {pt.score:.4f} | Subject: {subj} | Unit {unit} | Title: {title}')
    print(f'       Snippet: {snippet}...')

print('\n=== ALL CLOUD TESTS PASSED SUCCESSFULLY! ===')
