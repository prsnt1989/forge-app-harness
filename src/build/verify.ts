/**
 * Verification gates for a generated app, run after the build phase.
 *
 * Layered, cheapest-first — stop reporting detail once a gate fails, but always
 * return a structured result so the phase driver can decide whether to attempt a
 * bounded repair:
 *   1. static  — files exist; Python files compile; frontend typechecks; (optional) docker build
 *   2. boot    — docker compose up + poll /api/health  (opt-in; needs Docker)
 *   3. functional — app-specific checks (e.g. seeded rows) — supplied by the caller
 *
 * The default gates are dependency-light (py_compile, tsc, health poll). Docker
 * gates are opt-in via VerifyOptions so `verify` is useful even without Docker.
 */
import { execSync, spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createServer } from "node:net";
import { log } from "../util/logger.js";

export interface GateResult {
  name: string;
  ok: boolean;
  detail: string;
}

export interface VerifyResult {
  ok: boolean;
  gates: GateResult[];
  /** First failing gate's detail, for the repair prompt. */
  firstFailure?: GateResult;
}

export interface VerifyOptions {
  outputDir: string;
  /** Run `docker build` for both images (slow; needs Docker). */
  dockerBuild?: boolean;
  /** `docker compose up -d` + poll /api/health (slow; needs Docker). */
  boot?: boolean;
  /** Health URL to poll when boot is enabled. */
  healthUrl?: string;
  /** Extra functional gates (async predicates over the output dir). */
  functional?: FunctionalGate[];
}

export interface FunctionalGate {
  name: string;
  run: (outputDir: string) => Promise<GateResult>;
}

export function sh(cmd: string, cwd: string): { ok: boolean; out: string } {
  try {
    const out = execSync(cmd, { cwd, encoding: "utf8", timeout: 600_000, stdio: ["ignore", "pipe", "pipe"] });
    return { ok: true, out };
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message: string };
    return { ok: false, out: (err.stderr || err.stdout || err.message).slice(-3000) };
  }
}

function listPyFiles(root: string): string[] {
  const out: string[] = [];
  const skip = new Set(["node_modules", ".venv", "__pycache__", "dist", "deployment"]);
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (skip.has(e.name)) continue;
      const abs = join(dir, e.name);
      if (e.isDirectory()) walk(abs);
      else if (e.name.endsWith(".py")) out.push(abs);
    }
  };
  walk(root);
  return out;
}

export async function verify(opts: VerifyOptions): Promise<VerifyResult> {
  const gates: GateResult[] = [];
  const { outputDir } = opts;

  // --- Gate 1a: structure ---
  const hasBackend = existsSync(join(outputDir, "app", "main.py"));
  gates.push({
    name: "structure",
    ok: hasBackend,
    detail: hasBackend ? "backend spine present" : "app/main.py missing — scaffold incomplete",
  });

  // --- Gate 1b: python compiles ---
  if (hasBackend) {
    const pys = listPyFiles(join(outputDir, "app"));
    if (pys.length) {
      const r = sh(`python3 -m py_compile ${pys.map((p) => JSON.stringify(p)).join(" ")}`, outputDir);
      gates.push({
        name: "python-compile",
        ok: r.ok,
        detail: r.ok ? `${pys.length} files compile` : r.out,
      });
    }
  }

  // --- Gate 1b2: seam-usage — catch guessed LLM-seam signatures (py_compile can't) ---
  if (hasBackend) {
    const seamGate = checkSeamUsage(outputDir);
    if (seamGate) gates.push(seamGate);
  }

  // --- Gate 1b3: design-fidelity — UI must use the shipped design system (AGENTS.md §8) ---
  const dfGate = checkDesignFidelity(outputDir);
  if (dfGate) gates.push(dfGate);

  // --- Gate 1b4: depth-of-app gates (AGENTS.md §9/§10) ---
  if (hasBackend) {
    const dd = checkDataDepth(outputDir);
    if (dd) gates.push(dd);
  }
  const pd = checkPersonaDifferentiation(outputDir);
  if (pd) gates.push(pd);
  const rd = checkReportDownload(outputDir);
  if (rd) gates.push(rd);
  if (hasBackend) {
    const ac = checkAuthDomainContract(outputDir);
    if (ac) gates.push(ac);
  }

  // --- Gate 1b5: frontend↔backend integration (default, no boot) ---
  const integ = checkIntegration(outputDir);
  if (integ) gates.push(integ);

  // --- Gate 1b6: README ships with runnable start instructions (Tier-3) ---
  const readme = checkReadme(outputDir);
  if (readme) gates.push(readme);

  // --- Gate 1b7: frontend depth — reference-quality UI, not a hollow shell (Tier-3) ---
  const fd = checkFrontendDepth(outputDir);
  if (fd) gates.push(fd);

  // --- Gate 1c: frontend typecheck (if a tsconfig + node_modules exist) ---
  const feTsconfig = existsSync(join(outputDir, "tsconfig.json"));
  if (feTsconfig && existsSync(join(outputDir, "node_modules"))) {
    const r = sh("npx tsc --noEmit", outputDir);
    gates.push({ name: "frontend-typecheck", ok: r.ok, detail: r.ok ? "tsc clean" : r.out });
  } else if (feTsconfig) {
    gates.push({ name: "frontend-typecheck", ok: true, detail: "skipped (node_modules not installed)" });
  }

  // --- Gate 1d: docker build (opt-in) ---
  if (opts.dockerBuild) {
    for (const [img, dockerfile] of [
      ["backend", "docker/backend/Dockerfile"],
      ["frontend", "docker/frontend/Dockerfile"],
    ]) {
      if (existsSync(join(outputDir, dockerfile))) {
        const r = sh(`docker build -f ${dockerfile} -t harness-verify-${img} .`, outputDir);
        gates.push({ name: `docker-build-${img}`, ok: r.ok, detail: r.ok ? "built" : r.out });
      }
    }
  }

  // --- Gate 2: boot (opt-in) ---
  if (opts.boot && existsSync(join(outputDir, "docker-compose.yml"))) {
    const up = sh("docker compose up -d --build", outputDir);
    if (!up.ok) {
      gates.push({ name: "boot", ok: false, detail: up.out });
    } else {
      const url = opts.healthUrl ?? "http://localhost/api/health";
      const healthy = await pollHealth(url, 60_000);
      gates.push({ name: "boot", ok: healthy, detail: healthy ? `healthy at ${url}` : `no healthy response from ${url}` });
      sh("docker compose down", outputDir); // clean up
    }
  }

  // --- Gate 3: functional (caller-supplied) ---
  for (const f of opts.functional ?? []) {
    try {
      gates.push(await f.run(outputDir));
    } catch (e) {
      gates.push({ name: f.name, ok: false, detail: (e as Error).message });
    }
  }

  const firstFailure = gates.find((g) => !g.ok);
  const ok = !firstFailure;
  log.info("verify complete", { ok, gates: gates.map((g) => `${g.name}:${g.ok ? "✓" : "✗"}`).join(" ") });
  return { ok, gates, firstFailure };
}

