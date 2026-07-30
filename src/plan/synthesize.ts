/**
 * Deterministic plan synthesis — the coherence spine that makes duplicate/fragmented
 * pages structurally impossible.
 *
 * Takes the interview discovery (personas, journeys, entities) and produces:
 *   - a GLOBALLY-DEDUPED canonical SCREEN set (one screen per intent, shared across
 *     personas — NOT one page per journey step, which caused the 15-page mess), and
 *   - ONE canonical REST contract per entity (kills endpoint split-brain).
 *
 * This is pure + testable (no LLM). Perspective agents may PROPOSE extra screen drafts;
 * mergeScreenDrafts folds them in without creating duplicates. The synthesizer agent
 * calls this via the synthesize_plan tool and writes the results as .harness artifacts.
 */
import type { Persona, Journey, Entity } from "../state/types.js";

export type ScreenArchetype =
  | "dashboard"
  | "list-detail"
  | "create-form"
  | "approval-inbox"
  | "admin-table"
  | "report";

export interface Screen {
  id: string; // stable slug, unique
  title: string; // human label for nav (NOT a slug)
  route: string; // /kebab
  component: string; // Pascal .tsx name, unique
  archetype: ScreenArchetype;
  entity: string; // the entity this screen operates on
  servesPersonas: string[]; // persona ids; a shared screen lists all — never duplicated
  purpose: string;
  reuseModule?: string;
}

export interface EntityRoutes {
  entity: string;
  base: string; // /api/<plural_snake>
  routes: Array<{ method: string; path: string; purpose: string }>;
}

export function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "x";
}
export function pascal(s: string): string {
  return (s.match(/[a-z0-9]+/gi) || ["Page"]).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join("").slice(0, 40) || "Page";
}
function pluralSnake(name: string): string {
  const base = name.trim().replace(/[^a-zA-Z0-9]+/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "").toLowerCase() || "item";
  return base.endsWith("s") ? base : base.endsWith("y") ? base.slice(0, -1) + "ies" : base + "s";
}

/**
 * Classify a journey step (by its feature/action text) into a screen archetype, or
 * "app-shell" for steps that are NOT pages (login, role-based navigation) — those are
 * handled by the AppShell + Login, never minted as pages (the bogus-page bug).
 */
export function classifyStep(text: string): ScreenArchetype | "app-shell" {
  const t = text.toLowerCase();
  if (/(login|sign.?in|sign.?up|auth|role.?based|navigation|permission|access control|log ?out)/.test(t)) return "app-shell";
  if (/(dashboard|overview|summary|kpi|analytic|metric|chart|spend by)/.test(t)) return "dashboard";
  if (/(report|ledger|download|export|statement|generate.*report)/.test(t)) return "report";
  if (/(approv|reject|review|decision|inbox|pending|queue|sign.?off)/.test(t)) return "approval-inbox";
  if (/(submit|create|new |add |upload|attach|receipt|form|enter )/.test(t)) return "create-form";
  if (/(manage|admin|user.*(list|manage)|directory|roster|configure)/.test(t)) return "admin-table";
  return "list-detail"; // track / status / history / list → a list+detail screen
}

/** Pick the entity a step operates on: prefer an entity name mentioned in the text, else the primary entity. */
function entityForStep(text: string, entities: Entity[], primary: string): string {
  const t = text.toLowerCase();
  for (const e of entities) {
    const n = e.name.toLowerCase();
    const singular = n.replace(/s$/, "");
    if (t.includes(n) || t.includes(singular)) return e.name;
  }
  return primary;
}

/** A default human title per (archetype, entity). */
function titleFor(archetype: ScreenArchetype, entity: string): string {
  const e = entity.replace(/s$/, "");
  switch (archetype) {
    case "dashboard": return "Dashboard";
    case "report": return "Reports";
    case "approval-inbox": return "Review Queue";
    case "create-form": return `New ${e}`;
    case "admin-table": return entity.endsWith("s") ? entity : entity + "s";
    case "list-detail": return `${entity.endsWith("s") ? entity : entity + "s"}`;
  }
}

/**
 * Build the canonical, deduped screen set from personas + journeys.
 * Dedup key = (archetype, entity): a screen serving the same archetype+entity for two
 * personas is ONE screen with both persona ids — never two files.
 */
