import type { EntityGraphData } from './entityGraph'

/**
 * FILL SLOT: load the entity graph for a given scope.
 *
 * Fetch (or assemble) the domain's entity types + relationships and return them
 * in the EntityGraphData shape. The viewer (TwinGraph) calls this with the
 * current scope id (session, workspace, dataset — whatever the app uses).
 * Throwing 'API error: 404' (or returning empty object_types) makes the viewer
 * show its friendly "nothing to visualize yet" empty state.
 */
export async function getEntityGraph(scopeId: string): Promise<EntityGraphData> {
  const res = await fetch(`/api/graph/${scopeId}`)
  if (!res.ok) throw new Error(`API error: ${res.status}`)
  return res.json()
}
