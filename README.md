# AgentFlow

**AgentFlow** is a full-stack multi-agent Retrieval-Augmented Generation (RAG) platform for uploading PDF documents, indexing them into PostgreSQL (`pgvector`), and querying them through a LangGraph-orchestrated agent pipeline powered by Google Gemini.

---

## Key Features

- **Async Document Ingestion Pipeline:** Upload PDFs via FastAPI and process them asynchronously with **Celery + Redis** (`pypdf` text extraction → `RecursiveCharacterTextSplitter` → 384-dim embeddings with `all-MiniLM-L6-v2` → batched `pgvector` inserts). Document status (`processing` → `completed`/`failed`), file size, and chunk count are tracked in PostgreSQL.
- **Multi-Agent RAG Workflow (LangGraph):** A 4-node compiled `StateGraph`:
  1. **Retriever** — cosine-similarity search (`<=>`) against `pgvector`
  2. **Planner** — generates reasoning steps via Gemini
  3. **Writer** — synthesizes the grounded final answer
  4. **Critic** — checks the answer against retrieved context for hallucinations (skipped automatically if answer generation fails)
- **Real-Time Streaming Chat (WebSocket):** `WS /api/ws/chat` streams tokens off the event loop using structured JSON events (`stage`, `chunks`, `stream`, `end`, `error`) with automatic HTTP fallback to `GET /api/query`.
- **Observability & Management UI (Next.js 16):**
  - `/` — Streaming chat interface with collapsible Plan/Critique views, live Agent Execution Panel, Retrieved Context Panel, PDF attachment, and optional `localStorage` chat persistence
  - `/documents` — Drag-and-drop PDF upload, live status polling, and deletion (cascades chunks and removes file on disk)
  - `/dashboard` — Live document, chunk, query, latency, and success-rate metrics from PostgreSQL
  - `/runs` — Expandable history of recorded multi-agent runs with per-stage durations and details
  - `/settings` — Persisted API base URL, theme toggle (dark/light), notifications, auto-save, streaming preference, and live backend/DB/Gemini status
- **Benchmarking & Load Testing:** Dedicated scripts for ingestion throughput, upload API latency, vector search latency (`EXPLAIN ANALYZE`), retrieval consistency (Recall@K, MRR, nDCG@5), end-to-end latency breakdown, and `k6` load testing.

---

## Architecture

```mermaid
flowchart LR
    UI["Next.js 16 Frontend<br/>(:3000)"] -->|REST / WebSocket| API["FastAPI Backend<br/>(:8000)"]
    API -->|Enqueue PDF task| Redis["Redis 7<br/>(:6379)"]
    Redis --> Worker["Celery Worker<br/>(parse, chunk, embed)"]
    Worker --> DB[("PostgreSQL 16 + pgvector<br/>(:5432)")]
    API --> Graph["LangGraph Workflow<br/>Retriever → Planner → Writer → Critic"]
    Graph --> DB
    Graph --> Gemini["Google Gemini<br/>(gemini-2.5-flash)"]
```

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Backend** | Python 3.12+, FastAPI, Uvicorn, Pydantic v2, SQLAlchemy, LangGraph, LangChain Text Splitters |
| **LLM & Embeddings** | Google Gemini (`gemini-2.5-flash`), `sentence-transformers/all-MiniLM-L6-v2` (384-dim) |
| **Async Queue** | Celery, Redis 7 (`redis:7-alpine`) |
| **Database** | PostgreSQL 16 with `pgvector` (`pgvector/pgvector:pg16`) |
| **Frontend** | Next.js 16, React 19, TypeScript, Tailwind CSS 4, Framer Motion, shadcn/ui (Radix), Axios |
| **Testing / Profiling** | Pyrefly, Python benchmark suite, k6 |

---

## Project Structure