export function synthesizeScreens(personas: Persona[], journeys: Journey[], entities: Entity[]): Screen[] {
  const primary = entities[0]?.name ?? "Item";
  const byKey = new Map<string, Screen>();
  const personaId = (name: string) => slug(name);

  for (const p of personas) {
    const jr = journeys.find((j) => j.persona === p.name);
    const steps = jr?.steps ?? [];
    // If a persona has no journey steps, give them a single dashboard on the primary entity.
    const effective = steps.length ? steps : [{ action: `${p.role} overview`, feature: "overview dashboard" }];
    for (const s of effective) {
      const text = s.feature || s.action;
      const archetype = classifyStep(text);
      if (archetype === "app-shell") continue; // not a page
      const entity = entityForStep(text, entities, primary);
      const key = `${archetype}::${entity}`;
      const existing = byKey.get(key);
      if (existing) {
        if (!existing.servesPersonas.includes(personaId(p.name))) existing.servesPersonas.push(personaId(p.name));
        continue;
      }
      const title = titleFor(archetype, entity);
      byKey.set(key, {
        id: slug(`${archetype}-${entity}`),
        title,
        route: "/" + slug(`${archetype === "list-detail" ? entity : title}`),
        component: pascal(title === entity || archetype === "list-detail" ? `${entity} ${archetype}` : title) || pascal(key),
        archetype,
        entity,
        servesPersonas: [personaId(p.name)],
        purpose: text,
        reuseModule: moduleForArchetype(archetype),
      });
    }
  }
  // Ensure unique component names + routes (defensive; keys already dedupe by archetype+entity).
  const seenComp = new Set<string>();
  const seenRoute = new Set<string>();
  for (const sc of byKey.values()) {
    let c = sc.component, i = 2;
    while (seenComp.has(c)) c = sc.component + i++;
    sc.component = c; seenComp.add(c);
    let r = sc.route, j = 2;
    while (seenRoute.has(r)) r = sc.route + "-" + j++;
    sc.route = r; seenRoute.add(r);
  }
  return [...byKey.values()];
}

function moduleForArchetype(a: ScreenArchetype): string | undefined {
  if (a === "approval-inbox") return "hitl-approval";
  if (a === "report") return "report-renderers";
  if (a === "create-form") return "file-upload"; // create forms often need attachments
  return undefined;
}

/** One canonical REST surface per entity — every screen + backend route derives from this. */
export function synthesizeRestContract(entities: Entity[], screens: Screen[]): EntityRoutes[] {
  const usedEntities = new Set(screens.map((s) => s.entity));
  return entities
    .filter((e) => usedEntities.has(e.name) || entities.length === 1)
    .map((e) => {
      const base = `/api/${pluralSnake(e.name)}`;
      const routes = [
        { method: "GET", path: base, purpose: `list ${e.name}` },
        { method: "POST", path: base, purpose: `create ${e.name}` },
        { method: "GET", path: `${base}/{id}`, purpose: `get one ${e.name}` },
      ];
      // If any approval screen operates on this entity, add the decision action.
      if (screens.some((s) => s.entity === e.name && s.archetype === "approval-inbox")) {
        routes.push({ method: "POST", path: `${base}/{id}/decision`, purpose: `approve/reject with a note` });
      }
      return { entity: e.name, base, routes };
    });
}

export interface Plan {
  screens: Screen[];
  restContract: EntityRoutes[];
  /** Coherence check results — non-empty `issues` means the plan is not yet coherent. */
  issues: string[];
}

/** Full deterministic synthesis + coherence checks. */
export function synthesizePlan(personas: Persona[], journeys: Journey[], entities: Entity[]): Plan {
  const screens = synthesizeScreens(personas, journeys, entities);
  const restContract = synthesizeRestContract(entities, screens);
  const issues: string[] = [];

  // Coherence: no duplicate components/routes; every screen's entity has a REST surface.
  const comps = screens.map((s) => s.component);
  if (new Set(comps).size !== comps.length) issues.push("duplicate screen component names");
  const routes = screens.map((s) => s.route);
  if (new Set(routes).size !== routes.length) issues.push("duplicate screen routes");
  const contractEntities = new Set(restContract.map((r) => r.entity));
  for (const s of screens) {
    if (!contractEntities.has(s.entity)) issues.push(`screen "${s.component}" uses entity "${s.entity}" with no REST contract`);
  }
  if (!screens.length) issues.push("no screens derived");
  return { screens, restContract, issues };
}

