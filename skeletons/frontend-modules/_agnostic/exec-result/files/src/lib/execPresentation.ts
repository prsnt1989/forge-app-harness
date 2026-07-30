import { createContext, useContext, useState, useCallback, createElement, type ReactNode } from 'react'

/**
 * Structured agent-result contract.
 *
 * The agent returns a typed "executive presentation" — a headline, an optional
 * status pill, metric tiles, a data table, prioritized actions, and a narrative.
 * This module is transport/state only (no UI kit): the per-track modules render
 * an ExecutivePresentation into cards/tiles. Keep this the single source of truth
 * for the shape so backend, chat glue, and every renderer agree.
 */
export interface ExecutivePresentation {
  headline: string
  status?: { label: string; color: 'green' | 'amber' | 'red' | 'blue' }
  metrics?: { label: string; value: string; trend?: string; trendUp?: boolean }[]
  table?: { title: string; headers: string[]; rows: string[][] }
  actions?: { priority: 'high' | 'medium' | 'low'; text: string }[]
  narrative?: string
}

interface AgentResultContextType {
  presentation: ExecutivePresentation | null
  showResult: boolean
  setPresentation: (p: ExecutivePresentation | null) => void
  dismiss: () => void
}

const AgentResultContext = createContext<AgentResultContextType>({
  presentation: null,
  showResult: false,
  setPresentation: () => {},
  dismiss: () => {},
})

export function useAgentResult() {
  return useContext(AgentResultContext)
}

export function AgentResultProvider({ children }: { children: ReactNode }) {
  const [presentation, setRaw] = useState<ExecutivePresentation | null>(null)
  const [showResult, setShowResult] = useState(false)

  const setPresentation = useCallback((p: ExecutivePresentation | null) => {
    setRaw(p)
    setShowResult(!!p)
  }, [])

  const dismiss = useCallback(() => {
    setShowResult(false)
  }, [])

  // createElement (not JSX) keeps this file a plain .ts with no UI-kit imports.
  return createElement(
    AgentResultContext.Provider,
    { value: { presentation, showResult, setPresentation, dismiss } },
    children,
  )
}
