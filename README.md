# Nagorik AI · CivicSphere AI

**Your Rights. Your Services. Your Voice.**
Bilingual (Bangla & English) AI civic service, transparency, and accessibility platform for Bangladesh (`64` districts).

## Evaluator Evidence Index (GitHub Verification Map)
| Evaluation Area | Exact Files in This Repo |
| --- | --- |
| **MCP Servers (5 servers × 5 tools = 25 tools, stdio + Streamable HTTP)** | `mcp/nagorik-civic-services-mcp.ts`, `mcp/nagorik-transparency-mcp.ts`, `mcp/nagorik-accessibility-mcp.ts`, `mcp/nagorik-factcheck-mcp.ts`, `mcp/nagorik_legal_aid_mcp.py`, `mcp/http-server.ts`, `mcp/mcp-config.example.json`, `mcp/README.md` |
| **Vector DB (`pgvector`), Schema & Realtime** | `supabase/migrations/001_pgvector.sql`, `src/lib/supabaseClient.ts` (`subscribeToMapReports`) |
| **Semantic Chunking + Contextual RAG + Gemini Embeddings** | `scripts/ingest.ts` (`semanticChunkDocument`, `gemini-embedding-2`, 768-dim) |
| **Workflow Automation (`n8n`)** | `n8n/notice-ingestion.json` |
| **Prompt Library (5 versioned prompts)** | `prompts/01-sphere-ai-civic-guide.md` … `prompts/05-bdsl-signtalk-gloss-translator.md` |
| **Evaluation & Quality Checks (runnable)** | `eval/civic-eval-scenarios.json`, `scripts/run-eval.ts` (`npm run eval`), `docs/EVALUATION.md` |
| **Local LLMs (Ollama, LM Studio, `llama.cpp`)** | `local-llm/README.md` |
| **AI-DLC / Specs & Rules** | `AGENTS.md`, `.cursor/rules/nagorik-ai.mdc`, `docs/PRD.md` |
| **Architecture, Data Lifecycle & Security Docs** | `docs/ARCHITECTURE.md`, `docs/DATA_LIFECYCLE.md`, `docs/SECURITY_AND_PRIVACY.md` |
| **Data Visualization (`Recharts`)** | `src/components/civic/TransparencySection.tsx` |
| **Interactive Mapping (`Google Maps`)** | `src/components/civic/BangladeshMapSection.tsx` (`@vis.gl/react-google-maps`) |
| **Accessibility (`SignTalk BdSL`, MediaPipe, Three.js, Braille)** | `src/components/SignTalkStudio.tsx`, `src/components/LiveDetectorPanel.tsx`, `src/components/SignAvatar3D.tsx`, `src/components/civic/AccessibilityCenter.tsx`, `src/utils/brailleConverter.ts` |

## Core Platform Capabilities
- **Sphere AI (`POST /api/civic/ai/assistant`)**: Bilingual structured civic guidance grounded in verified Bangladesh government portals and helplines (`999`, `333`, `105`, `106`, `109`, `16430`).
- **AI Document Reader (`POST /api/civic/ai/document-reader`)**: Multimodal circular/notice/form reader producing plain Bangla explanations, official fees/deadlines, and interactive checklists.
- **SignTalk (BdSL)**: Google MediaPipe 21-point hand + face/mouth landmark detection, 3D human signing avatar, and Bangla/English speech & Braille accessibility tools.
- **Bangladesh Map & Problem Reporting**: Google Maps + Places API nearby emergency facilities and citizen issue reporting across 64 districts.
- **Follow the Money & Transparency Rankings**: 5-stage public procurement audit trail and Recharts district transparency comparison visualizations.

## Data, AI & Automation Highlights
- **Scheduling / Triggers**: Event-driven triggers (citizen uploads, chat queries, complaint submissions) and scheduled n8n notice checks (`n8n/notice-ingestion.json`).
- **Streaming / Real-time**: Supabase Realtime pushes complaint-status and `map_problem_reports` updates without page reloads when configured (`src/lib/supabaseClient.ts`). All other data refreshes on request.
- **Embeddings / Model Serving**: Verified civic source chunks are embedded with Google's `gemini-embedding-2` and stored in Supabase Postgres with `pgvector` (`supabase/migrations/001_pgvector.sql`, `scripts/ingest.ts`).
- **MCP Access Control**: All 5 Nagorik MCP servers expose 5 tools each; public tools read only approved sources while user-specific tools require authentication (`mcp/README.md`).

## Quick Start & Verification

```bash
npm install
npm run dev

# Verify deterministic evaluation suite (datasets, Braille, BdSL, RAG, MCP tool counts, auth gates)
npm run eval

# Dry-run Contextual RAG chunker
npm run ingest:dry

# Start Streamable HTTP MCP gateway (4 TypeScript servers on :3001)
npm run mcp:http

# Run Python Legal Aid MCP server (stdio or HTTP :3002)
python3 mcp/nagorik_legal_aid_mcp.py --http --port 3002

# Typecheck & production build
npm run lint
npm run build
NODE_ENV=production node server.ts
```
