"""Report metadata + local-filesystem storage for generated reports.

Pairs with the ``reportgen`` backend pipeline (which emits DocSpec/SheetSpec JSON)
and the frontend ``report-renderers`` module (which renders those specs into
.docx/.pdf/.xlsx and POSTs the resulting file back here for archival). Exposes an
in-memory ``ReportsStore`` (metadata) backed by files on local disk, plus a
FastAPI router mounting the ``/api/reports*`` endpoints.
"""
from .store import ReportRecord, ReportsStore, reports_store
from .routes import router

__all__ = ["ReportRecord", "ReportsStore", "reports_store", "router"]
