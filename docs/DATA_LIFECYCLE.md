# Data Lifecycle & Engineering — Nagorik AI / CivicSphere AI

## 1. Data Sources
- **Internal application data**: Service guides, district dashboards, user preferences, saved checklists, and citizen reports (`src/data/civicDataset.ts`, `src/data/bangladeshGeoData.ts`, Supabase tables where configured).
- **Official Bangladesh civic sources (referenced & cited)**: Bangladesh National Portal (`bangladesh.gov.bd`), Election Commission NID Wing (`services.nidw.gov.bd`), Birth Registration (`bdris.gov.bd`), e-Passport (`epassport.gov.bd`), NLASO (`nlaso.gov.bd`), LGD (`lgd.gov.bd`), DMTCL (`dmtcl.gov.bd`), and e-GP disclosure format (`eprocure.gov.bd`).
- **User-submitted content**: Uploaded documents/notices for the AI Document Reader, community proposals, and map problem reports.
- **Labeling rule**: Illustrative/demo records are labeled explicitly in metadata (`sourceNote`) separate from verified official guidance.

## 2. Acquisition & Automation
- **Automated workflows**: `n8n/notice-ingestion.json` schedules periodic notice checks (12h) and accepts webhook triggers, chunks documents contextually, embeds with `gemini-embedding-2`, and upserts into Supabase `pgvector`.
- **MCP servers for data access**: Our 5 MCP servers (`mcp/`) expose controlled read/validation tools over approved civic sources: `nagorik-civic-services-mcp`, `nagorik-transparency-mcp`, `nagorik-accessibility-mcp`, `nagorik-factcheck-mcp`, and `nagorik-legal-aid-mcp`. Public tools read only approved sources; user-specific tools require authentication.
- **Bulk / user uploads**: Citizens upload images/notices in the AI Document Reader (`POST /api/civic/ai/document-reader`).

## 3. Parsing, Formats & Storage
- **Formats handled**: JSON, Markdown, plain text, images, and audio (via live STT endpoint).
- **Storage targets**:
  - **PostgreSQL + `pgvector`** (Supabase optional cloud config in `supabase/migrations/001_pgvector.sql`) with HNSW vector index on `civic_documents`.
  - **Local JSON persistence** (`.data/`) fallback for dev/preview mode when Supabase is not configured.
  - **Browser `localStorage`** for client accessibility preferences and offline caching.

## 4. Visualization
- **Recharts** (`src/components/civic/TransparencySection.tsx`) renders district transparency comparisons.
- **Google Maps** (`@vis.gl/react-google-maps` in `src/components/civic/BangladeshMapSection.tsx`) renders the 64-district interactive civic & emergency map.

## 5. Scheduling, Triggers & Real-Time
- **Event triggers**: New complaints, proposals, or document uploads trigger validation and persistence handlers (and optional Supabase database webhooks).
- **Scheduled jobs**: Recurring public-notice ingestion runs via `n8n/notice-ingestion.json`.
- **Streaming / Real-time**: Supabase Realtime pushes complaint-status and `map_problem_reports` updates without page reloads when Supabase is configured (`subscribeToMapReports` in `src/lib/supabaseClient.ts`). All other data refreshes on request.

## 6. Embeddings & Model Serving
Text chunks from verified civic sources are embedded with Google's Gemini embedding model (`gemini-embedding-2`) and stored in Supabase Postgres with `pgvector`, together with source URL, date, and verification status (`supabase/migrations/001_pgvector.sql`, `scripts/ingest.ts`). At query time the top matching chunks are retrieved and passed to the LLM to generate a grounded answer with citations.

## 7. Local Tunneling (Dev-Only)
- Used strictly during development/demo sessions (e.g., ngrok, Cloudflare Tunnel, localtunnel, Codespaces forwarding) to test webhooks, mobile views, or Streamable HTTP MCP servers with Cursor / Claude Desktop.
- **Security posture**: HTTPS only, basic auth or team allowlist (`MCP_AUTH_TOKEN`), test data only, zero `.env` or service-role key exposure, shut down immediately after testing.
