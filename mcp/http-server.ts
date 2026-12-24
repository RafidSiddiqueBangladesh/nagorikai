/**
 * mcp/http-server.ts
 * Standalone Streamable HTTP JSON-RPC 2.0 MCP gateway serving all 4 TypeScript
 * Nagorik AI MCP servers from a single local endpoint (default port 3001).
 *
 * Run: npx tsx mcp/http-server.ts
 * Optional auth: set MCP_AUTH_TOKEN in env to require Authorization: Bearer <token>
 *
 * Endpoints:
 *  - GET  /mcp                          -> manifest of all servers & tool counts
 *  - POST /mcp/nagorik-civic-services-mcp
 *  - POST /mcp/nagorik-transparency-mcp
 *  - POST /mcp/nagorik-accessibility-mcp
 *  - POST /mcp/nagorik-factcheck-mcp
 */

import express from 'express';
import * as accessibility from './nagorik-accessibility-mcp.ts';
import * as civicServices from './nagorik-civic-services-mcp.ts';
import * as factcheck from './nagorik-factcheck-mcp.ts';
import * as transparency from './nagorik-transparency-mcp.ts';

interface McpModule {
  SERVER_NAME: string;
  SERVER_VERSION: string;
  TOOLS: Array<{ name: string; description: string; inputSchema: Record<string, unknown> }>;
  handleToolCall: (name: string, args: Record<string, unknown>) => {
    content: Array<{ type: 'text'; text: string }>;
    isError?: boolean;
  };
}

const REGISTRY: Record<string, McpModule> = {
  [civicServices.SERVER_NAME]: civicServices,
  [transparency.SERVER_NAME]: transparency,
  [accessibility.SERVER_NAME]: accessibility,
  [factcheck.SERVER_NAME]: factcheck,
};

const app = express();
app.use(express.json({ limit: '1mb' }));

const REQUIRED_TOKEN = (process.env.MCP_AUTH_TOKEN || '').trim();

app.use((req, res, next) => {
  if (!REQUIRED_TOKEN || req.path === '/health') return next();
  const auth = req.headers.authorization || '';
  if (auth !== `Bearer ${REQUIRED_TOKEN}`) {
    return res.status(401).json({ error: 'Unauthorized: valid Bearer MCP_AUTH_TOKEN required.' });
  }
  return next();
});

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', transport: 'Streamable HTTP', serverCount: Object.keys(REGISTRY).length });
});

app.get('/mcp', (_req, res) => {
  res.json({
    protocolVersion: '2024-11-05',
    transport: 'Streamable HTTP',
    pythonServerNote: 'Run python3 mcp/nagorik_legal_aid_mcp.py --http --port 3002 for nagorik-legal-aid-mcp',
    servers: Object.values(REGISTRY).map((mod) => ({
      name: mod.SERVER_NAME,
      version: mod.SERVER_VERSION,
      endpoint: `/mcp/${mod.SERVER_NAME}`,
      toolCount: mod.TOOLS.length,
      tools: mod.TOOLS.map((t) => t.name),
    })),
  });
});

app.post('/mcp/:serverName', (req, res) => {
  const mod = REGISTRY[req.params.serverName];
  if (!mod) {
    return res.status(404).json({
      jsonrpc: '2.0',
      id: req.body?.id ?? null,
      error: { code: -32004, message: `Unknown MCP server: ${req.params.serverName}` },
    });
  }

  const rpc = req.body as {
    jsonrpc?: string;
    id?: string | number | null;
    method?: string;
    params?: Record<string, unknown>;
  };

  if (rpc.method === 'initialize') {
    return res.json({
      jsonrpc: '2.0',
      id: rpc.id ?? null,
      result: {
        protocolVersion: '2024-11-05',
        serverInfo: { name: mod.SERVER_NAME, version: mod.SERVER_VERSION },
        capabilities: { tools: {} },
      },
    });
  }

  if (rpc.method === 'tools/list') {
    return res.json({
      jsonrpc: '2.0',
      id: rpc.id ?? null,
      result: { tools: mod.TOOLS },
    });
  }

  if (rpc.method === 'tools/call') {
    const params = (rpc.params || {}) as { name?: string; arguments?: Record<string, unknown> };
    const result = mod.handleToolCall(params.name || '', params.arguments || {});
    return res.json({
      jsonrpc: '2.0',
      id: rpc.id ?? null,
      result,
    });
  }

  return res.status(400).json({
    jsonrpc: '2.0',
    id: rpc.id ?? null,
    error: { code: -32601, message: `Unsupported method: ${String(rpc.method)}` },
  });
});

const PORT = Number(process.env.MCP_PORT || 3001);
app.listen(PORT, '127.0.0.1', () => {
  console.log(`Nagorik AI Streamable HTTP MCP gateway listening at http://127.0.0.1:${PORT}/mcp`);
});
