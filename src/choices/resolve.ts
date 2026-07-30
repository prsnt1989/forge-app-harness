/**
 * Resolve a Choices object: apply defaults, load an on-disk agent-harness.json
 * override, apply interactive swaps (dot-path sets), and enforce coherence rules
 * that keep incompatible selections from being produced (e.g. Fluent kit pairs
 * with the CopilotKit bridge; raw AG-UI pairs with Tailwind).
 */
import { existsSync, readFileSync } from "node:fs";
import { DEFAULT_CHOICES } from "./catalog.js";
import { ChoicesSchema, type Choices, type Project } from "./schema.js";

/** Deep-merge plain objects (arrays and scalars replace). */
function deepMerge<T>(base: T, override: unknown): T {
  if (override === undefined || override === null) return base;
  if (typeof base !== "object" || base === null || Array.isArray(base)) return override as T;
  if (typeof override !== "object" || Array.isArray(override)) return override as T;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(override as Record<string, unknown>)) {
    out[k] = deepMerge((base as Record<string, unknown>)[k], v);
  }
  return out as T;
}

/** Build a fully-defaulted Choices from a project + optional partial override. */
export function buildChoices(project: Project, override?: unknown): Choices {
  const merged = deepMerge({ ...DEFAULT_CHOICES, project }, override ?? {});
  return applyCoherence(ChoicesSchema.parse(merged));
}

export function loadChoicesFile(path: string): unknown {
  if (!existsSync(path)) return undefined;
  return JSON.parse(readFileSync(path, "utf8"));
}

/** Set a dot-path (e.g. "generatedApp.frontend.uiKit") to a value, return a new Choices. */
export function setPath(choices: Choices, path: string, value: unknown): Choices {
  const clone: Choices = structuredClone(choices);
  const parts = path.split(".");
  let node: Record<string, unknown> = clone as unknown as Record<string, unknown>;
  for (let i = 0; i < parts.length - 1; i++) {
    node[parts[i]] ??= {};
    node = node[parts[i]] as Record<string, unknown>;
  }
  node[parts[parts.length - 1]] = value;
  return applyCoherence(ChoicesSchema.parse(clone));
}

/**
 * Coherence rules — the only place we couple otherwise-independent choices.
 * Keeps the UI kit and AG-UI transport paired the way the reference apps ship,
 * and derives module implications (graph kit → reactflow, skills → hitl-ish).
 */
export function applyCoherence(c: Choices): Choices {
  const fe = c.generatedApp.frontend;

  // UI kit ↔ transport pairing (only auto-correct the obvious mismatches).
  if (fe.uiKit === "fluent9" && fe.aguiTransport === "raw-agui-sse") {
    // Fluent apps in the references all use the CopilotKit bridge.
    fe.aguiTransport = "copilotkit-bridge";
  }
  if ((fe.uiKit === "tailwind" || fe.uiKit === "tailwind-shadcn") && fe.aguiTransport === "copilotkit-bridge") {
    // The Tailwind reference (ontology-builder) uses raw AG-UI.
    fe.aguiTransport = "raw-agui-sse";
  }

  return c;
}

/** Which frontend spine skeleton a Choices selects. */
export function frontendSkeletonFor(c: Choices): string {
  return c.generatedApp.frontend.aguiTransport === "copilotkit-bridge"
    ? "copilotkit-fluent-frontend"
    : "raw-agui-tailwind-frontend";
}

/** Which UI-kit track the frontend modules should be drawn from. */
export function uiTrackFor(c: Choices): "fluent" | "tailwind" {
  return c.generatedApp.frontend.uiKit === "fluent9" ? "fluent" : "tailwind";
}
