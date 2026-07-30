/**
 * _ExampleForm — REFERENCE for the `create-form` archetype (submit/create pages).
 *
 * Shipped example, never routed. Mirror this for a create screen:
 *   - a RICH form: expose the entity's meaningful fields (≥3 inputs), not one box (AGENTS.md §10)
 *   - controlled inputs, client-side required validation, disabled+busy submit
 *   - POST to the canonical rest-contract path; show success + reset, and error states
 *   - if the entity has attachments, wire the shipped DocumentUploader (file-upload module)
 *   - tokens + components/ui only
 *
 * Replace `/api/items` + the fields with your real endpoint/entity from rest-contract.json.
 */
import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface FormState {
  title: string;
  category: string;
  amount: string;
  description: string;
}

const EMPTY: FormState = { title: "", category: "travel", amount: "", description: "" };
const CATEGORIES = ["travel", "supplies", "meals", "software", "other"];

export default function ExampleForm() {
  const [form, setForm] = useState<FormState>(EMPTY);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const valid = form.title.trim() && form.amount.trim() && !Number.isNaN(Number(form.amount));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setSubmitting(true);
    setError(null);
    setOk(false);
    try {
      const res = await apiFetch("/items", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          category: form.category,
          amount: Number(form.amount),
          description: form.description,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      setOk(true);
      setForm(EMPTY);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Card>
        <CardHeader>
          <CardTitle>New record</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1">
              <label className="text-sm font-medium">Title</label>
              <Input value={form.title} onChange={set("title")} placeholder="Short description" required />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-sm font-medium">Category</label>
                <select
                  value={form.category}
                  onChange={set("category")}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium">Amount</label>
                <Input type="number" step="0.01" value={form.amount} onChange={set("amount")} placeholder="0.00" required />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-sm font-medium">Notes</label>
              <textarea
                value={form.description}
                onChange={set("description")}
                rows={3}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                placeholder="Optional details…"
              />
            </div>

            {error && <div className="text-sm text-destructive">{error}</div>}
            {ok && <div className="text-sm text-[hsl(var(--color-primary))]">Saved.</div>}

            <div className="flex items-center gap-3">
              <Button type="submit" disabled={!valid || submitting}>
                {submitting ? "Saving…" : "Submit"}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setForm(EMPTY)} disabled={submitting}>
                Reset
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
