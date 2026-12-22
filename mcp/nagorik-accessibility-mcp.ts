/**
 * nagorik-accessibility-mcp.ts
 * Model Context Protocol (MCP) JSON-RPC 2.0 stdio server exposing Bangla/English Braille
 * conversion and Bangladeshi Sign Language (BdSL / SignTalk) vocabulary resources.
 *
 * Run: npx tsx mcp/nagorik-accessibility-mcp.ts
 */

import readline from 'node:readline';
import { BDSL_ALPHABETS, BDSL_NUMBERS, BDSL_VOCABULARY, buildLocalSignSequence } from '../src/data/bdslDataset.ts';
import { brailleToText, textToBraille } from '../src/utils/brailleConverter.ts';

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

const TOOLS = [
  {
    name: 'convert_to_braille',
    description: 'Convert Bangla or English civic text into Unicode Braille (Grade-1 & Bharati Bangla Braille).',
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string' } },
      required: ['text'],
    },
  },
  {
    name: 'decode_braille',
    description: 'Decode Unicode Braille back to plain English or Bangla text.',
    inputSchema: {
      type: 'object',
      properties: {
        braille: { type: 'string' },
        language: { type: 'string', enum: ['en', 'bn'] },
      },
      required: ['braille'],
    },
  },
  {
    name: 'lookup_bdsl_sign_sequence',
    description: 'Map Bangla/English civic phrases to SignTalk BdSL sign steps and 3D hand-shape instructions.',
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string' } },
      required: ['text'],
    },
  },
];

function handleToolCall(name: string, args: Record<string, unknown>) {
  if (name === 'convert_to_braille') {
    const input = String(args.text || '');
    return {
      content: [{ type: 'text', text: JSON.stringify({ input, braille: textToBraille(input) }, null, 2) }],
    };
  }

  if (name === 'decode_braille') {
    const braille = String(args.braille || '');
    const lang = args.language === 'bn' ? 'bn' : 'en';
    return {
      content: [{ type: 'text', text: JSON.stringify({ braille, text: brailleToText(braille, lang) }, null, 2) }],
    };
  }

  if (name === 'lookup_bdsl_sign_sequence') {
    const text = String(args.text || '');
    const steps = buildLocalSignSequence(text).map((st) => ({
      signId: st.sign.id,
      bangla: st.sign.bangla,
      english: st.sign.english,
      shapeId: st.sign.rightHand.shapeId,
      zone: st.sign.rightHand.zone,
      explanationBn: st.explanationBn,
    }));
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              lexiconCounts: {
                vocabulary: BDSL_VOCABULARY.length,
                numbers: BDSL_NUMBERS.length,
                alphabets: BDSL_ALPHABETS.length,
              },
              steps,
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
            serverInfo: { name: 'nagorik-accessibility-mcp', version: '1.0.0' },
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
