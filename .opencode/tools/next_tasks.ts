/**
 * next_tasks — the deterministic DAG walker for the orchestrator. Reads .harness/tasks.json
 * + .harness/completed.json and returns the tasks whose dependencies are ALL complete and
 * that aren't done yet (the "ready" frontier). Keeps DAG ordering out of the model's hands.
 */
import { tool } from "@opencode-ai/plugin";
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";

interface Task { id: string; type: string; title: string; deps: string[]; target?: string; detail?: string }

export default tool({
  description:
    "Return the build tasks that are READY to run now (all deps complete, not yet done), from " +
    ".harness/tasks.json and .harness/completed.json. Call this repeatedly to walk the DAG: run the " +
    "returned tasks (dispatch a builder subagent per task), then call again until it returns [] (done). " +
    "Also returns counts so you know overall progress.",
  args: {
    workspace: tool.schema.string().optional().describe("The generated app dir (defaults to cwd)"),
  },
  async execute(args, context) {
    const base = (context as { directory?: string }).directory ?? process.cwd();
    const ws = args.workspace ? (isAbsolute(args.workspace) ? args.workspace : resolve(base, args.workspace)) : base;
    const harness = join(ws, ".harness");

    const tasksFile = join(harness, "tasks.json");
    if (!existsSync(tasksFile)) return JSON.stringify({ error: "no .harness/tasks.json — run synthesize_plan first" });
    const tasks: Task[] = JSON.parse(readFileSync(tasksFile, "utf8"));

    const completedFile = join(harness, "completed.json");
    let completed: Array<{ task: string }> = [];
    if (existsSync(completedFile)) {
      try {
        completed = JSON.parse(readFileSync(completedFile, "utf8"));
      } catch {
        completed = [];
      }
    }
    const done = new Set(completed.map((c) => c.task));
    const ready = tasks.filter((t) => !done.has(t.id) && t.deps.every((d) => done.has(d)));

    return JSON.stringify(
      {
        total: tasks.length,
        completed: done.size,
        remaining: tasks.length - done.size,
        ready: ready.map((t) => ({ id: t.id, type: t.type, title: t.title, target: t.target, detail: t.detail })),
      },
      null,
      2,
    );
  },
});
