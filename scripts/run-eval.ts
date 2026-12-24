/**
 * scripts/run-eval.ts
 * Deterministic offline evaluation runner validating Nagorik AI datasets, Braille/BdSL
 * utilities, MCP server tool counts & auth gates, Contextual RAG chunking headers, and
 * official-domain verification rules.
 *
 * Usage: npm run eval   (or: npx tsx scripts/run-eval.ts)
 * Note: This checks deterministic platform invariants honestly; it does NOT emit fake LLM scores.
 */

import fs from 'node:fs';
import path from 'node:path';
import * as accessibilityMcp from '../mcp/nagorik-accessibility-mcp.ts';
import * as civicServicesMcp from '../mcp/nagorik-civic-services-mcp.ts';
import * as factcheckMcp from '../mcp/nagorik-factcheck-mcp.ts';
import * as transparencyMcp from '../mcp/nagorik-transparency-mcp.ts';
import { GOVERNMENT_SERVICES } from '../src/data/civicDataset.ts';
import { brailleToText, textToBraille } from '../src/utils/brailleConverter.ts';
import { semanticChunkDocument } from './ingest.ts';

interface EvalResult {
  id: string;
  passed: boolean;
  detail: string;
}

function run(): void {
  const scenarioPath = path.resolve('eval/civic-eval-scenarios.json');
  const spec = JSON.parse(fs.readFileSync(scenarioPath, 'utf-8')) as {
    suite: string;
    version: string;
    scenarios: Array<Record<string, unknown>>;
  };

  const results: EvalResult[] = [];

  for (const sc of spec.scenarios) {
    const id = String(sc.id);
    try {
      if (id.startsWith('svc-')) {
        const svc = GOVERNMENT_SERVICES.find((s) => s.id === sc.serviceId);
        const ok = Boolean(
          svc &&
            svc.officialPortalUrl?.includes(String(sc.expectedUrlSubstring)) &&
            svc.helpline?.includes(String(sc.expectedHelpline)) &&
            svc.documentsEn.length > 0 &&
            svc.documentsBn.length > 0 &&
            svc.rejectionGuidanceEn.length > 0,
        );
        results.push({ id, passed: ok, detail: svc ? `${svc.titleEn} (${svc.helpline})` : 'Missing service' });
      } else if (id === 'accessibility-braille-en') {
        const input = String(sc.input);
        const encoded = textToBraille(input);
        const decoded = brailleToText(encoded, 'en').toLowerCase();
        const ok = encoded.length > 0 && decoded.includes(input.toLowerCase());
        results.push({ id, passed: ok, detail: `"${input}" -> "${encoded}" -> "${decoded}"` });
      } else if (id === 'accessibility-bdsl-lookup') {
        const res = accessibilityMcp.handleToolCall('get_sign_language_resources', { text: String(sc.input) });
        const parsed = JSON.parse(res.content[0].text) as { signSequence: unknown[]; lexiconCounts: { vocabulary: number } };
        const ok = !res.isError && parsed.signSequence.length > 0 && parsed.lexiconCounts.vocabulary > 0;
        results.push({ id, passed: ok, detail: `${parsed.signSequence.length} sign step(s), ${parsed.lexiconCounts.vocabulary} vocab entries` });
      } else if (id === 'transparency-trail') {
        const res = transparencyMcp.handleToolCall('get_project_progress', { projectId: sc.projectId });
        const parsed = JSON.parse(res.content[0].text) as { project: { titleEn: string } | null; followTheMoneyTrail: { stages?: unknown[] } | null };
        const ok = !res.isError && Boolean(parsed.project && parsed.followTheMoneyTrail);
        results.push({ id, passed: ok, detail: parsed.project?.titleEn || 'Missing project/trail' });
      } else if (id === 'factcheck-official-domain' || id === 'factcheck-unofficial-domain') {
        const res = factcheckMcp.handleToolCall('get_verification_status', { url: sc.url });
        const parsed = JSON.parse(res.content[0].text) as { verificationStatus: string };
        const isOfficial = parsed.verificationStatus.startsWith('Allowlisted');
        const ok = isOfficial === Boolean(sc.expectedOfficial);
        results.push({ id, passed: ok, detail: `${String(sc.url)} -> ${parsed.verificationStatus}` });
      } else if (id === 'rag-contextual-prefix') {
        const chunks = semanticChunkDocument({
          id: 'eval-doc',
          title: 'NID Registration Guide',
          authority: 'Election Commission Bangladesh',
          district: 'Nationwide',
          sourceUrl: 'https://services.nidw.gov.bd',
          publishedDate: '2026-11-01',
          verificationStatus: 'Verified Official Source',
          markdownBody: '# Required Documents\n\nBring your 17-digit online birth registration certificate.\n\nVisit the Upazila Election Office for biometrics.',
        });
        const prefix = String(sc.expectedPrefix);
        const ok = chunks.length > 0 && chunks.every((c) => c.contextualContent.startsWith(prefix));
        results.push({ id, passed: ok, detail: `${chunks.length} contextual chunk(s) verified` });
      } else if (id === 'mcp-tool-count') {
        const expected = Number(sc.expectedToolsPerServer);
        const servers = [civicServicesMcp, transparencyMcp, accessibilityMcp, factcheckMcp];
        const counts = servers.map((s) => `${s.SERVER_NAME}:${s.TOOLS.length}`);
        const ok = servers.every((s) => s.TOOLS.length === expected);
        results.push({ id, passed: ok, detail: counts.join(', ') });
      } else if (id === 'auth-gate-complaints') {
        const res = transparencyMcp.handleToolCall('track_complaint_status', { complaintId: 'CMP-1', authToken: '' });
        const ok = Boolean(res.isError) === Boolean(sc.expectedError);
        results.push({ id, passed: ok, detail: res.isError ? 'Blocked unauthenticated request' : 'Unexpectedly allowed' });
      } else {
        results.push({ id, passed: false, detail: 'Unhandled scenario id' });
      }
    } catch (err) {
      results.push({ id, passed: false, detail: err instanceof Error ? err.message : String(err) });
    }
  }

  const passed = results.filter((r) => r.passed).length;
  console.log(`\n=== ${spec.suite} v${spec.version} ===`);
  for (const r of results) {
    console.log(`${r.passed ? '[PASS]' : '[FAIL]'} ${r.id} — ${r.detail}`);
  }
  console.log(`\nResult: ${passed}/${results.length} scenarios passed.\n`);

  if (passed !== results.length) {
    process.exitCode = 1;
  }
}

run();
