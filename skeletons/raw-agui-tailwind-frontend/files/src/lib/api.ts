/**
 * REST client base for {{project_name}}.
 *
 * Ships the generic pieces every app needs: a session-scoped fetch wrapper, the
 * chat endpoint, and session CRUD. Domain endpoints (e.g. graph/data/report
 * routes) are added by the builder agent in a sibling module or appended here —
 * always going through `apiFetch` so the X-Session-Id header is attached.
 */
import { sessionHeaders } from './session'

const API_BASE = '/api'

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = { ...(init.headers as Record<string, string>), ...sessionHeaders() }
  return fetch(`${API_BASE}${path}`, { ...init, headers })
}

export async function apiJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await apiFetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers as Record<string, string>) },
  })
  if (!res.ok) throw new Error(`API ${path} failed: ${res.status}`)
  return (await res.json()) as T
}

export interface SessionSummary {
  session_id: string
  phase?: string
  created_at?: string
}

export async function createSession(): Promise<{ session_id: string }> {
  return apiJson('/session', { method: 'POST' })
}

export async function listSessions(): Promise<SessionSummary[]> {
  return apiJson('/sessions')
}

export interface ChatResponse {
  session_id: string
  response: string
  phase?: string
}

export async function sendChat(message: string): Promise<ChatResponse> {
  return apiJson('/chat', { method: 'POST', body: JSON.stringify({ message }) })
}
