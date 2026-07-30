/**
 * Report-builder page (FILL-SLOT).
 *
 * A generic, working default: it lists report templates, lets the user pick +
 * configure one, asks the backend to generate a spec, previews the returned
 * DocSpec/SheetSpec, and downloads it via the renderers. The builder agent should
 * refine TEMPLATES / TEMPLATE_SECTIONS and the "generate" trigger to match this
 * app's domain and how its agent is invoked (chat message, direct endpoint, etc.).
 *
 * Styling uses the app's design tokens (bg-card, text-foreground, bg-primary, …)
 * — no hard-coded palette. Pairs with the `reportgen` + `report-store` backend.
 */
import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { renderDoc } from '@/docx/renderer';
import { renderPDF } from '@/pdf/renderer';
import { renderSheet } from '@/xlsx/renderer';
import { fetchReports } from '@/reports';
import type { DocSpec, ReportRecord, ReportResult, SheetSpec } from '@/reports';

interface Template {
  id: string;
  name: string;
  desc: string;
  format: 'docx' | 'pdf' | 'xlsx';
}

// Refine these to the app's actual report catalog.
const TEMPLATES: Template[] = [
  { id: 'monthly_ledger', name: 'Monthly Ledger', desc: 'Line-item table with totals and notes', format: 'xlsx' },
  { id: 'status_summary', name: 'Status Summary', desc: 'Narrative sections with an executive summary', format: 'docx' },
];

const TEMPLATE_SECTIONS: Record<string, string[]> = {
  monthly_ledger: ['Line Items', 'Summary'],
  status_summary: ['Executive Overview', 'Highlights', 'Risks', 'Next Steps'],
};

