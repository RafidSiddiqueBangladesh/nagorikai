# Product Requirements Document (PRD) — Nagorik AI / CivicSphere AI

## 1. Problem Statement
Bangladeshi citizens—especially first-time digital users, rural residents, senior citizens, women seeking confidential help, and deaf/blind citizens—struggle with dense government circulars, fragmented portals, unclear fee schedules, and low transparency around local public works.

## 2. Target Users
- Citizens searching for NID, birth registration, passport, social allowance, health, or legal-aid steps.
- Persons with disabilities requiring Unicode Braille, Bangla speech tools, and Bangladeshi Sign Language (BdSL).
- Community members tracking municipal infrastructure budgets and submitting local problem reports.
- Civic volunteers, legal-aid professionals, and authorized municipal administrators.

## 3. Core Features
1. **Sphere AI Civic Guide**: Bilingual Bangla/English structured Q&A with official portal links and helplines (`999`, `333`, `105`, `106`, `109`, `16430`).
2. **AI Document Reader**: Uploads/pastes notices or forms and outputs plain-Bangla explanations, official fee/deadline extraction, and interactive checklists.
3. **SignTalk (BdSL) & Accessibility Center**: Real-time MediaPipe hand + face/mouth detection, 3D signing avatar (`Three.js`), Bangla/English Braille converter, TTS/STT, and customizable reading profiles.
4. **Bangladesh Map & Problem Reporting**: Interactive Google Maps view across 64 districts with nearby emergency services and citizen issue pinning.
5. **Transparency & Follow the Money**: 5-stage procurement audit trail and Recharts district transparency comparisons.
6. **Legal Aid, Citizen Voice, Human Help Network, Events & Participatory Budgeting**.

## 4. Non-Functional Requirements
- **Zero fabricated answers**: Upstream AI failures return honest error states; demo/illustrative civic records carry explicit source notes.
- **Privacy & Security**: Server-only secrets, least-privilege MCP tool auth gates, explicit consent for proposals/reports, and optional Supabase RLS.
- **Responsive & Bilingual**: Works across desktop and mobile with Bangla-first accessibility support.

## 5. Review Gates
- `npm run lint` (TypeScript check)
- `npm run build` (Vite production bundle)
- `npm run eval` (deterministic civic dataset, Braille/BdSL, RAG, and MCP checks)
