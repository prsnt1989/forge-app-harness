"""FastAPI routes for report storage + retrieval.

Mount this router from ``app/agent.py``'s ``register_agent(app)``. The package is
``app.reports_store`` (with an underscore) — NOT ``app.reports``::

    from app.reports_store.routes import router as reports_router
    app.include_router(reports_router)

Endpoints (all under ``/api/reports``):

- ``GET  /api/reports``               -> list recent report metadata
- ``POST /api/reports/upload``        -> store a rendered file (multipart) + metadata
- ``GET  /api/reports/latest``        -> the latest generated spec for this session
- ``DELETE /api/reports/latest``      -> clear the latest generated spec
- ``GET  /api/reports/files/{path}``  -> download a stored report file
- ``DELETE /api/reports/{report_id}`` -> delete a report (metadata + file)

The ``reportgen`` pipeline pushes a freshly generated DocSpec/SheetSpec into the
per-session "latest" slot via :func:`set_latest_generated`; the frontend
``report-renderers`` page polls ``GET /api/reports/latest`` to pick it up, renders
it, and POSTs the resulting file back to ``/api/reports/upload``.
"""
from __future__ import annotations

from datetime import date
from uuid import uuid4

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse

from .store import ReportRecord, reports_store

router = APIRouter(prefix="/api/reports", tags=["reports"])

CONTENT_TYPES = {
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "pdf": "application/pdf",
}

# --- per-session "latest generated spec" slot ------------------------------
# The reportgen pipeline writes here; the frontend polls GET /api/reports/latest.
_latest_generated: dict[str, dict] = {}


def _session_id(request: Request) -> str:
    return request.headers.get("x-session-id") or "__default__"


def set_latest_generated(spec: dict, session_id: str | None = None) -> None:
    """Publish a freshly generated report spec for the frontend to consume.

    Call this from the reportgen pipeline / agent tool once a DocSpec/SheetSpec
    (as a dict, e.g. ``{"type": "doc", "spec": {...}}``) is ready.
    """
    sid = session_id or "__default__"
    _latest_generated[sid] = spec
    _latest_generated["__latest__"] = spec


@router.get("")
async def list_reports() -> list[dict]:
    return [
        {
            "id": r.id,
            "name": r.name,
            "template": r.template,
            "format": r.format,
            "date": r.date,
            "pages": r.pages,
            "file_size": r.file_size,
            "download_url": reports_store.download_url(r.blob_name) if r.blob_name else None,
            "generated_by": r.generated_by,
        }
        for r in reports_store.list_recent(20)
    ]


@router.post("/upload")
async def upload_report(
    file: UploadFile = File(...),
    name: str = Form(...),
    template: str = Form(...),
    format: str = Form(...),
    pages: int = Form(0),
) -> dict:
    file_bytes = await file.read()
    blob_name = f"{format}/{template}_{date.today().isoformat()}_{uuid4().hex[:8]}.{format}"
    reports_store.save_file(file_bytes, blob_name)

    record = ReportRecord(
        id=uuid4().hex,
        name=name,
        template=template,
        format=format,
        audience="Internal",
        date=date.today().isoformat(),
        pages=pages,
        blob_name=blob_name,
        file_size=len(file_bytes),
    )
    reports_store.add(record)
    return {"id": record.id, "download_url": reports_store.download_url(blob_name)}


@router.get("/latest")
async def get_latest_generated(request: Request) -> dict:
    sid = _session_id(request)
    result = _latest_generated.get(sid)
    if result is None:
        result = _latest_generated.get("__latest__")
    return {"result": result}


@router.delete("/latest")
async def clear_latest_generated(request: Request) -> dict:
    sid = _session_id(request)
    _latest_generated.pop(sid, None)
    _latest_generated.pop("__latest__", None)
    return {"cleared": True}


@router.delete("/{report_id}")
async def delete_report(report_id: str) -> dict:
    record = reports_store.delete(report_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Report not found")
    return {"deleted": True}


@router.get("/files/{path:path}")
async def serve_local_file(path: str) -> FileResponse:
    file_path = reports_store.file_path(path)
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found")
    ext = file_path.suffix.lstrip(".")
    content_type = CONTENT_TYPES.get(ext, "application/octet-stream")
    return FileResponse(file_path, media_type=content_type, filename=file_path.name)
