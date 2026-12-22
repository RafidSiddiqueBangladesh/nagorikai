/**
 * nagorik-transparency-mcp.ts
 * Model Context Protocol (MCP) JSON-RPC 2.0 stdio server exposing public development
 * projects, Follow-the-Money audit trails, municipal rankings, and authenticated complaint status lookup.
 *
 * Run: npx tsx mcp/nagorik-transparency-mcp.ts
 */

import readline from 'node:readline';
import { BANGLADESH_DISTRICTS } from '../src/data/bangladeshGeoData.ts';
import { FOLLOW_THE_MONEY_DETAILS, TRANSPARENCY_PROJECTS } from '../src/data/civicDataset.ts';

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

const TOOLS = [
  {
    name: 'list_public_projects',
    description: 'List public infrastructure projects with budget allocation, disbursement, and audit status.',
    inputSchema: {
      type: 'object',
      properties: { district: { type: 'string' } },
    },
  },
  {
    name: 'get_follow_the_money_trail',
    description: 'Return 5-stage Follow the Money lifecycle (allocation, procurement, construction, completion, audit).',
    inputSchema: {
      type: 'object',
      properties: { projectId: { type: 'string' } },
      required: ['projectId'],
    },
  },
  {
    name: 'get_municipality_transparency_rankings',
    description: 'Return approved district & municipality transparency, resolution, and citizen satisfaction metrics.',
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'number' } },
    },
  },
  {
    name: 'get_authenticated_complaint_status',
    description: 'Lookup user-specific complaint status (requires authenticated citizen session token).',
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

function handleToolCall(name: string, args: Record<string, unknown>) {
  if (name === 'list_public_projects') {
    const dist = String(args.district || '').toLowerCase();
    const list = TRANSPARENCY_PROJECTS.filter((p) => !dist || p.district.toLowerCase().includes(dist));
    return { content: [{ type: 'text', text: JSON.stringify(list, null, 2) }] };
  }

  if (name === 'get_follow_the_money_trail') {
    const trail = FOLLOW_THE_MONEY_DETAILS[String(args.projectId || '')];
    if (!trail) {
      return { content: [{ type: 'text', text: JSON.stringify({ error: 'Project trail not found' }) }], isError: true };
    }
    return { content: [{ type: 'text', text: JSON.stringify(trail, null, 2) }] };
  }

  if (name === 'get_municipality_transparency_rankings') {
    const limit = Math.min(64, Math.max(1, Number(args.limit) || 10));
    const ranked = [...BANGLADESH_DISTRICTS]
      .sort((a, b) => b.dashboard.transparencyScore - a.dashboard.transparencyScore)
      .slice(0, limit)
      .map((d) => ({
        district: d.nameEn,
        municipalityType: d.municipalityType,
        ...d.dashboard,
      }));
    return { content: [{ type: 'text', text: JSON.stringify(ranked, null, 2) }] };
  }

  if (name === 'get_authenticated_complaint_status') {
    const token = String(args.authToken || '').trim();
    if (!token) {
      return {
        content: [{ type: 'text', text: JSON.stringify({ error: 'Authentication token required for user-specific tools.' }) }],
        isError: true,
      };
    }
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            complaintId: String(args.complaintId),
            note: 'Query live /api/civic/bootstrap or Supabase authenticated session for citizen record status.',
          }),
        },
      ],
    };
  }

  return { content: [{ type: 'text', text: `Unknown tool: ${name}` }], isError: true };
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on('line', (line) => {
  if (!line.trim()) return;
  try {
    const req = JSON.parse(line) as JsonRpcRequest;
    if (req.method === 'initialize') {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: '2.0',
          id: req.id ?? null,
          result: {
            protocolVersion: '2024-11-05',
            serverInfo: { name: 'nagorik-transparency-mcp', version: '1.0.0' },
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
