/**
 * runScaffold acceptance (deterministic scaffold): materializes the spine +
 * selected modules, computes a BuildGuard whose moduleFixedPaths exclude
 * fill-slots, and reconcile (update) mode never clobbers existing app files.
 *
 * Run: node --import tsx --test src/build/build.test.ts
 */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildChoices } from "../choices/resolve.js";
import { runScaffold } from "./orchestrator.js";

function choicesInto(dir: string) {
  return buildChoices(
    { name: "Acme Ops", slug: "acme_ops", outputDir: dir },
    {
      generatedApp: {
        frontend: { uiKit: "tailwind" }, // → raw-agui-tailwind-frontend
        backend: { datastore: "sqlite" },
        modules: { backend: ["pptgen", "datastore"], frontend: ["twin-graph", "chat"] },
      },
    },
  );
}

test("runScaffold materializes spine + modules and computes the guard", () => {
  const out = join(mkdtempSync(join(tmpdir(), "build-")), "app");
  const choices = choicesInto(out);
  const { report, outputDir, guard } = runScaffold(choices);

  // Spine + a backend module + a frontend module (track-resolved: chat → chat-tailwind).
  assert.ok(existsSync(join(outputDir, "app/main.py")), "backend spine");
  assert.ok(existsSync(join(outputDir, "app/pptgen/agents/supervisor.py")), "pptgen module");
  assert.ok(existsSync(join(outputDir, "app/datastore/seed_generator.py")), "datastore module");
  assert.ok(existsSync(join(outputDir, "src/lib/agui.ts")), "tailwind frontend spine");
  assert.ok(existsSync(join(outputDir, "src/components/twin/TwinGraph.tsx")), "twin-graph module");

  // Fill-slots reported and NOT written.
  assert.ok(report.fillSlots.some((s) => s.path === "app/pptgen/domain.py"));
  assert.ok(!existsSync(join(outputDir, "app/pptgen/domain.py")), "fill-slot left for the builder");

  // Guard confines to outputDir and lists module files (minus fill-slots) as off-limits.
  assert.equal(guard.outputDir, outputDir);
  assert.ok(guard.moduleFixedPaths.includes("app/pptgen/agents/supervisor.py"));
  assert.ok(!guard.moduleFixedPaths.includes("app/pptgen/domain.py"), "fill-slot is writable");
});

test("update mode: reconcile scaffold never clobbers existing app files + writes agent-harness.json", () => {
  const out = join(mkdtempSync(join(tmpdir(), "build-")), "app");
  const choices = choicesInto(out);

  // First a normal build to lay the app down.
  runScaffold(choices);
  const configPath = join(out, "app", "config.py");
  assert.ok(existsSync(configPath), "config.py written by build");

  // Simulate a user edit to a spine file.
  const marker = "# USER EDIT — must survive update\n";
  writeFileSync(configPath, marker + readFileSync(configPath, "utf8"));

  // Update-mode scaffold must NOT overwrite that file.
  runScaffold(choices, undefined, { mode: "update" });
  assert.ok(readFileSync(configPath, "utf8").startsWith(marker), "user edit preserved in update mode");

  // agent-harness.json was persisted for re-entry.
  assert.ok(existsSync(join(out, "agent-harness.json")), "agent-harness.json persisted");
});
