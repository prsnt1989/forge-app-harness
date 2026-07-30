"""Schemas for report generation pipeline.

Base document (DOCX/PDF) + spreadsheet (XLSX) specs, plus an additive
ChartContent extension so a section can optionally carry charts-in-doc.
"""
from __future__ import annotations

from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field

from .domain import REPORT_AUTHOR, REPORT_FOOTER


# ─── Enums ───────────────────────────────────────────────────────────────────

class ReportFormat(str, Enum):
    PPTX = "pptx"
    DOCX = "docx"
    XLSX = "xlsx"
    PDF = "pdf"


# ─── Document (DOCX/PDF) Schemas ─────────────────────────────────────────────

class TableContent(BaseModel):
    """A simple table embedded within a document section."""
    headers: list[str] = Field(default_factory=list)
    rows: list[list[str]] = Field(default_factory=list)


class ChartContent(BaseModel):
    """A chart embedded within a document section (charts-in-doc extension).

    `data` is a list of point dicts, e.g. [{"name": "Label", "value": 42}].
    The frontend report-renderers module draws it.
    """
    type: str
    title: str
    data: list[dict] = Field(default_factory=list)


class DocSection(BaseModel):
    """A single section of a document report."""
    title: str
    paragraphs: list[str] = Field(default_factory=list)
    bullets: list[str] = Field(default_factory=list)
    table: Optional[TableContent] = None
    charts: list[ChartContent] = Field(default_factory=list)


class DocSpec(BaseModel):
    """Complete specification for a DOCX/PDF report."""
    title: str
    subtitle: str = ""
    date: str = ""
    author: str = REPORT_AUTHOR
    executive_summary: str = ""
    sections: list[DocSection] = Field(default_factory=list)
    footer_text: str = REPORT_FOOTER


# ─── Spreadsheet (XLSX) Schemas ──────────────────────────────────────────────

class SheetColumn(BaseModel):
    """Column definition for a spreadsheet."""
    header: str
    width: int = 20
    data_type: str = "string"  # string, number, percent, date


class SheetRow(BaseModel):
    """A single data row with optional highlight."""
    values: list[str] = Field(default_factory=list)
    highlight: str = "none"  # none, red, yellow, green


class SheetSpec(BaseModel):
    """Complete specification for an XLSX report."""
    title: str
    sheet_name: str = "Sheet1"
    columns: list[SheetColumn] = Field(default_factory=list)
    rows: list[SheetRow] = Field(default_factory=list)
    summary_row: Optional[list[str]] = None
    notes: list[str] = Field(default_factory=list)


# ─── Request Schema ──────────────────────────────────────────────────────────

class ReportRequest(BaseModel):
    """Incoming request to generate a report."""
    template: str = "inventory_status"
    format: ReportFormat = ReportFormat.DOCX
    focus_area: str = ""
    audience: str = "Internal"
