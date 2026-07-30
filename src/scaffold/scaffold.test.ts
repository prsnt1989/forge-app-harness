/**
 * M0 acceptance test: the scaffold engine materializes the backend spine with
 * params substituted, excludes fill-slots, and never emits template tokens or
 * manifests into the generated tree.
 *
 * Run: node --import tsx --test src/scaffold/scaffold.test.ts
 */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { SkeletonStore } from "./skeletonStore.js";
import { scaffold } from "./index.js";
import { renderTemplate } from "./template.js";
import { buildChoices } from "../choices/resolve.js";
import { runScaffold } from "../build/orchestrator.js";

test("renderTemplate substitutes, defaults, escapes", () => {
  assert.equal(renderTemplate("{{a}}-{{b|x}}", { a: "1" }), "1-x");
  assert.equal(renderTemplate("\\{{a}}", {}), "{{a}}");
  assert.throws(() => renderTemplate("{{missing}}", {}));
});

test("scaffold materializes maf-fastapi-backend spine", () => {
  const store = new SkeletonStore().load();
  assert.ok(
    store.listSkeletons().some((s) => s.name === "maf-fastapi-backend"),
    "backend skeleton should be discovered",
  );

  const target = mkdtempSync(join(tmpdir(), "harness-scaffold-"));
  const report = scaffold({
    store,
    targetRoot: target,
    skeletons: ["maf-fastapi-backend"],
    params: {
      project_name: "Acme Ops",
      project_slug: "acme_ops",
      backend_port: 8007,
      frontend_port: 3007,
      azure_deployment: "gpt-4o",
      azure_api_version: "2025-03-01-preview",
      datastore_backend: "sqlite",
      session_store: "json-file",
    },
  });

  // Spine files landed.
  for (const rel of [
    "pyproject.toml",
    "app/config.py",
    "app/shared/maf_client.py",
    "app/shared/llm_client.py",
    "app/session_store.py",
    "app/skills.py",
    "app/main.py",
  ]) {
    assert.ok(existsSync(join(target, rel)), `expected ${rel} to exist`);
  }

  // Fill-slots were NOT written.
  assert.ok(!existsSync(join(target, "app/agent.py")), "fill-slot agent.py must be left for the agent");
  assert.ok(report.fillSlots.some((s) => s.path === "app/agent.py"));

  // Params substituted; no leftover tokens; version pins inlined.
  const cfg = readFileSync(join(target, "app/config.py"), "utf8");
  assert.ok(cfg.includes("Acme Ops"), "project_name substituted");
  assert.ok(cfg.includes("port: int = 8007"), "backend_port substituted");
  assert.ok(cfg.includes('datastore_backend: str = "sqlite"'));
  assert.ok(!/\{\{/.test(cfg), "no unresolved {{tokens}} in config.py");

  const pyproj = readFileSync(join(target, "pyproject.toml"), "utf8");
  assert.ok(pyproj.includes("agent-framework>=1.12.1"), "version pin from versions.json inlined");
  assert.ok(pyproj.includes("openai>=2.48.0"), "openai v2 pin inlined");
  assert.ok(!/\{\{/.test(pyproj), "no unresolved {{tokens}} in pyproject.toml");

  // Manifest never copied.
  assert.ok(!existsSync(join(target, "skeleton.manifest.json")));
});

test("scaffold writes a personalized README with correct run instructions", () => {
  const out = join(mkdtempSync(join(tmpdir(), "readme-")), "app");
  const choices = buildChoices(
    { name: "Acme Ops", slug: "acme_ops", outputDir: out },
    { generatedApp: { frontend: { uiKit: "tailwind" }, backend: { datastore: "sqlite" }, modules: { backend: ["datastore"], frontend: [] } } },
  );
  runScaffold(choices);

  const readme = readFileSync(join(out, "README.md"), "utf8");
  assert.ok(readme.includes("# Acme Ops"), "app name substituted");
  assert.ok(readme.includes("uvicorn app.main:app"), "backend run command present");
  assert.ok(readme.includes("npm run dev"), "frontend run command present");
  assert.ok(readme.includes("/api/health"), "health endpoint documented");
  assert.ok(readme.includes("cp .env.example .env"), "configure step present");
  assert.ok(!/\{\{/.test(readme), "no unresolved {{tokens}} in README");
  // tailwind variant → no CopilotKit runtime step.
  assert.ok(!readme.includes("dev:copilot"), "raw-agui variant should not mention dev:copilot");
});

test("README frontend steps include dev:copilot for the CopilotKit variant", () => {
  const out = join(mkdtempSync(join(tmpdir(), "readme-cp-")), "app");
  const choices = buildChoices(
    { name: "Copilot App", slug: "copilot_app", outputDir: out },
    { generatedApp: { frontend: { uiKit: "fluent9" }, modules: { backend: [], frontend: [] } } },
  );
  runScaffold(choices);
  const readme = readFileSync(join(out, "README.md"), "utf8");
  assert.ok(readme.includes("dev:copilot"), "copilotkit variant must document the runtime step");
});

test("auth + report-renderers modules ship the hardened contracts", () => {
  const out = join(mkdtempSync(join(tmpdir(), "contract-")), "app");
  const choices = buildChoices(
    { name: "RWA", slug: "rwa", outputDir: out },
    {
      generatedApp: {
        frontend: { uiKit: "tailwind" },
        backend: { datastore: "sqlite" },
        modules: { backend: ["datastore", "auth", "reportgen", "report-store"], frontend: ["auth", "report-renderers", "event-bus"] },
      },
    },
  );
  runScaffold(choices);

  // Fix 1: auth routes.py imports PERSONAS hard but DEMO_* defensively (no crash if a
  // fill-slot domain.py drops the demo creds).
  const routes = readFileSync(join(out, "app", "auth", "routes.py"), "utf8");
  assert.ok(/from \.domain import PERSONAS/.test(routes), "PERSONAS imported hard");
  assert.ok(/except ImportError/.test(routes), "DEMO_* imported defensively");
  assert.ok(!/from \.domain import DEMO_PASSWORD, DEMO_USERNAME, PERSONAS/.test(routes), "no fatal combined import");

  // Fix 4: reports barrel re-exports the renderers with the real names (incl. capital renderPDF).
  const barrel = readFileSync(join(out, "src", "reports", "index.ts"), "utf8");
  assert.ok(/export \{ renderDoc \} from '\.\.\/docx\/renderer'/.test(barrel));
  assert.ok(/export \{ renderSheet \} from '\.\.\/xlsx\/renderer'/.test(barrel));
  assert.ok(/export \{ renderPDF \} from '\.\.\/pdf\/renderer'/.test(barrel), "renderPDF capital re-exported");
});
