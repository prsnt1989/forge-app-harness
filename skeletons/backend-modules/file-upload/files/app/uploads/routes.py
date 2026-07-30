"""Upload routes: accept a file, store it, hand back a ref to attach to a record.

Wire into the app in your agent's ``register_agent`` (or main.py)::

    from app.uploads.routes import router as uploads_router
    app.include_router(uploads_router)

Endpoints:
  POST /api/uploads          multipart file + optional entity_type/entity_id form fields
  GET  /api/uploads/{ref}    stream a previously stored file back
"""

from __future__ import annotations

import mimetypes

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import Response

from .storage import storage_service

router = APIRouter(prefix="/api/uploads", tags=["uploads"])


@router.post("")
async def upload_file(
    file: UploadFile = File(...),
    entity_type: str = Form(""),
    entity_id: str = Form(""),
):
    """Store an uploaded file and return ``{ref, url, filename}``.

    ``entity_type``/``entity_id`` are optional and, when provided, group the
    stored file under a matching prefix (e.g. ``transaction/42/...``).
    """
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    prefix = "/".join(p for p in (entity_type, entity_id) if p)
    result = storage_service.save_file(
        data=data,
        filename=file.filename or "upload",
        content_type=file.content_type or "application/octet-stream",
        prefix=prefix,
    )
    return result


@router.get("/{ref:path}")
async def fetch_file(ref: str):
    """Stream a previously stored file back to the caller."""
    try:
        data, _url = storage_service.get_file(ref)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="File not found.")

    content_type = mimetypes.guess_type(ref)[0] or "application/octet-stream"
    return Response(content=data, media_type=content_type)
