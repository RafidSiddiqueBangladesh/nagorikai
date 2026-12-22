# Nagorik AI · CivicSphere AI

**Your Rights. Your Services. Your Voice.**
Bilingual (Bangla & English) AI civic service, transparency, and accessibility platform for Bangladesh (`64` districts).

## Core Platform Capabilities
- **Sphere AI (`POST /api/civic/ai/assistant`)**: Bilingual structured civic guidance grounded in verified Bangladesh government portals and helplines (`999`, `333`, `105`, `106`, `109`, `16430`).
- **AI Document Reader (`POST /api/civic/ai/document-reader`)**: Multimodal circular/notice/form reader producing plain Bangla explanations, official fees/deadlines, and interactive checklists.
- **SignTalk (BdSL) (`src/components/SignTalkStudio.tsx`, `src/components/LiveDetectorPanel.tsx`, `src/components/SignAvatar3D.tsx`)**: Google MediaPipe 21-point hand + face/mouth landmark detection, 3D human signing avatar, and Bangla/English speech & Braille accessibility tools (`src/components/civic/AccessibilityCenter.tsx`).
- **Bangladesh Map & Problem Reporting (`src/components/civic/BangladeshMapSection.tsx`)**: Google Maps + Places API nearby emergency facilities and citizen issue reporting.
- **Follow the Money & Transparency Rankings (`src/components/civic/TransparencySection.tsx`)**: 5-stage public procurement audit trail and Recharts district transparency comparison visualizations.
- **Participatory Budgeting, Citizen Voice, Human Help Network, Legal Help, Women & Elderly Care**.

## Data, AI & Automation Architecture
- **Scheduling / Triggers**: Event-driven triggers (citizen uploads, chat queries, complaint submissions) and scheduled n8n notice checks (`n8n/notice-ingestion.json`).
- **Streaming / Real-time**: Supabase Realtime pushes complaint-status changes and new community proposals to the citizen and admin dashboards without page reloads, where enabled. All other data is refreshed on request.
- **Embeddings / Model Serving**: Text chunks from verified civic sources are embedded with Google's Gemini embedding model (`gemini-embedding-2`) and stored in Supabase Postgres with `pgvector`, together with source URL, date, and verification status (`supabase/migrations/001_pgvector.sql`, `scripts/ingest.ts`). At query time the top matching chunks are retrieved and passed to the LLM to generate a grounded answer with citations.
- **Contextual RAG & Semantic Chunking**: `scripts/ingest.ts` splits civic documents along headings and paragraphs and prepends contextual source headers (`This chunk is from [document title, section]...`) prior to embedding.
- **MCP Servers for Data Access**:
  Our MCP servers give AI clients controlled access to civic data:
  - `nagorik-civic-services-mcp` (`mcp/nagorik-civic-services-mcp.ts`): service search, requirements, steps, offices, checklists
  - `nagorik-transparency-mcp` (`mcp/nagorik-transparency-mcp.ts`): public projects, notices, complaint status
  - `nagorik-accessibility-mcp` (`mcp/nagorik-accessibility-mcp.ts`): Braille, speech, sign-language resources
  Public tools read only approved sources; user-specific tools require authentication.
- **Prompt Library**: Versioned prompts live in `prompts/`.
- **Local LLM Benchmarking**: Offline evaluation instructions for Ollama (`llama3`, `qwen2.5`, `gemma2`, `deepseek-r1`), LM Studio, and `llama.cpp` are in `local-llm/README.md`.

## Quick Start

```bash
npm install
npm run dev
```

### Run Contextual RAG Ingestion
```bash
GEMINI_API_KEY=... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npx tsx scripts/ingest.ts
```

### Build & Typecheck
```bash
npm run lint
npm run build
NODE_ENV=production node server.ts
```
