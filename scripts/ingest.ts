/**
 * Nagorik AI / CivicSphere AI — Contextual RAG & Semantic Chunking Ingestion Script
 *
 * Pipeline:
 * 1. Reads verified government service guides and civic documents.
 * 2. Performs semantic chunking by headings and paragraphs.
 * 3. Prepends Contextual RAG metadata ("This chunk is from [document title, section]...") to each chunk.
 * 4. Generates 768-dim embeddings via Google Gemini (`gemini-embedding-2`).
 * 5. Upserts chunks + vectors into Supabase Postgres (`civic_documents` with pgvector).
 *
 * Usage:
 *   GEMINI_API_KEY=... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npx tsx scripts/ingest.ts
 */

import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import { pathToFileURL } from 'node:url';
import { GOVERNMENT_SERVICES, TRANSPARENCY_PROJECTS } from '../src/data/civicDataset.ts';

dotenv.config();

export interface RawCivicSource {
  id: string;
  title: string;
  authority: string;
  district: string;
  sourceUrl: string;
  publishedDate: string;
  verificationStatus: 'Verified Official Source' | 'Municipal Audit Record';
  markdownBody: string;
}

export interface ContextualChunk {
  id: string;
  documentTitle: string;
  sectionHeading: string;
  authority: string;
  district: string;
  sourceUrl: string;
  publishedDate: string;
  verificationStatus: string;
  chunkIndex: number;
  contextualPrefix: string;
  rawContent: string;
  contextualContent: string;
}

/**
 * Semantic chunker: splits markdown/text along heading boundaries first,
 * then groups coherent paragraphs up to maxChars without breaking sentences mid-thought.
 */
export function semanticChunkDocument(source: RawCivicSource, maxChars = 900): ContextualChunk[] {
  const lines = source.markdownBody.split(/\r?\n/);
  const sections: Array<{ heading: string; paragraphs: string[] }> = [];
  let currentHeading = 'Overview';
  let currentParaBuffer: string[] = [];

  const flushParagraph = (targetSection: { heading: string; paragraphs: string[] }) => {
    const joined = currentParaBuffer.join(' ').replace(/\s+/g, ' ').trim();
    if (joined) {
      targetSection.paragraphs.push(joined);
    }
    currentParaBuffer = [];
  };

  let activeSection: { heading: string; paragraphs: string[] } = {
    heading: currentHeading,
    paragraphs: [],
  };

  for (const line of lines) {
    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      flushParagraph(activeSection);
      if (activeSection.paragraphs.length > 0) {
        sections.push(activeSection);
      }
      currentHeading = headingMatch[1].trim();
      activeSection = { heading: currentHeading, paragraphs: [] };
    } else if (!line.trim()) {
      flushParagraph(activeSection);
    } else {
      currentParaBuffer.push(line.trim());
    }
  }
  flushParagraph(activeSection);
  if (activeSection.paragraphs.length > 0) {
    sections.push(activeSection);
  }

  const chunks: ContextualChunk[] = [];
  let chunkCounter = 0;

  for (const sec of sections) {
    let buffer = '';
    for (const para of sec.paragraphs) {
      if (buffer && buffer.length + para.length + 2 > maxChars) {
        chunks.push(buildContextualChunk(source, sec.heading, buffer, chunkCounter++));
        buffer = para;
      } else {
        buffer = buffer ? `${buffer}\n\n${para}` : para;
      }
    }
    if (buffer) {
      chunks.push(buildContextualChunk(source, sec.heading, buffer, chunkCounter++));
    }
  }

  return chunks;
}

function buildContextualChunk(
  source: RawCivicSource,
  sectionHeading: string,
  rawContent: string,
  chunkIndex: number,
): ContextualChunk {
  const contextualPrefix = `This chunk is from [${source.title}, ${sectionHeading}] published by ${source.authority} (${source.verificationStatus}, ${source.sourceUrl}, Date: ${source.publishedDate}).`;
  return {
    id: `${source.id}_chunk_${chunkIndex}`,
    documentTitle: source.title,
    sectionHeading,
    authority: source.authority,
    district: source.district,
    sourceUrl: source.sourceUrl,
    publishedDate: source.publishedDate,
    verificationStatus: source.verificationStatus,
    chunkIndex,
    contextualPrefix,
    rawContent,
    contextualContent: `${contextualPrefix}\n\n${rawContent}`,
  };
}

