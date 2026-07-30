/**
 * M5 acceptance: the static verify gates pass on a freshly-scaffolded app spine
 * and catch a deliberately broken Python file.
 *
 * Run: node --import tsx --test src/build/verify.test.ts
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createServer } from "node:http";
import { buildChoices } from "../choices/resolve.js";
import { runScaffold } from "./orchestrator.js";
import {
  verify,
  scanBackendRoutes,
  scanFrontendApiPaths,
  localBootGate,
  frontendBuildGate,
  getFreePort,
  bodyFromOpenApi,
} from "./verify.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

function scaffoldApp(): string {
  const out = join(mkdtempSync(join(tmpdir(), "verify-")), "app");
  const choices = buildChoices(
    { name: "Verify Test", slug: "verify_test", outputDir: out },
    { generatedApp: { frontend: { uiKit: "tailwind" }, backend: { datastore: "sqlite" }, modules: { backend: ["datastore"], frontend: [] } } },
  );
  runScaffold(choices);
  return out;
}

test("static gates pass on a scaffolded spine", async () => {
  const out = scaffoldApp();
  const r = await verify({ outputDir: out });
  const byName = Object.fromEntries(r.gates.map((g) => [g.name, g]));
  assert.equal(byName["structure"]?.ok, true);
  assert.equal(byName["python-compile"]?.ok, true, byName["python-compile"]?.detail);
  // frontend-typecheck is skipped (no node_modules) → reported ok
  assert.equal(byName["frontend-typecheck"]?.ok, true);
  // seam-usage + readme ship correctly with the spine.
  assert.equal(byName["seam-usage"]?.ok, true);
  assert.equal(byName["readme-present"]?.ok, true, byName["readme-present"]?.detail);
  // NOTE: frontend-backend-integration is a build-COMPLETENESS gate: the bare spine's
  // placeholder frontend references domain routes the builder hasn't authored yet, so it
  // legitimately fails pre-fill. The full-build green case is covered by harnessSmoke.
});

test("python-compile gate catches a broken file", async () => {
  const out = scaffoldApp();
  writeFileSync(join(out, "app", "broken.py"), "def oops(:\n    pass\n");
  const r = await verify({ outputDir: out });
  const compile = r.gates.find((g) => g.name === "python-compile");
  assert.equal(compile?.ok, false);
  assert.equal(r.ok, false);
  assert.equal(r.firstFailure?.name, "python-compile");
});

/** Give a scaffolded app a minimal frontend + ui/ library so the design gate runs. */
function withFrontend(out: string, appTsx: string): void {
  mkdirSync(join(out, "src", "components", "ui"), { recursive: true });
  writeFileSync(join(out, "src", "components", "ui", "button.tsx"), "export const Button = () => null;\n");
  writeFileSync(join(out, "src", "App.tsx"), appTsx);
}

test("design-fidelity gate FAILS on a bland raw-slate UI", async () => {
  const out = scaffoldApp();
  withFrontend(
    out,
    `export default function App(){return <div className="bg-slate-900 text-slate-100">
      <div className="bg-slate-800 text-slate-400"/><div className="bg-slate-700"/>
      <div className="bg-emerald-600"/><div className="bg-rose-600"/><div className="bg-slate-50"/></div>;}`,
  );
  const r = await verify({ outputDir: out });
  const df = r.gates.find((g) => g.name === "design-fidelity");
  assert.equal(df?.ok, false, df?.detail);
  assert.equal(r.ok, false);
});

test("design-fidelity gate PASSES when the UI reuses ui/* + tokens", async () => {
  const out = scaffoldApp();
  withFrontend(
    out,
    `import { Button } from '@/components/ui/button';
     export default function App(){return <div className="bg-background text-foreground">
       <div className="bg-card border-border"/><Button/></div>;}`,
  );
  const r = await verify({ outputDir: out });
  const df = r.gates.find((g) => g.name === "design-fidelity");
  assert.equal(df?.ok, true, df?.detail);
});

