# Evaluation & Quality Measurement — Nagorik AI / CivicSphere AI

## 1. Runnable Deterministic Suite (`npm run eval`)
`eval/civic-eval-scenarios.json` and `scripts/run-eval.ts` verify 10 repeatable civic platform invariants offline (zero fabricated LLM benchmark scores):

1. NID new registration official portal (`services.nidw.gov.bd`) & helpline (`105`).
2. NID correction bilingual documents & rejection guidance.
3. English Grade-1 Unicode Braille encode/decode round-trip.
4. BdSL SignTalk sequence lookup & lexicon coverage.
5. Transparency Follow-the-Money audit trail integrity (`tp-1`).
6. Fact-check official `.gov.bd` domain allowlist classification.
7. Fact-check rejection/flagging of unofficial external URLs.
8. Contextual RAG chunk prefix (`This chunk is from ...`).
9. Exact MCP tool count (`5` tools per TypeScript MCP server).
10. Auth-gate enforcement on `track_complaint_status`.

Run locally:
```bash
npm run eval
```

## 2. Manual & Scenario-Based Testing
- Bilingual Bangla/English civic prompts (`prompts/01–05*.md`) tested manually for clarity, official URL inclusion, and actionable next steps.
- SignTalk camera framing verified with MediaPipe face/mouth/hand landmarks (expanded 4:3 frame and Big Camera toggle).
- Local open-weight model commands documented in `local-llm/README.md` (`ollama`, LM Studio, `llama.cpp`).

## 3. Planned Production Evaluation Roadmap
- Expert Bangla/legal-aid human review rubric.
- Automated retrieval recall/precision benchmark against live Supabase `pgvector`.
- CI regression checks on prompt and model upgrades.