export interface DesignSystem {
  /** The free-text look/feel line from discovery, verbatim (for the builder's judgment). */
  style: string;
  /** Layout density derived from the look/feel words. */
  density: "comfortable" | "compact";
  /** A hint palette word (from look/feel) the builder may lean on; tokens still rule. */
  tone: string;
  /** Non-negotiable rules every screen honors — these mirror AGENTS.md §8. */
  tokensOnly: true;
  chartsFromData: true;
  /** The app chrome to wrap routes in (the shipped AppShell). */
  shell: "sidebar";
}

/**
 * Deterministically derive the design-system contract from discovery's free-text look/feel.
 * Keeping this pure (not an LLM guess) means the look/feel rules — tokens-only, data-driven
 * charts, the shell — are ALWAYS present and consistent; only the human descriptors (style/tone/
 * density) are read from the text. Mirrors AGENTS.md §8.
 */
export function synthesizeDesignSystem(lookAndFeel: string | undefined): DesignSystem {
  const text = (lookAndFeel ?? "").toLowerCase();
  const density: DesignSystem["density"] = /(dense|compact|data.?dense|information.?dense|tight)/.test(text)
    ? "compact"
    : "comfortable";
  // Pull a leading tone word if present, else a neutral default; tokens still govern real color.
  const toneMatch = text.match(/\b(clean|modern|minimal|professional|playful|dark|bold|corporate|finance|enterprise|friendly)\b/);
  const tone = toneMatch ? toneMatch[1] : "clean, professional";
  return {
    style: lookAndFeel?.trim() || "clean, professional data app",
    density,
    tone,
    tokensOnly: true,
    chartsFromData: true,
    shell: "sidebar",
  };
}

export interface BuildTask {
  id: string;
  type: "scaffold" | "models" | "fillslots" | "datastore" | "routes" | "agent" | "design" | "shell" | "screen" | "journey-test" | "verify";
  title: string;
  deps: string[]; // task ids that must complete first
  target?: string; // primary file/entity/screen this task owns
  detail?: string;
}

/**
 * Deterministic task DAG from the canonical plan. Screens are ONE task each (not per
 * persona), backend routes are ONE task per entity. Dependencies are explicit so the
 * orchestrator dispatches a task only when its deps are complete, and each builder gets
 * a bounded context (its task + artifact slice + completed-dep summaries).
 */
export function synthesizeTasks(plan: Plan): BuildTask[] {
  const tasks: BuildTask[] = [];
  tasks.push({ id: "T0-scaffold", type: "scaffold", title: "Scaffold spine + modules", deps: [], detail: "deterministic, no LLM" });
  tasks.push({ id: "T1-models", type: "models", title: "Author app/domain/models.py from the data model", deps: ["T0-scaffold"] });
  // Author the SMALL module fill-slots that no other task owns — the module domain.py + lib/*
  // helpers (e.g. app/auth/domain.py, src/lib/personas.ts). Paths owned by dedicated tasks
  // (app/domain/models.py=T1, app/agent.py=T4, src/App.tsx=T6, src/pages/*=T7 screens) are
  // EXCLUDED here so this stays a small, fast turn (a too-large fill-everything turn was
  // unreliable). An unfilled slot aborts register_agent → every domain route 404s, so T4 (agent
  // wiring) depends on this.
  tasks.push({
    id: "T2b-fillslots",
    type: "fillslots",
    title: "Author the small module fill-slots (auth/domain.py, lib/* helpers)",
    deps: ["T1-models"],
    detail:
      "read .harness/fill-slots.json; author ONLY paths NOT owned by another task — EXCLUDE " +
      "app/domain/models.py, app/agent.py, src/App.tsx, and any src/pages/*.tsx (those are T1/T4/T6/T7). " +
      "Author each remaining slot (module domain.py + src/lib/* helpers) coherently; auth/domain.py MUST define PERSONAS.",
  });
  tasks.push({ id: "T2-datastore", type: "datastore", title: "Create tables + deterministic seed", deps: ["T1-models"] });

  // One routes task per entity (each backs its canonical REST surface).
  const routeTasks: string[] = [];
  for (const r of plan.restContract) {
    const id = `T3-routes-${slug(r.entity)}`;
    tasks.push({ id, type: "routes", title: `Backend routes for ${r.entity} (${r.base})`, deps: ["T2-datastore"], target: r.entity, detail: r.routes.map((x) => `${x.method} ${x.path}`).join(", ") });
    routeTasks.push(id);
  }
  tasks.push({ id: "T4-agent", type: "agent", title: "app/agent.py register_agent: mount routers + MAF orchestrator", deps: ["T2-datastore", "T2b-fillslots", ...routeTasks] });
  tasks.push({ id: "T5-design", type: "design", title: "Apply the design system (tokens/index.css/AppShell)", deps: ["T0-scaffold"] });
  tasks.push({ id: "T6-shell", type: "shell", title: "App.tsx shell: AuthProvider + routes for every screen", deps: ["T5-design", ...routeTasks], detail: plan.screens.map((s) => `${s.route}→${s.component}`).join(", ") });

  // One task per canonical screen (NOT per persona). Depends on its entity's routes + shell.
  for (const sc of plan.screens) {
    const routeDep = `T3-routes-${slug(sc.entity)}`;
    tasks.push({
      id: `T7-screen-${sc.id}`,
      type: "screen",
      title: `Build screen ${sc.component} (${sc.archetype})`,
      deps: [routeTasks.includes(routeDep) ? routeDep : "T4-agent", "T6-shell"],
      target: sc.component,
      detail: `${sc.archetype} on ${sc.entity}; route ${sc.route}; serves ${sc.servesPersonas.join(",")}`,
    });
  }
  const screenTasks = plan.screens.map((s) => `T7-screen-${s.id}`);
  tasks.push({ id: "T8-journey-test", type: "journey-test", title: "Functional flow: submit → list → approve → status", deps: ["T4-agent", ...screenTasks] });
  tasks.push({ id: "T9-verify", type: "verify", title: "Static verify gates + bounded repair", deps: [...screenTasks] });
  return tasks;
}

