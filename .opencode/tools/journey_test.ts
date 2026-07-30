/**
 * journey_test — the functional cross-persona flow gate. Derives the primary flow
 * (create → list → decide → status) from the canonical plan + data-model artifacts,
 * boots the generated backend, and drives it over HTTP. Proves the app actually WORKS,
 * not just compiles. Returns the gate result (which hop passed/failed) for the repair loop.
 */
import { tool } from "@opencode-ai/plugin";
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { journeyGate } from "../../src/build/verify.js";
import { derivePrimaryFlow } from "../../src/plan/synthesize.js";
import type { Entity } from "../../src/state/types.js";

export default tool({
  description:
    "Run the functional journey test on a generated app: boot the backend and drive the primary flow " +
    "create → list → approve/decide with a note → status changed, over HTTP. Proves the cross-persona " +
    "demo path actually works. Reads .harness/screens.json + rest-contract.json + data-model.json to " +
    "derive the flow. Returns which hop passed/failed. Run after the build (task T8).",
  args: {
    workspace: tool.schema.string().describe("The generated app dir"),
  },
  async execute(args, context) {
    const base = (context as { directory?: string }).directory ?? process.cwd();
    const ws = isAbsolute(args.workspace) ? args.workspace : resolve(base, args.workspace);
    const harness = join(ws, ".harness");
    const readJson = (name: string): any => {
      const p = join(harness, name);
      return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null;
    };

    const screens = readJson("screens.json");
    const restContract = readJson("rest-contract.json");
    const dataModel = readJson("data-model.json");
    if (!screens || !restContract) {
      return JSON.stringify({ ok: false, detail: "missing .harness/screens.json or rest-contract.json — run synthesize_plan first" });
    }
    const entities: Entity[] = (dataModel as Entity[]) ?? [];
    const flow = derivePrimaryFlow({ screens, restContract, issues: [] }, entities);

    const result = await journeyGate(flow).run(ws);
    return JSON.stringify({ ok: result.ok, detail: result.detail, flow: flow ? { base: flow.base, decisionPath: flow.decisionPath } : null }, null, 2);
  },
});
