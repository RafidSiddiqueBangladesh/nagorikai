-- Nagorik AI / CivicSphere AI — Supabase pgvector & Civic Data Schema
-- Enables vector similarity search for verified Bangladesh government services, notices, and citizen records.

CREATE EXTENSION IF NOT EXISTS vector;

-- 1. Civic Knowledge & Notice Chunks (Contextual RAG + Gemini Embeddings)
CREATE TABLE IF NOT EXISTS public.civic_documents (
  id TEXT PRIMARY KEY,
  document_title TEXT NOT NULL,
  section_heading TEXT NOT NULL,
  authority TEXT NOT NULL,
  district TEXT DEFAULT 'Nationwide',
  source_url TEXT NOT NULL,
  published_date DATE,
  verification_status TEXT NOT NULL DEFAULT 'Verified Official Source',
  chunk_index INTEGER NOT NULL DEFAULT 0,
  contextual_prefix TEXT NOT NULL,
  content TEXT NOT NULL,
  embedding VECTOR(768) NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS civic_documents_embedding_hnsw_idx
  ON public.civic_documents
  USING hnsw (embedding vector_cosine_ops);

CREATE INDEX IF NOT EXISTS civic_documents_verification_idx
  ON public.civic_documents (verification_status, district);

-- Semantic + metadata filtered vector search RPC
CREATE OR REPLACE FUNCTION public.match_civic_documents(
  query_embedding VECTOR(768),
  match_count INTEGER DEFAULT 5,
  min_similarity FLOAT DEFAULT 0.45,
  filter_district TEXT DEFAULT NULL
)
RETURNS TABLE (
  id TEXT,
  document_title TEXT,
  section_heading TEXT,
  authority TEXT,
  district TEXT,
  source_url TEXT,
  published_date DATE,
  verification_status TEXT,
  content TEXT,
  similarity FLOAT
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  SELECT
    d.id,
    d.document_title,
    d.section_heading,
    d.authority,
    d.district,
    d.source_url,
    d.published_date,
    d.verification_status,
    d.content,
    1 - (d.embedding <=> query_embedding) AS similarity
  FROM public.civic_documents d
  WHERE (filter_district IS NULL OR d.district = filter_district OR d.district = 'Nationwide')
    AND (1 - (d.embedding <=> query_embedding)) >= min_similarity
  ORDER BY d.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;

-- 2. Citizen Profiles (used by Supabase Auth + Citizen Portal)
CREATE TABLE IF NOT EXISTS public.civic_profiles (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT,
  district TEXT NOT NULL DEFAULT 'Dhaka',
  language TEXT NOT NULL DEFAULT 'en',
  role TEXT NOT NULL DEFAULT 'Citizen',
  civic_points INTEGER NOT NULL DEFAULT 0,
  communication_preference TEXT NOT NULL DEFAULT 'Text & Visual',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Map Problem Reports (with Supabase Realtime support for citizen & admin dashboards)
CREATE TABLE IF NOT EXISTS public.map_problem_reports (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  district TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  address_label TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Reported',
  upvotes INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

ALTER PUBLICATION supabase_realtime ADD TABLE public.map_problem_reports;
