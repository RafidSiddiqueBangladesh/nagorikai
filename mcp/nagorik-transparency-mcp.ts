/**
 * nagorik-transparency-mcp.ts
 * Model Context Protocol (MCP) JSON-RPC 2.0 server exposing public development
 * projects, Follow-the-Money progress trails, public notices, consented community
 * proposal validation, and authenticated complaint status lookup.
 *
 * Transports:
 *  - stdio:           npx tsx mcp/nagorik-transparency-mcp.ts
 *  - Streamable HTTP: npx tsx mcp/http-server.ts  (POST /mcp/nagorik-transparency-mcp)
 */

import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import { BANGLADESH_DISTRICTS } from '../src/data/bangladeshGeoData.ts';
import {
  FOLLOW_THE_MONEY_DETAILS,
  POLICY_TRACKER_ITEMS,
  TRANSPARENCY_PROJECTS,
} from '../src/data/civicDataset.ts';

export const SERVER_NAME = 'nagorik-transparency-mcp';
export const SERVER_VERSION = '1.1.0';

export interface McpToolResult {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
}

export const TOOLS = [
  {
    name: 'search_public_projects',
    description: 'Search documented public development projects by district, status, or keyword.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        district: { type: 'string' },
        status: { type: 'string', enum: ['Completed', 'On Track', 'Delayed'] },
      },
    },
  },
  {
    name: 'get_project_progress',
    description: 'Retrieve budget allocation, expenditure, completion percentage, and 5-stage Follow the Money trail.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Project ID such as tp-1, tp-2, tp-3, or tp-4.' },
      },
      required: ['projectId'],
    },
  },
  {
    name: 'search_public_notices',
    description: 'Find published municipal notices and tracked national policy consultations.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        district: { type: 'string' },
      },
    },
  },
  {
    name: 'submit_community_proposal',
    description: 'Validate and stage a citizen proposal payload with explicit consent before sending to the live API.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        district: { type: 'string' },
        problem: { type: 'string' },
        solution: { type: 'string' },
        consentConfirmed: { type: 'boolean', description: 'Must be true to accept a citizen proposal.' },
      },
      required: ['title', 'district', 'problem', 'solution', 'consentConfirmed'],
    },
  },
  {
    name: 'track_complaint_status',
    description: 'Retrieve an authorized complaint status (requires authenticated citizen session token).',
    inputSchema: {
      type: 'object',
      properties: {
        complaintId: { type: 'string' },
        authToken: { type: 'string' },
      },
      required: ['complaintId', 'authToken'],
    },
  },
];

export function handleToolCall(name: string, args: Record<string, unknown>): McpToolResult {
  if (name === 'search_public_projects') {
    const q = String(args.query || '').trim().toLowerCase();
    const dist = String(args.district || '').trim().toLowerCase();
    const status = String(args.status || '').trim().toLowerCase();

    const matches = TRANSPARENCY_PROJECTS.filter((p) => {
      const distOk = !dist || p.district.toLowerCase().includes(dist);
      const statusOk = !status || p.status.toLowerCase() === status;
      const qOk =
        !q ||
        p.titleEn.toLowerCase().includes(q) ||
        p.titleBn.toLowerCase().includes(q) ||
        p.implementingAgency.toLowerCase().includes(q);
      return distOk && statusOk && qOk;
    });

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              count: matches.length,
              dataLabel: 'Illustrative municipal tracker modeled on e-GP public disclosure format',
              projects: matches,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === 'get_project_progress') {
    const projectId = String(args.projectId || '').trim();
    const project = TRANSPARENCY_PROJECTS.find((p) => p.id === projectId);
    const trail = FOLLOW_THE_MONEY_DETAILS[projectId] || null;
    if (!project && !trail) {
      return { content: [{ type: 'text', text: JSON.stringify({ error: `Project not found: ${projectId}` }) }], isError: true };
    }
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              project: project || null,
              followTheMoneyTrail: trail,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === 'search_public_notices') {
    const q = String(args.query || '').trim().toLowerCase();
    const dist = String(args.district || '').trim().toLowerCase();

    const policyMatches = POLICY_TRACKER_ITEMS.filter(
      (item) =>
        !q ||
        item.titleEn.toLowerCase().includes(q) ||
        item.titleBn.toLowerCase().includes(q) ||
        item.summaryEn.toLowerCase().includes(q) ||
        item.ministry.toLowerCase().includes(q),
    ).map((item) => ({
      id: item.id,
      type: 'policy_notice',
      stage: item.stage,
      ministry: item.ministry,
      titleEn: item.titleEn,
      titleBn: item.titleBn,
      updatedAt: item.updatedAt,
      sourceUrl: item.sourceUrl || null,
    }));

    const municipalNotices = BANGLADESH_DISTRICTS.filter((d) => !dist || d.nameEn.toLowerCase().includes(dist))
      .flatMap((d) =>
        d.dashboard.notices.map((n) => ({
          id: n.id,
          type: 'municipal_notice',
          district: d.nameEn,
          titleEn: n.titleEn,
          titleBn: n.titleBn,
          date: n.date,
        })),
      )
      .filter((n) => !q || n.titleEn.toLowerCase().includes(q) || n.titleBn.toLowerCase().includes(q))
      .slice(0, 25);

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              count: policyMatches.length + municipalNotices.length,
              policyNotices: policyMatches,
              municipalNotices,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === 'submit_community_proposal') {
    if (args.consentConfirmed !== true) {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              error: 'Explicit citizen consent (consentConfirmed: true) is required before staging a community proposal.',
            }),
          },
        ],
        isError: true,
      };
    }

    const title = String(args.title || '').trim();
    const district = String(args.district || '').trim();
    const problem = String(args.problem || '').trim();
    const solution = String(args.solution || '').trim();

    if (title.length < 5 || problem.length < 10 || solution.length < 10 || !district) {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              error: 'Invalid proposal fields. Provide title (>=5 chars), district, problem (>=10 chars), and solution (>=10 chars).',
            }),
          },
        ],
        isError: true,
      };
    }

    const referenceId = `PROP-DRAFT-${Date.now()}`;
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              status: 'validated_for_submission',
              referenceId,
              persisted: false,
              note: 'Validated locally with consent. Submit to live POST /api/civic/initiatives or authenticated Supabase table to persist.',
              proposal: { title, district, problem, solution, consentConfirmed: true },
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === 'track_complaint_status') {
    const token = String(args.authToken || '').trim();
    const complaintId = String(args.complaintId || '').trim();
    if (!token || token.length < 12) {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              error: 'Authentication token required for user-specific complaint status lookups (least-privilege policy).',
            }),
          },
        ],
        isError: true,
      };
    }
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              complaintId,
              authGate: 'token_present',
              note: 'MCP offline adapter does not store private citizen complaints. Query authenticated live endpoint /api/civic/bootstrap or Supabase RLS table for real status.',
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
