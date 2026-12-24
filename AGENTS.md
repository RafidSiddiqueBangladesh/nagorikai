# AGENTS.md — Nagorik AI / CivicSphere AI Engineering Guide

## Project Identity
**Nagorik AI (CivicSphere AI)** is a bilingual (Bangla + English) civic public-service, transparency, and accessibility platform for Bangladesh.

## Architecture & Conventions
- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 + GSAP + Three.js (`SignAvatar3D`) + Recharts (`TransparencySection`) + `@vis.gl/react-google-maps`.
- **Backend**: Express + TypeScript (`server.ts`) running on port `3000`.
- **AI Endpoints**: All `@google/genai` SDK calls live strictly on the server (`server.ts`) using `process.env.GEMINI_API_KEY`, `ThinkingLevel.LOW` for low-latency interactive responses, and strict JSON `responseSchema`. Never fabricate or silently fall back to dummy/placeholder answers on upstream AI errors.
- **Data & Contextual RAG**:
  - `supabase/migrations/001_pgvector.sql` defines `civic_documents` (`VECTOR(768)` + HNSW index + `match_civic_documents`), `civic_profiles`, and `map_problem_reports` (with Supabase Realtime).
  - `scripts/ingest.ts` implements semantic heading/paragraph chunking + Contextual RAG prefixes + `gemini-embedding-2` ingestion.
  - `n8n/notice-ingestion.json` defines scheduled & webhook civic notice ingestion.
- **MCP Servers (5 servers × 5 tools = 25 tools)**:
  - `mcp/nagorik-civic-services-mcp.ts`
  - `mcp/nagorik-transparency-mcp.ts`
  - `mcp/nagorik-accessibility-mcp.ts`
  - `mcp/nagorik-factcheck-mcp.ts`
  - `mcp/nagorik_legal_aid_mcp.py` (Python 3 stdlib)
  - `mcp/http-server.ts` (Streamable HTTP gateway on `:3001`) + `mcp/mcp-config.example.json` + `mcp/README.md`.
- **AI-DLC, Prompts, Eval & Local LLMs**:
  - `.cursor/rules/nagorik-ai.mdc`, `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/DATA_LIFECYCLE.md`, `docs/SECURITY_AND_PRIVACY.md`, `docs/EVALUATION.md`.
  - Versioned prompts under `prompts/`.
  - Runnable deterministic eval suite: `eval/civic-eval-scenarios.json` + `scripts/run-eval.ts` (`npm run eval`).
  - Local open-weight testing commands (`ollama`, `llama3`, `qwen2.5`, `gemma2`, `deepseek-r1`) under `local-llm/README.md`.
