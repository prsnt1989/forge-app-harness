/**
 * App-specific mapping from agent tool-calls to a route.
 *
 * FILL SLOT: replace the placeholder table below with this app's real tools and
 * routes. Return the path to navigate to when a given burst of tools ran, or
 * `null` to stay on the current page (e.g. detail-lookup tools that only open a
 * drawer should return null). The generic bus (src/lib/eventBus.ts) imports this
 * and drives debounced navigation from it.
 */

export interface ToolCall {
  name: string
  args: Record<string, unknown>
}

export function resolveNavigation(tools: ToolCall[]): string | null {
  const names = new Set(tools.map((t) => t.name))

  // Example wiring — replace with real tool names and routes:
  //   if (names.has('generate_report')) return '/reports'
  //   if (names.has('run_scenario')) return '/scenario-planner'
  //   if (names.has('get_entity_detail')) return null // drawer-only, no nav
  void names

  return null
}
