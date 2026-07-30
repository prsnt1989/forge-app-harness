/**
 * harnessRoot — resolve the harness repo root for the opencode custom tools.
 *
 * The tools import the harness's domain engine (src/scaffold, src/build/verify,
 * src/plan/synthesize, …) and read skeletons/ from it. Two install shapes must work:
 *
 *   1. REPO-LOCAL (dev / this repo): the tools live at <repo>/.opencode/tools/, so the
 *      repo root is two levels up from this file. This is the S0–S5 proven path.
 *
 *   2. GLOBAL (~/.config/opencode, S6): the tools are copied/symlinked out of the repo, so
 *      the "../.." relative path no longer points at the harness. In that case the harness
 *      root MUST be supplied via the HARNESS_ROOT env var (set once at install time, e.g.
 *      `export HARNESS_ROOT=/path/to/app-harness`). We honor it whenever it is set and
 *      points at a real harness checkout (has a skeletons/ dir).
 *
 * HARNESS_ROOT (when set + valid) always wins, so a global install is unambiguous and a dev
 * can override the resolution for testing; otherwise we fall back to the repo-local layout.
 */
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

function looksLikeHarness(dir: string): boolean {
  return existsSync(resolve(dir, "skeletons")) && existsSync(resolve(dir, "src"));
}

export function harnessRoot(): string {
  const env = process.env.HARNESS_ROOT;
  if (env && looksLikeHarness(env)) return resolve(env);
  // Repo-local: <repo>/.opencode/tools/harnessRoot.ts → two levels up.
  const local = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
  if (looksLikeHarness(local)) return local;
  // Last resort: return whatever env says (even if unvalidated) so the error is actionable,
  // else the local guess — the caller's own file ops will surface a clear ENOENT.
  return env ? resolve(env) : local;
}

export const HARNESS_ROOT = harnessRoot();
export const SKELETONS = resolve(HARNESS_ROOT, "skeletons");
