/**
 * list_modules — catalog awareness for planning agents. Wraps SkeletonStore so a
 * perspective/synthesizer agent can see the prebuilt module catalog (reuse-first)
 * without guessing. No LLM, no side effects.
 */
import { tool } from "@opencode-ai/plugin";
import { SkeletonStore } from "../../src/scaffold/skeletonStore.js";
import { SKELETONS } from "./harnessRoot.js";

export default tool({
  description:
    "List the prebuilt module catalog (name → description, backend/frontend, track). " +
    "Pass a module name for its full detail (requires, fill-slots). Use during planning to " +
    "select reusable modules instead of inventing features (reuse-first).",
  args: {
    name: tool.schema.string().optional().describe("A module name for full detail; omit for the catalog"),
  },
  async execute(args) {
    const store = new SkeletonStore(SKELETONS).load();
    if (args.name) {
      return store.moduleDetail(args.name) ?? `No module named "${args.name}".`;
    }
    return store.catalogSummary();
  },
});