/**
 * AST check: the shipped seam is `llm_call(system_prompt, user_message, ...)` /
 * `llm_json_call(system_prompt, user_message, ...)` (async, no `client`/`messages`/
 * `response_schema` kwargs). A common LLM mistake is guessing an OpenAI-style
 * signature. Flag any call to those names that passes those wrong kwargs — a bug
 * `py_compile` cannot catch. Returns null if the check can't run (no python).
 */
function checkSeamUsage(outputDir: string): GateResult | null {
  // Written with real newlines (join on chr(10)) and shell-quoted to avoid escaping pitfalls.
  const script = [
    "import ast, sys, pathlib",
    "bad = []",
    'WRONG = {"client", "messages", "response_schema", "response_format"}',
    'for p in pathlib.Path("app").rglob("*.py"):',
    '    if "shared/" in str(p): continue  # the seam itself may use these legitimately',
    "    try:",
    "        tree = ast.parse(p.read_text())",
    "    except Exception:",
    "        continue",
    "    for node in ast.walk(tree):",
    '        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in ("llm_call","llm_json_call"):',
    "            kws = {k.arg for k in node.keywords if k.arg}",
    "            hit = kws & WRONG",
    "            if hit:",
    '                bad.append(str(p) + ":" + str(node.lineno) + " " + node.func.id + " uses " + str(sorted(hit)) + " — seam takes (system_prompt, user_message)")',
    "if bad:",
    "    print(chr(10).join(bad)); sys.exit(1)",
    'print("seam usage ok")',
  ].join("\n");
  // Pass via base64 so newlines/quotes survive the shell intact.
  const b64 = Buffer.from(script, "utf8").toString("base64");
  const r = sh(`python3 -c "import base64;exec(base64.b64decode('${b64}').decode())"`, outputDir);
  return { name: "seam-usage", ok: r.ok, detail: r.ok ? "LLM seam called correctly" : r.out };
}

/**
 * Design-fidelity gate (AGENTS.md §8): the generated UI must use the shipped
 * design system, not a hand-rolled flat layout. Heuristic over src/App.tsx:
 * FAIL when it leans on the raw Tailwind palette (bg-slate-*, text-slate-*,
 * bg-emerald/rose-*) AND imports zero `@/components/ui/*` primitives. This is
 * exactly the RWA-app regression (raw slate, no ui imports). Skipped when there
 * is no frontend or no ui/ library was scaffolded (nothing to reuse).
 */