test("data-depth gate FAILS on an amount-only entity, PASSES on a rich one", async () => {
  const thin = scaffoldApp();
  mkdirSync(join(thin, "app", "domain"), { recursive: true });
  writeFileSync(
    join(thin, "app", "domain", "models.py"),
    "from pydantic import BaseModel\nclass Transaction(BaseModel):\n    id: int\n    amount: float\n",
  );
  let r = await verify({ outputDir: thin });
  assert.equal(r.gates.find((g) => g.name === "data-depth")?.ok, false);

  const rich = scaffoldApp();
  mkdirSync(join(rich, "app", "domain"), { recursive: true });
  writeFileSync(
    join(rich, "app", "domain", "models.py"),
    "from pydantic import BaseModel\nclass Transaction(BaseModel):\n" +
      "    id: int\n    date: str\n    type: str\n    category: str\n    description: str\n" +
      "    amount: float\n    submitted_by: int\n    status: str\n    receipt_ref: str\n",
  );
  r = await verify({ outputDir: rich });
  assert.equal(r.gates.find((g) => g.name === "data-depth")?.ok, true);
});

test("report-download gate FAILS when reportgen has no frontend renderer", async () => {
  const out = scaffoldApp();
  mkdirSync(join(out, "app", "reportgen"), { recursive: true });
  writeFileSync(join(out, "app", "reportgen", "__init__.py"), "");
  const r = await verify({ outputDir: out });
  const g = r.gates.find((x) => x.name === "report-download");
  assert.equal(g?.ok, false, g?.detail);
});

test("report-download gate PASSES when a frontend renderer exists", async () => {
  const out = scaffoldApp();
  mkdirSync(join(out, "app", "reportgen"), { recursive: true });
  writeFileSync(join(out, "app", "reportgen", "__init__.py"), "");
  mkdirSync(join(out, "src", "reports"), { recursive: true });
  writeFileSync(join(out, "src", "reports", "index.ts"), "export const renderSheet = () => {};\n");
  const r = await verify({ outputDir: out });
  assert.equal(r.gates.find((x) => x.name === "report-download")?.ok, true);
});

test("persona-differentiation gate: fails without auth wiring, passes with it", async () => {
  // Persist a discovery block with personas + auth module selected, but no auth UI → FAIL.
  const out = scaffoldApp();
  const meta = {
    generatedApp: { modules: { frontend: ["auth-tailwind"], backend: [] } },
    _discovery: { personas: [{ name: "A" }, { name: "B" }], journeys: [], entities: [] },
  };
  writeFileSync(join(out, "agent-harness.json"), JSON.stringify(meta));
  let r = await verify({ outputDir: out });
  assert.equal(r.gates.find((x) => x.name === "persona-differentiation")?.ok, false);

  // Add AuthContext + an App.tsx that gates by role → PASS.
  mkdirSync(join(out, "src", "context"), { recursive: true });
  writeFileSync(join(out, "src", "context", "AuthContext.tsx"), "export const useAuth = () => ({});\n");
  writeFileSync(join(out, "src", "App.tsx"), "import { useAuth } from '@/context/AuthContext';\nexport default function App(){ useAuth(); return null; }\n");
  r = await verify({ outputDir: out });
  assert.equal(r.gates.find((x) => x.name === "persona-differentiation")?.ok, true);
});

test("auth-domain-contract gate: skips w/o auth, FAILS on missing PERSONAS, PASSES with it", async () => {
  // No auth routes → gate skips (not present).
  const noAuth = scaffoldApp();
  let r = await verify({ outputDir: noAuth });
  assert.equal(r.gates.find((x) => x.name === "auth-domain-contract"), undefined, "skipped when auth absent");

  // auth/routes.py present + domain.py WITHOUT PERSONAS → FAIL (the 404-cascade cause).
  const bad = scaffoldApp();
  mkdirSync(join(bad, "app", "auth"), { recursive: true });
  writeFileSync(join(bad, "app", "auth", "routes.py"), "from .domain import PERSONAS\n");
  writeFileSync(join(bad, "app", "auth", "domain.py"), "DEMO_USERNAME = 'admin'\n# oops: no PERSONAS\n");
  r = await verify({ outputDir: bad });
  const g = r.gates.find((x) => x.name === "auth-domain-contract");
  assert.equal(g?.ok, false, g?.detail);
  assert.match(g?.detail ?? "", /PERSONAS/);

  // domain.py WITH PERSONAS → PASS.
  writeFileSync(join(bad, "app", "auth", "domain.py"), "PERSONAS = [{'id': 'admin'}]\n");
  r = await verify({ outputDir: bad });
  assert.equal(r.gates.find((x) => x.name === "auth-domain-contract")?.ok, true);
});

// --- route scanners ---------------------------------------------------------

