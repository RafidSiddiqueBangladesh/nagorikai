# AGENTS.md — Nagorik AI / CivicSphere AI Engineering Guide

## Project Identity
**Nagorik AI (CivicSphere AI)** is a bilingual (Bangla + English) civic public-service, transparency, and accessibility platform for Bangladesh.

## Architecture & Conventions
- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 + GSAP + Three.js (`SignAvatar3D`) + Recharts (`TransparencySection`).
- **Backend**: Express + TypeScript (`server.ts`) running on port `3000`.
- **AI Endpoints**: All `@google/genai` SDK calls live strictly on the server (`server.ts`) using `process.env.GEMINI_API_KEY`, `ThinkingLevel.LOW` for low-latency interactive responses, and strict JSON `responseSchema`. Never fabricate or silently fall back to dummy/placeholder answers on upstream AI errors.
- **Data & Contextual RAG**:
  - `supabase/migrations/001_pgvector.sql` defines `civic_documents` (`VECTOR(768)` + HNSW index + `match_civic_documents`), `civic_profiles`, and `map_problem_reports` (with Supabase Realtime).
  - `scripts/ingest.ts` implements semantic heading/paragraph chunking + Contextual RAG prefixes + `gemini-embedding-2` ingestion.
  - `n8n/notice-ingestion.json` defines scheduled & webhook civic notice ingestion.
- **MCP Servers**:
  - `mcp/nagorik-civic-services-mcp.ts`
  - `mcp/nagorik-transparency-mcp.ts`
  - `mcp/nagorik-accessibility-mcp.ts`
  Public tools read only approved civic datasets; user-specific tools require authentication.
- **Prompts & Local LLMs**:
  - Canonical system prompts are versioned under `prompts/`.
  - Offline/local open-weight testing commands (`ollama`, `llama3`, `qwen2.5`, `gemma2`, `deepseek-r1`) are documented in `local-llm/README.md`.