export interface PrimaryFlow {
  base: string;
  createBody: Record<string, unknown>;
  decisionPath: string;
  decisionBody: Record<string, unknown>;
  statusField: string;
  approvedValue: string;
}

/** A plausible sample value for an entity field, by name/type, for the create POST. */
function sampleValue(name: string, type: string): unknown {
  const n = name.toLowerCase();
  const t = (type || "").toLowerCase();
  // FK-like INTEGER fields (submitted_by, approver_id, user_id → a parent row) must reference an
  // EXISTING row — the deterministic seed always creates row id 1 — else a FOREIGN KEY constraint
  // fails on insert. Check this BEFORE the generic numeric case (which would wrongly return 42).
  // Only when the field is integer-typed (a string *_ref like receipt_ref is not an FK id).
  const fkName = /(_by|_id|_user)$/.test(n) || /^(submitted_by|approved_by|reviewer|approver|owner|author|created_by|assignee)/.test(n);
  if (fkName && (/int/.test(t) || t === "")) return 1;
  if (/(amount|total|price|qty|quantity|count|number|balance)/.test(n) || /float|int|number|decimal/.test(t)) return 42;
  if (/date|_at|time/.test(n)) return "2026-01-15";
  if (/email/.test(n)) return "test@example.com";
  if (/bool/.test(t)) return true;
  if (/status/.test(n)) return "pending";
  return `test ${name}`;
}

/**
 * Derive the primary cross-persona flow to functionally test: the entity that is both
 * CREATED (a create-form screen) and DECIDED (an approval-inbox screen) — that's the
 * submit→approve→status path. Returns null if the app has no such flow.
 */
export function derivePrimaryFlow(plan: Plan, entities: Entity[]): PrimaryFlow | null {
  const created = new Set(plan.screens.filter((s) => s.archetype === "create-form").map((s) => s.entity));
  const decided = plan.screens.filter((s) => s.archetype === "approval-inbox").map((s) => s.entity);
  const target = decided.find((e) => created.has(e)) ?? decided[0] ?? [...created][0];
  if (!target) return null;
  const contract = plan.restContract.find((r) => r.entity === target);
  if (!contract) return null;
  const decision = contract.routes.find((r) => /\/decision$/.test(r.path));
  if (!decision) return null;

  const entity = entities.find((e) => e.name === target);
  const serverSet = /^(id|created_at|updated_at|status|approved_by|approved_at|decided_at|decision_note|reviewer_id)$/i;
  const createBody: Record<string, unknown> = {};
  for (const f of entity?.fields ?? []) {
    if (serverSet.test(f.name)) continue;
    createBody[f.name] = sampleValue(f.name, f.type);
  }
  return {
    base: contract.base,
    createBody,
    decisionPath: decision.path,
    decisionBody: { decision: "approved", note: "Approved by the functional journey test.", reviewer_id: 1 },
    statusField: "status",
    approvedValue: "approved",
  };
}
