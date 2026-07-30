/**
 * _ExampleApproval — REFERENCE for the `approval-inbox` archetype (reviewer/approver pages).
 *
 * Shipped example, never routed. Mirror this for an approval screen. The quality bar (AGENTS.md §10):
 *   - a queue of PENDING items fetched live
 *   - selecting one shows its FULL DETAIL (not just a row) so the reviewer can judge
 *   - a decision that CAPTURES A NOTE/REASON (required) and POSTs to the canonical
 *     `/{id}/decision` route with { decision, note } — NOT a one-click approve
 *   - the item's status FLIPS and it leaves the pending queue on success
 *   - tokens + components/ui only
 *
 * If the hitl-approval module is selected you may instead reuse its <ApprovalDialog>; this
 * self-contained version is the fallback. Replace `/api/items` + fields with your real entity.
 */
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface Item {
  id: number;
  title: string;
  category: string;
  amount: number;
  status: string;
  submitted_by?: string;
  description?: string;
}

export default function ExampleApproval() {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const res = await apiFetch("/items");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as Item[];
      setItems(Array.isArray(data) ? data : []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  // Only PENDING items belong in an approval inbox.
  const pending = useMemo(() => items.filter((i) => /pending|submitted|review/i.test(i.status)), [items]);
  const selected = useMemo(() => pending.find((i) => i.id === selectedId) ?? null, [pending, selectedId]);

  async function decide(decision: "approve" | "reject") {
    if (!selected || !note.trim()) return; // note is REQUIRED
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(`/items/${selected.id}/decision`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ decision, note }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      setNote("");
      setSelectedId(null);
      await load(); // refetch so the decided item leaves the queue + status is truthful
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="p-6 text-muted-foreground">Loading…</div>;
  if (error) return <div className="p-6 text-destructive">Failed: {error}</div>;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
      <Card>
        <CardHeader>
          <CardTitle>Pending review ({pending.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {pending.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground">Nothing awaiting review.</div>
          ) : (
            <ul className="divide-y divide-border">
              {pending.map((i) => (
                <li key={i.id}>
                  <button
                    onClick={() => {
                      setSelectedId(i.id);
                      setNote("");
                    }}
                    className={`flex w-full items-center justify-between gap-3 px-2 py-3 text-left text-sm hover:bg-muted ${
                      i.id === selectedId ? "bg-muted" : ""
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate">{i.title}</span>
                    <span className="text-muted-foreground">{i.amount.toLocaleString()}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>{selected ? selected.title : "Select an item"}</CardTitle>
          {selected && <Badge variant="warning">{selected.status}</Badge>}
        </CardHeader>
        <CardContent className="space-y-4">
          {!selected ? (
            <div className="py-8 text-center text-muted-foreground">Pick a pending item to review it.</div>
          ) : (
            <>
              <dl className="grid grid-cols-[9rem_1fr] gap-y-2 text-sm">
                <dt className="text-muted-foreground">Category</dt>
                <dd>{selected.category}</dd>
                <dt className="text-muted-foreground">Amount</dt>
                <dd>{selected.amount.toLocaleString()}</dd>
                {selected.submitted_by && (
                  <>
                    <dt className="text-muted-foreground">Submitted by</dt>
                    <dd>{selected.submitted_by}</dd>
                  </>
                )}
                {selected.description && (
                  <>
                    <dt className="text-muted-foreground">Details</dt>
                    <dd>{selected.description}</dd>
                  </>
                )}
              </dl>

              <div className="space-y-1">
                <label className="text-sm font-medium">
                  Decision note <span className="text-destructive">*</span>
                </label>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={3}
                  placeholder="Reason for approving or rejecting (required)…"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </div>

              <div className="flex items-center gap-3">
                <Button onClick={() => decide("approve")} disabled={!note.trim() || busy}>
                  {busy ? "Working…" : "Approve"}
                </Button>
                <Button variant="destructive" onClick={() => decide("reject")} disabled={!note.trim() || busy}>
                  Reject
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
