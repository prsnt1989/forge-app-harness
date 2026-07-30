/**
 * scaffold_app — deterministic (no-LLM) scaffold tool for the opencode-based harness.
 *
 * Wraps the harness's existing scaffold engine (src/build/orchestrator.runScaffold +
 * src/choices/resolve) so an opencode agent can lay down the app spine + selected
 * prebuilt modules exactly as the current CLI does. Reused verbatim — the domain moat
 * (skeletons/ + scaffold engine) does NOT move.
 *
 * S0 goal: `opencode run "scaffold rwa-finance"` must produce the SAME tree as the
 * current runScaffold for examples/rwa-finance.choices.json.
 */
import { tool } from "@opencode-ai/plugin";
import { mkdirSync, writeFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { buildChoices, loadChoicesFile, setPath } from "../../src/choices/resolve.js";
import { runScaffold } from "../../src/build/orchestrator.js";
import { HARNESS_ROOT, SKELETONS } from "./harnessRoot.js";

export default tool({
  description:
    "Scaffold the app spine + selected prebuilt modules into the output dir (deterministic, no LLM). " +
    "Provide either a choices config file path OR a name+slug+outDir. Returns the file tree written, " +
    "the fill-slots the builder must author, and the resolved choices. Run this FIRST (task T0).",
  args: {
    configPath: tool.schema
      .string()
      .optional()
      .describe("Path to an agent-harness/choices JSON (e.g. examples/rwa-finance.choices.json)"),
    name: tool.schema.string().optional().describe("Project name (if no configPath)"),
    slug: tool.schema.string().optional().describe("Project slug, snake_case (if no configPath)"),
    outDir: tool.schema.string().optional().describe("Output directory for the generated app"),
  },
  async execute(args) {
    const abs = (p: string) => (isAbsolute(p) ? p : resolve(HARNESS_ROOT, p));

    let choices;
    if (args.configPath) {
      const raw = loadChoicesFile(abs(args.configPath)) as any;
      choices = buildChoices(raw.project, raw);
      // outDir override wins over the config's project.outputDir (deep-merge would keep the config's).
      if (args.outDir) choices = setPath(choices, "project.outputDir", args.outDir);
    } else {
      if (!args.name || !args.slug || !args.outDir) {
        return "Error: provide configPath, or all of name+slug+outDir.";
      }
      choices = buildChoices({ name: args.name, slug: args.slug, outputDir: args.outDir });
    }

    const outcome = runScaffold(choices, SKELETONS);
    const { report } = outcome;
    const fillSlots = report.fillSlots.map((s: any) => `${s.path} — ${s.intent}`);

    // Persist guard state so the harness-guard plugin can enforce write-confinement +
    // reuse-first for every subsequent write/edit into this app.
    try {
      const harnessDir = join(outcome.outputDir, ".harness");
      mkdirSync(harnessDir, { recursive: true });
      writeFileSync(
        join(harnessDir, "guard.json"),
        JSON.stringify({ outputDir: outcome.outputDir, moduleFixedPaths: outcome.guard.moduleFixedPaths }, null, 2),
      );
      // Persist the fill-slots for the T2b-fillslots builder — but EXCLUDE paths owned by
      // dedicated tasks (models=T1, agent=T4, App.tsx=T6, pages/*=T7 screens). T2b authors only
      // the small module domain.py + lib/* helpers, so its turn stays small/reliable (a
      // fill-EVERYTHING turn was too large and hung). An unfilled module slot (e.g.
      // app/auth/domain.py) aborts register_agent and 404s all routes, so these still get authored.
      const OWNED_BY_OTHER_TASK = /^(app\/domain\/models\.py|app\/agent\.py|src\/App\.tsx|src\/pages\/.*\.tsx)$/;
      writeFileSync(
        join(harnessDir, "fill-slots.json"),
        JSON.stringify(
          report.fillSlots
            .filter((s: any) => !OWNED_BY_OTHER_TASK.test(s.path))
            .map((s: any) => ({ path: s.path, intent: s.intent, origin: s.origin })),
          null,
          2,
        ),
      );
    } catch {
      /* non-fatal */
    }
    return JSON.stringify(
      {
        outputDir: outcome.outputDir,
        filesWritten: report.written.length,
        files: report.written,
        fillSlots,
        modules: outcome.choices.generatedApp.modules,
        frontendUiKit: outcome.choices.generatedApp.frontend.uiKit,
      },
      null,
      2,
    );
  },
});
