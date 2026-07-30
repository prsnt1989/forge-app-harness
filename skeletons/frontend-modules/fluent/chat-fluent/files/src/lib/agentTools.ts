/**
 * FILL SLOT: the agent tool registry the chat renders inline progress for.
 *
 * Each entry maps a backend tool name to a short agent label + a "working…"
 * status line and a color. When a tool-call for `name` streams in, the chat
 * shows a small progress row (and fires event-bus tool-start/complete events so
 * the rest of the UI — navigation, drawers — can react). Replace TOOLS with this
 * app's real tool names. Order does not matter.
 */
export interface AgentTool {
  name: string
  description: string
  /** Short agent name shown on the progress row. */
  agent: string
  /** In-progress status line. */
  label: string
  /** Row accent colors. */
  color: { bg: string; accent: string }
}

export const TOOLS: AgentTool[] = [
  // Example — replace with real tools:
  // {
  //   name: 'generate_report',
  //   description: 'Generate a report document',
  //   agent: 'Report Generator',
  //   label: 'Generating report…',
  //   color: { bg: '#f0f7f0', accent: '#2e7d32' },
  // },
]
