/**
 * _ExampleListDetail — REFERENCE for the `list-detail` archetype (track/status/history pages).
 *
 * Shipped example, never routed. Mirror this for a list-detail screen:
 *   - fetch LIVE rows in useEffect (never hardcode)
 *   - a searchable/filterable master list on the left
 *   - a detail panel for the selected row on the right (master-detail)
 *   - status badges, loading/error/empty states
 *   - tokens + components/ui only
 *
 * Replace `/api/items` + the Item shape with your real endpoint/entity.
 */
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

interface Item {
  id: number;
  name: string;
  category: string;
  amount: number;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  description?: string;
}

const STATUS_VARIANT: Record<Item["status"], "warning" | "success" | "destructive"> = {
  pending: "warning",
  approved: "success",
  rejected: "destructive",
};

export default function ExampleListDetail() {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await apiFetch("/items");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as Item[];
        if (alive) {
          const rows = Array.isArray(data) ? data : [];
          setItems(rows);
          setSelectedId(rows[0]?.id ?? null);
        }
      } catch (e) {
        if (alive) setError((e as Error).message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const filtered = useMemo(
    () => items.filter((i) => i.name.toLowerCase().includes(query.toLowerCase())),
    [items, query],
  );
  const selected = useMemo(() => items.find((i) => i.id === selectedId) ?? null, [items, selectedId]);

  if (loading) return <div className="p-6 text-muted-foreground">Loading…</div>;
  if (error) return <div className="p-6 text-destructive">Failed to load: {error}</div>;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Records</CardTitle>
          <Input
            placeholder="Search…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="max-w-[12rem]"
          />
        </CardHeader>
        <CardContent>
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground">No records match.</div>
          ) : (
            <ul className="divide-y divide-border">
              {filtered.map((i) => (
                <li key={i.id}>
                  <button
                    onClick={() => setSelectedId(i.id)}
                    className={`flex w-full items-center justify-between gap-3 px-2 py-3 text-left text-sm transition-colors hover:bg-muted ${
                      i.id === selectedId ? "bg-muted" : ""
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate">{i.name}</span>
                    <Badge variant={STATUS_VARIANT[i.status]}>{i.status}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{selected ? selected.name : "Details"}</CardTitle>
        </CardHeader>
        <CardContent>
          {!selected ? (
            <div className="py-8 text-center text-muted-foreground">Select a record to see details.</div>
          ) : (
            <dl className="grid grid-cols-[10rem_1fr] gap-y-3 text-sm">
              <dt className="text-muted-foreground">Status</dt>
              <dd>
                <Badge variant={STATUS_VARIANT[selected.status]}>{selected.status}</Badge>
              </dd>
              <dt className="text-muted-foreground">Category</dt>
              <dd>{selected.category}</dd>
              <dt className="text-muted-foreground">Amount</dt>
              <dd>{selected.amount.toLocaleString()}</dd>
              <dt className="text-muted-foreground">Created</dt>
              <dd className="text-muted-foreground">{selected.created_at}</dd>
              {selected.description && (
                <>
                  <dt className="text-muted-foreground">Description</dt>
                  <dd>{selected.description}</dd>
                </>
              )}
            </dl>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
