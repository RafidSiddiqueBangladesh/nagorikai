/**
 * nagorik-civic-services-mcp.ts
 * Model Context Protocol (MCP) JSON-RPC 2.0 server exposing verified Bangladesh
 * civic service search, requirements, application steps, public offices, and checklists.
 *
 * Transports:
 *  - stdio:           npx tsx mcp/nagorik-civic-services-mcp.ts
 *  - Streamable HTTP: npx tsx mcp/http-server.ts  (POST /mcp/nagorik-civic-services-mcp)
 */

import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import { BANGLADESH_DISTRICTS } from '../src/data/bangladeshGeoData.ts';
import { GOVERNMENT_SERVICES } from '../src/data/civicDataset.ts';

export const SERVER_NAME = 'nagorik-civic-services-mcp';
export const SERVER_VERSION = '1.1.0';

export interface McpToolResult {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
}

export const TOOLS = [
  {
    name: 'search_civic_services',
    description: 'Search approved Bangladesh government services by keyword or category.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'English or Bangla keyword (e.g., NID, passport, birth certificate).' },
        category: { type: 'string', description: 'Optional category id (nid, civil, local, social, health, legal, business).' },
      },
    },
  },
  {
    name: 'get_service_requirements',
    description: 'Retrieve eligibility rules, required documents, fee note, and verification status for a service ID.',
    inputSchema: {
      type: 'object',
      properties: {
        serviceId: { type: 'string', description: 'Service ID returned by search_civic_services (e.g., nid-new).' },
      },
      required: ['serviceId'],
    },
  },
  {
    name: 'get_application_steps',
    description: 'Return bilingual step-by-step online and offline application instructions plus rejection guidance.',
    inputSchema: {
      type: 'object',
      properties: {
        serviceId: { type: 'string' },
        language: { type: 'string', enum: ['en', 'bn', 'both'] },
      },
      required: ['serviceId'],
    },
  },
  {
    name: 'find_service_offices',
    description: 'Find relevant public offices in a Bangladesh district filtered optionally by office type.',
    inputSchema: {
      type: 'object',
      properties: {
        district: { type: 'string', description: 'District name (e.g., Dhaka, Rajshahi, Sylhet).' },
        officeType: {
          type: 'string',
          description: 'Optional filter: Municipality, Ward Office, Hospital, Clinic, Police, Fire, School, Legal Aid.',
        },
        accessibleOnly: { type: 'boolean' },
      },
      required: ['district'],
    },
  },
  {
    name: 'generate_service_checklist',
    description: 'Create a citizen-specific document and action checklist for a government service.',
    inputSchema: {
      type: 'object',
      properties: {
        serviceId: { type: 'string' },
        district: { type: 'string' },
        channel: { type: 'string', enum: ['online', 'offline'] },
      },
      required: ['serviceId'],
    },
  },
];

function findService(serviceId: string) {
  return GOVERNMENT_SERVICES.find((s) => s.id === serviceId);
}

