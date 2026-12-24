/**
 * nagorik-factcheck-mcp.ts
 * Model Context Protocol (MCP) JSON-RPC 2.0 server exposing claim verification against
 * verified Bangladesh civic datasets, official .gov.bd citations, unverified claim flagging,
 * domain verification status checks, and deterministic public notice summarization.
 *
 * Transports:
 *  - stdio:           npx tsx mcp/nagorik-factcheck-mcp.ts
 *  - Streamable HTTP: npx tsx mcp/http-server.ts  (POST /mcp/nagorik-factcheck-mcp)
 */

import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import {
  CIVIC_NEWS_ITEMS,
  GOVERNMENT_SERVICES,
  POLICY_TRACKER_ITEMS,
} from '../src/data/civicDataset.ts';

export const SERVER_NAME = 'nagorik-factcheck-mcp';
export const SERVER_VERSION = '1.0.0';

export interface McpToolResult {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
}

const OFFICIAL_DOMAIN_SUFFIXES = [
  '.gov.bd',
  'bangladesh.gov.bd',
  'nidw.gov.bd',
  'bdris.gov.bd',
  'epassport.gov.bd',
  'nlaso.gov.bd',
  'dmtcl.gov.bd',
  'lgd.gov.bd',
  'eprocure.gov.bd',
  'nbr.gov.bd',
  'police.gov.bd',
  'acc.org.bd',
];

const VERIFIED_HELPLINES = ['999', '333', '105', '106', '109', '16430', '16263', '1098'];

export const TOOLS = [
  {
    name: 'check_claim_against_sources',
    description: 'Cross-check a civic claim against approved Bangladesh services, verified news digests, policies, and official helplines.',
    inputSchema: {
      type: 'object',
      properties: {
        claim: { type: 'string', description: 'Civic statement or rumor to check.' },
      },
      required: ['claim'],
    },
  },
  {
    name: 'get_source_citations',
    description: 'Return verified official source URLs, titles, and dates matching a civic topic.',
    inputSchema: {
      type: 'object',
      properties: {
        topic: { type: 'string' },
      },
      required: ['topic'],
    },
  },
  {
    name: 'flag_unverified_claim',
    description: 'Create a structured review-queue flag for a potentially misleading or unverified civic claim.',
    inputSchema: {
      type: 'object',
      properties: {
        claim: { type: 'string' },
        sourceUrl: { type: 'string' },
        severity: { type: 'string', enum: ['low', 'medium', 'high'] },
      },
      required: ['claim'],
    },
  },
  {
    name: 'get_verification_status',
    description: 'Check whether a source URL belongs to an allowlisted official Bangladesh government/civic domain.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
      },
      required: ['url'],
    },
  },
  {
    name: 'summarize_public_notice',
    description: 'Deterministically extract key sentences, mentioned helplines, URLs, and Taka fee mentions from a public notice.',
    inputSchema: {
      type: 'object',
      properties: {
        noticeText: { type: 'string' },
      },
      required: ['noticeText'],
    },
  },
];

function extractTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3);
}

function isOfficialUrl(rawUrl: string): { official: boolean; hostname: string | null } {
  try {
    const parsed = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
    const host = parsed.hostname.toLowerCase();
    const official = OFFICIAL_DOMAIN_SUFFIXES.some((suffix) => host === suffix.replace(/^\./, '') || host.endsWith(suffix));
    return { official, hostname: host };
  } catch {
    return { official: false, hostname: null };
  }
}

