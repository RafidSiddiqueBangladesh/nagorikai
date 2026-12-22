/**
 * nagorik-civic-services-mcp.ts
 * Model Context Protocol (MCP) JSON-RPC 2.0 stdio server exposing verified Bangladesh
 * civic service search, requirements, steps, offices, and checklists.
 *
 * Run: npx tsx mcp/nagorik-civic-services-mcp.ts
 */

import readline from 'node:readline';
import { GOVERNMENT_SERVICES } from '../src/data/civicDataset.ts';

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

const TOOLS = [
  {
    name: 'search_civic_services',
    description: 'Search approved Bangladesh government services by keyword or category.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        category: { type: 'string' },
      },
    },
  },
  {
    name: 'get_service_requirements_checklist',
    description: 'Return required documents, official steps, fees, offices, and helpline for a service ID.',
    inputSchema: {
      type: 'object',
      properties: {
        serviceId: { type: 'string' },
      },
      required: ['serviceId'],
    },
  },
];

function handleToolCall(name: string, args: Record<string, unknown>) {
  if (name === 'search_civic_services') {
    const q = String(args.query || '').toLowerCase();
    const cat = String(args.category || '').toLowerCase();
    const matches = GOVERNMENT_SERVICES.filter((s) => {
      const catOk = !cat || s.category.toLowerCase().includes(cat);
      const qOk =
        !q ||
        s.titleEn.toLowerCase().includes(q) ||
        s.titleBn.toLowerCase().includes(q) ||
        s.summaryEn.toLowerCase().includes(q);
      return catOk && qOk;
    }).map((s) => ({
      id: s.id,
      titleEn: s.titleEn,
      titleBn: s.titleBn,
      officeEn: s.officeEn,
      officialPortalUrl: s.officialPortalUrl || null,
      helpline: s.helpline || '333',
    }));
    return { content: [{ type: 'text', text: JSON.stringify(matches, null, 2) }] };
  }

  if (name === 'get_service_requirements_checklist') {
    const id = String(args.serviceId || '');
    const svc = GOVERNMENT_SERVICES.find((s) => s.id === id);
    if (!svc) {
      return { content: [{ type: 'text', text: JSON.stringify({ error: 'Service not found' }) }], isError: true };
    }
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              id: svc.id,
              titleEn: svc.titleEn,
              titleBn: svc.titleBn,
              requiredDocuments: svc.documentsEn,
              steps: svc.stepsEn,
              feeNote: svc.feeNote,
              officeEn: svc.officeEn,
              officialPortalUrl: svc.officialPortalUrl || null,
              helpline: svc.helpline || '333',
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
            serverInfo: { name: 'nagorik-civic-services-mcp', version: '1.0.0' },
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
