# StudyML High-Performance Search Gateway

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/NotCatfish/StudyML)

Production academic context retrieval engine for StudyML (deployed on Render Docker Web Service, port `10000`).

## Features
- **FastAPI Core:** Non-blocking async endpoints with in-process rate limiting (60 RPM/IP) and L1 TTLCache.
- **Hybrid Dense + Sparse RRF:** Reciprocal Rank Fusion of BAAI/bge-small-en-v1.5 (384d) and BM25 token weights.
- **Cross-Encoder Reranking:** Native ONNX Cross-Encoder (`Xenova/ms-marco-MiniLM-L-6-v2`) offloaded via non-blocking worker threads.
- **Relational SSOT:** Fully decoupled PostgreSQL 17 integration (Supabase Cloud).
- **Hybrid Vector Index:** Remote Qdrant Cloud cluster integration.

## Endpoints
- `GET /health` - System connectivity probe (PostgreSQL + Qdrant Cloud).
- `POST /api/retrieve` - High-performance hybrid context retrieval.
- `GET /api/subjects` - Full academic catalog across Semesters 1-8.
- `GET /api/documents` - Filtered syllabus documents and study guides.
- `GET /api/files` - Multi-selected markdown documents.
- `GET /api/files/content` - Full-text markdown content stream.
