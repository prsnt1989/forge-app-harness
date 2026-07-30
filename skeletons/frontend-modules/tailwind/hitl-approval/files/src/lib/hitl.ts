/**
 * Shared types + helpers for the human-in-the-loop (HITL) surfaces:
 * approval dialog, agent-activity feed, skills panel, and phase timeline.
 *
 * These shapes line up with an AG-UI style pipeline stream (STEP/CUSTOM events
 * and RUN_FINISHED interrupts). If the app already ships an agui client that
 * defines PendingInterrupt / AgentActivity, import from there instead and delete
 * the duplicated types below.
 */

/** A paused-pipeline interrupt the user must resolve (approve / deny). */
export interface PendingInterrupt {
  id: string
  reason?: string
  responseSchema?: unknown
  data: {
    session_id: string
    kind: string
    title: string
    detail: string
    tables?: string[]
  }
}

/** One agent's step within a phase, streamed as it runs. */
export interface AgentActivity {
  session_id: string
  phase: string
  agent: string
  status: string
  detail?: string
}

/** A registered agent skill, optionally scoped to one or more phases. */
export interface SkillInfo {
  name: string
  description: string
  phase: string | null
  phases?: string[]
}

/** Fetch the agent skills registry. Adjust the path to the app's endpoint. */
export async function listSkills(): Promise<{ skills: SkillInfo[] }> {
  const res = await fetch('/api/skills')
  if (!res.ok) throw new Error(`API error: ${res.status}`)
  return res.json()
}