export function handleToolCall(name: string, args: Record<string, unknown>): McpToolResult {
  if (name === 'check_claim_against_sources') {
    const claim = String(args.claim || '').trim();
    if (!claim) {
      return { content: [{ type: 'text', text: JSON.stringify({ error: 'claim is required' }) }], isError: true };
    }
    const tokens = extractTokens(claim);
    const mentionedHelplines = VERIFIED_HELPLINES.filter((h) => claim.includes(h));

    const matchedServices = GOVERNMENT_SERVICES.filter((s) => {
      const blob = `${s.titleEn} ${s.titleBn} ${s.summaryEn} ${s.feeNote}`.toLowerCase();
      return tokens.some((t) => blob.includes(t));
    })
      .slice(0, 4)
      .map((s) => ({
        type: 'government_service',
        id: s.id,
        title: s.titleEn,
        feeNote: s.feeNote,
        helpline: s.helpline || '333',
        sourceUrl: s.officialPortalUrl || null,
      }));

    const matchedNews = CIVIC_NEWS_ITEMS.filter((n) => {
      const blob = `${n.titleEn} ${n.titleBn} ${n.summaryEn}`.toLowerCase();
      return tokens.some((t) => blob.includes(t));
    }).map((n) => ({
      type: 'civic_news',
      id: n.id,
      title: n.titleEn,
      factStatus: n.factStatus,
      sourceUrl: n.sourceUrl,
      publishedAt: n.publishedAt,
    }));

    const hasEvidence = matchedServices.length > 0 || matchedNews.length > 0;
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              claim,
              status: hasEvidence ? 'Needs Official Cross-Check (Related Sources Found)' : 'Unverified (No Local Approved Match)',
              mentionedVerifiedHelplines: mentionedHelplines,
              relatedSources: [...matchedServices, ...matchedNews],
              note: 'Deterministic local match only. For deeper AI fact-checking, call live POST /api/civic/ai/assistant.',
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === 'get_source_citations') {
    const topic = String(args.topic || '').trim().toLowerCase();
    const tokens = extractTokens(topic);

    const citations = [
      ...GOVERNMENT_SERVICES.filter(
        (s) => s.officialPortalUrl && (!tokens.length || tokens.some((t) => `${s.titleEn} ${s.summaryEn} ${s.category}`.toLowerCase().includes(t))),
      ).map((s) => ({
        title: s.titleEn,
        url: s.officialPortalUrl,
        office: s.officeEn,
        helpline: s.helpline || '333',
        kind: 'Official Portal',
      })),
      ...CIVIC_NEWS_ITEMS.filter((n) => !tokens.length || tokens.some((t) => `${n.titleEn} ${n.summaryEn}`.toLowerCase().includes(t))).map((n) => ({
        title: n.titleEn,
        url: n.sourceUrl,
        publishedAt: n.publishedAt,
        factStatus: n.factStatus,
        kind: 'Civic Digest',
      })),
      ...POLICY_TRACKER_ITEMS.filter((p) => p.sourceUrl && (!tokens.length || tokens.some((t) => `${p.titleEn} ${p.summaryEn}`.toLowerCase().includes(t)))).map(
        (p) => ({
          title: p.titleEn,
          url: p.sourceUrl,
          updatedAt: p.updatedAt,
          stage: p.stage,
          kind: 'Policy Tracker',
        }),
      ),
    ].slice(0, 10);

    return { content: [{ type: 'text', text: JSON.stringify({ topic, count: citations.length, citations }, null, 2) }] };
  }

  if (name === 'flag_unverified_claim') {
    const claim = String(args.claim || '').trim();
    if (!claim || claim.length < 5) {
      return { content: [{ type: 'text', text: JSON.stringify({ error: 'Provide a claim of at least 5 characters.' }) }], isError: true };
    }
    const sourceUrl = String(args.sourceUrl || '').trim() || null;
    const severity = args.severity === 'high' || args.severity === 'low' ? args.severity : 'medium';
    const domainCheck = sourceUrl ? isOfficialUrl(sourceUrl) : null;

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              flagId: `FC-FLAG-${Date.now()}`,
              status: 'flagged_for_human_review',
              severity,
              claim,
              sourceUrl,
              isOfficialDomain: domainCheck?.official ?? false,
              recommendedAction: 'Cross-verify with issuing ministry notice or call 333 / relevant official helpline before publishing.',
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === 'get_verification_status') {
    const rawUrl = String(args.url || '').trim();
    if (!rawUrl) {
      return { content: [{ type: 'text', text: JSON.stringify({ error: 'url is required' }) }], isError: true };
    }
    const check = isOfficialUrl(rawUrl);
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              url: rawUrl,
              hostname: check.hostname,
              verificationStatus: check.official ? 'Allowlisted Official Domain' : 'External / Requires Manual Verification',
              allowlistedSuffixes: OFFICIAL_DOMAIN_SUFFIXES,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === 'summarize_public_notice') {
    const noticeText = String(args.noticeText || '').trim();
    if (!noticeText) {
      return { content: [{ type: 'text', text: JSON.stringify({ error: 'noticeText is required' }) }], isError: true };
    }
    const sentences = noticeText
      .split(/(?<=[.!?।])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const urls = Array.from(new Set(noticeText.match(/https?:\/\/[^\s)]+/g) || []));
    const helplines = VERIFIED_HELPLINES.filter((h) => noticeText.includes(h));
    const fees = Array.from(new Set(noticeText.match(/(?:৳|BDT|Tk\.?)\s?[\d,০-৯]+/gi) || []));
    const dates = Array.from(new Set(noticeText.match(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g) || []));

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              sentenceCount: sentences.length,
              keyPoints: sentences.slice(0, 3),
              extractedHelplines: helplines,
              extractedFees: fees,
              extractedDates: dates,
              extractedUrls: urls,
              note: 'Deterministic extraction; verify original signed circular before making official decisions.',
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  return { content: [{ type: 'text', text: `Unknown tool: ${name}` }], isError: true };
}

function startStdio() {
  const rl = readline.createInterface({ input: process.stdin, terminal: false });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    try {
      const req = JSON.parse(line) as { jsonrpc: '2.0'; id?: string | number | null; method: string; params?: Record<string, unknown> };
      if (req.method === 'initialize') {
        process.stdout.write(
          JSON.stringify({
            jsonrpc: '2.0',
            id: req.id ?? null,
            result: {
              protocolVersion: '2024-11-05',
              serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
              capabilities: { tools: {} },
            },
          }) + '\n',
        );
      } else if (req.method === 'tools/list') {
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id ?? null, result: { tools: TOOLS } }) + '\n');
      } else if (req.method === 'tools/call') {
        const p = (req.params || {}) as { name?: string; arguments?: Record<string, unknown> };
        const result = handleToolCall(p.name || '', p.arguments || {});
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id ?? null, result }) + '\n');
      }
    } catch (err) {
      process.stderr.write(`MCP parse error: ${String(err)}\n`);
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startStdio();
}