export default function Reports() {
  const [selected, setSelected] = useState<string | null>(null);
  const [sections, setSections] = useState<Set<string>>(new Set());
  const [audience, setAudience] = useState('Internal');
  const [generating, setGenerating] = useState(false);
  const [report, setReport] = useState<ReportResult | null>(null);
  const [recent, setRecent] = useState<ReportRecord[]>([]);

  const availableSections = selected ? TEMPLATE_SECTIONS[selected] || [] : [];
  const template = TEMPLATES.find((t) => t.id === selected) || null;

  useEffect(() => {
    if (selected) setSections(new Set(TEMPLATE_SECTIONS[selected] || []));
  }, [selected]);

  const loadRecent = useCallback(() => {
    fetchReports().then(setRecent).catch(() => {});
  }, []);
  useEffect(() => { loadRecent(); }, [loadRecent]);

  // Poll for a freshly generated spec published by the backend reportgen pipeline.
  useEffect(() => {
    if (!generating) return;
    const interval = setInterval(async () => {
      try {
        const res = await apiFetch('/reports/latest');
        const json = await res.json();
        const result = json.result as { pending_report?: ReportResult } | ReportResult | null;
        const pending =
          result && 'pending_report' in (result as object)
            ? (result as { pending_report?: ReportResult }).pending_report
            : (result as ReportResult | null);
        if (pending && (pending as ReportResult).type) {
          setReport(pending as ReportResult);
          setGenerating(false);
          apiFetch('/reports/latest', { method: 'DELETE' }).catch(() => {});
          loadRecent();
        }
      } catch { /* ignore */ }
    }, 1500);
    return () => clearInterval(interval);
  }, [generating, loadRecent]);

  const toggleSection = (s: string) =>
    setSections((prev) => {
      const next = new Set(prev);
      next.has(s) ? next.delete(s) : next.add(s);
      return next;
    });

  const generate = useCallback(async () => {
    if (!template) return;
    setReport(null);
    setGenerating(true);
    try {
      // Ask the backend reportgen pipeline for a spec. Adjust to your app's
      // actual generation trigger if it flows through the chat agent instead.
      await apiFetch('/reports/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          template: template.id,
          format: template.format,
          audience,
          focus_area: [...sections].join(', '),
        }),
      });
    } catch {
      setGenerating(false);
    }
  }, [template, audience, sections]);

  const download = useCallback(async () => {
    if (!report) return;
    if (report.type === 'sheet') {
      await renderSheet(report.spec as SheetSpec);
    } else {
      await renderDoc(report.spec as DocSpec);
    }
  }, [report]);

  const downloadPdf = useCallback(async () => {
    if (report?.type === 'doc') await renderPDF(report.spec as DocSpec);
  }, [report]);

  // ─── Preview ───────────────────────────────────────────────────────────────
  if (report) {
    const spec = report.spec as DocSpec & SheetSpec;
    return (
      <div className="mx-auto max-w-4xl p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-foreground">{spec.title}</h1>
            <p className="text-sm text-muted-foreground">
              {report.type === 'doc'
                ? `${spec.sections?.length ?? 0} sections`
                : `${spec.rows?.length ?? 0} rows · ${spec.columns?.length ?? 0} columns`}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              className="rounded-lg border border-border bg-background px-3.5 py-2 text-sm font-medium text-foreground hover:bg-muted"
              onClick={() => setReport(null)}
            >
              Back to Builder
            </button>
            {report.type === 'doc' && (
              <button
                className="rounded-lg border border-border bg-background px-3.5 py-2 text-sm font-medium text-foreground hover:bg-muted"
                onClick={downloadPdf}
              >
                Export PDF
              </button>
            )}
            <button
              className="rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
              onClick={download}
            >
              Download {report.type === 'doc' ? 'Word' : 'Excel'}
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-card p-6 text-card-foreground">
          {report.type === 'doc' ? (
            <>
              {spec.executive_summary && (
                <div className="mb-4 rounded-lg border-l-2 border-primary bg-muted p-3">
                  <p className="mb-1 text-sm font-semibold text-foreground">Executive Summary</p>
                  <p className="text-sm italic text-muted-foreground">{spec.executive_summary}</p>
                </div>
              )}
              {spec.sections?.map((section, idx) => (
                <div key={idx} className="mb-3 border-b border-border pb-3">
                  <p className="mb-1 font-medium text-foreground">{section.title}</p>
                  {section.paragraphs?.[0] && (
                    <p className="text-sm text-muted-foreground">{section.paragraphs[0]}</p>
                  )}
                  {section.bullets?.slice(0, 3).map((b, i) => (
                    <p key={i} className="text-sm text-muted-foreground">• {b}</p>
                  ))}
                </div>
              ))}
            </>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="bg-primary text-primary-foreground">
                    {spec.columns?.map((col, i) => (
                      <th key={i} className="px-3 py-2 text-left font-semibold">{col.header}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {spec.rows?.slice(0, 10).map((row, idx) => (
                    <tr key={idx} className={idx % 2 ? 'bg-muted' : 'bg-card'}>
                      {row.values.map((v, i) => (
                        <td key={i} className="border-b border-border px-3 py-1.5 text-foreground">{v ?? ''}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ─── Builder ─────────────────────────────────────────────────────────────
  return (
    <div className="mx-auto max-w-4xl p-6">
      <h1 className="text-xl font-semibold text-foreground">Reports</h1>
      <p className="mb-4 text-sm text-muted-foreground">
        Pick a template, configure it, and generate a downloadable report.
      </p>

      {generating && (
        <div className="mb-5 rounded-lg border border-dashed border-primary bg-muted p-6 text-center">
          <p className="font-medium text-foreground">Generating report…</p>
          <p className="text-sm text-muted-foreground">Waiting for the backend pipeline.</p>
        </div>
      )}

      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {TEMPLATES.map((tpl) => (
          <button
            key={tpl.id}
            onClick={() => setSelected(tpl.id)}
            className={`rounded-lg border p-4 text-left transition-colors ${
              selected === tpl.id
                ? 'border-primary bg-accent text-accent-foreground'
                : 'border-border bg-card text-card-foreground hover:bg-muted'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-medium">{tpl.name}</span>
              <span className="rounded-md border border-border px-1.5 py-0.5 text-xs text-muted-foreground">
                {tpl.format.toUpperCase()}
              </span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{tpl.desc}</p>
          </button>
        ))}
      </div>

      {template && (
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="mb-3 font-medium text-foreground">Sections</p>
            {availableSections.map((s) => (
              <label key={s} className="flex items-center gap-2 py-1 text-sm text-foreground">
                <input type="checkbox" checked={sections.has(s)} onChange={() => toggleSection(s)} />
                {s}
              </label>
            ))}
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="mb-3 font-medium text-foreground">Configuration</p>
            <label className="mb-1 block text-sm text-muted-foreground">Audience</label>
            <input
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              className="mb-3 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm text-foreground"
            />
            <button
              onClick={generate}
              disabled={generating}
              className="w-full rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {generating ? 'Generating…' : 'Generate'}
            </button>
          </div>
        </div>
      )}

      <div className="mt-6">
        <p className="mb-3 font-medium text-foreground">Recent reports</p>
        <div className="rounded-lg border border-border bg-card">
          {recent.length === 0 && (
            <p className="p-5 text-center text-sm text-muted-foreground">
              No reports yet. Select a template above to get started.
            </p>
          )}
          {recent.map((r) => (
            <div key={r.id} className="flex items-center justify-between border-b border-border px-4 py-2.5 last:border-b-0">
              <div>
                <p className="text-sm font-medium text-foreground">{r.name}</p>
                <p className="text-xs text-muted-foreground">{r.template} · {r.date}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-md border border-border px-1.5 py-0.5 text-xs text-muted-foreground">
                  {r.format.toUpperCase()}
                </span>
                {r.download_url && (
                  <a
                    href={r.download_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm text-primary hover:underline"
                  >
                    Download
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
