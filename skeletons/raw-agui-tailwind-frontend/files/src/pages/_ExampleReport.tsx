/**
 * _ExampleReport — REFERENCE for the `report` archetype (report generation + download).
 *
 * Shipped example, never routed. Mirror this for a report screen (AGENTS.md §10):
 *   - list available/generated reports fetched live
 *   - a control to GENERATE a report (POST) and a control to DOWNLOAD it — the download must
 *     actually stream the file (blob) and save it, not just link to a stub
 *   - loading/error/empty states; tokens + components/ui only
 *
 * When the reportgen + report-renderers/report-store modules are selected, hit their real
 * routes (e.g. GET /api/reports, POST /api/reports, GET /api/reports/{id}/download). Replace
 * `/api/reports` + the Report shape to match your rest-contract.
 */
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface Report {
  id: number;
  name: string;
  period: string;
  format: string;
  created_at: string;
}

export default function ExampleReport() {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  async function load() {
    try {
      const res = await apiFetch("/reports");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as Report[];
      setReports(Array.isArray(data) ? data : []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function generate() {
    setGenerating(true);
    setError(null);
    try {
      const res = await apiFetch("/reports", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGenerating(false);
    }
  }

  // A REAL download: fetch the bytes, save via a blob URL — never a dead <a href="#">.
  async function download(r: Report) {
    setDownloadingId(r.id);
    setError(null);
    try {
      const res = await apiFetch(`/reports/${r.id}/download`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${r.name}.${r.format || "pdf"}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDownloadingId(null);
    }
  }

  if (loading) return <div className="p-6 text-muted-foreground">Loading…</div>;

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Reports</CardTitle>
        <Button onClick={generate} disabled={generating}>
          {generating ? "Generating…" : "Generate report"}
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && <div className="text-sm text-destructive">{error}</div>}
        {reports.length === 0 ? (
          <div className="py-8 text-center text-muted-foreground">No reports yet — generate one.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">Name</th>
                  <th className="py-2 pr-4 font-medium">Period</th>
                  <th className="py-2 pr-4 font-medium">Format</th>
                  <th className="py-2 pr-4 font-medium">Created</th>
                  <th className="py-2 pr-4 font-medium"></th>
                </tr>
              </thead>
              <tbody>
                {reports.map((r) => (
                  <tr key={r.id} className="border-b border-border/50">
                    <td className="py-2 pr-4">{r.name}</td>
                    <td className="py-2 pr-4 text-muted-foreground">{r.period}</td>
                    <td className="py-2 pr-4">
                      <Badge variant="secondary">{(r.format || "pdf").toUpperCase()}</Badge>
                    </td>
                    <td className="py-2 pr-4 text-muted-foreground">{r.created_at}</td>
                    <td className="py-2 pr-4">
                      <Button variant="ghost" onClick={() => download(r)} disabled={downloadingId === r.id}>
                        {downloadingId === r.id ? "…" : "Download"}
                      </Button>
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
