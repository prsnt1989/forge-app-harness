/**
 * Deterministic scaffold — copy the selected skeletons + prebuilt modules into the
 * output dir with params substituted. NO LLM. Reports every fill-slot the builder must
 * author and every module file it must NOT rewrite (reuse-first), plus the BuildGuard.
 *
 * Exposed to the opencode runtime via the `scaffold_app` tool (task T0). Frontend-track
 * coherence is enforced here before the copy so the spine skeleton + module track agree.
 */
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { SkeletonStore, scaffold, type ScaffoldReport } from "../scaffold/index.js";
import { mapToParams } from "../choices/mapToParams.js";
import { uiTrackFor, applyCoherence } from "../choices/resolve.js";
import type { Choices } from "../choices/schema.js";
import type { BuildGuard } from "../scaffold/index.js";
import { log } from "../util/logger.js";

export interface ScaffoldOutcome {
  report: ScaffoldReport;
  outputDir: string;
  guard: BuildGuard;
  /** The choices actually used to scaffold — after frontend-track coherence coercion.
   *  runBuild adopts these so the summary/ports/brief reflect what was really built. */
  choices: Choices;
}

/**
 * Resolve frontend module names to their track-specific catalog names.
 * The choices carry track-agnostic labels (e.g. "chat", "auth"); the store holds
 * concrete modules (e.g. "chat-tailwind", "auth-tailwind"). Prefer the
 * track-specific name; else accept a bare name ONLY if that module is a frontend
 * module (a same-named backend module — e.g. "auth" — must not be picked here).
 */
function isFrontend(store: SkeletonStore, name: string): boolean {
  return store.hasModule(name) && store.getModule(name).manifest.side === "frontend";
}

function resolveFrontendModules(store: SkeletonStore, names: string[], track: "fluent" | "tailwind"): string[] {
  const out: string[] = [];
  for (const n of names) {
    if (isFrontend(store, `${n}-${track}`)) out.push(`${n}-${track}`);
    else if (isFrontend(store, n)) out.push(n);
    else log.warn(`build: no frontend module "${n}" (track=${track}); skipping`);
  }
  return out;
}

/**
 * A frontend module is "fluent-coverable" if a fluent-track version exists, or the
 * bare module is itself fluent/agnostic (agnostic components carry no ui-kit-specific
 * imports). Tailwind-only modules import `@/lib/utils`/`@/lib/api` which the fluent
 * skeleton doesn't ship — so they are NOT fluent-coverable.
 */
function isFluentCoverable(store: SkeletonStore, name: string): boolean {
  if (isFrontend(store, `${name}-fluent`)) return true;
  if (store.hasModule(name)) {
    const m = store.getModule(name).manifest;
    if (m.side === "frontend" && (m.track === "fluent" || m.track === "agnostic")) return true;
  }
  return false;
}

/** The track a frontend module belongs to ("fluent" | "tailwind" | "agnostic"), or null. */
function moduleTrackOf(store: SkeletonStore, name: string): string | null {
  if (!store.hasModule(name)) return null;
  const m = store.getModule(name).manifest;
  return m.side === "frontend" ? m.track ?? "agnostic" : null;
}

/**
 * A module "belongs to" the final track when, resolved as it will be at scaffold time,
 * it lands on that track (or is agnostic). An explicit off-track suffix (e.g. the
 * literal `chat-fluent` on a tailwind app) does NOT belong — its own manifest track is
 * fluent. A bare name belongs if a `<name>-<track>` sibling exists or the bare module is
 * agnostic / already on-track.
 */
function belongsToTrack(store: SkeletonStore, name: string, track: "fluent" | "tailwind"): boolean {
  // If the selected name is itself a real frontend module, judge by ITS track.
  const own = moduleTrackOf(store, name);
  if (own !== null) return own === "agnostic" || own === track;
  // Otherwise it's a bare/agnostic label — belongs if a track sibling resolves on-track.
  if (isFrontend(store, `${name}-${track}`)) return true;
  return false;
}

/**
 * Enforce frontend-track coherence in TWO steps (the ui-kit↔module-track contract that
 * applyCoherence's ui-kit↔transport rule does not cover):
 *
 *  1. Pick the effective track. The fluent module track is sparse — auth/file-upload/
 *     hitl-approval/report-renderers exist only in tailwind and import `@/lib/utils`/
 *     `@/lib/api` the fluent skeleton lacks. If any selected module isn't fluent-coverable,
 *     downgrade the WHOLE frontend to the mature tailwind/raw-AG-UI stack.
 *  2. Normalize the module SET to that one track: drop modules that belong to the OTHER
 *     ui-kit track (e.g. `chat-fluent`/`detail-drawer` on a tailwind app) — resolveFrontendModules
 *     would otherwise bare-name-fall-back and paste an off-track component that can't compile.
 *     Agnostic modules and on-track modules are kept.
 *
 * Returns coherent choices + human notes for build.log.
 */