```text
AgentFlow/
├── backend/
│   ├── app/
│   │   ├── agents/          # LangGraph state, workflow, and Retriever/Planner/Writer/Critic nodes
│   │   ├── api/             # REST endpoints (/upload, /documents, /query, /stats, /runs)
│   │   ├── db/              # SQLAlchemy engine, startup schema init/migrations, repository helpers
│   │   ├── llm/             # Google Gemini client (generate, stream, connectivity check)
│   │   ├── models/          # SQLAlchemy ORM models
│   │   ├── rag/             # Chunking, embeddings, vector store, cosine retriever, chat memory
│   │   ├── services/        # PDF text extraction (pypdf)
│   │   ├── websocket/       # Real-time streaming chat socket (/api/ws/chat)
│   │   ├── worker/          # Celery app and process_document background task
│   │   └── main.py          # FastAPI entrypoint, CORS, lifespan DB init, /health
│   ├── pyrefly.toml
│   └── requirements.txt
├── frontend/
│   ├── app/                 # App Router pages (/, /documents, /dashboard, /runs, /settings)
│   ├── components/          # Sidebar, connection provider, chat UI, shadcn/ui primitives
│   ├── hooks/               # Custom React hooks
│   ├── lib/                 # Settings storage, theme helper, className utilities
│   ├── services/            # Axios API client and WebSocketClient
│   └── types/               # Shared TypeScript interfaces
├── benchmarks/              # Bench A/B/D/E/F scripts + pyrefly.toml
├── k6/                      # k6 load test script and summary output
├── docker-compose.yml       # PostgreSQL (pgvector) and Redis services
└── .env.example             # Environment variable template
```

---

## Prerequisites

