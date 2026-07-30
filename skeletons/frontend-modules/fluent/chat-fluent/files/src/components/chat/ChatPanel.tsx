import { useEffect, useRef, useCallback } from 'react'
import { CopilotChat, AssistantMessage as DefaultAssistantMessage } from '@copilotkit/react-ui'
import { useRenderToolCall } from '@copilotkit/react-core'
import '@copilotkit/react-ui/styles.css'
import './copilotkit-overrides.css'
import {
  SEND_CHAT_MESSAGE_EVENT,
  consumePendingChatMessage,
  dispatchToolStart,
  dispatchToolComplete,
} from '@/lib/eventBus'
import { TOOLS } from '@/lib/agentTools'

// CopilotKit occasionally leaves inline citation tokens in streamed content;
// strip them before rendering.
const CITATION_RE = /citeturn\d+\w*\d*/g

function CleanAssistantMessage(props: any) {
  if (props.message?.content) {
    const cleaned = { ...props.message, content: props.message.content.replace(CITATION_RE, '') }
    return <DefaultAssistantMessage {...props} message={cleaned} />
  }
  return <DefaultAssistantMessage {...props} />
}

function SuggestionChips({ suggestions, onSuggestionClick, isLoading }: any) {
  if (!suggestions?.length || isLoading) return null
  return (
    <div className="app-chat-suggestions">
      {suggestions.map((s: any, i: number) => (
        <button
          key={i}
          className="app-chat-suggestion-chip"
          onClick={() => onSuggestionClick(s.message)}
        >
          {s.title}
        </button>
      ))}
    </div>
  )
}

/**
 * Registers a render callback per agent tool. As each tool-call streams, it
 * dispatches event-bus tool-start / tool-complete events (so navigation and
 * detail drawers can react) and shows an inline progress row.
 */
function ToolRenderers() {
  for (const tool of TOOLS) {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useRenderToolCall({
      name: tool.name,
      description: tool.description,
      render: (props: any) => {
        const status = props.status as string
        const args = (props.args || {}) as Record<string, unknown>
        const toolCallId = (props.toolCallId || props.name || '') as string
        const done = status === 'complete'

        if (!done && toolCallId) dispatchToolStart(toolCallId, tool.name, args)
        if (done && toolCallId) dispatchToolComplete(toolCallId, tool.name, args)

        const { bg, accent } = tool.color

        return (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '7px 12px',
              margin: '3px 0',
              borderRadius: 8,
              borderLeft: `3px solid ${done ? '#2e7d32' : accent}`,
              background: done ? '#f0f7f0' : bg,
              fontSize: 13,
              color: done ? '#2e7d32' : '#444',
              transition: 'all 0.3s ease',
            }}
          >
            <span style={{ fontSize: 14, minWidth: 18, textAlign: 'center' }}>
              {done ? '✓' : '⏳'}
            </span>
            <span
              style={{
                fontWeight: 600,
                fontSize: 11,
                textTransform: 'uppercase',
                color: done ? '#2e7d32' : accent,
                letterSpacing: '0.4px',
                minWidth: 110,
                whiteSpace: 'nowrap',
              }}
            >
              {tool.agent}
            </span>
            <span style={{ color: done ? '#2e7d32' : '#555' }}>{tool.label}</span>
          </div>
        )
      },
    })
  }

  return null
}

interface Props {
  title?: string
  placeholder?: string
  initial?: string
}

export function ChatPanel({
  title = 'Assistant',
  placeholder = 'Ask a question…',
  initial = 'How can I help?',
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)

  // Programmatically inject a message into the CopilotChat composer and submit.
  // CopilotKit owns the textarea, so we set its value via the native setter and
  // dispatch input/submit events; retried a few times while the chat mounts.
  const submitMessage = useCallback((message: string) => {
    const trySubmit = (attempts: number) => {
      if (attempts <= 0) return
      const container = containerRef.current
      if (!container) {
        setTimeout(() => trySubmit(attempts - 1), 300)
        return
      }

      const textarea = container.querySelector('textarea') as HTMLTextAreaElement | null
      if (!textarea) {
        setTimeout(() => trySubmit(attempts - 1), 300)
        return
      }

      const nativeSetter = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        'value'
      )?.set
      nativeSetter?.call(textarea, message)

      const tracker = (textarea as any)._valueTracker
      if (tracker) tracker.setValue('')

      textarea.dispatchEvent(new Event('input', { bubbles: true }))

      setTimeout(() => {
        const form = textarea.closest('form')
        if (form) {
          form.requestSubmit()
        } else {
          textarea.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: 'Enter',
              code: 'Enter',
              keyCode: 13,
              which: 13,
              bubbles: true,
              cancelable: true,
            })
          )
        }
      }, 300)
    }

    trySubmit(30)
  }, [])

  useEffect(() => {
    const pending = consumePendingChatMessage()
    if (pending) submitMessage(pending)
  }, [submitMessage])

  useEffect(() => {
    const handler = (e: Event) => {
      const msg = (e as CustomEvent).detail?.message
      if (msg) submitMessage(msg)
    }
    window.addEventListener(SEND_CHAT_MESSAGE_EVENT, handler)
    return () => window.removeEventListener(SEND_CHAT_MESSAGE_EVENT, handler)
  }, [submitMessage])

  return (
    <div
      ref={containerRef}
      style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, overflow: 'hidden' }}
    >
      <ToolRenderers />
      <CopilotChat
        labels={{ title, placeholder, initial }}
        className="app-chat"
        AssistantMessage={CleanAssistantMessage}
        suggestions="auto"
        RenderSuggestionsList={SuggestionChips}
      />
    </div>
  )
}
