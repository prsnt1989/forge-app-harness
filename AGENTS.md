# Agent Harness — Standing Rules (AGENTS.md)

These rules are ALWAYS in force for the harness brain and every subagent it spawns.
They are injected into the system prompt AND enforced mechanically by the harness's
own build-tool guardrails (write-confinement + reuse-first checks run before any file
write/edit), so they cannot be prompted away. Edit this file (or run `/rules`) to change
them; they are re-read every run. `CLAUDE.md` is a copy for editors that look for it.

## How instructions get updated (three-tier routing)

When a build teaches us a lesson, route it to the right layer — don't dump everything here:
- **Tier 1 — this file (`AGENTS.md`):** cross-cutting *principles* that are always true.
- **Tier 2 — the builder agent (`.opencode/agents/builder.md`) + phase `SKILL.md` packages:** concrete
  "how to build" specifics, scoped to a task and loaded on demand.
- **Tier 3 — a verify gate (`src/build/verify.ts`):** anything a script can objectively check;
  failing a gate triggers the bounded repair loop, so the rule can't silently regress.
A principle → Tier 1; a build instruction → Tier 2; a checkable violation → also add Tier 3.

## §0 Prime directive — real reasoning, raw data

All agent OUTPUT is real, produced by the model at runtime. Only the underlying
DATA is synthetic — and synthetic data must be **raw generated records, not
hand-authored mimicry**. Never fabricate the *appearance* of intelligence by
baking in canned answers, pre-written narratives, or staged reasoning. The agent
reasons; the data is raw. **This applies to the FRONTEND too:** charts, KPI tiles,
tables, and lists must be COMPUTED at runtime from data fetched from the backend —
never hardcoded `data=[…]` arrays or literal KPI numbers in a React page.

## §1 Data generation

- Generate raw records only. Default 15–25 rows per table (respect the project's
  `syntheticData.rowsPerTable`).
- Respect ALL constraints: foreign keys reference existing parent rows; CHECK
  constraints, enums, and ranges are honored; dates are ISO-8601; ids are
  sequential integers.
- Values must be meaningful and diverse — never lorem ipsum, never placeholder
  repetition.
- NEVER bake in "the answer": no precomputed KPIs, no canned analysis rows, no
  narrative text masquerading as data. If a number should be computed, compute it
  at runtime from the raw data.
- Prefer the `datastore` module's `seed_generator` (LLM-generates raw rows) over
  writing static fixtures by hand.

## §2 No mimicry of reasoning

- MCP servers serve RAW data only. All synthesis, ranking, scoring, and narrative
  happen at runtime in the agent — never stored as canned reasoning in a fixture
  or an MCP response.
- Do not stub an agent's "thinking". If a pipeline step reasons, it must actually
  call the model.

## §3 MCP raw-data contract

- One MCP server per domain. Tools are named for the data they return
  (`get_incidents`, `search_articles`), not for conclusions.
- MCP responses are data payloads, not formatted prose.

## §4 Skills usage

- Skills are phase-scoped `SKILL.md` packages loaded via the backend's
  `SkillsProvider`. They provide GUIDANCE to shape generation — never data, never
  canned output.
- Use the skill matching the current phase; don't invent parallel instructions.

## §5 Stack fidelity

- Honor the resolved ChoiceProfile (backend framework, LLM provider, UI kit,
  transport, datastore). Do not silently substitute a different stack.
- Route ALL LLM traffic through the single seam (`app/shared/maf_client.py`).
  Never construct an LLM client anywhere else.

## §6 Build discipline

- Write ONLY inside the target app's `outputDir`. Never modify the harness repo,
  the reference projects, or anything outside the output dir during a build.
- Read all credentials from the app's `.env`. Never hardcode keys.
- The generated app MUST boot: `/api/health` returns ok and the frontend serves.
  Verification proves this for real by default — it boots the backend locally
  (venv + uvicorn), polls `/api/health`, and exercises the discovered GET routes for
  JSON, plus a frontend `npm run build`. Every frontend `/api/…` call MUST have a
  matching backend route (the `frontend-backend-integration` gate), and the app MUST
  ship a `README.md` with runnable start instructions (the `readme-present` gate).

## §7 Reuse-first

- Select from the Prebuilt Module Library BEFORE writing new code. The scaffold
  has already copied the modules the plan selected — fill their `domain.py` /
  fill-slots; do not re-implement them.
- Writing a net-new module is a last resort and MUST be justified in `build.log`
  with why no catalog module fit.
- Never re-implement or fork a catalog module. A `write_file` that overlaps a catalog
  module path is rejected by the build-tool guardrail.

## §8 Design fidelity

- Generated UIs MUST use the shipped design system — never hand-roll a flat layout.
- Import primitives from `components/ui/*` (`Button`, `Card`/`CardHeader`/`CardContent`,
  `Badge`, `Input`) and reuse the selected chat / hitl frontend components; do not rebuild them.
- Style with the design tokens (`bg-card`, `bg-background`, `bg-primary`, `text-foreground`,
  `text-muted-foreground`, `border-border`, `bg-muted`, `bg-accent`) defined in `index.css`.
  Do NOT paper the UI in raw Tailwind palette classes (`bg-slate-*`, `text-slate-*`, `bg-emerald-*`).
- Any dashboard/overview screen includes at least one Recharts chart (the stack ships `recharts`).
- The result must look like the reference apps (cards, tokens, spacing, a chart) — not flat boxes.
- Author ONE page per persona/journey area under `src/pages/*.tsx`, mirroring the shipped
  `src/pages/_ExampleDashboard.tsx` reference (real fetch, KPIs+chart computed from rows, filterable
  table, loading/empty states). `App.tsx` is the SHELL only (AuthProvider + routes). Do NOT cram
  page bodies into `App.tsx`. (Enforced by the `frontend-depth` gate.)

## §9 Structured discovery (interview → plan)

- The interview MUST proceed by understanding, in order: the use-case → the **personas** who use
  the app → **each persona's user journey** step by step → the **data model** derived from those
  journeys → the **capabilities** (catalog modules) that serve each journey step.
- Capture this as STRUCTURED data, not free text: `record_persona`, `record_journey`,
  `record_entity` (plus `record_requirement` for misc facts). Different personas have different
  journeys and see different things.
- Consult the module catalog (it is injected into context; call `list_modules` for detail) and
  propose reusable modules for each need instead of inventing features. The plan MUST map
  persona × journey → feature → module, and MUST actually select modules via `set_choice`
  (`generatedApp.modules.backend` / `...frontend`). An app with no modules selected is a failure.

## §10 Depth of data & features

- Model RICH entities: many meaningful columns (ids, FKs to related entities, enums/status,
  timestamps, actor references, monetary + descriptive fields, attachment/receipt references,
  notes). Never a table that is just an `amount`. (Enforced by the `data-depth` gate.)
- Features implied by the journeys must be BUILT, not stubbed: if personas log in → auth + role-
  gated navigation (persona-differentiation gate); if there's an approver → approval that shows
  detail and captures a note/reason and flips status (not one-click); if a report/ledger is
  needed → reportgen + report-renderers so it actually DOWNLOADS (report-download gate); if
  documents/receipts are mentioned → file-upload wired to the entity; if the app is chat-driven →
  chat with sessions. Reuse the catalog module for each; do not hand-roll a thin version.
- Frontend data pages MUST fetch LIVE data (`useEffect` + `apiFetch`), and forms for rich entities
  expose the meaningful fields (≥3 inputs), not a single box. A one-file 65-line shell with a
  hardcoded chart and stub pages is a FAILURE. (Enforced by the `frontend-depth` gate.)
