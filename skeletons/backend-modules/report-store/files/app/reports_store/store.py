"""Report metadata + local-filesystem storage.

Two concerns, one module:

- ``ReportsStore`` keeps an in-memory list of ``ReportRecord`` metadata (most
  recent first) so the frontend can list past reports.
- The generated files themselves are written to local disk under
  ``deployment/reports/`` and served back via ``GET /api/reports/files/{path}``.

No cloud dependency — everything lives on the local filesystem. Swap the storage
seam for object storage later if you need durable/shared artifacts.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from ..config import settings

# Local storage root for generated report files. Kept alongside the app's other
# deployment artifacts so it is easy to mount/persist as a volume.
REPORTS_DIR = Path(settings.data_dir).parent / "reports"


@dataclass
class ReportRecord:
    """Metadata for one generated report. The file lives at ``blob_name``
    (a path relative to ``REPORTS_DIR``)."""

    id: str
    name: str
    template: str
    format: str
    audience: str = "Internal"
    date: str = ""
    pages: int = 0
    blob_name: str = ""
    file_size: int = 0
    generated_by: str = "assistant"


class ReportsStore:
    """In-memory metadata store + local-FS file persistence."""

    def __init__(self, storage_dir: Path = REPORTS_DIR) -> None:
        self._records: list[ReportRecord] = []
        self._storage_dir = Path(storage_dir)
        self._storage_dir.mkdir(parents=True, exist_ok=True)

    # --- metadata ---
    def add(self, record: ReportRecord) -> None:
        self._records.insert(0, record)

    def get(self, report_id: str) -> ReportRecord | None:
        for r in self._records:
            if r.id == report_id:
                return r
        return None

    def list_recent(self, limit: int = 20) -> list[ReportRecord]:
        return self._records[:limit]

    def delete(self, report_id: str) -> ReportRecord | None:
        record = self.get(report_id)
        if record is None:
            return None
        self._records = [r for r in self._records if r.id != report_id]
        self._delete_file(record.blob_name)
        return record

    # --- local file persistence ---
    def save_file(self, file_bytes: bytes, blob_name: str) -> str:
        path = self._storage_dir / blob_name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(file_bytes)
        return blob_name

    def file_path(self, blob_name: str) -> Path:
        return self._storage_dir / blob_name

    def download_url(self, blob_name: str) -> str:
        return f"/api/reports/files/{blob_name}"

    def _delete_file(self, blob_name: str) -> None:
        if not blob_name:
            return
        path = self._storage_dir / blob_name
        if path.exists():
            path.unlink()


# Process-wide singleton used by the router.
reports_store = ReportsStore()
