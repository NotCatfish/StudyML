/**
 * StudyML Local-First Browser Vector & Lexical Retrieval Engine
 * Location: frontend/src/services/localVectorStore.ts
 *
 * Implements high-performance client-side semantic retrieval over student private notes.
 * - Float32Array SIMD-friendly Cosine Similarity with epsilon division-by-zero defense.
 * - Instant in-memory Lexical BM25 ranker for zero-cold-start fallback.
 * - IndexedDB v2 "note_vector_chunks" store with cascade lifecycle.
 * - 100% Client-Side: Zero private notes or vectors are ever transmitted across the network.
 */

import { openDB, IDBPDatabase } from 'idb';
import { SubjectSlug } from '../types';

export const NOTES_DB_NAME = 'studyml_notes_db';
export const NOTES_DB_VERSION = 2;
export const VECTOR_STORE_NAME = 'note_vector_chunks';
export const NOTES_STORE_NAME = 'local_notes';

export interface VectorChunk {
  id: string; // `${noteId}_chunk_${chunkIndex}`
  noteId: string;
  noteTitle: string;
  subject: SubjectSlug;
  unit: number;
  chunkIndex: number;
  text: string;
  wordCount: number;
  termFrequencies: Record<string, number>;
  vector?: number[];
  updatedAt: number;
}

export interface NoteSearchResult {
  noteId: string;
  noteTitle: string;
  unit: number;
  chunkIndex: number;
  text: string;
  score: number;
  matchType: 'dense' | 'lexical' | 'hybrid';
}

/**
 * Initializes and upgrades the IndexedDB database to Version 2.
 */
export async function getVectorDb(): Promise<IDBPDatabase> {
  return openDB(NOTES_DB_NAME, NOTES_DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        if (!db.objectStoreNames.contains(NOTES_STORE_NAME)) {
          const notesStore = db.createObjectStore(NOTES_STORE_NAME, { keyPath: 'id' });
          notesStore.createIndex('subject', 'subject');
          notesStore.createIndex('subject_unit', ['subject', 'unit']);
        }
      }
      if (oldVersion < 2) {
        if (!db.objectStoreNames.contains(VECTOR_STORE_NAME)) {
          const vectorStore = db.createObjectStore(VECTOR_STORE_NAME, { keyPath: 'id' });
          vectorStore.createIndex('noteId', 'noteId');
          vectorStore.createIndex('subject', 'subject');
          vectorStore.createIndex('subject_unit', ['subject', 'unit']);
        }
      }
    },
  });
}

/**
 * High-performance Cosine Similarity over Float32Array or number arrays.
 * Employs an epsilon guard (1e-12) to mathematically prevent NaN on zero-norm vectors.
 */
export function cosineSimilarity(
  a: Float32Array | number[],
  b: Float32Array | number[]
): number {
  const len = a.length;
  if (len === 0 || len !== b.length) return 0.0;

  let dot = 0.0;
  let normA = 0.0;
  let normB = 0.0;

  for (let i = 0; i < len; i++) {
    const ai = a[i];
    const bi = b[i];
    dot += ai * bi;
    normA += ai * ai;
    normB += bi * bi;
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB) + 1e-12;
  return dot / denom;
}

/**
 * Clean tokenizer: extracts lowercase alphanumeric tokens, stripping markdown formatting.
 */
