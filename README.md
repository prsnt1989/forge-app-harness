# Agent Harness

A multi-agent build system that **interviews you, plans an agentic app, gets your approval, then
builds it** — reusing a library of proven, prebuilt agent pipelines and UI components instead of
regenerating them every time. It runs on [opencode](https://opencode.ai): a team of subagents work
against a **deterministic coherence spine** so duplicate / fragmented output is structurally
impossible.

It ships pre-wired with the stack these apps actually use (FastAPI + Microsoft Agent Framework,
Azure OpenAI, Vite + React + Tailwind, raw AG-UI, SQLite) and a strict, always-on `AGENTS.md` that
enforces raw-data / no-mimicry discipline so you never retype it.

## Readiness status — read this first

The build pipeline **runs end-to-end and produces coherent apps** — deduped screens, one canonical
API contract per entity, a dependency-ordered build, a functional journey test, and a runtime MAF
agent with tools. It is **ready for a supervised build**, **not yet fully push-button**. Budget for:

- **Stream hangs.** `gpt-5.4-mini` streams intermittently freeze and opencode's timeouts don't always
  abort them. The DAG retries on resume, so you may need to **kill and re-run the same command** a
  few times (it resumes from `.harness/completed.json`). A full build is ~30–40 min.
- **Wiring gaps to hand-fix.** The gates prove the app *compiles* and one *happy-path* flow works —
  not that every persona feature is wired. Real builds have shipped with the shell importing the
  `_Example*` template pages instead of the authored ones, an unmounted module router, a missing
  report-generate route, and the chat agent not mounted in the UI. **Always run
  [`POST_BUILD_CHECKLIST.md`](POST_BUILD_CHECKLIST.md) after a build** and expect a few small fixes.
- **Two agent layers** — don't confuse them: the *harness* agents (orchestrator/builder/…) build the
  app; the *generated* app gets its own MAF agent at `/api/agent`.

## Install (one-time)

**Prerequisites:** the [opencode](https://opencode.ai) CLI, `python3`, and `node`/`npm` on PATH.
Authenticate opencode's model provider first: `opencode auth login` (the *build* agents run on
`openai/gpt-5.4-mini`).

Then run the installer from this repo:

```bash
git clone <app-harness-repo> ~/app-harness && cd ~/app-harness
opencode auth login          # if you haven't already
./install.sh                 # or: MODEL=openai/gpt-5.4-mini ./install.sh
```

`install.sh` is idempotent and:
1. pins `@opencode-ai/plugin` to your exact `opencode --version` (a mismatch breaks the plugin API),
2. symlinks `.opencode/{tools,agents,plugins}` into `~/.config/opencode` (global install),
3. writes `~/.config/opencode/opencode.json` (model pin + stream timeouts + an **absolute** path to
   this repo's `AGENTS.md`),
4. exports `HARNESS_ROOT` in your shell rc so the global tools can find `skeletons/` + the engine.

Open a new shell, then verify from anywhere: `cd /tmp && opencode agent list` should list
`orchestrator`, `builder`, `discovery`, `synthesizer`.

> Manual/dev alternative: skip the global install and just run `opencode` **from inside this repo**
> (`.opencode/` is picked up automatically); `HARNESS_ROOT` isn't needed there.

## How it builds

```
discovery → synthesis → (approve) → scaffold → DAG build → verify + journey test
```

1. **Discovery** (`@discovery`) interviews you via opencode's `question` tool → writes
   `.harness/discovery.json` (personas, journeys, entities, look/feel, acceptance).
2. **Synthesis** (`@synthesizer` → `synthesize_plan`, *deterministic, no LLM*) folds all the journey
   steps into a **small globally-deduped screen set** and **one canonical REST contract per entity**,
   then emits a dependency-ordered **task DAG**. This is the anti-fragmentation core:
   `src/plan/synthesize.ts` (`classifyStep` / `synthesizeScreens` / `synthesizeRestContract` /
   `synthesizeTasks` / `derivePrimaryFlow`).
3. **Approve** — the orchestrator shows the screen set + contract via `question`; build only on OK.
4. **Scaffold** (`scaffold_app`) copies the app spine + selected prebuilt modules deterministically,
   and records fill-slots + guard state into `.harness/`.
5. **Incremental build** — the orchestrator walks the DAG (`next_tasks`), dispatching **one fresh
   `@builder` subagent per ready task** (independent tasks run in parallel). Each builder sees only
   its task + the relevant artifact slice + completed-dependency symbols — never the whole plan or
   sibling transcripts — and records its output atomically into `.harness/completed.json`.
6. **Verify** — `verify_app` (the static gates) then `journey_test`, which **boots the backend and
   drives the real cross-persona flow** (create → list → approve-with-note → status flipped),
   deriving request bodies from the live OpenAPI schema. Failures feed a bounded repair task.

## Build a new application

opencode confines writes to the current directory, so you **run from the new app's own directory**;
the globally-installed `.opencode/` + `HARNESS_ROOT` supply the harness.

**1. Create the app dir + its runtime credentials.** The *generated* app calls an LLM at runtime, so
it needs its own `.env`:
```bash
mkdir -p ~/apps/my_app/.harness && cd ~/apps/my_app
cat > .env <<'ENV'
AZURE_OPENAI_ENDPOINT=https://<you>.openai.azure.com
AZURE_OPENAI_API_KEY=<key>
AZURE_OPENAI_DEPLOYMENT=gpt-5.4-mini
AZURE_OPENAI_API_VERSION=2025-03-01-preview
ENV
```

**2. Describe the app.** Either let `@discovery` interview you (interactive), or pre-seed
`.harness/discovery.json` (repeatable) with `personas`, `journeys` (each step has an `action` +
`feature`), `entities` (rich fields), and a `lookAndFeel` line. The harness turns journey *steps*
into a small deduped **screen set** + one **REST contract per entity** — you don't design pages.

**3. Pick the stack + modules.** Copy an example choices file and edit `generatedApp.modules`:
```bash
cp "$HARNESS_ROOT/examples/rwa-finance-auth.choices.json" choices.json
```
Available modules — **backend**: `datastore`, `auth`, `file-upload`, `reportgen`, `report-store`,
`presentation`, `pptgen`, `outreach`, `scenario`, `ontology-skills`; **frontend (tailwind track)**:
`auth-tailwind`, `chat-tailwind`, `chat-sessions`, `file-upload-tailwind`, `hitl-approval`,
`report-renderers`, `event-bus`, `exec-result`, `twin-graph`. (Run `list_modules` for descriptions.)

**4. Build.** From the app dir:
```bash
opencode run --agent orchestrator \
  "Workspace = current dir. discovery.json is written (skip discovery). Run synthesize_plan, then \
   scaffold_app with configPath choices.json outDir $(pwd), then walk the DAG dispatching a @builder \
   per ready task until remaining=0, then verify_app + journey_test. Report the gate table + journey."
```
Runs **synthesis → scaffold → per-screen builders (DAG) → verify + functional journey test**
(~30–40 min; gpt-5.4-mini is slow). The coherence spine is written to `.harness/*.json`
(`screens`, `rest-contract`, `data-model`, `design-system`, `tasks`, `completed`, `fill-slots`, `guard`).

**5. Verify before trusting it.** Work through **[`POST_BUILD_CHECKLIST.md`](POST_BUILD_CHECKLIST.md)** —
the gates prove compilation + one happy-path flow, not every persona feature (see caveats above).

**6. Run the app** (commands are also in the generated `README.md`):
```bash
python3 -m venv .venv && .venv/bin/pip install -q . && set -a && . ./.env && set +a
SEED_ON_STARTUP=1 .venv/bin/uvicorn app.main:app --port 8000 &   # backend
npm install && npm run dev                                        # frontend (ports in vite.config.ts)
```

### Updating an app the harness built
Re-run the orchestrator from the existing app dir describing the change — it re-enters
synthesis→build scoped to the change; existing files are reconcile-only (never clobbered).

## The `.opencode/` runtime

| Path | What it is |
|---|---|
| `opencode.json` | model pin, `instructions: [AGENTS.md]`, provider stream timeouts (chunk/header/request) so a stalled `gpt-5.4-mini` stream aborts + retries instead of hanging |
| `agents/{orchestrator,discovery,synthesizer,builder}.md` | the subagent team (orchestrator primary; the rest subagents) |
| `tools/{scaffold_app,synthesize_plan,next_tasks,journey_test,verify_app,list_modules,artifact}.ts` | custom tools wrapping the reused domain engine; `harnessRoot.ts` resolves the repo (env-first, S6-ready) |
| `plugins/harness-guard.ts` | `tool.execute.before` guard: blocks out-of-dir writes + rewriting prebuilt modules (reuse-first), allows edits + fill-slots |

## The domain engine (`src/`)

opencode owns orchestration; `src/` is the deterministic, tested domain layer the tools call:

```
src/
  plan/         deterministic synthesis: screens + REST contract + task DAG + primary flow (no LLM)
  scaffold/     skeleton/module copy engine + BuildGuard + fill-slot reporting
  build/        runScaffold (frontend-track coherence) + verify gates (incl. functional-journey + bodyFromOpenApi)
  choices/      the zod config schema, catalog, resolver, param mapping
  state/types.ts  shared discovery types (Persona / Journey / Entity)
  util/         logger
skeletons/      the app template: spine skeletons + prebuilt module library + versions.json
                (frontend spine ships the AppShell + 6 archetype reference pages: _Example{Dashboard,
                 ListDetail,Form,Approval,AdminTable,Report}.tsx — the quality bar builders mirror)
AGENTS.md       the strict standing rules (mirrored to CLAUDE.md)
examples/       reproducible choices files (rwa-finance, rwa-finance-auth, ontology-builder)
install.sh      one-time global install onto opencode (Part A)
POST_BUILD_CHECKLIST.md   run after every build — catches the known wiring gaps
```

Run the harness's own test suite with `npm test` (`tsc --noEmit` via `npm run typecheck`).

## The screen archetypes

Every real page a builder writes mirrors a shipped reference under
`skeletons/raw-agui-tailwind-frontend/files/src/pages/`, so pages meet a consistent bar (live fetch,
computed KPIs/series, states, tokens + `components/ui` only) instead of being hand-rolled:

| Archetype | Reference | Bar it sets |
|---|---|---|
| `dashboard` | `_ExampleDashboard.tsx` | KPI tiles + data-driven Recharts + filterable table |
| `list-detail` | `_ExampleListDetail.tsx` | master list + detail panel |
| `create-form` | `_ExampleForm.tsx` | rich multi-field form (≥3 inputs), validation, POST |
| `approval-inbox` | `_ExampleApproval.tsx` | detail + **required note** → `POST /{id}/decision`, status flips |
| `admin-table` | `_ExampleAdminTable.tsx` | dense table + inline add row |
| `report` | `_ExampleReport.tsx` | generate + **real blob download** |

`src/components/AppShell.tsx` is the shipped chrome (persona-filtered sidebar + header) that `App.tsx`
wraps its routes in.

## The standing rules (`AGENTS.md`)

`AGENTS.md` is injected into every agent turn (via `opencode.json` `instructions`) **and** enforced by
the tools + the `harness-guard` plugin. Highlights: agent output is real/LLM-made, only *data* is
synthetic and must be **raw generated records** (no canned answers); MCP serves raw data; reuse
prebuilt modules first; UIs use the shipped design system (§8); write only inside the output dir; the
app must boot.

### Turning a lesson into a durable instruction (three-tier routing)

When a build teaches you something the harness should always do, route it to the right layer:

| Tier | Where | For |
|---|---|---|
| 1. Principle | `AGENTS.md` (+ `CLAUDE.md` mirror) | cross-cutting rules, injected into every build |
| 2. Build specific | the `builder.md` agent prompt + `skeletons/**/SKILL.md` | concrete "how to build" guidance loaded on demand |
| 3. Enforcement | a gate in `src/build/verify.ts` (or the `journey_test` flow) | anything a script can check → fails verify → repair loop |

Rule of thumb: a principle → Tier 1; a build instruction → Tier 2; a checkable violation → also add a
Tier 3 gate so it can't silently regress.
