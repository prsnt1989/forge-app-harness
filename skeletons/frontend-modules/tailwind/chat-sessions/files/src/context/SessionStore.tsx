/**
 * Multi-session chat store (useSyncExternalStore).
 *
 * Keeps a map of chat sessions keyed by a session id so the UI can hold several
 * conversations at once and switch between them. Each session carries its message
 * list plus a bit of transient UI state (loading, last agent result). This is an
 * external store (not React state) so any component can read/mutate it and
 * re-render via `useSessionVersion()` without prop-drilling.
 *
 * Pairs with the `chat-tailwind` panel: render `getSession(id).messages`, call
 * `updateSession(id, …)` on send/receive. Persistence across reloads is layered
 * on top in src/lib/chatHistory.ts (localStorage or the backend /api/session store).
 */
import {
  createContext,
  useContext,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

/** A single chat message. Kept minimal; extend per app if needed. */
export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

/** Optional structured payload attached to an assistant turn. */
export interface AgentResult {
  content: string;
  presentation: Record<string, unknown> | null;
}

export interface SessionData {
  messages: ChatMessage[];
  sessionId: string | undefined;
  loading: boolean;
  agentResult: AgentResult | null;
  showAgentResult: boolean;
  title: string;
  updatedAt: number;
}

const emptySession: SessionData = {
  messages: [],
  sessionId: undefined,
  loading: false,
  agentResult: null,
  showAgentResult: false,
  title: 'New conversation',
  updatedAt: 0,
};

export interface SessionSummary {
  id: string;
  title: string;
  updatedAt: number;
  messageCount: number;
}

type Listener = () => void;

class SessionStoreImpl {
  private sessions: Record<string, SessionData> = {};
  private version = 0;
  private listeners = new Set<Listener>();

  getSession(id: string): SessionData {
    return this.sessions[id] || emptySession;
  }

  hasSession(id: string): boolean {
    return id in this.sessions;
  }

  updateSession(id: string, updater: (prev: SessionData) => SessionData) {
    const prev = this.sessions[id] || { ...emptySession, sessionId: id };
    this.sessions[id] = { ...updater(prev), updatedAt: Date.now() };
    this.emit();
  }

  /** Create (or reset) a session and return its id. */
  newSession(id: string, init?: Partial<SessionData>) {
    this.sessions[id] = { ...emptySession, sessionId: id, updatedAt: Date.now(), ...init };
    this.emit();
    return id;
  }

  clearSession(id: string) {
    this.sessions[id] = { ...emptySession, sessionId: id };
    this.emit();
  }

  deleteSession(id: string) {
    delete this.sessions[id];
    this.emit();
  }

  listSessions(): SessionSummary[] {
    return Object.entries(this.sessions)
      .map(([id, s]) => ({
        id,
        title: s.title,
        updatedAt: s.updatedAt,
        messageCount: s.messages.length,
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getVersion() {
    return this.version;
  }

  private emit() {
    this.version++;
    this.listeners.forEach((l) => l());
  }
}

const store = new SessionStoreImpl();

const SessionStoreContext = createContext(store);

export function SessionStoreProvider({ children }: { children: ReactNode }) {
  return (
    <SessionStoreContext.Provider value={store}>
      {children}
    </SessionStoreContext.Provider>
  );
}

export function useSessionStore() {
  return useContext(SessionStoreContext);
}

/** Subscribe to any store mutation; returns a monotonically increasing version. */
export function useSessionVersion() {
  const s = useContext(SessionStoreContext);
  return useSyncExternalStore(
    (cb) => s.subscribe(cb),
    () => s.getVersion()
  );
}
