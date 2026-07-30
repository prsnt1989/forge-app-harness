/**
 * synthesize_plan — deterministic plan synthesis (the anti-duplication spine).
 *
 * Reads the discovery artifact (personas/journeys/entities) — or takes them inline —
 * and produces the canonical, globally-deduped SCREEN set + ONE REST contract per entity
 * via src/plan/synthesize (pure, no LLM). Writes .harness/screens.json +
 * .harness/rest-contract.json and returns a summary + any coherence issues.
 *
 * The synthesizer agent calls this instead of hand-deriving screens, so duplicate/
 * fragmented pages (the 15-page bug) are impossible by construction.
 */
import { tool } from "@opencode-ai/plugin";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { synthesizePlan, synthesizeTasks, synthesizeDesignSystem } from "../../src/plan/synthesize.js";
import type { Persona, Journey, Entity } from "../../src/state/types.js";

export default tool({
  description:
    "Deterministically synthesize the canonical SCREEN set + one REST contract per entity from the " +
    "captured personas/journeys/entities, and write .harness/screens.json + .harness/rest-contract.json. " +
    "Consolidates journey steps into a small deduped screen set (a screen shared by multiple personas is " +
    "ONE entry) and drops non-page steps (login/nav). Call this in the synthesizer phase after discovery. " +
    "Reads discovery from .harness/discovery.json unless personas/journeys/entities are passed inline (JSON).",
  args: {
    workspace: tool.schema.string().optional().describe("The generated app dir (defaults to cwd)"),
    personasJson: tool.schema.string().optional().describe("Inline personas JSON (else read discovery.json)"),
    journeysJson: tool.schema.string().optional().describe("Inline journeys JSON"),
    entitiesJson: tool.schema.string().optional().describe("Inline entities JSON"),
  },
  async execute(args, context) {
    const base = (context as { directory?: string }).directory ?? process.cwd();
    const ws = args.workspace ? (isAbsolute(args.workspace) ? args.workspace : resolve(base, args.workspace)) : base;
    const harness = join(ws, ".harness");

    let lookAndFeel: string | undefined;
    const readDisc = (): { personas: Persona[]; journeys: Journey[]; entities: Entity[] } => {
      const p = join(harness, "discovery.json");
      if (existsSync(p)) {
        try {
          const d = JSON.parse(readFileSync(p, "utf8"));
          lookAndFeel = d.lookAndFeel;
          return { personas: d.personas ?? [], journeys: d.journeys ?? [], entities: d.entities ?? [] };
        } catch {
          /* fall through */
        }
      }
      return { personas: [], journeys: [], entities: [] };
    };
    const parse = <T>(s: string | undefined, fallback: T): T => {
      if (!s) return fallback;
      try {
        return JSON.parse(s) as T;
      } catch {
        return fallback;
      }
    };

    const disc = readDisc();
    const personas = parse<Persona[]>(args.personasJson, disc.personas);
    const journeys = parse<Journey[]>(args.journeysJson, disc.journeys);
    const entities = parse<Entity[]>(args.entitiesJson, disc.entities);

    if (!personas.length || !entities.length) {
      return "Error: need personas + entities (from .harness/discovery.json or inline). Run discovery first.";
    }

    const plan = synthesizePlan(personas, journeys, entities);
    const tasks = synthesizeTasks(plan);
    const design = synthesizeDesignSystem(lookAndFeel);
    mkdirSync(harness, { recursive: true });
    writeFileSync(join(harness, "screens.json"), JSON.stringify(plan.screens, null, 2));
    writeFileSync(join(harness, "rest-contract.json"), JSON.stringify(plan.restContract, null, 2));
    writeFileSync(join(harness, "tasks.json"), JSON.stringify(tasks, null, 2));
    // Write the data-model + design-system deterministically too, so NOTHING downstream (models,
    // seeding, the journey test's body derivation, screens' look/feel) depends on the LLM
    // remembering to author them. The journey test previously broke when data-model.json was absent.
    writeFileSync(join(harness, "data-model.json"), JSON.stringify(entities, null, 2));
    writeFileSync(join(harness, "design-system.json"), JSON.stringify(design, null, 2));

    return JSON.stringify(
      {
        wrote: [
          ".harness/screens.json",
          ".harness/rest-contract.json",
          ".harness/tasks.json",
          ".harness/data-model.json",
          ".harness/design-system.json",
        ],
        screenCount: plan.screens.length,
        taskCount: tasks.length,
        screens: plan.screens.map((s) => `${s.component} [${s.archetype}/${s.entity}] ${s.route} serves(${s.servesPersonas.join(",")})`),
        entities: plan.restContract.map((r) => `${r.entity}: ${r.routes.map((x) => x.method + " " + x.path).join(", ")}`),
        designSystem: design,
        issues: plan.issues,
      },
      null,
      2,
    );
  },
});
