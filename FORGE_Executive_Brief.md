---
title: "FORGE — Executive Product Brief"
---

# FORGE
## Executive Product Brief

**Product Name:** FORGE (Agent Harness)
**Platform:** AI Application Factory for Agentic Apps
**Version:** 1.0 Prototype
**Date:** July 2026

---

## 1. Executive Summary

FORGE is an **AI application factory** — a build system that turns a plain-language description of a
business need into a working, full-stack agentic application (FastAPI + Microsoft Agent Framework
backend, Vite/React frontend, a runtime AI agent with tools). It interviews a stakeholder about
*who* uses the app, *what journeys* they follow, and *what data* it operates on, then plans, gets
approval, and builds the app — **reusing a curated library of proven pipelines and UI components
instead of regenerating the same plumbing from scratch every time.**

The core insight is that every agentic application an organization builds re-solves the same 80%:
authentication, a datastore with synthetic seed data, an agent orchestrator over a single LLM seam,
file upload, human-in-the-loop approval, report generation, a design system, a chat surface, route
wiring, health checks, and containerized deployment. Today, teams pay a large language model to
re-emit all of that boilerplate — token by token — for each new app, and each regeneration
reintroduces the same categories of bug and the same security gaps. FORGE **writes that 80% once,
proves it, locks it behind mechanical guardrails, and reuses it** — so the model only ever authors
the ~20% that is genuinely unique to each application: the domain data model, the specific screens,
the agent's tools, and the synthetic data.