test("scanBackendRoutes + scanFrontendApiPaths find and normalize paths", () => {
  const out = scaffoldApp();
  mkdirSync(join(out, "src", "lib"), { recursive: true });
  writeFileSync(
    join(out, "app", "routes.py"),
    'from fastapi import APIRouter\nrouter = APIRouter()\n' +
      '@app.get("/api/expenses")\ndef a(): ...\n' +
      '@router.post("/api/expenses/{id}/approve")\ndef b(): ...\n',
  );
  writeFileSync(
    join(out, "src", "lib", "calls.ts"),
    "apiJson('/api/expenses'); apiFetch(`/api/expenses/${id}/approve`);",
  );
  const routes = scanBackendRoutes(out).map((r) => `${r.method} ${r.path}`);
  assert.ok(routes.includes("get /api/expenses"), routes.join(","));
  assert.ok(routes.includes("post /api/expenses/{}/approve"), routes.join(","));
  const fe = scanFrontendApiPaths(out);
  assert.ok(fe.includes("/api/expenses"));
  assert.ok(fe.includes("/api/expenses/{}/approve"), fe.join(","));
});

test("scanBackendRoutes resolves APIRouter(prefix=…) into full paths", () => {
  const out = scaffoldApp();
  writeFileSync(
    join(out, "app", "uploads.py"),
    'from fastapi import APIRouter\n' +
      'router = APIRouter(prefix="/api/uploads", tags=["uploads"])\n' +
      '@router.post("")\ndef create(): ...\n' +
      '@router.get("/{ref:path}")\ndef get(ref): ...\n',
  );
  const routes = scanBackendRoutes(out).map((r) => `${r.method} ${r.path}`);
  // The prefix must be combined with the decorator path (was previously lost → "" and /{}).
  assert.ok(routes.includes("post /api/uploads"), routes.join(","));
  assert.ok(routes.includes("get /api/uploads/{}"), routes.join(","));
});

test("scanFrontendApiPaths ignores /api paths in comments/doc-strings", () => {
  const out = scaffoldApp();
  mkdirSync(join(out, "src", "lib"), { recursive: true });
  writeFileSync(
    join(out, "src", "lib", "calls.ts"),
    [
      "// a real call:",
      "apiJson('/api/real');",
      "/* Talks to the report-store (`/api/reports*`) — do not treat as a route. */",
      "// fetch('/api/ghost') — commented out, must be ignored",
    ].join("\n"),
  );
  const fe = scanFrontendApiPaths(out);
  assert.ok(fe.includes("/api/real"), fe.join(","));
  assert.ok(!fe.some((p) => p.includes("/api/reports")), `no docstring route: ${fe.join(",")}`);
  assert.ok(!fe.includes("/api/ghost"), `no commented route: ${fe.join(",")}`);
});

test("scanFrontendApiPaths resolves apiFetch/apiJson('/x') → /api/x (fixes the vacuous gate)", () => {
  const out = scaffoldApp();
  mkdirSync(join(out, "src", "lib"), { recursive: true });
  // The exact split-brain shape that shipped green: wrappers prepend /api internally,
  // so the arg literal has NO /api prefix. The scanner must still surface /api/expenses.
  writeFileSync(
    join(out, "src", "lib", "calls.ts"),
    "import { apiFetch, apiJson } from '@/lib/api';\n" +
      "apiJson('/expenses');\n" +
      "apiFetch(`/expenses/${id}/decision`, { method: 'POST' });\n",
  );
  const fe = scanFrontendApiPaths(out);
  assert.ok(fe.includes("/api/expenses"), `apiJson('/expenses') → /api/expenses: ${fe.join(",")}`);
  assert.ok(fe.includes("/api/expenses/{}/decision"), `apiFetch decision → normalized: ${fe.join(",")}`);
});

test("integration gate PASSES against a prefixed router route", async () => {
  const out = bareApp(
    "apiJson('/api/uploads'); fetch(`/api/uploads/${ref}`);\n",
    'from fastapi import APIRouter\nrouter = APIRouter(prefix="/api/uploads")\n@router.post("")\ndef c(): ...\n@router.get("/{ref:path}")\ndef g(ref): ...\n',
  );
  const r = await verify({ outputDir: out });
  const g = r.gates.find((x) => x.name === "frontend-backend-integration");
  assert.equal(g?.ok, true, g?.detail);
});

// --- frontend-backend integration gate --------------------------------------