export function handleToolCall(name: string, args: Record<string, unknown>): McpToolResult {
  if (name === 'search_civic_services') {
    const q = String(args.query || '').trim().toLowerCase();
    const cat = String(args.category || '').trim().toLowerCase();
    const matches = GOVERNMENT_SERVICES.filter((s) => {
      const catOk = !cat || s.category.toLowerCase().includes(cat) || s.categoryLabelEn.toLowerCase().includes(cat);
      const qOk =
        !q ||
        s.id.toLowerCase().includes(q) ||
        s.titleEn.toLowerCase().includes(q) ||
        s.titleBn.toLowerCase().includes(q) ||
        s.summaryEn.toLowerCase().includes(q) ||
        s.summaryBn.toLowerCase().includes(q);
      return catOk && qOk;
    }).map((s) => ({
      id: s.id,
      category: s.category,
      titleEn: s.titleEn,
      titleBn: s.titleBn,
      officeEn: s.officeEn,
      officialPortalUrl: s.officialPortalUrl || null,
      helpline: s.helpline || '333',
      feeVerified: s.feeVerified,
    }));
    return { content: [{ type: 'text', text: JSON.stringify({ count: matches.length, services: matches }, null, 2) }] };
  }

  if (name === 'get_service_requirements') {
    const svc = findService(String(args.serviceId || ''));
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
              eligibilityEn: svc.eligibilityEn,
              eligibilityBn: svc.eligibilityBn,
              requiredDocumentsEn: svc.documentsEn,
              requiredDocumentsBn: svc.documentsBn,
              feeNote: svc.feeNote,
              feeVerified: svc.feeVerified,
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

  if (name === 'get_application_steps') {
    const svc = findService(String(args.serviceId || ''));
    if (!svc) {
      return { content: [{ type: 'text', text: JSON.stringify({ error: 'Service not found' }) }], isError: true };
    }
    const language = String(args.language || 'both');
    const payload: Record<string, unknown> = {
      id: svc.id,
      titleEn: svc.titleEn,
      titleBn: svc.titleBn,
      officeEn: svc.officeEn,
      officeBn: svc.officeBn,
      officialPortalUrl: svc.officialPortalUrl || null,
      helpline: svc.helpline || '333',
    };
    if (language !== 'bn') {
      payload.stepsEn = svc.stepsEn;
      payload.offlineMethodEn = svc.offlineMethodEn;
      payload.rejectionGuidanceEn = svc.rejectionGuidanceEn;
    }
    if (language !== 'en') {
      payload.stepsBn = svc.stepsBn;
      payload.offlineMethodBn = svc.offlineMethodBn;
      payload.rejectionGuidanceBn = svc.rejectionGuidanceBn;
    }
    return { content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }] };
  }

  if (name === 'find_service_offices') {
    const distQuery = String(args.district || '').trim().toLowerCase();
    const typeQuery = String(args.officeType || '').trim().toLowerCase();
    const accessibleOnly = Boolean(args.accessibleOnly);
    const district = BANGLADESH_DISTRICTS.find(
      (d) => d.nameEn.toLowerCase() === distQuery || d.nameBn === String(args.district || '').trim() || d.nameEn.toLowerCase().includes(distQuery),
    );
    if (!district) {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              error: `District not found for query "${args.district}"`,
              totalDistrictsAvailable: BANGLADESH_DISTRICTS.length,
            }),
          },
        ],
        isError: true,
      };
    }
    const offices = district.offices.filter((o) => {
      const typeOk = !typeQuery || o.type.toLowerCase().includes(typeQuery) || o.name.toLowerCase().includes(typeQuery);
      const accessOk = !accessibleOnly || o.accessible;
      return typeOk && accessOk;
    });
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              district: district.nameEn,
              districtBn: district.nameBn,
              division: district.divisionEn,
              municipalityType: district.municipalityType,
              count: offices.length,
              offices,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === 'generate_service_checklist') {
    const svc = findService(String(args.serviceId || ''));
    if (!svc) {
      return { content: [{ type: 'text', text: JSON.stringify({ error: 'Service not found' }) }], isError: true };
    }
    const channel = args.channel === 'offline' ? 'offline' : 'online';
    const districtName = String(args.district || '').trim() || null;
    const matchedDistrict = districtName
      ? BANGLADESH_DISTRICTS.find((d) => d.nameEn.toLowerCase().includes(districtName.toLowerCase()))
      : undefined;

    const checklist = [
      ...svc.documentsEn.map((doc, idx) => ({
        itemNo: idx + 1,
        type: 'document',
        taskEn: `Prepare: ${doc}`,
        taskBn: svc.documentsBn[idx] ? `প্রস্তুত করুন: ${svc.documentsBn[idx]}` : `প্রস্তুত করুন: ${doc}`,
        completed: false,
      })),
      ...(channel === 'online'
        ? svc.stepsEn.map((step, idx) => ({
            itemNo: svc.documentsEn.length + idx + 1,
            type: 'step',
            taskEn: step,
            taskBn: svc.stepsBn[idx] || step,
            completed: false,
          }))
        : [
            {
              itemNo: svc.documentsEn.length + 1,
              type: 'offline_submission',
              taskEn: svc.offlineMethodEn,
              taskBn: svc.offlineMethodBn,
              completed: false,
            },
          ]),
    ];

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              serviceId: svc.id,
              titleEn: svc.titleEn,
              titleBn: svc.titleBn,
              channel,
              district: matchedDistrict?.nameEn || districtName,
              primaryOffice: matchedDistrict?.offices[0] || { name: svc.officeEn },
              feeNote: svc.feeNote,
              officialPortalUrl: svc.officialPortalUrl || null,
              helpline: svc.helpline || '333',
              checklist,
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