function checkDesignFidelity(outputDir: string): GateResult | null {
  const appPath = join(outputDir, "src", "App.tsx");
  const uiDir = join(outputDir, "src", "components", "ui");
  if (!existsSync(appPath) || !existsSync(uiDir)) return null; // no frontend / no design system to honor

  const src = readFileSync(appPath, "utf8");
  const rawPalette = (src.match(/\b(?:bg|text|border)-(?:slate|gray|zinc|emerald|rose|red|green)-\d{2,3}\b/g) || []).length;
  const usesUi = /from\s+["']@\/components\/ui\//.test(src) || /from\s+["']\.\.?\/components\/ui\//.test(src);
  const usesTokens = /\b(?:bg-card|bg-background|bg-primary|text-foreground|text-muted-foreground|border-border|bg-muted|bg-accent)\b/.test(src);

  // A UI is "bland" when it hand-rolls raw palette AND neither imports ui/* nor uses tokens.
  const bland = rawPalette >= 6 && !usesUi && !usesTokens;
  if (bland) {
    return {
      name: "design-fidelity",
      ok: false,
      detail:
        `src/App.tsx uses ${rawPalette} raw-palette classes (bg-slate-*, …) and imports no ` +
        `@/components/ui/* primitives or design tokens. Reuse the shipped design system ` +
        `(components/ui/{Button,Card,Badge,Input}) and style with tokens (bg-card, bg-primary, ` +
        `text-foreground, border-border). See AGENTS.md §8.`,
    };
  }
  return { name: "design-fidelity", ok: true, detail: usesUi ? "uses components/ui/*" : "uses design tokens" };
}

/** Read the discovery block persisted into agent-harness.json (personas/journeys/entities). */
function readDiscovery(outputDir: string): { personas: unknown[]; journeys: unknown[]; entities: unknown[] } | null {
  const p = join(outputDir, "agent-harness.json");
  if (!existsSync(p)) return null;
  try {
    const j = JSON.parse(readFileSync(p, "utf8"));
    return j._discovery ?? null;
  } catch {
    return null;
  }
}

function readChoices(outputDir: string): any | null {
  const p = join(outputDir, "agent-harness.json");
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

/**
 * data-depth (AGENTS.md §10): catch the "amount-only" regression. AST-count fields on
 * the largest Pydantic model in app/domain/models.py; FAIL if the richest entity has <6.
 * Skipped when there's no models.py.
 */
function checkDataDepth(outputDir: string): GateResult | null {
  const models = join(outputDir, "app", "domain", "models.py");
  if (!existsSync(models)) return null;
  const script = [
    "import ast, sys, pathlib",
    "t = ast.parse(pathlib.Path('app/domain/models.py').read_text())",
    "best = 0; best_name = ''",
    "for node in ast.walk(t):",
    "    if isinstance(node, ast.ClassDef):",
    "        n = sum(1 for b in node.body if isinstance(b, ast.AnnAssign))",
    "        if n > best: best = n; best_name = node.name",
    "print(best_name, best)",
    "sys.exit(0 if best >= 6 else 1)",
  ].join("\n");
  const b64 = Buffer.from(script, "utf8").toString("base64");
  const r = sh(`python3 -c "import base64;exec(base64.b64decode('${b64}').decode())"`, outputDir);
  const detail = r.out.trim();
  return {
    name: "data-depth",
    ok: r.ok,
    detail: r.ok
      ? `richest entity has enough fields (${detail})`
      : `the richest domain entity has too few fields (${detail}). Model rich records (status, ` +
        `dates, actor refs, category, description, attachment_ref, notes) — not just an amount. (AGENTS.md §10)`,
  };
}

/**
 * persona-differentiation (AGENTS.md §9): if the interview captured personas AND the
 * plan selected auth, the frontend must actually gate by role. FAIL when auth was
 * selected but there's no AuthContext/ProtectedRoute or App.tsx shows no role usage.
 * Skipped when auth wasn't selected or no personas were captured.
 */
function checkPersonaDifferentiation(outputDir: string): GateResult | null {
  const choices = readChoices(outputDir);
  const discovery = readDiscovery(outputDir);
  const feModules: string[] = choices?.generatedApp?.modules?.frontend ?? [];
  const authSelected = feModules.some((m) => m === "auth" || m === "auth-tailwind");
  const personaCount = discovery?.personas?.length ?? 0;
  if (!authSelected || personaCount < 2) return null; // nothing to enforce

  const hasAuthCtx =
    existsSync(join(outputDir, "src", "context", "AuthContext.tsx")) ||
    existsSync(join(outputDir, "src", "components", "ProtectedRoute.tsx"));
  const app = join(outputDir, "src", "App.tsx");
  const appUsesAuth = existsSync(app) && /useAuth|ProtectedRoute|allowedPages|currentUser/.test(readFileSync(app, "utf8"));
  const ok = hasAuthCtx && appUsesAuth;
  return {
    name: "persona-differentiation",
    ok,
    detail: ok
      ? `${personaCount} personas gated via auth`
      : `auth was selected for ${personaCount} personas but the frontend does not gate by role ` +
        `(missing AuthContext/ProtectedRoute or App.tsx never references useAuth/allowedPages). (AGENTS.md §9)`,
  };
}

/**
 * report-download (AGENTS.md §10): if backend reportgen is present, the app must be able
 * to actually download the report — i.e. the frontend report-renderers must be scaffolded.
 * Skipped when reportgen isn't selected.
 */
function checkReportDownload(outputDir: string): GateResult | null {
  const hasReportgen = existsSync(join(outputDir, "app", "reportgen"));
  if (!hasReportgen) return null;
  const hasRenderer =
    existsSync(join(outputDir, "src", "reports")) ||
    existsSync(join(outputDir, "src", "xlsx", "renderer.ts")) ||
    existsSync(join(outputDir, "src", "docx", "renderer.ts"));
  return {
    name: "report-download",
    ok: hasRenderer,
    detail: hasRenderer
      ? "report renderers present (reports are downloadable)"
      : "backend reportgen is present but no frontend report renderer (src/reports or src/{xlsx,docx}/renderer.ts) " +
        "— reports won't be downloadable. Include the report-renderers module. (AGENTS.md §10)",
  };
}

/**
 * auth-domain-contract (Tier-3): the shipped app/auth/routes.py imports PERSONAS from the
 * app/auth/domain.py FILL-SLOT. If the builder rewrites domain.py and omits PERSONAS, the
 * import raises at load → register_agent() throws → NO domain routes mount → every route
 * 404s while /api/health stays up (a mass-404 symptom that's hard to diagnose). Catch it
 * cheaply pre-boot via AST. Skipped when auth isn't selected (no app/auth/routes.py).
 */
function checkAuthDomainContract(outputDir: string): GateResult | null {
  if (!existsSync(join(outputDir, "app", "auth", "routes.py"))) return null; // auth not selected
  const domain = join(outputDir, "app", "auth", "domain.py");
  if (!existsSync(domain)) {
    return {
      name: "auth-domain-contract",
      ok: false,
      detail:
        "app/auth/domain.py is missing but app/auth/routes.py imports PERSONAS from it — " +
        "register_agent() will raise and ALL domain routes will 404 (only /api/health stays up).",
    };
  }
  const script = [
    "import ast, sys, pathlib",
    "t = ast.parse(pathlib.Path('app/auth/domain.py').read_text())",
    "names = set()",
    "for node in t.body:",
    "    if isinstance(node, ast.Assign):",
    "        for tgt in node.targets:",
    "            if isinstance(tgt, ast.Name): names.add(tgt.id)",
    "    elif isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name):",
    "        names.add(node.target.id)",
    "print('PERSONAS' in names)",
    "sys.exit(0 if 'PERSONAS' in names else 1)",
  ].join("\n");
  const b64 = Buffer.from(script, "utf8").toString("base64");
  const r = sh(`python3 -c "import base64;exec(base64.b64decode('${b64}').decode())"`, outputDir);
  return {
    name: "auth-domain-contract",
    ok: r.ok,
    detail: r.ok
      ? "app/auth/domain.py defines PERSONAS (auth routes will mount)"
      : "app/auth/domain.py must define a module-level PERSONAS (list[dict] with id/name/role/" +
        "allowedPages/allowedTools) — app/auth/routes.py imports it; without it register_agent() " +
        "raises and ALL domain routes 404 (only /api/health stays up). Keep the name EXACT.",
  };
}

/** Collect every .ts/.tsx file under src/ (skipping node_modules/dist). */
function listSrcFiles(root: string): string[] {
  const out: string[] = [];
  const skip = new Set(["node_modules", "dist", ".venv"]);
  const walk = (dir: string) => {
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (skip.has(e.name)) continue;
      const abs = join(dir, e.name);
      if (e.isDirectory()) walk(abs);
      else if (/\.(ts|tsx)$/.test(e.name)) out.push(abs);
    }
  };
  walk(root);
  return out;
}

/** Normalize a route path so `/expenses/{id}` and `/expenses/${id}` compare equal. */
function normalizeRoute(p: string): string {
  return p
    .replace(/\$\{[^}]*\}/g, "{}") // template-literal params → {}
    .replace(/\{[^}]*\}/g, "{}") // FastAPI path params → {}
    .replace(/\/+$/, ""); // drop trailing slash
}