function buildSourcesFromCivicCatalog(): RawCivicSource[] {
  const serviceSources: RawCivicSource[] = GOVERNMENT_SERVICES.map((svc) => ({
    id: `svc_${svc.id}`,
    title: `${svc.titleEn} (${svc.titleBn})`,
    authority: `${svc.officeEn} / ${svc.officeBn}`,
    district: 'Nationwide',
    sourceUrl: svc.officialPortalUrl || 'https://bangladesh.gov.bd',
    publishedDate: '2026-11-01',
    verificationStatus: 'Verified Official Source',
    markdownBody: [
      `# ${svc.titleEn} (${svc.titleBn})`,
      svc.summaryEn,
      svc.summaryBn,
      `## Required Documents`,
      svc.documentsEn.map((d, i) => `${i + 1}. ${d}`).join('\n'),
      `## Step-by-Step Procedure`,
      svc.stepsEn.map((s, i) => `${i + 1}. ${s}`).join('\n'),
      `## Fees, Helpline & Office`,
      `Fee Guidance: ${svc.feeNote}\nHelpline: ${svc.helpline || '333'}\nRelevant Office: ${svc.officeEn}\nIf Delayed or Rejected: ${svc.rejectionGuidanceEn}`,
    ].join('\n\n'),
  }));

  const projectSources: RawCivicSource[] = TRANSPARENCY_PROJECTS.map((proj) => ({
    id: `proj_${proj.id}`,
    title: `${proj.titleEn} (${proj.titleBn})`,
    authority: `${proj.implementingAgency} (${proj.district})`,
    district: proj.district,
    sourceUrl: 'https://eprocure.gov.bd',
    publishedDate: proj.lastUpdated || '2026-11-15',
    verificationStatus: 'Municipal Audit Record',
    markdownBody: [
      `# ${proj.titleEn}`,
      `District: ${proj.district}. Implementing Agency: ${proj.implementingAgency}. Allocated Budget: ${proj.allocatedCrore} Crore BDT. Verified Expenditure: ${proj.verifiedExpenditureCrore} Crore BDT. Status: ${proj.status}.`,
      `## Audit & Citizen Verification`,
      `Physical Progress: ${proj.completionPct}%. Procurement: ${proj.procurementMethod}. Audit Remark: ${proj.auditNote}`,
    ].join('\n\n'),
  }));

  return [...serviceSources, ...projectSources];
}

async function runIngestion() {
  const geminiKey = process.env.GEMINI_API_KEY;
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY;

  const sources = buildSourcesFromCivicCatalog();
  const allChunks = sources.flatMap((src) => semanticChunkDocument(src));

  console.log(
    `[Nagorik Ingest] Prepared ${allChunks.length} semantic contextual chunks from ${sources.length} civic sources.`,
  );

  if (!geminiKey || !supabaseUrl || !supabaseKey) {
    console.log(
      '[Nagorik Ingest] Dry-run preview (set GEMINI_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY to push live embeddings):',
    );
    console.log(allChunks.slice(0, 2));
    return;
  }

  const ai = new GoogleGenAI({
    apiKey: geminiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  const supabase = createClient(supabaseUrl, supabaseKey);

  for (const chunk of allChunks) {
    const embedRes = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: chunk.contextualContent,
      config: { outputDimensionality: 768 },
    });

    const values = embedRes.embeddings?.[0]?.values;
    if (!values || values.length === 0) {
      throw new Error(`No embedding values returned for chunk ${chunk.id}`);
    }

    const { error } = await supabase.from('civic_documents').upsert(
      {
        id: chunk.id,
        document_title: chunk.documentTitle,
        section_heading: chunk.sectionHeading,
        authority: chunk.authority,
        district: chunk.district,
        source_url: chunk.sourceUrl,
        published_date: chunk.publishedDate,
        verification_status: chunk.verificationStatus,
        chunk_index: chunk.chunkIndex,
        contextual_prefix: chunk.contextualPrefix,
        content: chunk.contextualContent,
        embedding: values,
        metadata: {
          rawLength: chunk.rawContent.length,
          chunkedBy: 'headings_and_paragraphs',
        },
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );

    if (error) {
      throw new Error(`Supabase upsert failed for ${chunk.id}: ${error.message}`);
    }
    console.log(`[Nagorik Ingest] Upserted ${chunk.id} (${values.length}d)`);
  }

  console.log(`[Nagorik Ingest] Completed ${allChunks.length} contextual embeddings.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runIngestion().catch((err) => {
    console.error('[Nagorik Ingest] Error:', err);
    process.exit(1);
  });
}