/** A bare app tree (app/ + src/ only) so the integration gate sees exactly our fixtures. */
function bareApp(appTsx: string, routesPy: string): string {
  const out = join(mkdtempSync(join(tmpdir(), "integ-")), "app");
  mkdirSync(join(out, "src"), { recursive: true });
  mkdirSync(join(out, "app"), { recursive: true });
  writeFileSync(join(out, "app", "main.py"), "app = None\n");
  writeFileSync(join(out, "app", "routes.py"), routesPy);
  writeFileSync(join(out, "src", "App.tsx"), appTsx);
  return out;
}

test("integration gate FAILS when a frontend /api call has no backend route", async () => {
  const out = bareApp("const x = () => apiJson('/api/expenses');\n", "# no routes\n");
  const r = await verify({ outputDir: out });
  const g = r.gates.find((x) => x.name === "frontend-backend-integration");
  assert.equal(g?.ok, false, g?.detail);
  assert.match(g?.detail ?? "", /\/api\/expenses/);
});

test("integration gate PASSES when the route exists (spine paths ignored)", async () => {
  // /api/sessions is a spine path (ignored); /api/expenses must be matched.
  const out = bareApp(
    "apiJson('/api/expenses'); apiJson('/api/sessions');\n",
    '@app.get("/api/expenses")\ndef a(): ...\n',
  );
  const r = await verify({ outputDir: out });
  const g = r.gates.find((x) => x.name === "frontend-backend-integration");
  assert.equal(g?.ok, true, g?.detail);
});

// --- readme gate ------------------------------------------------------------

test("readme gate PASSES on the scaffolded README, FAILS when commands are stripped", async () => {
  const out = scaffoldApp();
  let r = await verify({ outputDir: out });
  assert.equal(r.gates.find((x) => x.name === "readme-present")?.ok, true);

  writeFileSync(join(out, "README.md"), "# App\n\nNo run instructions here.\n");
  r = await verify({ outputDir: out });
  const g = r.gates.find((x) => x.name === "readme-present");
  assert.equal(g?.ok, false, g?.detail);
  assert.match(g?.detail ?? "", /uvicorn app\.main:app/);
});

// --- frontend-depth gate ----------------------------------------------------

test("frontend-depth FAILS on a hollow App.tsx with empty pages/, PASSES with real pages", async () => {
  const out = scaffoldApp();
  mkdirSync(join(out, "src"), { recursive: true });
  // Hollow: a big App.tsx (>120 non-import lines) and no pages/.
  writeFileSync(join(out, "src", "App.tsx"), "export default function App(){\n" + "  const x=1;\n".repeat(140) + "  return null;\n}\n");
  let r = await verify({ outputDir: out });
  let g = r.gates.find((x) => x.name === "frontend-depth");
  assert.equal(g?.ok, false, g?.detail);
  assert.match(g?.detail ?? "", /crammed into App\.tsx/);

  // Add two real data-driven pages → passes (App.tsx no longer the only surface).
  mkdirSync(join(out, "src", "pages"), { recursive: true });
  const page = "import { useEffect, useState } from 'react';\nexport default function P(){const[d,setD]=useState([]);useEffect(()=>{apiFetch('/api/x').then(r=>r.json()).then(setD)},[]);return <table>{d.map(x=><tr/>)}</table>;}\n";
  writeFileSync(join(out, "src", "pages", "Alpha.tsx"), page);
  writeFileSync(join(out, "src", "pages", "Beta.tsx"), page);
  r = await verify({ outputDir: out });
  assert.equal(r.gates.find((x) => x.name === "frontend-depth")?.ok, true);
});

test("frontend-depth FAILS on a page with a hardcoded inline chart, skips _* and Login", async () => {
  const out = scaffoldApp();
  mkdirSync(join(out, "src", "pages"), { recursive: true });
  // _Example and Login are ignored; only Dash.tsx counts.
  writeFileSync(join(out, "src", "pages", "_ExampleDashboard.tsx"), "export default function E(){return null}\n");
  writeFileSync(join(out, "src", "pages", "Login.tsx"), "export default function L(){return null}\n");
  writeFileSync(
    join(out, "src", "pages", "Dash.tsx"),
    "import {BarChart,Bar} from 'recharts';\nexport default function Dash(){return <BarChart data={[{name:'a',value:4},{name:'b',value:2}]}><Bar dataKey='value'/></BarChart>;}\n",
  );
  const r = await verify({ outputDir: out });
  const g = r.gates.find((x) => x.name === "frontend-depth");
  assert.equal(g?.ok, false, g?.detail);
  assert.match(g?.detail ?? "", /hardcoded inline data/);
});

// --- functional gates -------------------------------------------------------

