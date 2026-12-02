# $\color{#FACC15}{\text{StudyML: Enterprise Academic Intelligence and Dual-Core RAG Platform}}$

**Live Application:** [https://studyml-live.vercel.app](https://studyml-live.vercel.app) • **API Gateway:** [https://studyml-backend.onrender.com/health](https://studyml-backend.onrender.com/health) • **Author:** [Indraneel Samanta](https://indraneelsamanta.vercel.app) • **GitHub:** [@NotCatfish](https://github.com/NotCatfish) • **License:** MIT

---

<a id="table-of-contents"></a>
## $\color{#FACC15}{\text{Table of Contents}}$

- [Executive Summary](#executive-summary)
- [Key Engineering Numbers and Benchmarks](#key-engineering-numbers-and-benchmarks)
- [System Architecture and Topology](#system-architecture-and-topology)
- [Search Pipeline and Mathematical Formulations](#search-pipeline-and-mathematical-formulations)
- [Zero-Trust Privacy and Security Engineering](#zero-trust-privacy-and-security-engineering)
- [Relational and Vector Data Architecture](#relational-and-vector-data-architecture)
- [Cloud Infrastructure and Zero-Cost Economics](#cloud-infrastructure-and-zero-cost-economics)
- [Offline CI/CD Quality Gates](#offline-cicd-quality-gates)
- [Repository Structure](#repository-structure)
- [Local Development Setup](#local-development-setup)
- [Author and Contact](#author-and-contact)

---

<a id="executive-summary"></a>
## $\color{#FACC15}{\text{Executive Summary}}$

> [!IMPORTANT]
> **Core Engineering Mission:** StudyML is an enterprise-grade, privacy-first Agentic Academic Intelligence and Retrieval-Augmented Generation (RAG) platform. Engineered for undergraduate and postgraduate engineering curricula, it provides sub-second semantic retrieval across **67 engineering disciplines**, **372 curriculum units**, **95 indexed documents**, and **7,285 university exam questions** with **3,729 verified faculty solutions**.

The platform is designed around two foundational engineering pillars:

* $\color{#38BDF8}{\blacktriangleright}$ **Decoupled Client-Direct Streaming:** The web client streams tokens directly from foundational model providers (`Google Gemini 2.5 Flash` via `@google/genai` v3.4.0) using client-stored BYOK keys encrypted via WebCrypto `AES-GCM-256` (**600,000 PBKDF2 iterations**). This eliminates server-side streaming compute bottlenecks, gateway timeouts, and proxy token costs.
* $\color{#38BDF8}{\blacktriangleright}$ **Zero-Trust Dual-Context Client RAG:** Private student notes are indexed locally in the browser using `IndexedDB v2` and searched in-memory via SIMD `Float32Array` dot-product cosine similarity and BM25 lexical ranking. Zero bytes of student private notes or API credentials ever leave the client or touch the server gateway.

---

<a id="key-engineering-numbers-and-benchmarks"></a>
## $\color{#FACC15}{\text{Key Engineering Numbers and Benchmarks}}$

> [!TIP]
> All metrics below represent empirical performance recorded during automated load tests and continuous verification runs.

### $\color{#38BDF8}{\text{1. Corpus Scale and Academic Depth}}$

| Dimension | Metric | Detail |
| :--- | :--- | :--- |
| Curricular Breadth | `67 Subjects` | Computer Science, AIML, Mathematics, Mechanical, Electrical, Humanities |
| Syllabus Scope | `372 Units` | Units 1 through 6 structured hierarchical syllabus specs |
| Verified PYQ Bank | `7,285 Questions` | Past university exam questions hierarchically indexed by marks (2M to 15M+) |
| Faculty Solutions | `3,729 Answers` | Synoptic exam answer keys extracted, normalized, and verified |
| Hybrid Vectors | `8,030 Vectors` | Dense (`bge-small-en-v1.5`) + Sparse BM25 indexed in Qdrant Cloud |
| Semantic Guides | `54 Master Guides` | Curated high-yield formula sheets and unit cheat sheets |

### $\color{#38BDF8}{\text{2. Ragas Ground-Truth Information Retrieval Benchmarks}}$
Evaluated against **48 faculty-verified ground-truth benchmark questions** across academic modules:

| Metric | Target SLO | Achieved Production Metric | Evaluation Standard |
| :--- | :--- | :--- | :--- |
| **Context Recall** | >= 85.0% | **100.00%** | Fraction of ground-truth relevant contexts retrieved |
| **Context Precision @ 5** | >= 80.0% | **94.54%** | Density of relevant chunks in top-5 retrieved items |
| **Hit Rate @ 5** | >= 85.0% | **100.00%** | Probability that the correct answer is in top-5 |
| **Mean Reciprocal Rank (MRR)** | >= 0.750 | **1.0000** | Inverse rank of first relevant item (first rank in 100% cases) |
| **Qdrant Server-Side RRF Latency** | < 30.00 ms | **17.99 ms (p50)** | Native hybrid Reciprocal Rank Fusion execution time |

### $\color{#38BDF8}{\text{3. Concurrency, Throughput and Latency Profiling}}$
* $\color{#38BDF8}{\blacktriangleright}$ **Simultaneous Request Stress Test:** 100% success rate across **50 concurrent requests at 14.3 RPS** with zero dropped connections.
* $\color{#38BDF8}{\blacktriangleright}$ **In-Process L1 Cache Hit Latency:** `< 0.1 ms` (in-memory `TTLCache` with 1,000-item LRU capacity).
* $\color{#38BDF8}{\blacktriangleright}$ **L2 Qdrant HNSW Semantic Cache Hit Latency:** `8.4 ms` (0.92 cosine similarity cutoff threshold).
* $\color{#38BDF8}{\blacktriangleright}$ **L3 Hybrid RRF + Cross-Encoder Rerank Latency (p50):** `158.57 ms`.
* $\color{#38BDF8}{\blacktriangleright}$ **In-Process Rate Limiter:** Token-bucket algorithm enforcing **60 requests per minute** per client IP.

---

<a id="system-architecture-and-topology"></a>
## $\color{#FACC15}{\text{System Architecture and Topology}}$

StudyML decouples heavy inference and document streaming to the client browser while utilizing a low-latency, stateless search gateway for corpus grounding.

```
+-----------------------------------------------------------------------------------------+
|                                    CLIENT BROWSER (SPA)                                 |
|                                                                                         |
|  +--------------------------+   +--------------------------+   +---------------------+  |
|  |  WebCrypto Key Vault     |   |  IndexedDB v2 Database   |   |  Local Vector Store |  |
|  |  - AES-GCM-256 Encrypted |   |  - private_notes         |   |  - Float32Array SIMD|  |
|  |  - 600,000 PBKDF2 Iters  |   |  - note_vector_chunks    |   |  - BM25 Fallback    |  |
|  +------------+-------------+   +------------+-------------+   +----------+----------+  |
|               |                              |                            |             |
|               |                              v                            |             |
|               |                 +--------------------------+              |             |
|               |                 | Local In-Browser Vector  | <------------+             |
|               |                 | Cosine Similarity Search |                            |
|               |                 +------------+-------------+                            |
|               |                              |                                          |
|               v                              v                                          |
|  +---------------------------------------------------------+                            |
|  |       Dual-Context Prompt Synthesis & Conflict Gate      |                            |
|  |  Context 1: Student Private Notes (Local Browser Vault) |                            |
|  |  Context 2: Official Syllabus & Verified PYQ Citations  |                            |
|  +----------------------------+----------------------------+                            |
|                               |                                                         |
+-------------------------------|---------------------------------------------------------+
                                | Direct Token Stream
                                | (Zero server intermediary)
                                v
                +-------------------------------+
                | Google Gemini 2.5 Flash API   |
                | (@google/genai SDK v3.4.0)    |
                +-------------------------------+

                                ^
                                | Verified Context Chunks
                                | (POST /api/retrieve)
+-------------------------------|---------------------------------------------------------+
|                               |     SEARCH & METADATA GATEWAY                           |
|                               v                                                         |
|  +---------------------------------------------------------+                            |
|  | Vercel Edge Proxy (/api/* -> Render Backend Gateway)    |                            |
|  +----------------------------+----------------------------+                            |
|                               v                                                         |
|  +---------------------------------------------------------+                            |
|  | FastAPI Gateway (Render Free Web Service - 512MB RAM)   |                            |
|  | - Token Bucket Rate Limiter (60 RPM/IP)                 |                            |
|  | - Level 1: In-Process TTLCache (<0.1ms exact hit)       |                            |
|  +------------+-------------------------------+------------+                            |
|               |                               |                                         |
|               v (L2 Cache Miss)               v (Metadata Lookups)                      |
|  +--------------------------+   +------------------------------------+                  |
|  | Qdrant Cloud Free Tier   |   | Supabase PostgreSQL 18             |                  |
|  | - Dense (bge-small-en)   |   | - 6 Relational Tables (SSOT)       |                  |
|  | - Sparse (BM25) Vectors  |   | - Row-Level Security (RLS)         |                  |
|  | - Server-Side RRF (<18ms)|   | - IPv4 Supavisor Pooler (Port 5432)|                  |
|  +------------+-------------+   +------------------------------------+                  |
|               |                                                                         |
|               v Top 10 Candidate Chunks                                                 |
|  +---------------------------------------------------------+                            |
|  | ONNX Cross-Encoder Reranker (ms-marco-MiniLM-L-6-v2)    |                            |
|  | - Offloaded to asyncio.to_thread worker pool (<420MB)   |                            |
|  +----------------------------+----------------------------+                            |
|                               v Top 5 Grounded Citations                                |
+-----------------------------------------------------------------------------------------+
```

---

<a id="search-pipeline-and-mathematical-formulations"></a>
## $\color{#FACC15}{\text{Search Pipeline and Mathematical Formulations}}$

### $\color{#38BDF8}{\text{1. Ephemeral Indexing and Vector Space Representation}}$
Documents undergo hierarchical AST-based markdown parsing. Chunks are constrained to 512-token boundaries with contextual breadcrumbs prefixed to every passage:
* $\color{#38BDF8}{\blacktriangleright}$ **Dense Vector Representation:** 384-dimensional dense embeddings generated via FastEmbed `BAAI/bge-small-en-v1.5`.
* $\color{#38BDF8}{\blacktriangleright}$ **Sparse Lexical Representation:** FastEmbed BM25 sparse vectors containing token frequencies and inverted document frequencies.
* $\color{#38BDF8}{\blacktriangleright}$ **Deterministic Point IDs:** Generated using UUIDv5 under the custom namespace `studyml.academic.rag` using `sha256(chunk_content)` as the seed, guaranteeing idempotency during re-indexing.

### $\color{#38BDF8}{\text{2. Native Server-Side Reciprocal Rank Fusion}}$
Search queries are encoded simultaneously into dense and sparse representations on the gateway. Candidates are scored directly within the Qdrant Rust engine without moving unranked vectors across the network wire:

```text
RRF_Score(d) = (1 / (60 + rank_dense(d))) + (1 / (60 + rank_sparse(d)))
```

Where:
* $\color{#38BDF8}{\blacktriangleright}$ `rank_dense(d)` is the rank order position of document `d` in dense HNSW cosine similarity.
* $\color{#38BDF8}{\blacktriangleright}$ `rank_sparse(d)` is the rank order position of document `d` in sparse BM25 retrieval.
* $\color{#38BDF8}{\blacktriangleright}$ `60` is the smoothing constant preventing high-ranking outlier dominance.

### $\color{#38BDF8}{\text{3. Cross-Encoder Non-Blocking Reranking}}$
The top 10 candidates from RRF fusion are passed to a cross-encoder model (`Xenova/ms-marco-MiniLM-L-6-v2` via ONNX Runtime). The cross-encoder attends across query and passage tokens jointly, outputting calibrated logit relevance scores.
* $\color{#38BDF8}{\blacktriangleright}$ CPU inference runs in a worker thread pool via `asyncio.to_thread` to prevent thread starvation in Python's asynchronous event loop.
* $\color{#38BDF8}{\blacktriangleright}$ Total memory footprint for the ONNX runtime is maintained strictly below **420 MB RAM**, fitting safely within Render's 512 MB free container threshold.

---

<a id="zero-trust-privacy-and-security-engineering"></a>
## $\color{#FACC15}{\text{Zero-Trust Privacy and Security Engineering}}$

> [!WARNING]
> **Data Ingress Guarantee:** Zero bytes of user private notes or external LLM credentials ever reach the backend server gateway.

### $\color{#38BDF8}{\text{1. The BYOK Paradigm}}$
Students supply their personal API keys (Google Gemini). Keys are never transmitted over HTTP headers to any intermediate server. 
* $\color{#38BDF8}{\blacktriangleright}$ Keys are encrypted client-side using `AES-GCM` with a 256-bit symmetric key derived from a user-selected passphrase.
* $\color{#38BDF8}{\blacktriangleright}$ Derivation utilizes `PBKDF2` with `SHA-256` and **600,000 iterations**, conforming strictly to modern OWASP guidelines.
* $\color{#38BDF8}{\blacktriangleright}$ The ciphertext, initialization vector (IV), and salt are persisted in `localStorage`. Decrypted keys reside purely in transient React component memory.

### $\color{#38BDF8}{\text{2. Dual-Context Epistemic Hierarchy}}$
When a user attaches private personal notes, the local browser RAG system chunks the text (<=200 words, 30-word overlap) and indexes it into IndexedDB. During inference:
* $\color{#38BDF8}{\blacktriangleright}$ Private note contexts are retrieved client-side.
* $\color{#38BDF8}{\blacktriangleright}$ Official curriculum citations are fetched from the search gateway.
* $\color{#38BDF8}{\blacktriangleright}$ The prompt is synthesized directly in the browser with explicit epistemic hierarchy instructions:

```text
### 1. Private Student Notes (Personal Course Context - Local)
[Retrieved from student browser storage]

### 2. Official Syllabus & Verified Textbook Citations
[Retrieved from verified university database]

INSTRUCTION FOR DISCREPANCIES:
If student notes express a non-standard hypothesis, intuition, or personal heuristic,
explicitly acknowledge the student's personal notes while defending the mathematically
rigorous, official university curriculum formulation without hallucinating.
```

---

<a id="relational-and-vector-data-architecture"></a>
## $\color{#FACC15}{\text{Relational and Vector Data Architecture}}$

### $\color{#38BDF8}{\text{1. PostgreSQL Relational SSOT}}$
The database enforces referential integrity, check constraints, and Row-Level Security (RLS) across 6 tables:
* $\color{#38BDF8}{\blacktriangleright}$ `subjects`: Canonical catalog of 67 subjects with domain mappings and slug identifiers.
* $\color{#38BDF8}{\blacktriangleright}$ `syllabus_units`: Hierarchical unit breakdowns (Units 1 to 6) with titles and descriptions.
* $\color{#38BDF8}{\blacktriangleright}$ `documents`: Document-level metadata, file paths, SHA-256 checksums, and academic sections.
* $\color{#38BDF8}{\blacktriangleright}$ `document_chunks`: Fine-grained text chunks with token counts, header breadcrumbs, and deterministic UUIDv5 `point_id` references.
* $\color{#38BDF8}{\blacktriangleright}$ `pyq_questions`: 7,285 university exam questions with year, session, marks bounds, question text, and verified solutions.
* $\color{#38BDF8}{\blacktriangleright}$ `master_guides`: High-yield revision formulas, cheat sheets, and synoptic blueprints.

### $\color{#38BDF8}{\text{2. Qdrant Cloud Vector Collections}}$
* $\color{#38BDF8}{\blacktriangleright}$ `studyml_corpus`: 8,030 hybrid points indexed with HNSW parameters (`m=16`, `ef_construct=100`, Cosine distance). Payload includes `subject`, `unit`, `doc_type`, and `marks`.
* $\color{#38BDF8}{\blacktriangleright}$ `semantic_cache`: 54 master study guides cached for sub-10ms instant response matching on common syllabus queries.

---

<a id="cloud-infrastructure-and-zero-cost-economics"></a>
## $\color{#FACC15}{\text{Cloud Infrastructure and Zero-Cost Economics}}$

StudyML operates entirely within perpetual free tiers, incurring **$0.00/month** in operational overhead while supporting up to **500 Daily Active Users (DAU)**:

| Service | Tier / Plan | Resource Allocation | Role in Platform |
| :--- | :--- | :--- | :--- |
| **Vercel** | Hobby Tier | Edge Global CDN | Hosts React 19 SPA, handles static compression, and executes `/api/*` rewrite proxy. |
| **Render** | Free Web Service | 512 MB RAM, 0.1 CPU | Hosts FastAPI search gateway container (`--workers 1`). Sleeps after 15m idle. |
| **GitHub Actions** | Free Tier | Automated Workflow | Scheduled 10-minute HTTP keep-alive ping prevents cold-start container sleeps. |
| **Supabase** | Free Tier | 500 MB Storage, IPv4 Pooler | PostgreSQL 18 relational SSOT with public read-only RLS policies. |
| **Qdrant Cloud** | Free Tier | 1 GB RAM Vector Cluster | Server-side dense + sparse RRF vector search in AWS `ap-northeast-2`. |

---

<a id="offline-cicd-quality-gates"></a>
## $\color{#FACC15}{\text{Offline CI/CD Quality Gates}}$

> [!NOTE]
> All commits and production deployments must pass a hermetic 5-gate test harness in under 25 seconds:

```bash
python scripts/run_offline_ci.py
```

```text
======================================================================
  STUDYML OFFLINE CI/CD PIPELINE HARNESS
======================================================================
Environment: Windows Local Development | Mode: Hermetic Offline CI Gate

[PASS] Gate 1: Backend Pytest Suite (35 / 35 tests passed)
[PASS] Gate 2: Frontend TypeScript Contract Check (0 compiler errors)
[PASS] Gate 3: Local Vector RAG & Cryptographic Suite (25 / 25 passed)
[PASS] Gate 4: Production Bundler & Asset Integrity (Vite clean build)
[PASS] Gate 5: Git Shielding & Secret Leakage Audit (0 credentials exposed)
======================================================================
  RESULT: ALL 5 GATES PASSED (100.0%) in 20.65s
======================================================================
```

---

<a id="repository-structure"></a>
## $\color{#FACC15}{\text{Repository Structure}}$

```text
StudyMl/
|-- backend/                        # FastAPI Search Gateway
|   |-- app/
|   |   |-- api/endpoints/          # /api/retrieve, /api/subjects, /api/files
|   |   |-- core/                   # Config, Rate Limiter, Canonical Subjects Registry
|   |   |-- schemas/                # Pydantic v2 strict request/response contracts
|   |   |-- services/               # Hybrid search, catalog, and caching services
|   |   +-- main.py                 # Lifespan initialization and middleware
|   |-- db/                         # PostgreSQL 18 relational schema (schema.sql)
|   |-- tests/                      # Pytest unit, constraint, and integration suite
|   +-- Dockerfile                  # Production container definition
|-- frontend/                       # Vite React 19 Single Page Application
|   |-- src/
|   |   |-- components/             # Cyber Amber themed UI components
|   |   |-- hooks/                  # useChatSession, useCurriculumCatalog, useKeyVault
|   |   |-- services/               # localVectorStore, notesStore, vault, llmStream, api
|   |   |-- types/                  # TypeScript contracts synchronized with backend
|   |   +-- App.tsx                 # Root application shell
|   |-- scripts/                    # In-browser test runner (test_client_rag.mjs)
|   +-- vite.config.ts              # Bundler configuration
|-- scripts/                        # Production operational tooling
|   |-- run_offline_ci.py           # 5-gate pre-commit offline test runner
|   |-- ingest_syllabus.py          # PostgreSQL bulk curriculum data loader
|   |-- rebuild_index.py            # Resumable hybrid dense+sparse vector builder
|   +-- verify_cloud_retrieval.py   # Live latency and hybrid search verifier
|-- sidecars/                       # Autonomous background monitoring tools
|-- .github/workflows/              # Continuous keep-alive cron and deployment actions
|-- render.yaml                     # Render infrastructure-as-code blueprint
|-- .gitignore                      # Strict Git shielding configuration
+-- README.md                       # Public documentation & architecture specifications
```

---

<a id="local-development-setup"></a>
## $\color{#FACC15}{\text{Local Development Setup}}$

### $\color{#38BDF8}{\text{Prerequisites}}$
* $\color{#38BDF8}{\blacktriangleright}$ Python 3.11+
* $\color{#38BDF8}{\blacktriangleright}$ Node.js 20+ and npm 10+
* $\color{#38BDF8}{\blacktriangleright}$ PostgreSQL 18 (or access to Supabase Cloud)
* $\color{#38BDF8}{\blacktriangleright}$ Qdrant cluster (local Docker or Qdrant Cloud Free Tier)

### $\color{#38BDF8}{\text{1. Backend Search Gateway Setup}}$
```bash
# Navigate to backend and create virtual environment
cd backend
python -m venv .venv
source .venv/bin/activate  # On Windows: .venv\Scripts\activate

# Install locked dependencies
pip install -r requirements.txt

# Configure environment variables
cp ../.env.example ../.env
# Populate SUPABASE_DB_URL, QDRANT_URL, and QDRANT_API_KEY

# Start FastAPI development server
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### $\color{#38BDF8}{\text{2. Frontend SPA Setup}}$
```bash
# Navigate to frontend and install dependencies
cd frontend
npm install

# Start Vite local development server
npm run dev
# The SPA will be accessible at http://127.0.0.1:5173
```

### $\color{#38BDF8}{\text{3. Running Test Suites}}$
```bash
# Run the complete hermetic 5-gate pipeline
python scripts/run_offline_ci.py

# Run individual backend tests
pytest backend/tests -v

# Run individual frontend type checks
cd frontend && npm run build
```

---

<a id="author-and-contact"></a>
## $\color{#FACC15}{\text{Author and Contact}}$

**Indraneel Samanta**  
* $\color{#38BDF8}{\blacktriangleright}$ **Engineering Portfolio:** [https://indraneelsamanta.vercel.app](https://indraneelsamanta.vercel.app)  
* $\color{#38BDF8}{\blacktriangleright}$ **GitHub:** [@NotCatfish](https://github.com/NotCatfish)  
* $\color{#38BDF8}{\blacktriangleright}$ **LinkedIn:** [Indraneel Samanta](https://www.linkedin.com/in/indraneel-samanta)  

For enterprise inquiries, academic partnerships, or architecture walkthroughs, reach out directly via the portfolio contact portal.