/**
 * Scan the backend for declared routes: `@app.get("/api/…")` / `@router.post("…")`.
 * Resolves `APIRouter(prefix="/api/x")` so a `@router.post("")` decorator on a
 * prefixed router yields the real path `/api/x` (not `""`). The prefix is matched per
 * file by the router variable name. Method-agnostic callers can ignore `method`.
 * Pure (regex over app/**\/*.py).
 *
 * Known limitation: a prefix supplied via `include_router(r, prefix=…)` rather than on
 * the `APIRouter(...)` call is not combined; all shipped modules put it on APIRouter.
 */
export function scanBackendRoutes(outputDir: string): Array<{ method: string; path: string }> {
  const appDir = join(outputDir, "app");
  if (!existsSync(appDir)) return [];
  const routes: Array<{ method: string; path: string }> = [];
  const decoRe = /@(\w+)\.(get|post|put|delete|patch)\(\s*["'`]([^"'`]*)["'`]/g;
  const prefixRe = /(\w+)\s*=\s*APIRouter\(([^)]*)\)/g;
  const prefixArg = /prefix\s*=\s*["'`]([^"'`]+)["'`]/;
  for (const f of listPyFiles(appDir)) {
    const src = readFileSync(f, "utf8");
    // Map router-variable → its prefix (e.g. `router = APIRouter(prefix="/api/uploads")`).
    const prefixes = new Map<string, string>();
    let pm: RegExpExecArray | null;
    prefixRe.lastIndex = 0;
    while ((pm = prefixRe.exec(src))) {
      const p = prefixArg.exec(pm[2]);
      if (p) prefixes.set(pm[1], p[1]);
    }
    let m: RegExpExecArray | null;
    decoRe.lastIndex = 0;
    while ((m = decoRe.exec(src))) {
      const varName = m[1];
      const prefix = prefixes.get(varName) ?? ""; // `app` / unknown var → no prefix
      routes.push({ method: m[2].toLowerCase(), path: normalizeRoute(prefix + m[3]) });
    }
  }
  return routes;
}

/**
 * Scan the frontend for `/api/…` paths passed to apiFetch/apiJson/fetch. Pure
 * (regex over src/**\/*.{ts,tsx}). Returns normalized, de-duplicated paths.
 */
export function scanFrontendApiPaths(outputDir: string): string[] {
  const srcDir = join(outputDir, "src");
  const found = new Set<string>();
  const P = "[A-Za-z0-9_\\-/${}:.]*";
  // 1. Literals that already begin with /api — fetch('/api/x'), '/api/...' constants.
  const literalRe = new RegExp(`["'\`](\\/api\\/${P})["'\`]`, "g");
  // 2. apiFetch(...)/apiJson(...) call sites — CRITICAL: these wrappers prepend '/api'
  //    internally, so a call apiFetch('/expenses') has the literal '/expenses' (no /api).
  //    Capture the first string arg and normalize to /api/<path>. Without this the gate
  //    is VACUOUS — it never sees the real domain calls and silently passes.
  const wrapperRe = new RegExp(`\\bapi(?:Fetch|Json)\\s*\\(\\s*["'\`](\\/${P})["'\`]`, "g");
  const add = (raw: string) => {
    let p = raw;
    if (!p.startsWith("/api/") && p !== "/api") p = "/api" + (p.startsWith("/") ? p : "/" + p);
    found.add(normalizeRoute(p));
  };
  for (const f of listSrcFiles(srcDir)) {
    // Skip shipped `_Example*` reference pages — they demonstrate patterns (and call a
    // sample /api/items) but are never routed, so their calls aren't real app wiring.
    if (/[/\\]_[^/\\]*\.(ts|tsx)$/.test(f)) continue;
    const src = stripComments(readFileSync(f, "utf8"));
    let m: RegExpExecArray | null;
    while ((m = literalRe.exec(src))) add(m[1]);
    while ((m = wrapperRe.exec(src))) add(m[1]);
  }
  return [...found];
}

/** Strip `/* … *\/` block comments and `// …` line comments before scanning, so
 *  `/api/…` fragments mentioned in doc-strings aren't treated as real fetch calls.
 *  Heuristic (not a full tokenizer) — good enough for the integration gate. */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "") // block comments
    .replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1"); // line comments (avoid :// in URLs)
}

// Paths owned by the backend spine / runtime bridge / shipped frontend-lib infra —
// always fixed infra names, never a domain route the builder must declare, so exclude
// them from the match check. `/api/pipeline*` (agui.ts SSE build pipeline) and
// `/api/skills` (hitl.ts skills panel) are shipped by the frontend spine/modules; they
// are control-plane, not app-domain routes.
const SPINE_PATHS = new Set(
  [
    "/api/health",
    "/api/agent",
    "/api/session",
    "/api/sessions",
    "/api/copilotkit",
    "/api/pipeline",
    "/api/skills",
    "/api/chat",
  ].map(normalizeRoute),
);

/**
 * frontend-backend-integration (default, no boot): every frontend `/api/…` call
 * must resolve to a declared backend route. Catches the "button calls /api/expenses
 * but nobody defined it" disconnection. Skipped when there's no frontend or no backend.
 */
function checkIntegration(outputDir: string): GateResult | null {
  const hasFrontend = existsSync(join(outputDir, "src"));
  const hasBackend = existsSync(join(outputDir, "app"));
  if (!hasFrontend || !hasBackend) return null;

  const calls = scanFrontendApiPaths(outputDir).filter((p) => !isSpinePath(p));
  if (calls.length === 0) return { name: "frontend-backend-integration", ok: true, detail: "no domain /api calls to check" };

  const routes = scanBackendRoutes(outputDir).map((r) => r.path);
  const routeSet = new Set(routes);
  const missing = calls.filter((c) => !routeSet.has(c));
  const ok = missing.length === 0;
  return {
    name: "frontend-backend-integration",
    ok,
    detail: ok
      ? `all ${calls.length} frontend /api calls resolve to a backend route`
      : `frontend calls these /api paths with no matching backend route: ${missing.join(", ")}. ` +
        `Declare them (@app.get/@router.post("…")) or fix the fetch path so the UI is actually wired to the API.`,
  };
}

/** A frontend path matches a spine path if it equals it or is nested under it. */
function isSpinePath(p: string): boolean {
  for (const s of SPINE_PATHS) {
    if (p === s || p.startsWith(s + "/")) return true;
  }
  return false;
}

/**
 * readme-present (Tier-3, AGENTS.md three-tier routing): the app must ship a README
 * with runnable start instructions. FAIL if README.md is missing or lost its core
 * commands (guards against an LLM edit corrupting them). No boot.
 */
function checkReadme(outputDir: string): GateResult | null {
  const readme = join(outputDir, "README.md");
  if (!existsSync(readme)) {
    return { name: "readme-present", ok: false, detail: "README.md missing — the app has no start instructions" };
  }
  const src = readFileSync(readme, "utf8");
  const needed = ["uvicorn app.main:app", "npm run dev", "/api/health"];
  const absent = needed.filter((n) => !src.includes(n));
  const ok = absent.length === 0;
  return {
    name: "readme-present",
    ok,
    detail: ok
      ? "README.md ships with runnable start instructions"
      : `README.md is missing required run instructions: ${absent.join(", ")}. ` +
        `Keep the backend (uvicorn app.main:app), frontend (npm run dev), and /api/health steps intact.`,
  };
}

/**
 * frontend-depth (Tier-3): the generated UI must be reference-quality — multiple
 * data-driven pages, not a hollow one-file shell with hardcoded numbers. Conservative:
 * each sub-check needs BOTH a positive signal (chart/table/form present) AND the absence
 * of real work (fetch/compute), so a genuinely rich or genuinely-static app never trips.
 * Skipped when there's no frontend. Reports the FIRST clear failure.
 */
function checkFrontendDepth(outputDir: string): GateResult | null {
  const srcDir = join(outputDir, "src");
  if (!existsSync(srcDir)) return null; // no frontend
  const appPath = join(outputDir, "src", "App.tsx");
  const pagesDir = join(outputDir, "src", "pages");

  // Real domain pages = src/pages/*.tsx excluding the shipped example (_*) and Login.
  const pageFiles = existsSync(pagesDir)
    ? readdirSync(pagesDir).filter((f) => /\.tsx$/.test(f) && !f.startsWith("_") && f !== "Login.tsx")
    : [];
  const readPage = (f: string) => {
    try {
      return readFileSync(join(pagesDir, f), "utf8");
    } catch {
      return "";
    }
  };
  const hasFetch = (s: string) => /useEffect\s*\(/.test(s) && /(apiFetch|apiJson|fetch\s*\()/.test(s);
  const hasChart = (s: string) => /<(Bar|Line|Pie|Area|Radar|Scatter)Chart\b/.test(s);
  const hasInlineChartData = (s: string) => /data=\{\s*\[\s*\{/.test(s); // data={[{...}]} literal
  const hasTableOrList = (s: string) => /<table\b/.test(s) || /\.map\s*\(/.test(s);

  const fail = (detail: string): GateResult => ({ name: "frontend-depth", ok: false, detail });
  const ok = (detail: string): GateResult => ({ name: "frontend-depth", ok: true, detail });

  const disc = readDiscovery(outputDir);
  const personaCount = disc?.personas?.length ?? 0;

  // 1. Hollow App.tsx: App.tsx does everything and pages/ is empty (the exact 65-line regression).
  if (existsSync(appPath)) {
    const app = readFileSync(appPath, "utf8");
    const appLines = app.split("\n").filter((l) => l.trim() && !/^\s*import\b/.test(l)).length;
    if (appLines > 120 && pageFiles.length < 2) {
      return fail(
        `src/App.tsx has ~${appLines} non-import lines but src/pages/ has ${pageFiles.length} page(s) — pages are ` +
          `crammed into App.tsx. Split each persona's screens into src/pages/*.tsx mirroring src/pages/_ExampleDashboard.tsx.`,
      );
    }
  }

  // 2. Fewer real pages than personas (a stub-per-persona / missing-page app).
  if (personaCount >= 2 && pageFiles.length < personaCount) {
    return fail(
      `captured ${personaCount} personas but only ${pageFiles.length} real src/pages/*.tsx — each persona/journey ` +
        `needs its own data-driven page (see the Build plan). Mirror src/pages/_ExampleDashboard.tsx.`,
    );
  }

  // 3/4. Per-page: a chart with hardcoded inline data, or a table/list with no data fetch.
  for (const f of pageFiles) {
    const s = readPage(f);
    if (hasChart(s) && !hasFetch(s) && hasInlineChartData(s)) {
      return fail(
        `src/pages/${f} renders a chart from a hardcoded inline data=[{…}] array with no data fetch. ` +
          `Fetch the rows (useEffect + apiFetch) and derive the chart series from them (see _ExampleDashboard.tsx).`,
      );
    }
    if (hasTableOrList(s) && hasChart(s) && !hasFetch(s)) {
      // A page presenting data (chart + table) but never fetching it → static/placeholder.
      return fail(
        `src/pages/${f} presents data (chart + table) but never fetches it (no useEffect + apiFetch/fetch). ` +
          `Data pages must load live data; mirror src/pages/_ExampleDashboard.tsx.`,
      );
    }
  }

  return ok(
    pageFiles.length
      ? `${pageFiles.length} data-driven page(s) present`
      : "no domain pages to check (frontend may be spine-only)",
  );
}

/** Resolve a `python3`/`node` binary on PATH; returns null when absent (→ graceful skip). */
function hasBinary(bin: string): boolean {
  const probe = process.platform === "win32" ? `where ${bin}` : `command -v ${bin}`;
  try {
    execSync(probe, { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/**
 * Return a free TCP port: the `preferred` one if it binds, else an OS-assigned free
 * port (listen(0)). The boot gate's port is ephemeral (only handed to the verification
 * `uvicorn --port`, never the app's own config), so any free port works. Returns null
 * if even an ephemeral bind fails.
 */
export function getFreePort(preferred?: number): Promise<number | null> {
  const tryBind = (port: number): Promise<number | null> =>
    new Promise((resolve) => {
      const srv = createServer();
      srv.once("error", () => resolve(null));
      srv.listen({ host: "127.0.0.1", port }, () => {
        const addr = srv.address();
        const got = typeof addr === "object" && addr ? addr.port : null;
        srv.close(() => resolve(got));
      });
    });
  return (async () => {
    if (preferred) {
      const p = await tryBind(preferred);
      if (p) return p;
    }
    return tryBind(0); // OS-assigned free port
  })();
}

/**
 * A real runtime gate: create a venv, `pip install .`, boot uvicorn locally, poll
 * /api/health, then exercise the discovered zero-arg GET routes (2xx JSON). Proves
 * the backend actually runs and its routes serve — not just that it compiles.
 *
 * Graceful skips (ok:true) when python3 is absent — a missing toolchain must never
 * fail a build in a constrained environment.
 */
export function localBootGate(opts: { backendPort: number; routes?: string[]; timeoutMs?: number }): FunctionalGate {
  const name = "functional-boot";
  return {
    name,
    run: async (outputDir: string): Promise<GateResult> => {
      if (!existsSync(join(outputDir, "app", "main.py"))) {
        return { name, ok: true, detail: "skipped (no backend)" };
      }
      if (!hasBinary("python3")) {
        return { name, ok: true, detail: "skipped (no python3 on PATH)" };
      }
      // Prefer the deterministic port; if occupied, fall back to any free port (the
      // boot port is ephemeral — only used for this verification run).
      const port = (await getFreePort(opts.backendPort)) ?? 0;
      if (!port) {
        return { name, ok: true, detail: "skipped (no free port to boot on)" };
      }

      // 1. venv + install (blocking is fine here).
      const install = sh("python3 -m venv .venv && .venv/bin/pip install -q .", outputDir);
      if (!install.ok) {
        return { name, ok: false, detail: `pip install failed:\n${install.out}` };
      }

      // 2. boot uvicorn as a detached child so we can poll + kill the whole group.
      //    SEED_ON_STARTUP=0 keeps LLM-backed seeding OFF the readiness path so /api/health
      //    comes up in ~1s and the gate proves routing/health without Azure keys.
      let stderr = "";
      const child = spawn(".venv/bin/python", ["-m", "uvicorn", "app.main:app", "--port", String(port)], {
        cwd: outputDir,
        detached: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, SEED_ON_STARTUP: "0" },
      });
      child.stderr?.on("data", (d) => (stderr += String(d)));
      child.stdout?.on("data", (d) => (stderr += String(d)));

      // Kill the whole process group and AWAIT its exit, so the gate never returns
      // while uvicorn still holds the port (which would false-positive a back-to-back
      // run's "port in use" pre-check).
      const kill = async (): Promise<void> => {
        if (child.exitCode !== null || child.signalCode !== null) return;
        const exited = new Promise<void>((res) => child.once("exit", () => res()));
        try {
          if (child.pid) process.kill(-child.pid, "SIGTERM");
          else child.kill("SIGTERM");
        } catch {
          return; // already gone
        }
        // Give it up to 5s to die gracefully, then SIGKILL the group.
        const timeout = new Promise<void>((res) => setTimeout(res, 5000));
        await Promise.race([exited, timeout]);
        if (child.exitCode === null && child.signalCode === null) {
          try {
            if (child.pid) process.kill(-child.pid, "SIGKILL");
          } catch {
            /* gone */
          }
          await Promise.race([exited, new Promise<void>((res) => setTimeout(res, 2000))]);
        }
      };

      try {
        const url = `http://localhost:${port}/api/health`;
        const healthy = await pollHealth(url, opts.timeoutMs ?? 30_000);
        if (!healthy) {
          return { name, ok: false, detail: `backend did not become healthy at ${url}\n${stderr.slice(-2000)}` };
        }

        // 3. exercise discovered zero-arg GET routes (skip param routes like /x/{id}).
        const gets = (opts.routes ?? scanBackendRoutes(outputDir).filter((r) => r.method === "get").map((r) => r.path))
          .filter((p) => !p.includes("{}"))
          .filter((p, i, a) => a.indexOf(p) === i);
        const failures: string[] = [];
        let checked = 0;
        for (const path of gets) {
          checked++;
          try {
            const res = await fetch(`http://localhost:${port}${path}`);
            // Accept 2xx (works) or a JSON 503 (route wired, LLM unavailable w/o keys).
            const ct = res.headers.get("content-type") ?? "";
            const jsonish = ct.includes("json");
            if (res.ok && jsonish) {
              await res.json(); // must parse
            } else if (res.status === 503 && jsonish) {
              /* route is wired; LLM likely unavailable without keys — acceptable */
            } else {
              failures.push(`${path} → ${res.status} (${ct || "no content-type"})`);
            }
          } catch (e) {
            failures.push(`${path} → ${(e as Error).message}`);
          }
        }
        const ok = failures.length === 0;
        // Surface any register_agent error from the boot log — a mass-404 almost always
        // means register_agent threw (e.g. missing table, bad import), and the traceback
        // is the actionable root cause for the repair loop, not the 404 list.
        const regFail = /AGENT REGISTRATION FAILED[\s\S]*/.exec(stderr);
        const cause = regFail ? `\nBackend startup error (fix THIS — it's why routes 404):\n${regFail[0].slice(0, 1500)}` : "";
        return {
          name,
          ok,
          detail: ok
            ? `backend boots; /api/health ok; ${checked} GET route(s) return JSON`
            : `backend booted but routes failed: ${failures.join("; ")}${cause}`,
        };
      } finally {
        await kill();
      }
    },
  };
}

/**
 * Boot the generated backend (venv + pip install + detached uvicorn on a free port),
 * wait for /api/health, run `fn(baseUrl)`, then always tear down the process group.
 * Returns a skip GateResult when the toolchain/backend isn't available, else fn's result.
 * Shared by localBootGate and journeyGate so the boot/teardown logic lives in one place.
 */
async function withBootedBackend(
  name: string,
  outputDir: string,
  env: Record<string, string>,
  fn: (baseUrl: string, stderr: () => string) => Promise<GateResult>,
): Promise<GateResult> {
  if (!existsSync(join(outputDir, "app", "main.py"))) return { name, ok: true, detail: "skipped (no backend)" };
  if (!hasBinary("python3")) return { name, ok: true, detail: "skipped (no python3 on PATH)" };
  const port = (await getFreePort(8000)) ?? 0;
  if (!port) return { name, ok: true, detail: "skipped (no free port to boot on)" };

  const install = sh("python3 -m venv .venv && .venv/bin/pip install -q .", outputDir);
  if (!install.ok) return { name, ok: false, detail: `pip install failed:\n${install.out}` };

  let stderr = "";
  const child = spawn(".venv/bin/python", ["-m", "uvicorn", "app.main:app", "--port", String(port)], {
    cwd: outputDir,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, ...env },
  });
  child.stderr?.on("data", (d) => (stderr += String(d)));
  child.stdout?.on("data", (d) => (stderr += String(d)));

  const kill = async (): Promise<void> => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const exited = new Promise<void>((res) => child.once("exit", () => res()));
    try {
      if (child.pid) process.kill(-child.pid, "SIGTERM");
      else child.kill("SIGTERM");
    } catch {
      return;
    }
    await Promise.race([exited, new Promise<void>((res) => setTimeout(res, 5000))]);
    if (child.exitCode === null && child.signalCode === null) {
      try {
        if (child.pid) process.kill(-child.pid, "SIGKILL");
      } catch {
        /* gone */
      }
      await Promise.race([exited, new Promise<void>((res) => setTimeout(res, 2000))]);
    }
  };

  try {
    const healthy = await pollHealth(`http://localhost:${port}/api/health`, 30_000);
    if (!healthy) {
      const regFail = /AGENT REGISTRATION FAILED[\s\S]*/.exec(stderr);
      return {
        name,
        ok: false,
        detail: `backend did not become healthy${regFail ? "\n" + regFail[0].slice(0, 1500) : "\n" + stderr.slice(-1500)}`,
      };
    }
    return await fn(`http://localhost:${port}`, () => stderr);
  } finally {
    await kill();
  }
}

/**
 * journeyGate — the FUNCTIONAL journey test the harness never had. Boots the backend
 * with seeding ON, then drives the primary cross-persona flow over HTTP from the
 * primaryFlow spec: POST create → GET list contains it → POST decision+note → GET the
 * item shows the new status. Proves the demo actually works (not just compiles). Reports
 * the exact broken hop for the repair loop. Skips gracefully w/o python3/flow.
 */
export interface PrimaryFlow {
  base: string; // /api/<entity plural>
  createBody: Record<string, unknown>;
  decisionPath: string; // e.g. /api/expenses/{id}/decision
  decisionBody: Record<string, unknown>;
  statusField: string; // e.g. "status"
  approvedValue: string; // e.g. "approved"
}

/**
 * Build a request body that SATISFIES the live OpenAPI schema for `METHOD path`, starting
 * from the seed body derived from the plan. Builders legitimately enrich entities (§10 rich
 * entities: extra required fields, enums, renamed columns), so a plan-derived body drifts from
 * the real schema. This resolves the actual requestBody schema, keeps seed values that match,
 * and fills every remaining REQUIRED property with a schema-valid value (enum → first member,
 * by type otherwise). Returns null if the path/schema isn't found (caller falls back to seed).
 */
export function bodyFromOpenApi(
  openapi: any,
  method: string,
  path: string,
  seed: Record<string, unknown>,
): Record<string, unknown> | null {
  const resolve = (ref: any): any => {
    if (ref && ref.$ref && typeof ref.$ref === "string") {
      const parts = ref.$ref.replace(/^#\//, "").split("/");
      let cur: any = openapi;
      for (const p of parts) cur = cur?.[p];
      return cur;
    }
    return ref;
  };
  const op = openapi?.paths?.[path]?.[method.toLowerCase()];
  const schemaRef = op?.requestBody?.content?.["application/json"]?.schema;
  const schema = resolve(schemaRef);
  const props: Record<string, any> = schema?.properties ?? {};
  if (!Object.keys(props).length) return null;
  const required: string[] = schema?.required ?? Object.keys(props);
  const valueFor = (name: string, propRaw: any): unknown => {
    const prop = resolve(propRaw) ?? {};
    const enumVals = prop.enum ?? resolve(prop.allOf?.[0])?.enum ?? prop.anyOf?.map((a: any) => resolve(a)?.enum).find(Boolean);
    if (Array.isArray(enumVals) && enumVals.length) return enumVals[0];
    const t = prop.type ?? (prop.anyOf?.map((a: any) => resolve(a)?.type).find((x: any) => x && x !== "null"));
    const n = name.toLowerCase();
    // FK-like integer fields → 1 (references the always-seeded row id 1) so inserts don't trip a
    // FOREIGN KEY constraint; other numerics → 42.
    if (t === "integer" || t === "number") return /(_id|_by|_user)$|id$|^(submitted_by|approved_by|reviewer|approver|owner|author|created_by|assignee)/.test(n) ? 1 : 42;
    if (t === "boolean") return true;
    if (t === "array") return [];
    if (t === "object") return {};
    if (/date|_at|time/.test(n)) return "2026-01-15";
    if (/email/.test(n)) return "test@example.com";
    return `test ${name}`;
  };
  const body: Record<string, unknown> = {};
  for (const key of required) {
    if (key in seed && seed[key] !== undefined) {
      // Keep the seed value only if it satisfies an enum (else use a valid member).
      const prop = resolve(props[key]) ?? {};
      const enumVals = prop.enum ?? resolve(prop.allOf?.[0])?.enum;
      if (Array.isArray(enumVals) && enumVals.length && !enumVals.includes(seed[key])) {
        // seed "approved" won't match ["approve","reject"] — pick the member sharing its stem.
        const stem = String(seed[key]).toLowerCase().slice(0, 5);
        body[key] = enumVals.find((v: any) => String(v).toLowerCase().startsWith(stem)) ?? enumVals[0];
      } else body[key] = seed[key];
    } else {
      body[key] = valueFor(key, props[key]);
    }
  }
  return body;
}

export function journeyGate(flow: PrimaryFlow | null): FunctionalGate {
  const name = "functional-journey";
  return {
    name,
    run: async (outputDir: string): Promise<GateResult> => {
      if (!flow) return { name, ok: true, detail: "skipped (no primary flow derived)" };
      // Seed OFF: the journey creates its OWN record, so it doesn't need seeded rows — and
      // LLM-backed seeding (SEED_ON_STARTUP=1) can fail/hang on the readiness path and 500 the
      // first create. Keeping it off makes the functional flow deterministic + credential-free.
      return withBootedBackend(name, outputDir, { SEED_ON_STARTUP: "0" }, async (baseUrl) => {
        const J = { "content-type": "application/json" };
        // Fetch the live OpenAPI so bodies match the ACTUAL (possibly enriched) schema.
        const openapi = await fetch(`${baseUrl}/openapi.json`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
        const createBody = (openapi && bodyFromOpenApi(openapi, "POST", flow.base, flow.createBody)) || flow.createBody;
        const decisionSchemaPath = flow.decisionPath.replace(/\{id\}|\{\}/g, "{expense_id}");
        // 1. create
        let r = await fetch(`${baseUrl}${flow.base}`, { method: "POST", headers: J, body: JSON.stringify(createBody) });
        if (!r.ok) return { name, ok: false, detail: `hop 1 create ${flow.base} → ${r.status}: ${(await r.text().catch(() => "")).slice(0, 300)}` };
        const created = (await r.json().catch(() => ({}))) as Record<string, unknown>;
        const id = created.id ?? created.ID ?? created.pk;
        if (id === undefined) return { name, ok: false, detail: `hop 1 create returned no id: ${JSON.stringify(created).slice(0, 200)}` };
        // 2. list contains it
        r = await fetch(`${baseUrl}${flow.base}`);
        if (!r.ok) return { name, ok: false, detail: `hop 2 list ${flow.base} → ${r.status}` };
        const list = (await r.json().catch(() => [])) as unknown;
        const rows = Array.isArray(list) ? list : ((list as { items?: unknown[] }).items ?? []);
        if (!Array.isArray(rows) || !rows.some((x) => String((x as { id?: unknown }).id) === String(id))) {
          return { name, ok: false, detail: `hop 2: created id ${id} not in list ${flow.base}` };
        }
        // 3. decision with note — resolve the decision body against its real schema too.
        const decisionPath = flow.decisionPath.replace(/\{id\}|\{\}/g, String(id));
        const decisionBody: Record<string, unknown> =
          (openapi ? bodyFromOpenApi(openapi, "POST", decisionSchemaPath, flow.decisionBody) : null) ?? flow.decisionBody;
        // Always carry a note (approval capture requires a reason) even if not schema-required.
        if (!("note" in decisionBody)) decisionBody.note = String((flow.decisionBody as any).note ?? "Approved by the functional journey test.");
        r = await fetch(`${baseUrl}${decisionPath}`, { method: "POST", headers: J, body: JSON.stringify(decisionBody) });
        if (!r.ok) return { name, ok: false, detail: `hop 3 decision ${decisionPath} → ${r.status}: ${(await r.text().catch(() => "")).slice(0, 300)} (route missing/mismatched?)` };
        // 4. status flipped
        r = await fetch(`${baseUrl}${flow.base}/${id}`);
        if (!r.ok) return { name, ok: false, detail: `hop 4 get ${flow.base}/${id} → ${r.status}` };
        const item = (await r.json().catch(() => ({}))) as Record<string, unknown>;
        if (String(item[flow.statusField]) !== flow.approvedValue) {
          return { name, ok: false, detail: `hop 4: ${flow.statusField} is "${item[flow.statusField]}", expected "${flow.approvedValue}"` };
        }
        return { name, ok: true, detail: `journey OK: create → list → decide → ${flow.statusField}=${flow.approvedValue}` };
      });
    },
  };
}

/**
 * A real runtime gate for the frontend: `npm install` (if needed) + `npm run build`
 * (= tsc + vite build). Proves the frontend compiles into a real bundle. Graceful
 * skip (ok:true) when node is absent or there's no package.json.
 */
export function frontendBuildGate(): FunctionalGate {
  const name = "frontend-build";
  return {
    name,
    run: async (outputDir: string): Promise<GateResult> => {
      if (!existsSync(join(outputDir, "package.json"))) {
        return { name, ok: true, detail: "skipped (no frontend)" };
      }
      if (!hasBinary("npm")) {
        return { name, ok: true, detail: "skipped (no npm on PATH)" };
      }
      if (!existsSync(join(outputDir, "node_modules"))) {
        const inst = sh("npm install --no-audit --no-fund", outputDir);
        if (!inst.ok) return { name, ok: false, detail: `npm install failed:\n${inst.out}` };
      }
      const build = sh("npm run build", outputDir);
      return {
        name,
        ok: build.ok,
        detail: build.ok ? "frontend builds (tsc + vite build)" : `frontend build failed:\n${build.out}`,
      };
    },
  };
}

export async function pollHealth(url: string, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

/** A reusable functional gate: assert a SQLite DB exists and is non-empty. */
export function seededRowsGate(dbRelPath: string): FunctionalGate {
  return {
    name: "seeded-rows",
    run: async (outputDir: string): Promise<GateResult> => {
      const db = join(outputDir, dbRelPath);
      if (!existsSync(db) || statSync(db).size === 0) {
        return { name: "seeded-rows", ok: false, detail: `no seeded DB at ${dbRelPath}` };
      }
      const r = sh(
        `sqlite3 ${JSON.stringify(db)} "SELECT count(*) FROM sqlite_master WHERE type='table'"`,
        outputDir,
      );
      return { name: "seeded-rows", ok: r.ok, detail: r.ok ? `db present (${dbRelPath})` : r.out };
    },
  };
}
