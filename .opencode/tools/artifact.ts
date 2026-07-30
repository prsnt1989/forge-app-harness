/**
 * artifact — read/write the canonical planning artifacts under <workspace>/.harness/.
 *
 * These files ARE the coherence spine of the build: the synthesizer writes them once,
 * and every builder task reads its slice. Keeping them in one place (not in transcripts)
 * is what makes duplicate screens / endpoint split-brain structurally impossible.
 *
 * Known artifacts: discovery, choices, screens, rest-contract, data-model, design-system,
 * tasks, completed. Stored as .harness/<name>.json.
 */
import { tool } from "@opencode-ai/plugin";
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";

const ALLOWED = new Set([
  "discovery",
  "choices",
  "screens",
  "rest-contract",
  "data-model",
  "design-system",
  "tasks",
  "completed",
]);

function harnessDir(workspace: string | undefined, base: string): string {
  const ws = workspace ? (isAbsolute(workspace) ? workspace : resolve(base, workspace)) : base;
  return join(ws, ".harness");
}

export default tool({
  description:
    "Read or write a canonical planning artifact under .harness/ (the shared build spine). " +
    "Artifacts: discovery, choices, screens, rest-contract, data-model, design-system, tasks, completed. " +
    "action='read' returns the JSON (or null if absent); action='write' persists `data` (JSON); " +
    "action='append' atomically merges ONE record into a JSON-array artifact (use this for `completed` — " +
    "it read-merges-writes in a single call so concurrent builders never clobber each other; dedupes by " +
    "`task` id, last write wins); action='list' lists which artifacts exist. Pass `workspace` = the app dir.",
  args: {
    action: tool.schema.enum(["read", "write", "append", "list"]).describe("read | write | append | list"),
    name: tool.schema.string().optional().describe("Artifact name (required for read/write/append)"),
    data: tool.schema.string().optional().describe("JSON string: the full value for write, or ONE record for append"),
    workspace: tool.schema.string().optional().describe("The generated app dir (defaults to cwd)"),
  },
  async execute(args, context) {
    const base = (context as { directory?: string }).directory ?? process.cwd();
    const dir = harnessDir(args.workspace, base);

    if (args.action === "list") {
      if (!existsSync(dir)) return "[]";
      return JSON.stringify(readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, "")));
    }
    if (!args.name || !ALLOWED.has(args.name)) {
      return `Error: name must be one of ${[...ALLOWED].join(", ")}.`;
    }
    const file = join(dir, `${args.name}.json`);

    if (args.action === "read") {
      if (!existsSync(file)) return "null";
      return readFileSync(file, "utf8");
    }

    if (!args.data) return "Error: 'data' (JSON string) is required for write/append.";
    let parsed: unknown;
    try {
      parsed = JSON.parse(args.data);
    } catch (e) {
      return `Error: data is not valid JSON: ${(e as Error).message}`;
    }
    mkdirSync(dir, { recursive: true });

    // append: read-merge-write in ONE synchronous pass so concurrent builder subagents
    // (dispatched in parallel over independent screen tasks) can't clobber each other's
    // updates. Node runs tool executes in a single process; this fs section never yields.
    if (args.action === "append") {
      let arr: any[] = [];
      if (existsSync(file)) {
        try {
          const cur = JSON.parse(readFileSync(file, "utf8"));
          if (Array.isArray(cur)) arr = cur;
        } catch {
          /* corrupt/partial file — start fresh rather than lose the incoming record */
        }
      }
      const rec = parsed as Record<string, unknown>;
      // Dedupe by `task` id when present (a retried task overwrites its prior entry).
      const key = rec && typeof rec === "object" ? (rec.task ?? rec.id) : undefined;
      if (key !== undefined) {
        const idx = arr.findIndex((e) => e && (e.task === key || e.id === key));
        if (idx >= 0) arr[idx] = rec;
        else arr.push(rec);
      } else {
        arr.push(rec);
      }
      writeFileSync(file, JSON.stringify(arr, null, 2));
      return `Appended to .harness/${args.name}.json (${arr.length} records)`;
    }

    // write (full replace)
    writeFileSync(file, JSON.stringify(parsed, null, 2));
    return `Wrote .harness/${args.name}.json`;
  },
});
