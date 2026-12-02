/**
 * StudyML Unified TypeScript Contracts & Schemas
 * Location: frontend/src/types/index.ts
 *
 * Consolidates all curriculum, catalog, search, and retrieval types
 * into a single canonical source of truth for the frontend application.
 */

// =========================================================================
// 1. Academic Curriculum & Catalog Types
// =========================================================================

export interface SubjectItem {
  slug: string;
  name: string;
  year: number;
  semester: number;
}

export type SectionFilter = 'all' | 'theory' | 'revision' | 'pyq' | 'master_guide' | 'syllabus';

export interface CurriculumFile {
  id: string;
  filename: string;
  relative_path: string;
  title: string;
  subject: string;
  section: 'theory' | 'revision' | 'pyq' | 'master_guide' | 'syllabus';
  unit: number;
  size_bytes: number;
}

export interface FileContentResponse {
  file_path: string;
  filename: string;
  title: string;
  content: string;
}

export interface CurriculumQueryParams {
  subjects?: string[];
  sections?: SectionFilter[];
  units?: number[];
  years?: number[];
  semesters?: number[];
}

// =========================================================================
// 2. Retrieval, Hybrid Search & BYOK LLM Types
// =========================================================================

export type SubjectSlug =
  | 'em1' | 'ep' | 'bee' | 'cp' | 'em2' | 'ec' | 'eg' | 'oop' | 'cem' | 'uhv'
  | 'ds' | 'dbms' | 'dld' | 'dm' | 'em3' | 'la' | 'edc' | 'signals' | 'som' | 'fluid'
  | 'os' | 'coa' | 'ai' | 'se' | 'psi' | 'em4' | 'dsp' | 'mp' | 'tom' | 'mfg' | 'finance'
  | 'adsa' | 'cn' | 'ipcv' | 'ml' | 'nlp' | 'comm' | 'embedded' | 'ht' | 'mis'
  | 'dl' | 'llm' | 'mlops' | 'asd' | 'aeai' | 'dwm' | 'tcs' | 'or_res' | 'vlsi' | 'cad_cam' | 'pm'
  | 'cc' | 'cs' | 'hpc' | 'bda' | 'iot' | 'robotics' | 'ipr'
  | 'rl' | 'bct' | 'ir' | 'arvr' | 'hmi' | 'cg' | 'web_dev' | 'lscm'
  | 'general';

export type RetrievalMode = 'speed' | 'deep_exam';
export type LLMProvider = 'gemini' | 'openai' | 'groq';

export interface QueryFilters {
  year?: number;
  semester?: number;
  subject?: SubjectSlug;
  subjects?: SubjectSlug[];
  unit?: number;
  units?: number[];
  doc_type?: 'all' | 'theory' | 'pyq' | 'syllabus' | 'master_guide';
  min_marks?: number;
  max_marks?: number;
}

export interface RetrieveRequest {
  query: string;
  filters: QueryFilters;
  mode: RetrievalMode;
}

export interface Citation {
  source_title: string;
  subject: SubjectSlug;
  unit: number;
  page_or_section: string;
  similarity_score: number;
  snippet: string;
}

export interface MasterGuideSummary {
  guide_title: string;
  topic_canonical_slug: string;
  markdown_content: string;
  verification_score: number;
}

export interface RetrieveMetrics {
  cache_lookup_ms: number;
  embed_ms: number;
  rrf_ms: number;
  rerank_ms: number;
  total_ms: number;
}

export interface RetrieveResponse {
  query: string;
  canonical_query: string;
  mode_used: RetrievalMode;
  is_degraded: boolean;
  master_guide?: MasterGuideSummary;
  citations: Citation[];
  formatted_context: string;
  metrics: RetrieveMetrics;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: string[];
  metrics?: RetrieveMetrics;
  timestamp: number;
}

export interface ChatSession {
  id: string;
  title: string;
  context: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}