export function tokenizeText(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[#*`_~\[\]()\\<>{}+=|\-:;,".?!/]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1);
}

/**
 * Computes term frequencies for a token list.
 */
export function computeTermFrequencies(tokens: string[]): Record<string, number> {
  const tf: Record<string, number> = {};
  for (const token of tokens) {
    tf[token] = (tf[token] || 0) + 1;
  }
  return tf;
}

/**
 * Splits a note into semantically bounded chunks (<= maxWords, with overlap).
 * Preserves header context whenever possible.
 */
export function chunkNoteText(
  title: string,
  content: string,
  maxWords: number = 200,
  overlap: number = 30
): Array<{ text: string; wordCount: number; chunkIndex: number }> {
  const paragraphs = content
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) {
    const singleTokens = content.trim().split(/\s+/).filter(Boolean);
    return [
      {
        text: `[${title}]\n${content.trim()}`,
        wordCount: singleTokens.length,
        chunkIndex: 0,
      },
    ];
  }

  const chunks: Array<{ text: string; wordCount: number; chunkIndex: number }> = [];
  let currentWords: string[] = [];
  let chunkIdx = 0;

  for (const para of paragraphs) {
    const paraWords = para.split(/\s+/).filter(Boolean);

    if (currentWords.length + paraWords.length > maxWords && currentWords.length > 0) {
      const chunkBody = currentWords.join(' ');
      chunks.push({
        text: `[${title}]\n${chunkBody}`,
        wordCount: currentWords.length,
        chunkIndex: chunkIdx++,
      });

      // Retain sliding overlap window
      currentWords = currentWords.slice(-overlap).concat(paraWords);
    } else {
      currentWords = currentWords.concat(paraWords);
    }
  }

  if (currentWords.length > 0) {
    const chunkBody = currentWords.join(' ');
    chunks.push({
      text: `[${title}]\n${chunkBody}`,
      wordCount: currentWords.length,
      chunkIndex: chunkIdx++,
    });
  }

  return chunks;
}

/**
 * BM25 Lexical Scoring Function for client-side ranking.
 * k1 = 1.2 (term frequency saturation), b = 0.75 (document length normalization).
 */
export function computeBM25Score(
  queryTerms: string[],
  docTermFreqs: Record<string, number>,
  docWordCount: number,
  avgDocWordCount: number,
  totalDocs: number,
  docFrequencies: Record<string, number>,
  k1 = 1.2,
  b = 0.75
): number {
  if (totalDocs === 0 || queryTerms.length === 0) return 0.0;
  let score = 0.0;

  const lenNorm = 1 - b + b * (docWordCount / (avgDocWordCount || 1));

  for (const term of queryTerms) {
    const tf = docTermFreqs[term] || 0;
    if (tf === 0) continue;

    const df = docFrequencies[term] || 1;
    // Smoothed Robertson-Spärck Jones IDF
    const idf = Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5));
    const tfComponent = (tf * (k1 + 1)) / (tf + k1 * lenNorm);

    score += Math.max(0, idf * tfComponent);
  }

  return score;
}

/**
 * Indexes a student note into chunks inside IndexedDB.
 * Optionally accepts an embedding generator function.
 */
export async function indexNote(
  note: {
    id: string;
    title: string;
    content: string;
    subject: SubjectSlug;
    unit: number;
  },
  embeddingFn?: (text: string) => Promise<number[]>
): Promise<VectorChunk[]> {
  const db = await getVectorDb();
  await deleteNoteVectors(note.id);

  const rawChunks = chunkNoteText(note.title, note.content, 200, 30);
  const vectorChunks: VectorChunk[] = [];
  const now = Date.now();

  for (const raw of rawChunks) {
    const tokens = tokenizeText(raw.text);
    const tf = computeTermFrequencies(tokens);

    let vector: number[] | undefined = undefined;
    if (embeddingFn) {
      try {
        vector = await embeddingFn(raw.text);
      } catch (err) {
        console.warn('Local embedding generation failed for chunk; falling back to lexical:', err);
      }
    }

    const chunkRecord: VectorChunk = {
      id: `${note.id}_chunk_${raw.chunkIndex}`,
      noteId: note.id,
      noteTitle: note.title,
      subject: note.subject,
      unit: note.unit,
      chunkIndex: raw.chunkIndex,
      text: raw.text,
      wordCount: raw.wordCount,
      termFrequencies: tf,
      vector,
      updatedAt: now,
    };

    vectorChunks.push(chunkRecord);
  }

  const tx = db.transaction(VECTOR_STORE_NAME, 'readwrite');
  for (const chunk of vectorChunks) {
    await tx.store.put(chunk);
  }
  await tx.done;

  return vectorChunks;
}

