/**
 * Report spec types shared by the renderers and the report-builder page.
 *
 * These mirror the backend `reportgen` pipeline's Pydantic schemas (schemas.py):
 * a DocSpec for DOCX/PDF and a SheetSpec for XLSX. The backend emits one of these
 * as JSON; the renderers in ../docx, ../pdf and ../xlsx turn it into a downloadable
 * file. ReportRecord is the metadata returned by the report-store backend.
 */

export interface TableContent {
  headers: string[];
  rows: string[][];
}

export interface ChartContent {
  type: string;
  title: string;
  data: Array<Record<string, unknown>>;
}

export interface DocSection {
  title: string;
  paragraphs: string[];
  bullets: string[];
  table: TableContent | null;
  charts?: ChartContent[];
}

export interface DocSpec {
  title: string;
  subtitle: string;
  date: string;
  author: string;
  executive_summary: string;
  sections: DocSection[];
  footer_text: string;
}

export interface SheetColumn {
  header: string;
  width: number;
  data_type: string;
}

export interface SheetRow {
  values: (string | number | null)[];
  highlight: 'none' | 'green' | 'yellow' | 'red';
}

export interface SheetSpec {
  title: string;
  sheet_name: string;
  columns: SheetColumn[];
  rows: SheetRow[];
  summary_row: (string | number | null)[] | null;
  notes: string[];
}

export type ReportResult =
  | { type: 'doc'; spec: DocSpec }
  | { type: 'sheet'; spec: SheetSpec };

export interface ReportRecord {
  id: string;
  name: string;
  template: string;
  format: string;
  date: string;
  pages: number;
  file_size: number;
  download_url: string | null;
}
