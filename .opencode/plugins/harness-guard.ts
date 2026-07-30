/**
 * harness-guard — enforces the harness's build guardrails (AGENTS.md §6/§7) at the
 * opencode runtime layer, so no agent can violate them regardless of prompt.
 *
 * Implements the `assertWritable` policy (the `BuildGuard` type lives in src/scaffold/index.ts)
 * as a `tool.execute.before` hook on the native `write`/`edit` tools:
 *   - write-confinement: refuse writes/edits outside the generated app's output dir.
 *   - reuse-first (§7): refuse `write` that would OVERWRITE a prebuilt-module file
 *     (they must be reused / their fill-slots edited, not rewritten). `edit` is allowed.
 *
 * Guard state (outputDir + moduleFixedPaths) is read from `<outputDir>/.harness/guard.json`,
 * which the scaffold_app tool writes after laying down the app. If no guard.json is found
 * (e.g. planning phase, or a non-harness session), the hook is a no-op.
 */
import type { Plugin } from "@opencode-ai/plugin";
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";

interface GuardState {
  outputDir: string;
  moduleFixedPaths: string[];
}

/** Find the nearest .harness/guard.json at or above `dir` (bounded walk). */
function loadGuard(dir: string): GuardState | null {
  let d = resolve(dir);
  for (let i = 0; i < 8; i++) {
    const p = join(d, ".harness", "guard.json");
    if (existsSync(p)) {
      try {
        const g = JSON.parse(readFileSync(p, "utf8")) as GuardState;
        if (g.outputDir) return g;
      } catch {
        /* ignore malformed */
      }
    }
    const parent = resolve(d, "..");
    if (parent === d) break;
    d = parent;
  }
  return null;
}

export const HarnessGuard: Plugin = async ({ directory, worktree }) => {
  const cwd = worktree || directory || process.cwd();
  return {
    "tool.execute.before": async (input, output) => {
      if (input.tool !== "write" && input.tool !== "edit") return;
      const filePath: string | undefined = output.args?.filePath ?? output.args?.path;
      if (!filePath) return;

      // Find guard.json by walking up from the TARGET file (the app root has .harness/),
      // falling back to cwd — the file being written lives inside the guarded app dir.
      const fileDir = isAbsolute(filePath) ? resolve(filePath, "..") : resolve(cwd, filePath, "..");
      const guard = loadGuard(fileDir) ?? loadGuard(cwd);
      if (!guard) return; // no active build guard → don't interfere

      const abs = isAbsolute(filePath) ? filePath : resolve(guard.outputDir, filePath);
      const rel = relative(guard.outputDir, abs);
      if (rel.startsWith("..") || isAbsolute(rel)) {
        throw new Error(`Refusing to ${input.tool} outside the app output dir (${guard.outputDir}): ${abs}`);
      }
      const relPosix = rel.replace(/\\/g, "/");
      if (input.tool === "write" && guard.moduleFixedPaths.includes(relPosix) && existsSync(abs)) {
        throw new Error(
          `"${relPosix}" is a prebuilt-module file already scaffolded. Reuse it — edit its fill-slot ` +
            `instead of rewriting the module (AGENTS.md §7).`,
        );
      }
    },
  };
};
