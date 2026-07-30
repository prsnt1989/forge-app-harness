/**
 * The anti-15-pages guarantee: deterministic synthesis consolidates journey STEPS into a
 * small, globally-deduped SCREEN set (a shared screen serves multiple personas as ONE
 * entry), drops non-page steps (login/nav), and emits ONE REST contract per entity.
 *
 * Run: node --import tsx --test src/plan/synthesize.test.ts
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyStep, synthesizePlan, synthesizeScreens, synthesizeTasks, derivePrimaryFlow, synthesizeDesignSystem } from "./synthesize.js";
import type { Persona, Journey, Entity } from "../state/types.js";

// The rwa_finance blueprint that previously produced 15 fragmented pages.
const personas: Persona[] = [
  { name: "Association Member", role: "Submitter", goals: ["submit expenses"] },
  { name: "Treasurer", role: "Approver", goals: ["approve/reject"] },
  { name: "Secretary/Admin", role: "Administrator", goals: ["manage users", "reports"] },
];
const journeys: Journey[] = [
  { persona: "Association Member", steps: [
    { action: "Sign in and open a new expense", feature: "Authentication and submission workflow" },
    { action: "Enter details and attach receipts", feature: "Expense form with file upload" },
    { action: "Submit for review", feature: "Approval workflow" },
    { action: "View submission status and history", feature: "Transaction tracking" },
  ] },
  { persona: "Treasurer", steps: [
    { action: "Open pending submissions", feature: "Approval inbox" },
    { action: "Review details and attachments", feature: "Detail review with documents" },
    { action: "Approve or reject with a note", feature: "Single-approver decision" },
    { action: "See spend by category", feature: "Ledger overview dashboard" },
  ] },
  { persona: "Secretary/Admin", steps: [
    { action: "Add and manage users", feature: "User administration" },
    { action: "Review monthly summaries", feature: "Reporting" },
    { action: "Download the monthly ledger", feature: "Report generation and download" },
  ] },
];
const entities: Entity[] = [
  { name: "Expense", fields: [{ name: "id", type: "int" }, { name: "amount", type: "float" }, { name: "status", type: "str" }] },
  { name: "User", fields: [{ name: "id", type: "int" }, { name: "name", type: "str" }, { name: "role", type: "str" }] },
];

test("classifyStep routes sign-in/navigation to app-shell (never a page)", () => {
  assert.equal(classifyStep("Authentication and submission workflow"), "app-shell");
  assert.equal(classifyStep("Role-based navigation"), "app-shell");
  assert.equal(classifyStep("Expense form with file upload"), "create-form");
  assert.equal(classifyStep("Approval inbox"), "approval-inbox");
  assert.equal(classifyStep("Ledger overview dashboard"), "dashboard");
  assert.equal(classifyStep("User administration"), "admin-table");
  assert.equal(classifyStep("Report generation and download"), "report");
  assert.equal(classifyStep("Transaction tracking"), "list-detail");
});

test("synthesize consolidates 11 steps → a SMALL deduped screen set, no auth pages", () => {
  const screens = synthesizeScreens(personas, journeys, entities);
  // Was 15 fragmented pages; must be far fewer and coherent.
  assert.ok(screens.length <= 8, `expected a small screen set, got ${screens.length}: ${screens.map((s) => s.component).join(",")}`);
  // No bogus auth/navigation pages.
  assert.ok(!screens.some((s) => /auth|navigation|signin|login/i.test(s.component)), "no auth/nav pages");
  // Unique components + routes (structural no-duplication).
  const comps = screens.map((s) => s.component);
  const routes = screens.map((s) => s.route);
  assert.equal(new Set(comps).size, comps.length, `duplicate components: ${comps.join(",")}`);
  assert.equal(new Set(routes).size, routes.length, `duplicate routes: ${routes.join(",")}`);
  // Human titles, not slugs.
  assert.ok(screens.every((s) => !/[-/]/.test(s.title)), "titles are human, not slugs");
  // The approval screen serves the Treasurer.
  const approval = screens.find((s) => s.archetype === "approval-inbox");
  assert.ok(approval && approval.servesPersonas.includes("treasurer"), "approval screen serves treasurer");
});

test("one canonical REST contract per used entity, incl the decision action", () => {
  const { restContract, issues } = synthesizePlan(personas, journeys, entities);
  assert.deepEqual(issues, [], `plan should be coherent: ${issues.join("; ")}`);
  const expense = restContract.find((r) => r.entity === "Expense");
  assert.ok(expense, "Expense has a REST contract");
  assert.equal(expense!.base, "/api/expenses");
  const paths = expense!.routes.map((r) => `${r.method} ${r.path}`);
  assert.ok(paths.includes("GET /api/expenses"), paths.join(","));
  assert.ok(paths.includes("POST /api/expenses"), paths.join(","));
  assert.ok(paths.includes("POST /api/expenses/{id}/decision"), `decision route present: ${paths.join(",")}`);
});

test("task DAG: one task per screen, valid deps, terminates at verify", () => {
  const plan = synthesizePlan(personas, journeys, entities);
  const tasks = synthesizeTasks(plan);
  const ids = new Set(tasks.map((t) => t.id));
  // Every dep references a real task (valid DAG).
  for (const t of tasks) for (const d of t.deps) assert.ok(ids.has(d), `task ${t.id} dep ${d} missing`);
  // One screen task per canonical screen — no more, no fewer.
  const screenTasks = tasks.filter((t) => t.type === "screen");
  assert.equal(screenTasks.length, plan.screens.length, "one build task per canonical screen");
  // Backend before frontend: shell + screens depend (transitively) on routes/agent.
  const shell = tasks.find((t) => t.type === "shell")!;
  assert.ok(shell.deps.some((d) => d.startsWith("T3-routes") || d === "T4-agent"), "shell depends on routes");
  // A screen depends on its entity's routes task.
  const expenseScreen = screenTasks.find((t) => /Expense|Review|Dashboard/.test(t.target || ""));
  assert.ok(expenseScreen && expenseScreen.deps.some((d) => d.includes("routes-expense") || d === "T4-agent"));
  // No cycles: a topological order exists.
  const done = new Set<string>();
  let progress = true;
  while (progress && done.size < tasks.length) {
    progress = false;
    for (const t of tasks) if (!done.has(t.id) && t.deps.every((d) => done.has(d))) { done.add(t.id); progress = true; }
  }
  assert.equal(done.size, tasks.length, "DAG is acyclic / topologically orderable");
});

test("derivePrimaryFlow picks the create+decide entity and builds a real flow", () => {
  const richEntities: Entity[] = [
    { name: "Expense", fields: [
      { name: "id", type: "int" }, { name: "amount", type: "float" }, { name: "category", type: "str" },
      { name: "status", type: "str" }, { name: "created_at", type: "str" },
    ] },
    { name: "User", fields: [{ name: "id", type: "int" }, { name: "name", type: "str" }] },
  ];
  const plan = synthesizePlan(personas, journeys, richEntities);
  const flow = derivePrimaryFlow(plan, richEntities);
  assert.ok(flow, "a primary flow exists (Expense is created + decided)");
  assert.equal(flow!.base, "/api/expenses");
  assert.match(flow!.decisionPath, /\/api\/expenses\/\{id\}\/decision/);
  // createBody covers real fields but omits server-set ones (id/status/created_at).
  assert.ok("amount" in flow!.createBody && "category" in flow!.createBody, "create body has domain fields");
  assert.ok(!("id" in flow!.createBody) && !("status" in flow!.createBody) && !("created_at" in flow!.createBody), "omits server-set fields");
  assert.equal((flow!.decisionBody as any).decision, "approved");
});

test("synthesizeDesignSystem: always ships the non-negotiable rules; reads density/tone from text", () => {
  // Rules are ALWAYS present regardless of input (they mirror AGENTS.md §8).
  const d1 = synthesizeDesignSystem("clean data-dense finance dashboard");
  assert.equal(d1.tokensOnly, true);
  assert.equal(d1.chartsFromData, true);
  assert.equal(d1.shell, "sidebar");
  // "data-dense" → compact; the first tone word in the text is lifted.
  assert.equal(d1.density, "compact");
  assert.equal(d1.tone, "clean");
  assert.equal(d1.style, "clean data-dense finance dashboard");

  // Non-dense text → comfortable; empty/undefined → safe defaults, rules still present.
  assert.equal(synthesizeDesignSystem("friendly modern app").density, "comfortable");
  const d2 = synthesizeDesignSystem(undefined);
  assert.equal(d2.tokensOnly, true);
  assert.equal(d2.shell, "sidebar");
  assert.ok(d2.style.length > 0);
});
