/**
 * _ExampleDashboard — REFERENCE PAGE (copy this pattern for every real page you author).
 *
 * This file is a shipped example, not part of the app's routes. It shows the quality bar
 * every src/pages/*.tsx must meet:
 *   - fetch LIVE data in useEffect (never hardcode rows/KPIs/chart data)
 *   - compute KPI tiles + chart series FROM the fetched rows (useMemo)
 *   - render a data-driven Recharts chart + a filterable, multi-column table with status badges
 *   - handle loading / error / empty states
 *   - style with design tokens + the shipped components/ui primitives only
 *
 * Replace `/api/items` + the Item shape with the real endpoint/entity for your page.
 * Delete this file only if you don't want the reference around — it is never routed.
 */
import { useEffect, useMemo, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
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
}

const STATUS_VARIANT: Record<Item["status"], "warning" | "success" | "destructive"> = {
  pending: "warning",
  approved: "success",
  rejected: "destructive",
};

export default function ExampleDashboard() {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await apiFetch("/items");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as Item[];
        if (alive) setItems(Array.isArray(data) ? data : []);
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

  // KPIs computed from the fetched rows — NEVER hardcoded.
  const kpis = useMemo(() => {
    const total = items.length;
    const pending = items.filter((i) => i.status === "pending").length;
    const approvedSum = items.filter((i) => i.status === "approved").reduce((s, i) => s + i.amount, 0);
    return { total, pending, approvedSum };
  }, [items]);

  // Chart series derived from the rows (spend by category) — NEVER a literal array.
  const chartData = useMemo(() => {
    const byCat = new Map<string, number>();
    for (const i of items) byCat.set(i.category, (byCat.get(i.category) ?? 0) + i.amount);
    return [...byCat.entries()].map(([name, value]) => ({ name, value }));
  }, [items]);

  const filtered = useMemo(
    () => items.filter((i) => i.name.toLowerCase().includes(query.toLowerCase())),
    [items, query],
  );

  if (loading) return <div className="p-6 text-muted-foreground">Loading…</div>;
  if (error) return <div className="p-6 text-destructive">Failed to load: {error}</div>;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-sm text-muted-foreground">Total items</div>
            <div className="mt-1 text-2xl font-bold">{kpis.total}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-sm text-muted-foreground">Pending</div>
            <div className="mt-1 text-2xl font-bold">{kpis.pending}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-sm text-muted-foreground">Approved total</div>
            <div className="mt-1 text-2xl font-bold">{kpis.approvedSum.toLocaleString()}</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Spend by category</CardTitle>
        </CardHeader>
        <CardContent className="h-72">
          {chartData.length === 0 ? (
            <div className="flex h-full items-center justify-center text-muted-foreground">No data yet</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="value" fill="hsl(var(--color-primary))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Items</CardTitle>
          <Input placeholder="Filter by name…" value={query} onChange={(e) => setQuery(e.target.value)} className="max-w-xs" />
        </CardHeader>
        <CardContent>
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground">No items match.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="py-2 pr-4 font-medium">Name</th>
                    <th className="py-2 pr-4 font-medium">Category</th>
                    <th className="py-2 pr-4 font-medium">Amount</th>
                    <th className="py-2 pr-4 font-medium">Status</th>
                    <th className="py-2 pr-4 font-medium">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((i) => (
                    <tr key={i.id} className="border-b border-border/50">
                      <td className="py-2 pr-4">{i.name}</td>
                      <td className="py-2 pr-4">{i.category}</td>
                      <td className="py-2 pr-4">{i.amount.toLocaleString()}</td>
                      <td className="py-2 pr-4">
                        <Badge variant={STATUS_VARIANT[i.status]}>{i.status}</Badge>
                      </td>
                      <td className="py-2 pr-4 text-muted-foreground">{i.created_at}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
