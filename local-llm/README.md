# Local LLM Evaluation & Offline Fallback Guide (Ollama, LM Studio, llama.cpp)

This folder documents how local open-weight models were evaluated alongside cloud Gemini models for Bangla/English civic drafting, offline Union Digital Center testing, and privacy-sensitive document summarization in **Nagorik AI / CivicSphere AI**.

> Note: Production deployments in AI Studio run server-side Gemini models via `server.ts` (`GEMINI_API_KEY`). Local runtimes below are used for local developer benchmarking, offline kiosk evaluation, and prompt testing.

## Local Runtimes Tested

- **Ollama** (`http://localhost:11434`)
- **LM Studio** (OpenAI-compatible local server at `http://localhost:1234/v1`)
- **llama.cpp** (`llama-server` GGUF quantized inference)

## Exact Ollama Commands Used

```bash
# 1. Pull & run Llama 3 for structured English/Bangla civic service checklists
ollama pull llama3
ollama run llama3 "List the verified documents required for a General Diary (GD) in Bangladesh in clear bullet points."

# 2. Pull & run Qwen 2.5 for bilingual Bangla + English notice simplification
ollama pull qwen2.5
ollama run qwen2.5 "এই সরকারি নোটিশটি সহজ বাংলায় ৩টি ধাপে ব্যাখ্যা করুন: জাতীয় পরিচয়পত্র সংশোধনের জন্য মূল এসএসসি সনদ ও ১৭ ডিজিটের জন্ম নিবন্ধন সাথে আনতে হবে।"

# 3. Pull & run Gemma 2 for compact JSON schema extraction
ollama pull gemma2
ollama run gemma2 "Extract issuing authority, helpline, and fee note as JSON from: Election Commission NID Helpline 105, Category-2 correction fee 345 BDT."

# 4. Pull & run DeepSeek-R1 for legal procedure reasoning & edge-case checks
ollama pull deepseek-r1
ollama run deepseek-r1 "Compare online GD submission (gd.police.gov.bd) vs in-person Thana GD steps when a citizen loses their passport in Dhaka."
```

## LM Studio & llama.cpp Quick Commands

```bash
# llama.cpp local server example (4-bit quantized GGUF)
./llama-server -m ./models/qwen2.5-7b-instruct-q4_k_m.gguf --port 8080 -ngl 35

# Verify OpenAI-compatible local endpoint
curl http://localhost:11434/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "qwen2.5",
    "messages": [{"role": "user", "content": "What is the national emergency helpline in Bangladesh?"}]
  }'
```

## Adding Your Local Verification Screenshot

Save a screenshot of `ollama list` / `ollama run qwen2.5` running on your machine as `local-llm/ollama-verification.png` before pushing if your evaluator requests visual proof.
