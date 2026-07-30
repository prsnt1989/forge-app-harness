import { useEffect, useRef } from 'react'
import { useDetailDrawer } from '@/contexts/DetailDrawerContext'
import { TOOL_COMPLETE_EVENT, isSuppressingSideEffects } from '@/lib/eventBus'
import { DRAWER_TOOL_MAP } from './detailPanels'

/**
 * Bridges agent tool-complete events to the detail drawer. When a mapped tool
 * finishes, it opens the drawer for the matching entity kind + id. A chat-only
 * ("ask about this") burst is suppressed so it answers in the chat without
 * popping the drawer. Renders nothing.
 */
export function ToolEventBridge() {
  const { open } = useDetailDrawer()
  const openRef = useRef(open)
  openRef.current = open

  useEffect(() => {
    const handler = (e: Event) => {
      const { name, args } = (e as CustomEvent).detail as {
        name: string
        args: Record<string, unknown>
      }
      if (isSuppressingSideEffects()) return

      const mapping = DRAWER_TOOL_MAP[name]
      if (!mapping) return
      const id = args?.[mapping.idArg]
      if (id == null) return

      // defer so the drawer opens after the current render flush
      setTimeout(() => openRef.current(mapping.type, String(id)), 0)
    }
    window.addEventListener(TOOL_COMPLETE_EVENT, handler)
    return () => window.removeEventListener(TOOL_COMPLETE_EVENT, handler)
  }, [])

  return null
}
