/**
 * One-off live E2E: build the auth+reports+event-bus RWA app with the REAL Azure model,
 * then report the verify gate table. Proves the fill-slot contract fixes end-to-end.
 *
 * Run: node --import tsx scripts/e2e-live.mts
 */
import { readFileSync, rmSync, existsSync } from "node:fs";
import { loadDotEnv } from "../src/util/env.js";
import { buildChoices } from "../src/choices/resolve.js";
import { AiSdkBrain } from "../src/agent/aiSdkBrain.js";
import { runBuild } from "../src/build/index.js";
import { verify } from "../src/build/verify.js";
import type { Session } from "../src/state/types.js";

loadDotEnv(".env");

const raw = JSON.parse(readFileSync("examples/rwa-finance-auth.choices.json", "utf8"));
const out = raw.project.outputDir as string;
if (existsSync(out)) rmSync(out, { recursive: true, force: true });
const choices = buildChoices(raw.project, raw);
const brain = new AiSdkBrain(choices.harnessBrain); // real provider

const session: Session = {
  id: "e2e-live",
  createdAt: "2026-01-01T00:00:00Z",
  phase: "build",
  mode: "build",
  choices,
  brief: [
    { key: "purpose", value: "A residential welfare association finance app: members submit expense requests with receipts, a treasurer approves/rejects with a note, an admin manages users + downloads a monthly ledger report." },
  ],
  // Seed the real interview blueprint so the build exercises the persona/journey-driven
  // multi-turn path (backend turn + one page turn per persona) + the frontend-depth gate.
  personas: [
    { name: "Member", role: "Submitter", goals: ["Submit expenses with receipts", "Track submission status"] },
    { name: "Treasurer", role: "Approver", goals: ["Review + approve/reject expenses with a note", "Reconcile the ledger"] },
    { name: "Admin", role: "Administrator", goals: ["Manage association users", "Download monthly reports"] },
  ],
  journeys: [
    { persona: "Member", steps: [
      { action: "Enter expense details and attach a receipt", feature: "Expense submission form" },
      { action: "Track my submitted expenses and their status", feature: "My expenses status list" },
    ] },
    { persona: "Treasurer", steps: [
      { action: "Review pending expenses with details and approve/reject with a note", feature: "Approval inbox" },
      { action: "See spend by category this month", feature: "Ledger overview dashboard" },
    ] },
    { persona: "Admin", steps: [
      { action: "Add and manage association users", feature: "User administration" },
      { action: "Download the monthly ledger report", feature: "Report download" },
    ] },
  ],
  entities: [
    { name: "Expense", fields: [
      { name: "id", type: "int" }, { name: "submitted_by", type: "int" }, { name: "expense_date", type: "str" },
      { name: "category", type: "str" }, { name: "description", type: "str" }, { name: "amount", type: "float" },
      { name: "payee", type: "str" }, { name: "receipt_ref", type: "str" }, { name: "status", type: "str" },
      { name: "approved_by", type: "int" }, { name: "decision_note", type: "str" },
    ] },
    { name: "User", fields: [
      { name: "id", type: "int" }, { name: "name", type: "str" }, { name: "email", type: "str" },
      { name: "role", type: "str" }, { name: "status", type: "str" },
    ] },
  ],
  messages: [],
  approved: true,
};

console.log(`\n=== LIVE E2E BUILD → ${out} ===\n`);
let lastText = "";
for await (const ev of runBuild({ session, brain })) {
  if (ev.type === "activity") console.log(`  ▸ ${ev.label}${ev.detail ? ": " + ev.detail : ""}`);
  else if (ev.type === "text") {
    const t = ev.delta.trim();
    if (t && t !== lastText) {
      // Print gate tables + summary; skip noisy builder chatter.
      if (/Verification|Built "|✓|✗|Scaffolded|Reconciled/.test(t)) console.log(t);
      lastText = t;
    }
  }
}

console.log(`\n=== FINAL VERIFY (fresh) ===`);
const result = await verify({ outputDir: out });
for (const g of result.gates) console.log(`  ${g.ok ? "✓" : "✗"} ${g.name}${g.ok ? "" : " — " + g.detail.split("\n")[0]}`);
console.log(`\nRESULT: ${result.ok ? "PASS ✅" : "FAIL ❌ (" + result.firstFailure?.name + ")"}`);
process.exit(result.ok ? 0 : 1);
