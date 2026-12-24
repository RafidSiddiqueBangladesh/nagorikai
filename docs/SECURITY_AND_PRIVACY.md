# Security, Responsible AI & Privacy — Nagorik AI / CivicSphere AI

## 1. Secret Management
- `GEMINI_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are strictly server-side environment variables (never bundled into client Vite assets or prompted inside UI forms).
- `.env.example` contains placeholders only; zero real tokens are committed in Git.

## 2. Responsible AI & Hallucination Mitigation
- AI endpoints use strict JSON `responseSchema` and explicit prompts (`prompts/01–05*.md`) instructing models to cite verified `.gov.bd` portals and Bangladesh helplines (`999`, `333`, `105`, `106`, `109`, `16430`).
- Upstream AI failures surface honest error messages (`429`, `403`, `404`, `503`) — never fabricated placeholder answers.
- `nagorik-factcheck-mcp` validates URLs against an official `.gov.bd` allowlist and flags unverified claims for human review.

## 3. MCP Least-Privilege & Consent Gates
- Public MCP tools read only approved civic datasets.
- `track_complaint_status` (`nagorik-transparency-mcp`) and `get_accessibility_preferences` (`nagorik-accessibility-mcp`) enforce an authentication token gate.
- `submit_community_proposal` requires explicit `consentConfirmed: true` and validates payload length before staging.
- `mcp/http-server.ts` supports optional `Authorization: Bearer <MCP_AUTH_TOKEN>` protection.

## 4. Citizen Privacy & Sensitive Reports
- Anonymous/confidential reporting flows avoid exposing reporter identities in public aggregate views.
- Supabase Row Level Security (RLS) isolates private citizen profiles from public records where Supabase is enabled.
- Development tunneling sessions use synthetic/test data only and are shut down after testing.
