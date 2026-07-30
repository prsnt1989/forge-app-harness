/**
 * _ExampleAdminTable — REFERENCE for the `admin-table` archetype (user/entity management).
 *
 * Shipped example, never routed. Mirror this for an admin/management screen:
 *   - fetch LIVE rows; dense multi-column table with role/status badges
 *   - an inline "add" row (rich enough: ≥3 fields) that POSTs and refetches
 *   - search/filter; loading/error/empty states; tokens + components/ui only
 *
 * Replace `/api/users` + the Row shape with your real management entity.
 */
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

interface Row {
  id: number;
  name: string;
  email: string;
  role: string;
  status: string;
}

const ROLES = ["member", "approver", "admin"];

export default function ExampleAdminTable() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState({ name: "", email: "", role: "member" });
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const res = await apiFetch("/users");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as Row[];
      setRows(Array.isArray(data) ? data : []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(
    () => rows.filter((r) => (r.name + r.email + r.role).toLowerCase().includes(query.toLowerCase())),
    [rows, query],
  );

  async function add() {
    if (!draft.name.trim() || !draft.email.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch("/users", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(draft),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      setDraft({ name: "", email: "", role: "member" });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="p-6 text-muted-foreground">Loading…</div>;
  if (error) return <div className="p-6 text-destructive">Failed: {error}</div>;

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Users ({rows.length})</CardTitle>
        <Input placeholder="Search…" value={query} onChange={(e) => setQuery(e.target.value)} className="max-w-xs" />
      </CardHeader>
      <CardContent className="space-y-4">
        {/* inline add row */}
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_10rem_auto]">
          <Input placeholder="Name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          <Input placeholder="Email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
          <select
            value={draft.role}
            onChange={(e) => setDraft({ ...draft, role: e.target.value })}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <Button onClick={add} disabled={busy || !draft.name.trim() || !draft.email.trim()}>
            {busy ? "Adding…" : "Add"}
          </Button>
        </div>

        {filtered.length === 0 ? (
          <div className="py-8 text-center text-muted-foreground">No users match.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">Name</th>
                  <th className="py-2 pr-4 font-medium">Email</th>
                  <th className="py-2 pr-4 font-medium">Role</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.id} className="border-b border-border/50">
                    <td className="py-2 pr-4">{r.name}</td>
                    <td className="py-2 pr-4 text-muted-foreground">{r.email}</td>
                    <td className="py-2 pr-4">
                      <Badge variant="secondary">{r.role}</Badge>
                    </td>
                    <td className="py-2 pr-4">
                      <Badge variant={/active|enabled/i.test(r.status) ? "success" : "warning"}>{r.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