- **Docker Desktop** (for PostgreSQL + `pgvector` and Redis)
- **Python 3.12+**
- **Node.js 20+** and `npm`
- A **Google Gemini API key** from [Google AI Studio](https://aistudio.google.com/app/apikey)

---

## Getting Started

### 1. Start Infrastructure (PostgreSQL & Redis)

From the repository root:

```powershell
docker compose up -d
```

This starts:
- `agentflow_postgres` (`pgvector/pgvector:pg16`) on `localhost:5432`
- `agentflow_redis` (`redis:7-alpine`) on `localhost:6379`

### 2. Configure Backend Environment

Copy `.env.example` to `backend/.env` and set your Gemini API key:

```powershell
Copy-Item .env.example backend\.env
```

Environment variables:

| Variable | Default / Example | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | `your_api_key_here` | Required for planning, writing, critique, and streaming |
| `DATABASE_URL` | `postgresql://postgres:password@localhost:5432/agentflow` | PostgreSQL connection string (required) |
| `REDIS_URL` | `redis://localhost:6379/0` | Celery broker and result backend |
| `CORS_ORIGINS` | `["http://localhost:3000","http://127.0.0.1:3000"]` | Allowed origins (JSON array or comma-separated) |
| `LOG_LEVEL` | `INFO` | Backend logging level |

### 3. Install & Run Backend + Celery Worker

From the repository root:

```powershell
python -m venv venv
.\venv\Scripts\pip.exe install -r backend\requirements.txt
```

Start the **FastAPI** server (automatically creates/migrates DB tables and `pgvector` on startup):

```powershell
cd backend
..\venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000
```

In a second terminal, start the **Celery worker** (use `--pool=solo` on Windows):

```powershell
cd backend
..\venv\Scripts\celery.exe -A app.worker.celery_app worker --loglevel=info --pool=solo
```

> **Note:** On macOS/Linux, omit `--pool=solo` (e.g., `celery -A app.worker.celery_app worker --loglevel=info`).

### 4. Install & Run Frontend

In a third terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## API Reference

### REST Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | Basic service info |
| `GET` | `/health` | Fast DB connectivity and Gemini configuration status. Pass `?check_llm=true` to run a live Gemini ping off the event loop. |
| `POST` | `/api/upload` | Upload a PDF (`multipart/form-data`, field `file`), create a DB record, and enqueue `process_document` in Celery. |
| `GET` | `/api/documents` | List uploaded documents (`id`, `filename`, `size`, `chunks`, `uploaded_at`, `status`). |
| `DELETE` | `/api/documents/{doc_id}` | Delete a document record, cascade-delete its chunks, and remove the file from disk. |
| `GET` | `/api/query?q=...` | Execute the full LangGraph RAG pipeline and return `query`, `plan`, `answer`, `critique`, `chunks`, `stages`, and `duration_ms`. |
| `GET` | `/api/stats` | Return aggregate document, chunk, query, latency, success-rate, and recent-activity stats. |
| `GET` | `/api/runs?limit=25` | Return recent recorded multi-agent runs with stage-level timings (`limit` clamped to `1..100`). |

### WebSocket Endpoint

- **`WS /api/ws/chat`**
  - **Client → Server:** JSON `{"query": "..."}` (raw plain-text strings are also accepted).
  - **Server → Client (JSON events):**
    - `{"type": "stage", "stage": "Retriever" | "Writer", "status": "running" | "completed" | "error", "duration"?: number}`
    - `{"type": "chunks", "chunks": [{"id": string, "content": string, "score": number, "source": string}]}`
    - `{"type": "stream", "content": string}`
    - `{"type": "error", "content": string}`
    - `{"type": "end"}`

---

## Database Schema

Tables are automatically created and migrated on FastAPI startup via `init_db()`:

- **`documents`** — `id`, `filename`, `size`, `chunk_count`, `uploaded_at`, `status` (`processing` | `completed` | `failed`)
- **`document_chunks`** — `id`, `document_id` (FK → `documents.id` `ON DELETE CASCADE`), `source`, `content`, `embedding vector(384)`
- **`chat_memory`** — `id`, `session_id`, `role`, `message`, `created_at`
- **`agent_runs`** — `id`, `query`, `status`, `started_at`, `duration_ms`, `stages JSONB`

---

## Benchmarks & Load Testing

Run Python benchmarks from `backend/` (with PostgreSQL running and PDFs present in `benchmarks/pdfs/`):

| Script | Measures |
|---|---|
| `benchmarks/bench_a_processing.py` | PDF parse, chunk, embed, and store throughput (pages/min, docs/min, chunks/sec) |
| `benchmarks/bench_b_api_latency.py` | HTTP latency for `GET /health`, `GET /api/documents`, and async `POST /api/upload` (requires running API) |
| `benchmarks/bench_d_vector_search.py` | Embedding + `pgvector` cosine search (`<=>`) latency and `EXPLAIN ANALYZE` plan |
| `benchmarks/bench_e_retrieval_quality.py` | Retrieval self-consistency metrics (Recall@1/3/5/10, MRR, nDCG@5) |
| `benchmarks/bench_f_e2e_latency.py` | End-to-end RAG latency decomposition (embed, retrieve, prompt, TTFT, LLM generation) |

Example:

```powershell
cd backend
..\venv\Scripts\python.exe ..\benchmarks\bench_d_vector_search.py
```

For `k6` load testing against a running backend:

```powershell
k6 run k6/load_test.js
# Or override the target URL:
k6 run -e BASE_URL=http://127.0.0.1:8000 k6/load_test.js
```

---

## Checks & Validation

```powershell
# Frontend TypeScript check
cd frontend
npm run typecheck

# Backend Python type check
cd ..\backend
..\venv\Scripts\pyrefly.exe check

# Benchmarks Python type check
cd ..\benchmarks
..\venv\Scripts\pyrefly.exe check
```

---

## Notes

- Sample PDFs live under `uploads/` and `benchmarks/pdfs/`. Newly uploaded files are saved under `backend/uploads/`.
- On Windows, PyTorch/HuggingFace may emit a harmless cache warning when loading `all-MiniLM-L6-v2` the first time.
- Interactive API docs are available at [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs) while the backend is running.