At the heart of the platform is a team of **build agents** running on the [opencode](https://opencode.ai)
runtime — an *orchestrator* that owns a dependency-ordered task plan and delegates each task to a
fresh *builder* subagent, backed by a *discovery* interviewer and a deterministic *synthesizer*. A
**coherence spine** of shared artifacts (one canonical screen set, one REST contract per entity, a
task DAG) makes the classic failure of code-generation — duplicate, drifting, incoherent output —
**structurally impossible**. Fourteen automated verification gates and a functional end-to-end
journey test prove the generated app actually *boots and works*, not merely compiles.

---

## 2. The Problem

Organizations are building more and more agentic applications — internal copilots, approval
workflows, planning tools, reporting assistants. Each is nominally different, but under the hood they
are 80% identical plumbing. The way that plumbing gets built today is expensive, inconsistent, and
quietly insecure.

| Challenge | Impact |
|-----------|--------|
| **The same boilerplate is regenerated for every app** — auth, datastore, agent seam, uploads, reports, design system, routing, deploy | Massive, repeated LLM token spend to re-emit code that was already written and working elsewhere |
| **Every regeneration reintroduces the same bugs** — a hand-wired LLM-client signature, an unmounted router, a wrong enum, a hardcoded chart | Each app debugged from zero; lessons learned on app N don't carry to app N+1 |
| **No established standard across apps** — each build invents its own structure, naming, and patterns | Fragmented codebases; every app is a bespoke maintenance burden with no shared muscle memory |
| **Security decisions are re-litigated (and often skipped) per app** — secret handling, write-confinement, credential loading, input validation | Hardcoded keys, path-traversal writes, and inconsistent auth reappear app after app |
| **Single-shot generation drifts and fragments** — one LLM context authoring a whole app produces duplicate/overlapping pages and split-brain endpoints | The frontend calls endpoints the backend never built; 15 near-duplicate pages instead of 6 coherent screens |
| **"It compiles" is mistaken for "it works"** — generation stops at syntax | Apps that pass a glance but 404, 422, or crash the moment a real user clicks through |
| **Quality is a function of prompt luck** — no mechanical floor | Output quality swings run-to-run; nothing prevents a regression from shipping |

The result: teams spend heavily — in tokens *and* engineer hours — to produce agentic apps that are
inconsistent with each other, insecure by omission, and unreliable in ways that only surface in front
of a user.

---

## 3. The FORGE Engine — A Multi-Agent Build Orchestrator

### 3.1 Design Philosophy

FORGE is built on three principles: **reuse before regenerate**, **coherence by construction**, and
**prove it works, don't hope**. The LLM is never asked to write what a proven module already provides;
the plan is fixed deterministically before any code is written, so duplication cannot occur; and every
build ends by actually booting the app and driving a real user journey over HTTP.

### 3.2 Orchestration Architecture

The orchestrator owns a task DAG and delegates each ready task to a fresh builder subagent with a
minimal, bounded context — never the whole plan, never sibling transcripts:

```
                    ┌────────────────────────────────────────────┐
                    │            FORGE ORCHESTRATOR                │
                    │   (owns the task DAG · delegates · verifies)  │
                    └──┬───────────┬───────────┬───────────┬───────┘
                       │           │           │           │
              ┌────────┴──┐ ┌──────┴─────┐ ┌───┴──────┐ ┌──┴─────────────┐
              │ DISCOVERY  │ │ SYNTHESIZER│ │ BUILDER  │ │  VERIFY +       │
              │ (interview)│ │(determinis-│ │(1 task/  │ │  JOURNEY TEST   │
              │            │ │ tic, no LLM)│ │ turn)   │ │                 │
              │ • personas │ │ • screens  │ │ • fill a │ │ • 14 static     │
              │ • journeys │ │   (deduped)│ │   slot   │ │   gates         │
              │ • entities │ │ • REST     │ │ • one    │ │ • boot backend  │
              │ • look/feel│ │   contract │ │   screen │ │ • drive create→ │
              │            │ │ • task DAG │ │ • records│ │   approve→status│
              └────────────┘ └────────────┘ │  symbols │ │ • bounded repair│
                                             └────┬─────┘ └─────────────────┘
                                                  │
                          ┌───────────────────────┴───────────────────┐
                          │   COHERENCE SPINE  (shared .harness/*.json)  │
                          │  screens · rest-contract · data-model ·      │
                          │  design-system · tasks (DAG) · completed     │
                          └──────────────────────────────────────────────┘
```

### 3.3 The Reusable Moat

FORGE ships a curated library — ~17,500 lines of proven, tested code — that every app reuses instead
of regenerating:

| Layer | What's provided | Reused as |
|-------|-----------------|-----------|
| **Spine skeletons (4)** | FastAPI + Agent Framework backend; Vite/React + Tailwind (raw AG-UI) and CopilotKit + Fluent UI frontends; shared ops | Copied verbatim, parameterized |
| **Backend modules (10)** | `auth`, `datastore`, `file-upload`, `reportgen`, `report-store`, `presentation`, `pptgen`, `outreach`, `scenario`, `ontology-skills` | Selected by the plan, copied byte-for-byte |
| **Frontend modules (12)** | `auth`, chat (Tailwind/Fluent), `chat-sessions`, `file-upload`, `hitl-approval`, `report-renderers`, `event-bus`, `exec-result`, `twin-graph`, `graph-layout`, `detail-drawer` | Track-matched, copied |
| **Screen archetypes (6)** | Reference pages — dashboard, list-detail, create-form, approval-inbox, admin-table, report — each a live-fetch, tokens-only quality bar | Mirrored by the builder per screen |
| **Standing rules (`AGENTS.md`)** | Raw-data / no-mimicry discipline, reuse-first, design-system fidelity, write-confinement | Injected into every build + enforced by guardrails |

### 3.4 Coherence by Construction

The synthesizer is **deterministic — no LLM.** It folds all journey steps into a *globally deduped
screen set* (a screen serving three personas is one entry, not three files) and emits *one canonical
REST contract per entity*. Because the screen set and endpoints are fixed before any code is written,
the two most common code-generation failures — duplicate pages and frontend/backend endpoint
"split-brain" — are impossible by construction, not by prompt discipline.

### 3.5 Prove It Works — Not Just Compiles

Every build ends with **14 automated verification gates** plus a **functional journey test** that
boots the real backend and drives a cross-persona flow over HTTP (create → list → approve-with-note →
status flips), deriving request bodies from the app's live OpenAPI schema. Gates include:
`structure`, `python-compile`, `seam-usage`, `design-fidelity`, `data-depth`, `frontend-depth`,
`frontend-backend-integration`, `auth-domain-contract`, `report-download`, `persona-differentiation`,
`readme-present`, `frontend-typecheck`, and the runtime `boot`/`seeded-rows` checks. A failing gate
triggers a bounded repair loop — so a defect a script can catch cannot silently ship.

---

## 4. Benefit 1 — Token Economics: Write Once, Reuse Forever

The dominant cost of LLM code generation is re-emitting boilerplate. FORGE eliminates it.

### 4.1 The Measured Split

On a representative build (a finance approvals app), the generated codebase measured:

```
   ████████████████████████████████████████████████░░░░░░░░░░░░░░░░   10,511 LOC total

   ~75%  HARNESS-PROVIDED  (copied skeletons + modules + archetype references)
   ~25%  LLM-GENERATED     (domain models, screens, agent tools, synthetic data)
```

Roughly **three of every four lines** of a finished app come from the reusable moat and cost **zero
generation tokens** — they are copied and parameterized deterministically. The model is only paid to
author the ~25% that is genuinely unique to the application.

### 4.2 Why This Compounds

| | Regenerate-every-app (status quo) | FORGE (reuse-first) |
|---|---|---|
| Boilerplate (auth, datastore, agent seam, uploads, reports, deploy) | Re-emitted, per app, every time | Written once; copied — **0 tokens** |
| Tokens spent per app | ~100% of the codebase | ~25% of the codebase |
| Marginal cost of app N+1 | Same as app 1 | Only its unique domain slice |
| Lessons from app N | Lost | Baked into the moat + gates — permanent |

The savings are not one-time; they **compound across every application** an organization builds. The
moat also *appreciates*: every fix and every new module makes all future builds cheaper and better.

---

## 5. Benefit 2 — Code Quality & an Established Standard

Regeneration produces a different codebase every time. FORGE produces the **same, proven structure**
every time — and raises the floor mechanically.

- **One architecture, everywhere.** Every FORGE app has the identical, recognizable shape: the same
  backend spine, the same module layout, the same design tokens, the same routing and health-check
  conventions. An engineer who learns one FORGE app knows them all — no per-app archaeology.
- **A single LLM seam.** All model traffic routes through one client module. No LLM client is
  constructed anywhere else — a rule enforced by a verification gate — so provider swaps, retries, and
  observability live in exactly one place.
- **Real data, computed at runtime.** Standing rules forbid canned answers, hardcoded KPIs, and
  fabricated "reasoning." Charts and tiles are computed from live data; agents actually call the
  model. The `data-depth`, `frontend-depth`, and `design-fidelity` gates enforce this.
- **Reuse-first is mechanical, not advisory.** A guardrail plugin rejects any attempt to rewrite a
  prebuilt module file, and the reuse instruction is injected into every build — the model *cannot*
  fork a catalog module even if prompted to.
- **The floor only goes up.** Because standards live as gates and modules (not as prose nobody
  re-reads), a regression a gate can detect is caught before it ships, on every future build.

**Three-tier improvement routing** keeps the standard evolving deliberately: a cross-cutting
*principle* becomes a rule in `AGENTS.md`; a concrete *how-to* becomes builder guidance; a *checkable
violation* becomes a new verification gate. Every lesson is routed to the layer where it can't be
forgotten.

---

## 6. Benefit 3 — Security by Default, Not by Luck

Security decisions that are re-made (and frequently skipped) per app become **fixed, enforced
properties** of the platform.

| Area | Regenerate-every-app risk | FORGE |
|------|---------------------------|-------|
| **Secret handling** | Keys hardcoded in regenerated source, app after app | Credentials read from the app's `.env`; hardcoding is a standing-rule violation |
| **Write confinement** | Generated build steps can write anywhere on disk | A guardrail plugin + the runtime confine all writes to the app's output directory; out-of-dir writes are rejected before they run |
| **Supply-chain drift** | Each app pins whatever versions the model guessed | Versions pinned once in the moat; the runtime plugin is pinned to the exact engine version |
| **Endpoint integrity** | Frontend calls routes the backend never built (split-brain) | One canonical REST contract per entity; a gate asserts every frontend `/api` call has a backend route |
| **Auth contract** | Auth wiring silently broken → every route 404s or is unguarded | The `auth-domain-contract` gate proves the persona/auth contract holds before the app is accepted |
| **Injection surface** | Ad-hoc, inconsistent input handling per app | Typed request schemas (Pydantic) shipped with every module; validation is structural |

Because these are properties of the *factory*, not of any single generation, they hold for **every
app FORGE produces** — and hardening the factory once hardens every future app at once.

---

## 7. How a Build Runs — End to End

```
   Stakeholder describes the need
              │
              ▼
   1. DISCOVERY   ── interview → personas · journeys · entities · look/feel
              │
              ▼
   2. SYNTHESIS   ── deterministic → deduped screens · one REST contract/entity · task DAG
              │
              ▼
   3. APPROVE    ── stakeholder reviews the plan (screens + contract) and confirms
              │
              ▼
   4. SCAFFOLD   ── copy spine + selected modules (no LLM) · record fill-slots + guard
              │
              ▼
   5. BUILD      ── orchestrator walks the DAG; one builder subagent per ready task,
              │       each with bounded context, recording its emitted symbols
              ▼
   6. VERIFY     ── 14 static gates + functional journey test (boot → create → approve → status)
              │       failing gate → bounded repair loop
              ▼
      A working, coherent, verified application
```

The interview understands, in order: the use-case → the *personas* who use the app → each persona's
*journey* step by step → the *data model* those journeys imply → the *capabilities* (catalog modules)
that serve each journey. Every persona×journey→feature→module mapping is explicit and reviewable
before a line of code is written.

---

## 8. Technical Architecture

### 8.1 Architecture Overview

```
                          FORGE Platform Architecture

    ┌──────────────────────────────────────────────────────────────┐
    │                      opencode runtime                          │
    │        (agent host · write-confinement · tool execution)       │
    │                                                                │
    │   ┌────────────┐  ┌───────────────────────────────────────┐   │
    │   │ orchestrator│  │  subagents: discovery · synthesizer ·  │   │
    │   │  (primary)  │  │             builder (×N, one per task) │   │
    │   └────────────┘  └───────────────────────────────────────┘   │
    │                                                                │
    │   ┌──────────────────────────────────────────────────────┐    │
    │   │ Custom tools:  scaffold_app · synthesize_plan ·         │    │
    │   │ next_tasks · verify_app · journey_test · list_modules · │    │
    │   │ artifact          (wrap the reused domain engine)       │    │
    │   ├──────────────────────────────────────────────────────┤    │
    │   │ harness-guard plugin:  write-confinement + reuse-first  │    │
    │   └──────────────────────────────────────────────────────┘    │
    └───────────────┬────────────────────────────────┬───────────────┘
                    │ reads/writes                    │ invokes
          ┌─────────┴──────────┐          ┌───────────┴───────────────┐
          │  Domain engine (TS) │          │  Coherence spine           │
          │  • scaffold engine  │          │  <app>/.harness/*.json     │
          │  • plan synthesis   │          │  screens · rest-contract · │
          │  • 14 verify gates  │          │  data-model · design-sys · │
          │  • choices/config   │          │  tasks (DAG) · completed   │
          └─────────┬──────────┘          └────────────────────────────┘
                    │ produces
          ┌─────────┴───────────────────────────────────────────────┐
          │              THE GENERATED APPLICATION                    │
          │  FastAPI + Microsoft Agent Framework  ·  Vite/React SPA   │
          │  runtime agent at /api/agent (AG-UI SSE)  ·  SQLite       │
          │  auth · uploads · reports · HITL · chat  (from modules)   │
          └───────────────────────────────────────────────────────────┘
```

### 8.2 Technology Stack

| Layer | Technology | Rationale |
|-------|-----------|-----------|
| **Build runtime** | opencode CLI (agents, tools, plugins) | Native subagent fan-out, tool framework, and write-confinement |
| **Build agents** | orchestrator (primary) + discovery / synthesizer / builder (subagents) | Task isolation + delegation; no shared drifting context |
| **Domain engine** | TypeScript (scaffold · plan synthesis · verify gates · choices) | Deterministic, unit-tested core the tools call |
| **Guardrails** | `harness-guard` plugin (`tool.execute.before`) | Mechanical write-confinement + reuse-first, un-promptable-away |
| **Generated backend** | FastAPI + Microsoft Agent Framework (Python) | Streaming agent workloads; typed tools |
| **Generated frontend** | Vite + React + TypeScript + Tailwind (or Fluent UI) | Fast, strongly-typed SPA with a shipped design system |
| **Agent↔UI transport** | AG-UI (SSE) | Live tool-call streaming to the UI |
| **Generated datastore** | SQLite via async driver, behind a clean seam | Zero-config; swappable to production stores |
| **AI model** | Azure OpenAI `gpt-5.4-mini` (build brain + generated apps, separate creds) | Enterprise-grade, structured output |
| **Verification** | 14 static gates + functional journey test (venv boot + HTTP drive) | Proves the app boots and works, not just compiles |
| **Standards** | `AGENTS.md` standing rules, injected + guardrail-enforced | One discipline across every app |

### 8.3 Key Technical Decisions

**Reuse-first, enforced mechanically.** The prebuilt modules the plan selects are copied byte-for-byte;
a guardrail rejects any write that would overwrite a module file. The model fills declared *slots*,
never re-implements the plumbing.

**Deterministic synthesis before generation.** The screen set and REST contract are computed by pure,
tested code — not by the model — so duplication and endpoint split-brain are impossible by
construction rather than by prompt.

**One task, one fresh builder, bounded context.** Each DAG task runs in its own subagent that sees
only its task, the relevant artifact slice, and completed-dependency symbols — eliminating the drift
of a single context authoring an entire app.

**Functional truth over syntactic pass.** The build isn't done when it compiles; it's done when the
backend boots and a real cross-persona journey round-trips over HTTP, with a bounded repair loop for
anything a gate catches.

**Standards as artifacts, not prose.** Rules live in `AGENTS.md` (injected every build) and as
verification gates (checked every build), so the quality floor is mechanical and only rises.

---

## 9. Expected Outcomes

### Efficiency Gains

| Metric | Regenerate-every-app | With FORGE | Improvement |
|--------|----------------------|------------|-------------|
| Tokens per app | ~100% of the codebase generated | ~25% generated (75% reused) | ~3–4× less generation |
| Boilerplate cost | Re-paid every app | Paid once | Eliminated at the margin |
| Cross-app consistency | Bespoke per app | Identical proven structure | Standardized |
| "Works," not just "compiles" | Manual, after the fact | 14 gates + journey test | Verified by default |
| Security posture | Re-decided (often skipped) per app | Fixed, enforced properties | Secure by default |
| Lessons retained | Lost per app | Baked into moat + gates | Compounding |

### Strategic Impact

- **Turns app-building into a factory.** The marginal cost of the next agentic app drops to its unique
  domain slice — in tokens and in engineer time.
- **Establishes one standard.** Every app shares an architecture, a design system, and a security
  posture — dramatically lowering long-term maintenance.
- **Makes quality mechanical.** A verification floor and a reuse moat mean quality no longer depends on
  prompt luck.
- **Compounds over time.** Every fix and module improves all future builds; the platform appreciates.

---

## 10. Current State & Honest Limitations

FORGE is a working prototype that builds coherent, functional apps end-to-end — and it is **not yet
fully push-button.** Two limits are known and documented:

| Area | Current state |
|------|---------------|
| **Model stream reliability** | The build model occasionally stalls mid-stream; the DAG resumes on re-run, but a build may need a supervised restart |
| **UI-wiring gaps** | Gates prove compilation + one happy-path flow; per-persona feature wiring (e.g. mounting every module's UI) can still need a small manual fix — a post-build checklist ships to catch these, and each recurring gap becomes a new gate |

These are being closed the same way every lesson is: routed into a new module, rule, or gate so the
floor rises permanently.

---

## 11. Security & Compliance Considerations

| Area | Current State | Production Recommendation |
|------|--------------|---------------------------|
| **Build-time writes** | Confined to the app output dir by plugin + runtime | Keep; add per-build audit log of file operations |
| **Secrets** | Read from app `.env` (git-ignored); no hardcoding (rule-enforced) | Key Vault / managed identity for both build and generated apps |
| **Model credentials** | Build brain and generated apps use separate credentials | Tenant-bound private endpoints; no external egress |
| **Generated auth** | Demo-grade persona auth shipped; contract gate-verified | Azure AD / OAuth 2.0 SSO, role-based access in generated apps |
| **Supply chain** | Engine + plugin versions pinned | Lockfile enforcement + provenance checks in CI |
| **Verification** | 14 gates + journey test per build | Add a security-lint gate (secret scan, dependency audit) to the gate set |

---

## 12. Roadmap to Production

### Phase 1: Reliability
- Watchdog/auto-resume around model stream stalls for unattended builds.
- Expand the gate set to close the known UI-wiring gaps (every screen routes to its real page; every
  selected module's router and UI entry point are mounted).

### Phase 2: Coverage & Standards
- Grow the module catalog (more domains, both UI tracks at parity) and archetype library.
- Add a security-lint gate (secret scan + dependency audit) to the default gate set.

### Phase 3: Governance & Scale
- Multi-tenant build service with per-build audit trails and approvals.
- Golden-app regression suite: re-build reference apps on every engine change to prevent moat drift.

### Phase 4: Ecosystem
- A shared module marketplace so improvements compound across teams.
- Live-data seams (ERP/WMS/identity) as first-class, gate-verified module contracts.

---

## 13. Technology Summary

```
Build runtime:  opencode — orchestrator (primary) + discovery/synthesizer/builder subagents
Guardrails:     harness-guard plugin — write-confinement + reuse-first (un-promptable)
Domain engine:  TypeScript — scaffold · deterministic plan synthesis · 14 verify gates · choices
Reusable moat:  4 spine skeletons · 10 backend + 12 frontend modules · 6 screen archetypes (~17.5k LOC)
Coherence:      shared .harness/*.json — one screen set · one REST contract/entity · task DAG
Generated app:  FastAPI + Microsoft Agent Framework · Vite/React/Tailwind · runtime agent (AG-UI SSE)
AI model:       Azure OpenAI gpt-5.4-mini (build brain + generated apps, separate creds)
Verification:   14 static gates + functional journey test (boot → create → approve → status)
Core value:     ~75% reused / ~25% generated · one standard · secure by default · compounding moat
```

---

*FORGE — from a plain-language need to a working, coherent, verified agentic application.*
*Reuse before regenerate — pay the model once for the plumbing, forever for only what's unique.*
*Standards and security as mechanical properties of the factory, not per-app prompt luck.*