test("localBootGate skips gracefully when there's no backend", async () => {
  const empty = join(mkdtempSync(join(tmpdir(), "noboot-")), "app");
  mkdirSync(empty, { recursive: true });
  const res = await localBootGate({ backendPort: 8123 }).run(empty);
  assert.equal(res.ok, true);
  assert.match(res.detail, /skipped/);
});

test("frontendBuildGate skips gracefully when there's no frontend", async () => {
  const empty = join(mkdtempSync(join(tmpdir(), "nofe-")), "app");
  mkdirSync(empty, { recursive: true });
  const res = await frontendBuildGate().run(empty);
  assert.equal(res.ok, true);
  assert.match(res.detail, /skipped/);
});

test("getFreePort returns the preferred port when free, a different one when occupied", async () => {
  // Preferred free → returns it.
  const p1 = await getFreePort(0); // 0 → OS-assigned; always free
  assert.ok(p1 && p1 > 0, "got a free port");

  // Occupy a port on 127.0.0.1 (same host getFreePort binds), then ask for it as
  // preferred → must fall back to a different free port.
  const httpServer = createServer((_req, res) => res.end("x"));
  await new Promise<void>((r) => httpServer.listen(0, "127.0.0.1", r));
  const busy = (httpServer.address() as { port: number }).port;
  try {
    const got = await getFreePort(busy);
    assert.ok(got && got > 0, "got a free port");
    assert.notEqual(got, busy, "must not return the occupied preferred port");
  } finally {
    httpServer.close();
  }
});

test("localBootGate does NOT hard-fail when the deterministic port is busy", async () => {
  const out = scaffoldApp(); // has app/main.py
  const server = createServer((_req, res) => res.end("busy"));
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as { port: number }).port;
  try {
    const res = await localBootGate({ backendPort: port, timeoutMs: 2000 }).run(out);
    // Must NOT return the old "already in use" hard failure. Without python3 it skips;
    // with python3 it falls back to a free port and boots (pass) or fails on app content
    // — never on the port being busy.
    assert.ok(!/already in use/.test(res.detail), `should fall back, not hard-fail: ${res.detail}`);
  } finally {
    server.close();
  }
});

// The schema-divergence fix: builders enrich entities (§10 rich entities → extra required
// fields, enums, renamed columns), so a plan-derived body diverges from the real schema.
// bodyFromOpenApi resolves the request body from the LIVE OpenAPI so the journey gate posts a
// schema-valid body. Fixture = the actual OpenAPI the rwa build emitted.
test("bodyFromOpenApi resolves an enriched schema (required fields + enums), keeping matching seed values", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const openapi = JSON.parse(readFileSync(join(here, "__fixtures__", "rwa-openapi.json"), "utf8"));
  // The plan seed only had the shallow data-model fields; the builder made Expense far richer.
  const seed = { submitted_by: 42, expense_date: "2026-01-15", category: "travel", description: "x", amount: 42, receipt_ref: "r" };
  const body = bodyFromOpenApi(openapi, "POST", "/api/expenses", seed)!;
  assert.ok(body, "resolves a body from the schema");
  // Every REQUIRED property the builder added is present (would have 422'd otherwise).
  for (const k of ["title", "merchant_name", "category", "amount", "expense_date", "business_purpose", "payment_method", "submitted_by_user_id"]) {
    assert.ok(k in body, `required field ${k} present`);
  }
  // Enum fields get a VALID member, not a free-text guess.
  assert.ok(["corporate_card", "personal_card", "cash", "bank_transfer", "other"].includes(body.payment_method as string), `payment_method is a valid enum: ${body.payment_method}`);
  // Seed values that DO match the schema are preserved (not overwritten).
  assert.equal(body.category, "travel");
  assert.equal(body.expense_date, "2026-01-15");
  assert.equal(body.amount, 42);
  // The decision enum: seed "approved" maps to the schema member "approve" by stem.
  const dbody = bodyFromOpenApi(openapi, "POST", "/api/expenses/{expense_id}/decision", { decision: "approved", note: "n", reviewer_id: 1 })!;
  assert.equal(dbody.decision, "approve", "seed 'approved' resolves to enum member 'approve'");
});

test("bodyFromOpenApi returns null when the path/schema is absent (caller falls back to seed)", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const openapi = JSON.parse(readFileSync(join(here, "__fixtures__", "rwa-openapi.json"), "utf8"));
  assert.equal(bodyFromOpenApi(openapi, "POST", "/api/nonexistent", { a: 1 }), null);
});
