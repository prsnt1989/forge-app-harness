/**
 * Report-store client + type re-exports.
 *
 * Talks to the `report-store` backend module (`/api/reports*`): lists archived
 * reports and uploads freshly rendered files so they show up in the recent list.
 * The renderers call `uploadReport` after saving a file locally.
 */
export type {
  DocSpec,
  DocSection,
  SheetSpec,
  SheetColumn,
  SheetRow,
  ReportResult,
  ReportRecord,
  TableContent,
  ChartContent,
} from './types';

export async function uploadReport(
  blob: Blob,
  filename: string,
  meta: { name: string; template: string; format: string; pages: number }
) {
  const formData = new FormData();
  formData.append('file', blob, filename);
  formData.append('name', meta.name);
  formData.append('template', meta.template);
  formData.append('format', meta.format);
  formData.append('pages', String(meta.pages));
  const res = await fetch('/api/reports/upload', { method: 'POST', body: formData });
  return res.json();
}

export async function fetchReports() {
  const res = await fetch('/api/reports');
  return res.json();
}

// Renderer barrel — re-export the three file renderers so `@/reports` is a single
// canonical import site. Names are EXACT (note renderPDF is capitalised); there is no
// `renderPdf`. Equivalent direct imports: '@/docx/renderer', '@/xlsx/renderer', '@/pdf/renderer'.
export { renderDoc } from '../docx/renderer';
export { renderSheet } from '../xlsx/renderer';
export { renderPDF } from '../pdf/renderer';
