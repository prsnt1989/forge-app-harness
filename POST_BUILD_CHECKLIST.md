# Post-build verification checklist

The harness gates prove the app **compiles** and that **one happy-path flow** (submit → approve →
status) works. They do **not** yet prove every persona feature is wired. Run this checklist after
every build before trusting the app. Each item lists the exact failure we hit in real builds, how to
check it fast, and the fix.

Run from the app directory (`cd <app-dir>`). Assume backend on `:<BACKEND_PORT>` (see `vite.config.ts`
`proxy` target) and frontend on `:<FRONTEND_PORT>`.

---

## 0. Boot it
```bash
python3 -m venv .venv && .venv/bin/pip install -q .
set -a && . ./.env && set +a
SEED_ON_STARTUP=1 .venv/bin/uvicorn app.main:app --port 8000 &     # backend
npm install && npm run dev                                          # frontend
```
- [ ] `GET /api/health` → 200
- [ ] Backend log has **no** `AGENT REGISTRATION FAILED` (that = a fill-slot broke `register_agent`
      → every domain route 404s; only `/api/health` stays up).

## 1. Every screen renders REAL pages (not the `_Example*` templates)
**Failure seen:** `App.tsx` imported `@/pages/_ExampleForm`, `_ExampleApproval`, etc. instead of the
authored pages → users saw placeholder demos calling a nonexistent `/api/items`.
```bash
grep -E "^import.*@/pages" src/App.tsx        # NONE should import _Example*
grep -rl "/api/items" src/pages | grep -v _Example   # authored pages must NOT call /api/items
```
- [ ] No `_Example*` import in `App.tsx`.
- [ ] Every screen in `.harness/screens.json` has a matching **real** `src/pages/<Component>.tsx`
      (not just the `_Example*` reference):
      ```bash
      python3 -c "import json;[print(s['component']) for s in json.load(open('.harness/screens.json'))]" \
        | while read c; do [ -f "src/pages/$c.tsx" ] && echo "OK $c" || echo "MISSING $c"; done
      ```

## 2. Frontend ↔ backend enum / field agreement
**Failure seen:** ReviewQueue POSTed `decision:"approve"` but the backend enum was `"approved"|"rejected"`
→ every approval silently 422'd.
```bash
# list backend enums…
curl -s localhost:8000/openapi.json | python3 -c "import json,sys;d=json.load(sys.stdin);\
[print(n,p.get('enum')) for n,s in d['components']['schemas'].items() for pn,p in s.get('properties',{}).items() if p.get('enum')]"
# …then grep the frontend for the string it actually sends
grep -rnE "decision:|status:|\"approve\"|\"reject\"" src/pages
```
- [ ] Literal strings the frontend POSTs match the backend enum members exactly.

## 3. Every selected module's backend router is MOUNTED
**Failure seen:** the `file-upload` module shipped `app/uploads/routes.py` but `app/agent.py` never
`include_router`ed it → `POST /api/uploads` 404'd.
```bash
# each app/<module>/routes.py should be imported+mounted in agent.py
ls app/*/routes.py
grep -nE "include_router|register_" app/agent.py
curl -s localhost:8000/openapi.json | python3 -c "import json,sys;print(sorted(json.load(sys.stdin)['paths']))"
```
- [ ] Every module `routes.py` is mounted (`auth`, `uploads`, `reports`, entities, …).
- [ ] Compare the openapi path list against `choices.json` `modules.backend` — no orphaned module.

## 4. Every selected FRONTEND module has a UI entry point
**Failure seen:** the `chat` module shipped `src/components/chat/ChatPanel.tsx` but nothing imported
it → the working `/api/agent` agent had **no UI**. (We added `AgentChat.tsx` + an "Assistant" button.)
```bash
# for each shipped module component, is it imported anywhere it's actually rendered?
for f in $(find src/components -name "*.tsx"); do
  base=$(basename "$f" .tsx)
  n=$(grep -rl "\b$base\b" src --include="*.tsx" | grep -v "$f" | wc -l)
  echo "$n  $f"
done | sort -n | head        # a leading "0" = orphaned component
```
- [ ] No selected-module component is orphaned (0 importers). Chat panel, uploader, HITL dialog,
      report renderers each have a mount point.

## 5. Persona features implied by the journeys are BUILT, not stubbed
Walk each persona in `.harness/discovery.json` and click its journey end-to-end in the UI:
- [ ] **Submitter**: create form exposes the entity's real fields (≥3 inputs); if a receipt/attachment
      was mentioned, the uploader is present and `POST /api/uploads` returns a ref.
- [ ] **Approver**: approval shows full detail, requires a note, and the decision **flips the status**
      (re-fetch confirms — not a one-click no-op).
- [ ] **Admin/report**: if a report journey exists, there is a real **generate** action (`POST /api/reports`
      or the reportgen pipeline) that produces a **downloadable file**, not just a list.
- [ ] Role-gating works: each persona only sees its `allowedPages`.

## 6. The runtime agent works (if a chat/agent surface is expected)
```bash
curl -s -N -X POST localhost:8000/api/agent -H 'Content-Type: application/json' \
  -H 'Accept: text/event-stream' -d '{"messages":[{"role":"user","content":"…a question about your data…"}]}' \
  --max-time 25 | grep -oE '"delta":"[^"]*"'
```
- [ ] The agent streams a real answer and calls its tools (look for `TOOL_CALL_START` events) — the
      reasoning is live, not canned.

## 7. Data is REAL synthetic, computed at runtime (AGENTS.md §0)
- [ ] KPI tiles / charts / tables are computed from fetched rows (no hardcoded `data=[…]` arrays,
      no literal KPI numbers): `grep -rnE "data=\[|= \[\{.*\}\]" src/pages` should be empty of literal datasets.
- [ ] Seed data is diverse and constraint-valid (FKs point to existing rows; enums honored).

---

### If you find gaps
These are **wiring gaps**, usually a 1–20 line fix each (fix the import in `App.tsx`, mount the
router in `agent.py`, correct the enum string, add the missing page/route). They point directly at
harness gates worth adding — see the three-tier routing note in `AGENTS.md`:
- a gate asserting **every `screens.json` component has a real page** and **`App.tsx` imports it (not `_Example*`)**
- a gate asserting **every selected module router is mounted** and **every module UI component is imported**
- extending the journey test to check the **frontend enum matches the backend** schema
