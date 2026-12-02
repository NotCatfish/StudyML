/**
 * StudyML Local Chat Session Store
 * Location: frontend/src/services/chatStore.ts
 *
 * Persists user chat sessions in browser local storage so sessions stay loaded
 * across refreshes and browser visits, with multi-session history, auto-titling,
 * renaming, switching, and deletion (Gemini / Antigravity style).
 *
 * Invariant: Empty sessions (0 messages sent) are NEVER saved to past conversations.
 */

import { ChatSession } from '../types';

const STORAGE_KEY_SESSIONS = 'studyml_chat_sessions_v1';
const STORAGE_KEY_ACTIVE_ID = 'studyml_active_chat_id_v1';

export function loadAllSessions(): ChatSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SESSIONS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Strictly filter out any sessions without sent messages
    const valid = parsed.filter(
      (s): s is ChatSession => !!s && Array.isArray(s.messages) && s.messages.length > 0
    );
    // If empty sessions were purged, re-save sanitized list to localStorage
    if (valid.length !== parsed.length) {
      saveAllSessions(valid);
    }
    return valid.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (err) {
    console.warn('Failed to load chat sessions from localStorage:', err);
    return [];
  }
}

export function saveAllSessions(sessions: ChatSession[]): void {
  try {
    // Only persist sessions with sent messages
    const valid = sessions.filter((s) => s && Array.isArray(s.messages) && s.messages.length > 0);
    localStorage.setItem(STORAGE_KEY_SESSIONS, JSON.stringify(valid));
  } catch (err) {
    console.warn('Failed to save chat sessions to localStorage:', err);
  }
}

export function getActiveSessionId(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY_ACTIVE_ID);
  } catch {
    return null;
  }
}

export function setActiveSessionId(id: string | null): void {
  try {
    if (id) {
      localStorage.setItem(STORAGE_KEY_ACTIVE_ID, id);
    } else {
      localStorage.removeItem(STORAGE_KEY_ACTIVE_ID);
    }
  } catch (err) {
    console.warn('Failed to set active chat session ID:', err);
  }
}

/**
 * Creates an in-memory draft session.
 * Does NOT persist to localStorage until the user sends their first message.
 */
export function createDraftSession(context: string = 'All Subjects'): ChatSession {
  return {
    id: 'chat_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
    title: 'New Conversation',
    context,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: [],
  };
}

export const createNewSession = createDraftSession;

export function saveOrUpdateSession(session: ChatSession): ChatSession[] {
  // Strictly only persist sessions that have at least one message
  if (!session.messages || session.messages.length === 0) {
    return loadAllSessions();
  }

  const sessions = loadAllSessions();
  const idx = sessions.findIndex((s) => s.id === session.id);
  if (idx >= 0) {
    sessions[idx] = { ...session, updatedAt: Date.now() };
  } else {
    sessions.unshift({ ...session, updatedAt: Date.now() });
  }
  saveAllSessions(sessions);
  return sessions;
}

export function renameSessionInStore(id: string, newTitle: string): ChatSession[] {
  const trimmed = newTitle.trim();
  if (!trimmed) return loadAllSessions();
  const sessions = loadAllSessions();
  const idx = sessions.findIndex((s) => s.id === id);
  if (idx >= 0) {
    sessions[idx] = { ...sessions[idx], title: trimmed, updatedAt: Date.now() };
    saveAllSessions(sessions);
  }
  return sessions;
}

export function deleteSessionFromStore(id: string): ChatSession[] {
  const sessions = loadAllSessions().filter((s) => s.id !== id);
  saveAllSessions(sessions);
  const activeId = getActiveSessionId();
  if (activeId === id) {
    const nextActive = sessions.length > 0 ? sessions[0].id : null;
    setActiveSessionId(nextActive);
  }
  return sessions;
}

export function clearAllSessionsFromStore(): void {
  try {
    localStorage.removeItem(STORAGE_KEY_SESSIONS);
    localStorage.removeItem(STORAGE_KEY_ACTIVE_ID);
  } catch (err) {
    console.warn('Failed to clear chat sessions:', err);
  }
}

export function deriveTitleFromMessage(content: string): string {
  const cleaned = content.replace(/^#+\s*/, '').replace(/\n+/g, ' ').trim();
  if (cleaned.length <= 36) return cleaned;
  return cleaned.slice(0, 36).trim() + '...';
}
