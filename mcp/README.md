# Nagorik AI — MCP Server Inventory

All **5 Nagorik AI MCP servers** are implemented in this repository with **5 tools each (25 total tools)** and support both **stdio** and **Streamable HTTP** JSON-RPC 2.0 transports.

| Server | File | Language | Tools | Public / Auth-Gated |
| --- | --- | --- | ---: | --- |
| `nagorik-civic-services-mcp` | `mcp/nagorik-civic-services-mcp.ts` | TypeScript | 5 | Public approved civic datasets |
| `nagorik-transparency-mcp` | `mcp/nagorik-transparency-mcp.ts` | TypeScript | 5 | Public + consent/auth gate on proposals & complaint tracking |
| `nagorik-accessibility-mcp` | `mcp/nagorik-accessibility-mcp.ts` | TypeScript | 5 | Public Braille/BdSL + auth gate on user preferences |
| `nagorik-factcheck-mcp` | `mcp/nagorik-factcheck-mcp.ts` | TypeScript | 5 | Public official-domain verification & review flagging |
| `nagorik-legal-aid-mcp` | `mcp/nagorik_legal_aid_mcp.py` | Python 3 (stdlib) | 5 | Public legal-aid guides & helplines |

## Tool List

- **nagorik-civic-services-mcp**: `search_civic_services`, `get_service_requirements`, `get_application_steps`, `find_service_offices`, `generate_service_checklist`
- **nagorik-transparency-mcp**: `search_public_projects`, `get_project_progress`, `search_public_notices`, `submit_community_proposal`, `track_complaint_status`
- **nagorik-accessibility-mcp**: `convert_text_to_braille`, `convert_speech_to_text`, `convert_text_to_speech`, `get_sign_language_resources`, `get_accessibility_preferences`
- **nagorik-factcheck-mcp**: `check_claim_against_sources`, `get_source_citations`, `flag_unverified_claim`, `get_verification_status`, `summarize_public_notice`
- **nagorik-legal-aid-mcp**: `search_legal_aid_info`, `get_legal_rights_summary`, `find_legal_aid_offices`, `get_emergency_contacts`, `explain_legal_term`

## Run & Verify

```bash
# Streamable HTTP gateway for all 4 TypeScript MCP servers (default :3001)
npm run mcp:http

# Optional Bearer token protection
MCP_AUTH_TOKEN=dev-secret npm run mcp:http

# List manifest
curl http://127.0.0.1:3001/mcp

# Python Legal Aid MCP server (stdio or HTTP :3002)
python3 mcp/nagorik_legal_aid_mcp.py
python3 mcp/nagorik_legal_aid_mcp.py --http --port 3002

# Quick stdio smoke test
printf '{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n' | npx tsx mcp/nagorik-civic-services-mcp.ts
printf '{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n' | python3 mcp/nagorik_legal_aid_mcp.py
```

## Notes on External / Third-Party MCP Servers
- `mcp/mcp-config.example.json` includes reference client entries for GitHub, Supabase, and Filesystem MCP servers used in developer IDE workflows (Cursor / Claude Desktop). Replace placeholder tokens locally; never commit real tokens.
- User-specific tools (`track_complaint_status`, `get_accessibility_preferences`) require an auth token and never expose private citizen data offline.
- `convert_speech_to_text` and `convert_text_to_speech` delegate honestly to the running Express endpoints (`/api/transcribe-speech`, `/api/tts-bangla`) rather than fabricating transcripts or audio.
