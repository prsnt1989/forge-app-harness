import { useEffect, useRef, useCallback } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { resolveNavigation, type ToolCall } from './agentNavigation'

/**
 * Agent -> UI event bus.
 *
 * The chat layer dispatches window CustomEvents as agent tool-calls start and
 * finish; UI surfaces (navigation, detail drawers, twin focus, ...) subscribe.
 * All events are namespaced under the app slug so multiple apps on a page don't
 * collide.
 */
const NS = 'app'

export const TOOL_COMPLETE_EVENT = `${NS}:tool-complete`
export const TOOL_START_EVENT = `${NS}:tool-start`
export const ACTIONS_SUGGESTED_EVENT = `${NS}:actions-suggested`
export const SEND_CHAT_MESSAGE_EVENT = `${NS}:send-chat-message`

// ---------------------------------------------------------------------------
// Pending chat message + side-effect suppression
// ---------------------------------------------------------------------------

let _pendingChatMessage: string | null = null

// When set, the agent tool burst triggered by this message keeps its answer in
// the chat only — it will NOT auto-navigate to a page AND will NOT open a detail
// drawer. Used by "Ask about this node/entity" affordances. This is a
// non-destructive, time-windowed flag so ALL readers (navigation flush + any
// drawer bridge) can peek it during the same burst.
let _suppressSideEffects = false
let _suppressTimer: ReturnType<typeof setTimeout> | null = null

export function setPendingChatMessage(msg: string, opts?: { suppressNavigation?: boolean }) {
  _pendingChatMessage = msg
  if (_suppressTimer) {
    clearTimeout(_suppressTimer)
    _suppressTimer = null
  }
  if (opts?.suppressNavigation) {
    _suppressSideEffects = true
    // Safety valve: never leave side-effects suppressed indefinitely.
    _suppressTimer = setTimeout(() => {
      _suppressSideEffects = false
    }, 8000)
  } else {
    // A normal (non-suppressed) message re-enables navigation + drawer.
    _suppressSideEffects = false
  }
  window.dispatchEvent(new CustomEvent(SEND_CHAT_MESSAGE_EVENT, { detail: { message: msg } }))
}

export function consumePendingChatMessage(): string | null {
  const msg = _pendingChatMessage
  _pendingChatMessage = null
  return msg
}

/** Non-destructive peek — true while a chat-only burst is in flight. */
export function isSuppressingSideEffects(): boolean {
  return _suppressSideEffects
}

// ---------------------------------------------------------------------------
// Tool-call dispatch + de-dupe
// ---------------------------------------------------------------------------

const _dispatchedStarts = new Set<string>()
const _dispatchedCompletes = new Set<string>()

/** Clear the tool-call de-dupe sets when starting a new chat session. */
export function resetChatState() {
  _dispatchedStarts.clear()
  _dispatchedCompletes.clear()
}

export function dispatchToolStart(toolCallId: string, name: string, args: Record<string, unknown>) {
  if (_dispatchedStarts.has(toolCallId)) return
  _dispatchedStarts.add(toolCallId)
  window.dispatchEvent(new CustomEvent(TOOL_START_EVENT, { detail: { toolCallId, name, args } }))
}

export function dispatchToolComplete(toolCallId: string, name: string, args: Record<string, unknown>) {
  if (_dispatchedCompletes.has(toolCallId)) return
  _dispatchedCompletes.add(toolCallId)
  window.dispatchEvent(new CustomEvent(TOOL_COMPLETE_EVENT, { detail: { toolCallId, name, args } }))
}

// ---------------------------------------------------------------------------
// Debounced agent-driven navigation
// ---------------------------------------------------------------------------

/**
 * Listens for TOOL_COMPLETE_EVENT bursts and, once the burst settles, routes to
 * the page implied by the tools that ran. The intent-to-route mapping lives in
 * the app-specific `resolveNavigation` (src/lib/agentNavigation.ts).
 */
export function useAgentNavigation() {
  const navigate = useNavigate()
  const location = useLocation()
  const pendingRef = useRef<ToolCall[]>([])
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const navigateRef = useRef(navigate)
  const locationRef = useRef(location)
  const navigatedRef = useRef(false)

  useEffect(() => {
    navigateRef.current = navigate
  }, [navigate])
  useEffect(() => {
    locationRef.current = location
  }, [location])

  // Reset the navigation lock when the user manually navigates (clicks nav).
  useEffect(() => {
    navigatedRef.current = false
  }, [location.pathname])

  const flush = useCallback(() => {
    const tools = pendingRef.current
    pendingRef.current = []
    if (tools.length === 0) return
    if (navigatedRef.current) return

    // A suppressed message answers in chat only.
    if (isSuppressingSideEffects()) return

    const target = resolveNavigation(tools)
    if (!target) return

    const loc = locationRef.current
    const current = loc.pathname + loc.search
    if (target === current) return

    navigatedRef.current = true
    navigateRef.current(target)
  }, [])

  useEffect(() => {
    const completeHandler = (e: Event) => {
      // Tolerate a fill-slot ToolCall that omits `args` — the shipped agentNavigation.ts
      // contract keeps it, but degrade gracefully rather than break the build if not.
      const detail = (e as CustomEvent).detail as { name: string; args?: Record<string, unknown> }
      pendingRef.current.push({ name: detail.name, args: detail.args ?? {} })
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(flush, 600)
    }

    window.addEventListener(TOOL_COMPLETE_EVENT, completeHandler)
    return () => {
      window.removeEventListener(TOOL_COMPLETE_EVENT, completeHandler)
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [flush])
}