/**
 * Cascade deletes all vector chunks associated with a given noteId.
 */
export async function deleteNoteVectors(noteId: string): Promise<void> {
  const db = await getVectorDb();
  const tx = db.transaction(VECTOR_STORE_NAME, 'readwrite');
  const index = tx.store.index('noteId');
  let cursor = await index.openCursor(noteId);

  while (cursor) {
    await cursor.delete();
    cursor = await cursor.continue();
  }

  await tx.done;
}

/**
 * Searches student private notes inside IndexedDB.
 * Executes Dense Vector Cosine search if vectors exist, or instant BM25 lexical ranking.
 */
export async function searchLocalNotes(
  query: string,
  subject: SubjectSlug,
  unit?: number,
  topK: number = 3,
  queryVector?: number[]
): Promise<NoteSearchResult[]> {
  const db = await getVectorDb();
  const allChunks: VectorChunk[] = await db.getAllFromIndex(VECTOR_STORE_NAME, 'subject', subject);

  const candidateChunks =
    unit !== undefined && unit > 0
      ? allChunks.filter((c) => c.unit === unit)
      : allChunks;

  if (candidateChunks.length === 0) {
    return [];
  }

  const queryTerms = tokenizeText(query);
  const hasDenseQuery = queryVector && queryVector.length > 0;
  const hasDenseChunks = candidateChunks.some((c) => c.vector && c.vector.length > 0);

  // Path A: Dense Semantic Cosine Search (if dense vectors available)
  if (hasDenseQuery && hasDenseChunks) {
    const scored: NoteSearchResult[] = candidateChunks
      .filter((c) => c.vector && c.vector.length === queryVector.length)
      .map((chunk) => {
        const score = cosineSimilarity(queryVector, chunk.vector!);
        return {
          noteId: chunk.noteId,
          noteTitle: chunk.noteTitle,
          unit: chunk.unit,
          chunkIndex: chunk.chunkIndex,
          text: chunk.text,
          score,
          matchType: 'dense' as const,
        };
      })
      .filter((item) => item.score > 0.15)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);

    if (scored.length > 0) {
      return scored;
    }
  }

  // Path B: Instant BM25 Lexical Ranking (Zero-Cold-Start Fallback)
  if (queryTerms.length === 0) return [];

  const totalDocs = candidateChunks.length;
  const avgDocWordCount =
    candidateChunks.reduce((acc, c) => acc + c.wordCount, 0) / totalDocs;

  // Calculate document frequencies
  const docFrequencies: Record<string, number> = {};
  for (const term of queryTerms) {
    let count = 0;
    for (const chunk of candidateChunks) {
      if ((chunk.termFrequencies[term] || 0) > 0) {
        count++;
      }
    }
    docFrequencies[term] = count;
  }

  const scored: NoteSearchResult[] = candidateChunks
    .map((chunk) => {
      const score = computeBM25Score(
        queryTerms,
        chunk.termFrequencies,
        chunk.wordCount,
        avgDocWordCount,
        totalDocs,
        docFrequencies
      );

      return {
        noteId: chunk.noteId,
        noteTitle: chunk.noteTitle,
        unit: chunk.unit,
        chunkIndex: chunk.chunkIndex,
        text: chunk.text,
        score,
        matchType: 'lexical' as const,
      };
    })
    .filter((item) => item.score > 0.05)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return scored;
}

/**
 * Formats retrieved note search results into a clean markdown context block.
 */
export function formatRetrievedNotesBlock(results: NoteSearchResult[]): string {
  if (results.length === 0) return '';

  const entries = results.map(
    (r, idx) =>
      `[Private Note ${idx + 1}: ${r.noteTitle} | Unit ${r.unit} | Match: ${r.matchType} (${r.score.toFixed(2)})]\n${r.text}`
  );

  return `### 1. Private Student Notes (Personal Course Context - Local):\n${entries.join('\n\n')}`;
}
