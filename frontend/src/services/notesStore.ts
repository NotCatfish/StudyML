/**
 * StudyML Local-First Private Student Notes Storage
 * Location: frontend/src/services/notesStore.ts
 *
 * Stores private student notes strictly inside browser IndexedDB.
 * Integrates with localVectorStore for automatic chunking, indexing, and cascade deletion.
 * Private notes are NEVER transmitted to the backend server.
 */

import { SubjectSlug } from '../types';
import {
  getVectorDb,
  NOTES_STORE_NAME,
  indexNote,
  deleteNoteVectors,
  searchLocalNotes,
  formatRetrievedNotesBlock,
  NoteSearchResult,
} from './localVectorStore';

export interface LocalNote {
  id: string;
  subject: SubjectSlug;
  unit: number;
  title: string;
  content: string;
  updatedAt: number;
}

export async function saveLocalNote(
  note: Omit<LocalNote, 'id' | 'updatedAt'> & { id?: string },
  embeddingFn?: (text: string) => Promise<number[]>
): Promise<LocalNote> {
  const db = await getVectorDb();
  const fullNote: LocalNote = {
    ...note,
    id: note.id || `note_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    updatedAt: Date.now(),
  };

  // 1. Persist master note in local_notes store
  await db.put(NOTES_STORE_NAME, fullNote);

  // 2. Cascade index into note_vector_chunks store
  await indexNote(fullNote, embeddingFn);

  return fullNote;
}

export async function getLocalNotes(subject: SubjectSlug, unit?: number): Promise<LocalNote[]> {
  const db = await getVectorDb();
  const allNotes: LocalNote[] = await db.getAllFromIndex(NOTES_STORE_NAME, 'subject', subject);
  if (unit !== undefined && unit > 0) {
    return allNotes.filter((n) => n.unit === unit);
  }
  return allNotes;
}

export async function deleteLocalNote(id: string): Promise<void> {
  const db = await getVectorDb();
  // 1. Delete master note
  await db.delete(NOTES_STORE_NAME, id);

  // 2. Cascade delete all child vector chunks
  await deleteNoteVectors(id);
}

/**
 * Legacy formatter for raw un-retrieved notes (if needed).
 */
export function formatLocalNotesBlock(notes: LocalNote[]): string {
  if (notes.length === 0) return '';
  const entries = notes.map(
    (n) => `[Private Note: ${n.title} | Unit: ${n.unit}]\n${n.content}`
  );
  return `### 1. Private Student Notes (Personal Course Context - Local):\n${entries.join('\n\n')}`;
}

/**
 * Primary contextual retrieval entry point:
 * Queries local vector/lexical index when a query is provided; falls back gracefully.
 */
export async function getFormattedNotesForContext(
  subject: SubjectSlug,
  unit?: number,
  query?: string
): Promise<{ formattedBlock: string; matchedNotes: NoteSearchResult[] }> {
  if (query && query.trim()) {
    const matched = await searchLocalNotes(query.trim(), subject, unit, 3);
    if (matched.length > 0) {
      return {
        formattedBlock: formatRetrievedNotesBlock(matched),
        matchedNotes: matched,
      };
    }
  }

  // Fallback: If no query or no matches, return empty block
  return {
    formattedBlock: '',
    matchedNotes: [],
  };
}

export { searchLocalNotes, formatRetrievedNotesBlock };
export type { NoteSearchResult };
