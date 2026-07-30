/**
 * Chat history persistence (FILL-SLOT).
 *
 * Persists and lists chat sessions so the UI can switch between past
 * conversations across reloads. This default uses localStorage; swap the
 * implementation for the backend session store (GET /api/sessions, POST
 * /api/session) if you want history shared across devices — the function
 * signatures below are what the chat UI calls, so keep them stable.
 *
 * Works with the in-memory SessionStore (../context/SessionStore): rehydrate it
 * on load via `loadSession`, and call `saveSession` whenever messages change.
 */
import type { ChatMessage, SessionData } from '@/context/SessionStore';

const STORAGE_PREFIX = 'chat_session:';

export interface StoredSession {
  id: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
}

function key(id: string): string {
  return `${STORAGE_PREFIX}${id}`;
}

/** Persist a session's messages + title. */
export function saveSession(id: string, data: Pick<SessionData, 'messages' | 'title'>): void {
  try {
    const record: StoredSession = {
      id,
      title: data.title || deriveTitle(data.messages),
      updatedAt: Date.now(),
      messages: data.messages,
    };
    localStorage.setItem(key(id), JSON.stringify(record));
  } catch {
    /* storage full / unavailable — ignore */
  }
}

/** Load one stored session, or null if absent. */
export function loadSession(id: string): StoredSession | null {
  try {
    const raw = localStorage.getItem(key(id));
    return raw ? (JSON.parse(raw) as StoredSession) : null;
  } catch {
    return null;
  }
}

/** List all stored sessions, most recently updated first. */
export function listSessions(): StoredSession[] {
  const out: StoredSession[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) {
        const raw = localStorage.getItem(k);
        if (raw) out.push(JSON.parse(raw) as StoredSession);
      }
    }
  } catch {
    /* ignore */
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Start a new session id (mint a UUID). */
export function newSession(): string {
  return crypto.randomUUID();
}

/** Remove a stored session. */
export function deleteSession(id: string): void {
  try {
    localStorage.removeItem(key(id));
  } catch {
    /* ignore */
  }
}

function deriveTitle(messages: ChatMessage[]): string {
  const first = messages.find((m) => m.role === 'user');
  if (!first) return 'New conversation';
  return first.content.slice(0, 48) + (first.content.length > 48 ? '…' : '');
}
