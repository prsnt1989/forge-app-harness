/**
 * verify_app — run the harness's verification gates over a generated app. Wraps
 * src/build/verify.verify() (static gates by default). The functional journey gate
 * (journey_test) is a separate tool (Stage 4). Returns the gate table + first failure
 * so the orchestrator can dispatch a focused repair task.
 */
import { tool } from "@opencode-ai/plugin";
import { isAbsolute, resolve } from "node:path";
import { verify } from "../../src/build/verify.js";

export default tool({
  description:
    "Run the static verification gates (structure, python-compile, seam-usage, design-fidelity, " +
    "data-depth, persona-differentiation, report-download, auth-domain-contract, frontend-backend-" +
    "integration, readme, frontend-depth, frontend-typecheck) over a generated app dir. Returns the " +
    "gate results + the first failure detail.",
  args: {
    outputDir: tool.schema.string().describe("Absolute or cwd-relative path to the generated app"),
  },
  async execute(args, context) {
    const base = (context as { directory?: string }).directory ?? process.cwd();
    const outputDir = isAbsolute(args.outputDir) ? args.outputDir : resolve(base, args.outputDir);
    const result = await verify({ outputDir });
    const lines = result.gates.map((g) => `${g.ok ? "✓" : "✗"} ${g.name}${g.ok ? "" : " — " + g.detail.split("\n")[0]}`);
    return JSON.stringify(
      {
        ok: result.ok,
        gates: lines,
        firstFailure: result.firstFailure ? { name: result.firstFailure.name, detail: result.firstFailure.detail } : null,
      },
      null,
      2,
    );
  },
});
