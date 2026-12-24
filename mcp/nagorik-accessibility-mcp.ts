/**
 * nagorik-accessibility-mcp.ts
 * Model Context Protocol (MCP) JSON-RPC 2.0 server exposing Bangla/English Braille
 * conversion, STT/TTS API gateway contracts, Bangladeshi Sign Language (BdSL / SignTalk)
 * resources, and authenticated accessibility preference schema.
 *
 * Transports:
 *  - stdio:           npx tsx mcp/nagorik-accessibility-mcp.ts
 *  - Streamable HTTP: npx tsx mcp/http-server.ts  (POST /mcp/nagorik-accessibility-mcp)
 */

import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import {
  BDSL_ALPHABETS,
  BDSL_NUMBERS,
  BDSL_VOCABULARY,
  buildLocalSignSequence,
} from '../src/data/bdslDataset.ts';
import { INTERPRETER_DIRECTORY } from '../src/data/civicDataset.ts';
import { brailleToText, textToBraille } from '../src/utils/brailleConverter.ts';

export const SERVER_NAME = 'nagorik-accessibility-mcp';
export const SERVER_VERSION = '1.1.0';

export interface McpToolResult {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
}

export const TOOLS = [
  {
    name: 'convert_text_to_braille',
    description: 'Convert supported Bangla or English civic text into Unicode Braille (and optionally decode back).',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        mode: { type: 'string', enum: ['encode', 'decode'] },
        language: { type: 'string', enum: ['en', 'bn'] },
      },
      required: ['text'],
    },
  },
  {
    name: 'convert_speech_to_text',
    description: 'Return live speech-to-text transcription contract targeting /api/transcribe-speech (no fabricated transcripts).',
    inputSchema: {
      type: 'object',
      properties: {
        audioMimeType: { type: 'string', description: 'e.g., audio/webm, audio/wav, audio/mp3' },
        language: { type: 'string', enum: ['bn-BD', 'en-US'] },
      },
    },
  },
  {
    name: 'convert_text_to_speech',
    description: 'Return live Bangla/English text-to-speech synthesis contract targeting /api/tts-bangla and browser Web Speech API.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        language: { type: 'string', enum: ['bn', 'en'] },
        rate: { type: 'number' },
      },
      required: ['text'],
    },
  },
  {
    name: 'get_sign_language_resources',
    description: 'Retrieve validated Bangladeshi Sign Language (BdSL) vocabulary, interpreter directory, and phrase sign sequence.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Optional Bangla/English phrase to map to BdSL sign steps.' },
        includeInterpreters: { type: 'boolean' },
      },
    },
  },
  {
    name: 'get_accessibility_preferences',
    description: 'Retrieve supported user accessibility settings schema (requires authToken for personalized user state).',
    inputSchema: {
      type: 'object',
      properties: {
        authToken: { type: 'string', description: 'Authenticated citizen token for private user preferences.' },
      },
      required: ['authToken'],
    },
  },
];

export function handleToolCall(name: string, args: Record<string, unknown>): McpToolResult {
  if (name === 'convert_text_to_braille') {
    const input = String(args.text || '');
    const mode = args.mode === 'decode' ? 'decode' : 'encode';
    const language = args.language === 'bn' ? 'bn' : 'en';
    if (mode === 'decode') {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ mode, language, braille: input, decodedText: brailleToText(input, language) }, null, 2),
          },
        ],
      };
    }
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ mode, input, braille: textToBraille(input) }, null, 2),
        },
      ],
    };
  }

  if (name === 'convert_speech_to_text') {
    const baseUrl = process.env.APP_URL || 'http://localhost:3000';
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              status: 'live_endpoint_required',
              endpoint: `${baseUrl}/api/transcribe-speech`,
              method: 'POST',
              supportedLanguage: String(args.language || 'bn-BD'),
              audioMimeType: String(args.audioMimeType || 'audio/webm'),
              note: 'Audio bytes are processed server-side via Gemini multimodal transcription or client Web Speech API; this standalone MCP adapter never fabricates transcripts.',
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === 'convert_text_to_speech') {
    const text = String(args.text || '').trim();
    if (!text) {
      return { content: [{ type: 'text', text: JSON.stringify({ error: 'text is required' }) }], isError: true };
    }
    const baseUrl = process.env.APP_URL || 'http://localhost:3000';
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              status: 'live_endpoint_required',
              endpoint: `${baseUrl}/api/tts-bangla`,
              method: 'POST',
              requestBody: {
                text,
                lang: args.language === 'en' ? 'en' : 'bn',
                rate: Math.min(2, Math.max(0.5, Number(args.rate) || 1)),
              },
              browserFallback: 'window.speechSynthesis (bn-BD / en-US)',
              note: 'Invoke /api/tts-bangla on the running Express server for synthesized Bangla audio output.',
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === 'get_sign_language_resources') {
    const text = String(args.text || '').trim();
    const includeInterpreters = args.includeInterpreters !== false;
    const steps = text
      ? buildLocalSignSequence(text).map((st) => ({
          signId: st.sign.id,
          bangla: st.sign.bangla,
          english: st.sign.english,
          shapeId: st.sign.rightHand.shapeId,
          zone: st.sign.rightHand.zone,
          explanationBn: st.explanationBn,
        }))
      : [];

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
              signSequence: steps,
              interpreters: includeInterpreters ? INTERPRETER_DIRECTORY : [],
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === 'get_accessibility_preferences') {
    const token = String(args.authToken || '').trim();
    if (!token || token.length < 12) {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              error: 'Authentication token required to read user-specific accessibility preferences.',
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
              authGate: 'token_present',
              persistedPreferencesSource: 'Browser localStorage / authenticated Supabase civic_profiles',
              supportedSettingsSchema: {
                highContrast: 'boolean',
                dyslexiaFont: 'boolean',
                fontScale: 'number (0.9 - 1.4)',
                reducedMotion: 'boolean',
                colorBlindSafe: 'boolean',
                autismSimplified: 'boolean',
                easyRead: 'boolean',
                brailleReadingMode: 'boolean',
                eyeControlActive: 'boolean',
                voiceNavActive: 'boolean',
                ttsRate: 'number',
              },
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