export function coerceFrontendTrack(store: SkeletonStore, choices: Choices): { choices: Choices; notes: string[] } {
  const notes: string[] = [];
  let next = choices;

  // Step 1 — downgrade fluent → tailwind when a needed module isn't fluent-coverable.
  if (uiTrackFor(next) === "fluent") {
    const uncovered = next.generatedApp.modules.frontend.filter((n) => !isFluentCoverable(store, n));
    if (uncovered.length > 0) {
      next = { ...next, generatedApp: { ...next.generatedApp, frontend: { ...next.generatedApp.frontend, uiKit: "tailwind" } } } as Choices;
      next = applyCoherence(next); // flips aguiTransport → raw-agui-sse
      notes.push(`downgraded fluent→tailwind: module(s) ${uncovered.join(", ")} have no fluent version (would import @/lib/utils/@/lib/api the fluent skeleton lacks)`);
    }
  }

  // Step 2 — drop off-track modules so the whole frontend is one coherent track.
  const track = uiTrackFor(next);
  const kept: string[] = [];
  const dropped: string[] = [];
  for (const n of next.generatedApp.modules.frontend) {
    if (belongsToTrack(store, n, track)) kept.push(n);
    else dropped.push(n);
  }
  if (dropped.length > 0) {
    next = { ...next, generatedApp: { ...next.generatedApp, modules: { ...next.generatedApp.modules, frontend: kept } } } as Choices;
    notes.push(`dropped off-track frontend module(s) ${dropped.join(", ")} (not available on the ${track} track)`);
  }

  for (const note of notes) log.warn(`build: ${note}`);
  return { choices: next, notes };
}

/** Stage 1: deterministic scaffold. Returns the report + the BuildGuard for stage 2.
 *  In "update" mode the copy is reconcile-only (never clobbers existing app files;
 *  only newly-selected modules land). */
export function runScaffold(
  choices: Choices,
  storeRoot?: string,
  opts: { mode?: "build" | "update"; personas?: unknown[]; journeys?: unknown[]; entities?: unknown[] } = {},
): ScaffoldOutcome {
  const store = new SkeletonStore(storeRoot).load();
  // Enforce frontend-track coherence BEFORE resolving skeletons/modules so the spine
  // skeleton and the module track agree (fluent apps needing tailwind-only modules are
  // downgraded to the tailwind/raw-AG-UI stack that ships their imports).
  const coerced = coerceFrontendTrack(store, choices);
  choices = coerced.choices;
  const coercionNotes = coerced.notes;
  const plan = mapToParams(choices);
  const track = uiTrackFor(choices);

  // Split declared modules into backend (side-checked) + frontend (track-resolved).
  const backend = choices.generatedApp.modules.backend.filter(
    (m) => store.hasModule(m) && store.getModule(m).manifest.side === "backend",
  );
  const frontend = resolveFrontendModules(store, choices.generatedApp.modules.frontend, track);

  const outputDir = resolve(choices.project.outputDir);
  const report = scaffold({
    store,
    targetRoot: outputDir,
    skeletons: plan.skeletons,
    modules: [...backend, ...frontend],
    params: plan.params,
    noOverwrite: opts.mode === "update",
  });
  for (const note of coercionNotes) appendBuildLog(outputDir, `[scaffold] ${note}`);

  // Persist the resolved choices + discovery (personas/journeys/entities) into the
  // app so `--update <dir>` can recover the exact stack + module selection, and so
  // verify gates can check persona-differentiation / data-depth against intent.
  try {
    const meta = {
      ...choices,
      _discovery: {
        personas: opts.personas ?? [],
        journeys: opts.journeys ?? [],
        entities: opts.entities ?? [],
      },
    };
    writeFileSync(join(outputDir, "agent-harness.json"), JSON.stringify(meta, null, 2));
  } catch (e) {
    log.warn("could not write agent-harness.json", (e as Error).message);
  }

  const guard: BuildGuard = {
    outputDir,
    // Reuse-first: the module files that were copied are off-limits for rewrite,
    // EXCEPT their declared fill-slots (which the builder must author). README.md is a
    // shipped, templated file with correct run instructions + an <!-- OVERVIEW --> marker
    // the builder must EDIT (not overwrite) — protect it so a full write_file is rejected.
    moduleFixedPaths: [
      ...report.moduleTargetPaths.filter((p) => !report.fillSlots.some((s) => s.path === p)),
      "README.md",
    ],
  };

  log.info("build stage 1 (scaffold) complete", {
    files: report.written.length,
    fillSlots: report.fillSlots.length,
    outputDir,
  });
  return { report, outputDir, guard, choices };
}

/** Append a line to the session's build.log. */
export function appendBuildLog(outputDir: string, line: string): void {
  const logPath = resolve(outputDir, "..", "build.log");
  try {
    mkdirSync(dirname(logPath), { recursive: true });
    appendFileSync(logPath, line + "\n");
  } catch (e) {
    log.warn("appendBuildLog failed", (e as Error).message);
  }
}
