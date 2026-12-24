# Architecture & Verification Matrix — Nagorik AI / CivicSphere AI

## System Overview
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, GSAP, Three.js (`SignAvatar3D`), Recharts (`TransparencySection`), `@mediapipe/tasks-vision`, `@vis.gl/react-google-maps`.
- **Backend (`server.ts`)**: Express server on port `3000` hosting static Vite output in production, Vite middleware in dev, local JSON persistence fallback, and server-side `@google/genai` API routes.
- **Database & Vector Layer (Optional Cloud Config)**: Supabase PostgreSQL + `pgvector` (`supabase/migrations/001_pgvector.sql`) with HNSW cosine index (`match_civic_documents`), `civic_profiles`, `map_problem_reports`, and Supabase Realtime subscription helper (`src/lib/supabaseClient.ts`).
- **MCP Layer (`mcp/`)**: 5 independent MCP servers (4 TypeScript + 1 Python 3 stdlib), 25 total tools, supporting both `stdio` and `Streamable HTTP`.
- **Automation (`n8n/`)**: Notice ingestion workflow (`n8n/notice-ingestion.json`).
- **Prompts & Eval**: Versioned system prompts (`prompts/01–05*.md`) and deterministic scenario suite (`eval/civic-eval-scenarios.json`, `scripts/run-eval.ts`).

## Retrieval & Contextual RAG
- `scripts/ingest.ts` splits civic documents along headings and paragraphs (`semanticChunkDocument`).
- Each chunk receives a Contextual RAG header before embedding: `This chunk is from [document title, section]...`.
- Embeddings use Google's `gemini-embedding-2` (768-dim) stored in Supabase `pgvector` with source URL, type, and verification status.

## Token Optimization Strategies
| Strategy | Status | Where |
| --- | --- | --- |
| Structured JSON outputs (`responseSchema`) | **Live** | `server.ts` AI endpoints |
| Sliding-window conversation trimming | **Live** | `server.ts` Sphere AI (`history.slice(-4)`) |
| Low-thinking latency budget (`ThinkingLevel.LOW`) | **Live** | `server.ts` interactive endpoints |
| Selective RAG chunk retrieval (`top-k`) | **Script / Schema ready** | `scripts/ingest.ts`, `supabase/migrations/001_pgvector.sql` |
| Gemini Context Caching / semantic cache | **Planned (roadmap)** | Not yet enabled in `server.ts` |
| Cheap-model routing across tasks | **Planned (roadmap)** | Single server model config today |

## Honest Status Matrix (Live vs Script/Config vs Planned)
- **Live in running web app**: React UI, Recharts transparency chart, Google Maps (`@vis.gl/react-google-maps`), MediaPipe SignTalk + Three.js 3D avatar, Braille converter, Express `server.ts` Gemini API endpoints (require valid `GEMINI_API_KEY` quota).
- **Runnable in repo (dev/CLI)**: All 5 MCP servers (`stdio` + Streamable HTTP), `scripts/ingest.ts` (dry-run or live Supabase), `scripts/run-eval.ts` (`npm run eval`).
- **Schema / Config / Workflow artifacts**: `supabase/migrations/001_pgvector.sql`, `n8n/notice-ingestion.json`, `mcp/mcp-config.example.json`, `local-llm/README.md`, `prompts/`, `.cursor/rules/nagorik-ai.mdc`, `AGENTS.md`.
- **Not used in this repo** (do not claim as active): Leaflet/OpenStreetMap, D3.js/Chart.js, Graph RAG / Knowledge Graph DB, Data Warehouse / Lakehouse, Netlify deployment config (app runs on Cloud Run / Node Express).
