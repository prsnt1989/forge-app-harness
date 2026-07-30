"""Blob storage service for file/receipt uploads, with a local-filesystem fallback.

When ``AZURE_STORAGE_CONNECTION_STRING`` is set, files are stored in Azure Blob
Storage (container from ``AZURE_STORAGE_CONTAINER``, default ``uploads``).
Otherwise files are written to a local ``deployment/uploads/`` directory so the
app works out of the box with no cloud configuration.

Files are addressed by an opaque ``ref`` (a slugged, uuid-prefixed key). Callers
persist that ``ref`` on their records and later resolve it back to bytes/URL.
"""

from __future__ import annotations

import logging
import os
import re
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

# Local fallback lives under the deployment dir at the repo root. This file is at
# app/uploads/storage.py, so three parents up is the repo root.
LOCAL_STORAGE_DIR = Path(__file__).resolve().parents[2] / "deployment" / "uploads"

_SLUG_RE = re.compile(r"[^A-Za-z0-9._-]+")


def _make_ref(filename: str, prefix: str = "") -> str:
    """Build a collision-resistant storage key from a filename and optional prefix."""
    safe = _SLUG_RE.sub("-", (filename or "file").strip()).strip("-") or "file"
    key = f"{uuid.uuid4().hex[:12]}-{safe}"
    if prefix:
        clean_prefix = _SLUG_RE.sub("-", prefix.strip("/")).strip("-")
        if clean_prefix:
            key = f"{clean_prefix}/{key}"
    return key


class BlobStorageService:
    """Stores and retrieves uploaded files via Azure Blob Storage or local disk."""

    def __init__(self) -> None:
        self._connection_string = os.getenv("AZURE_STORAGE_CONNECTION_STRING", "")
        self._container_name = os.getenv("AZURE_STORAGE_CONTAINER", "uploads")
        self._use_local = not self._connection_string
        self._blob_service_client: Any | None = None
        self._container_client: Any | None = None
        self._container_ensured = False

        if self._use_local:
            logger.info(
                "AZURE_STORAGE_CONNECTION_STRING not set; using local file storage at %s.",
                LOCAL_STORAGE_DIR,
            )
            LOCAL_STORAGE_DIR.mkdir(parents=True, exist_ok=True)
        else:
            from azure.storage.blob import BlobServiceClient

            self._blob_service_client = BlobServiceClient.from_connection_string(
                self._connection_string
            )
            self._container_client = self._blob_service_client.get_container_client(
                self._container_name
            )

    def _ensure_container(self) -> None:
        if self._use_local or self._container_ensured:
            return
        try:
            self._container_client.create_container()  # type: ignore[union-attr]
            logger.info("Created container '%s'.", self._container_name)
        except Exception:
            # Container already exists or a benign permissions issue; continue.
            pass
        self._container_ensured = True

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def save_file(
        self,
        data: bytes,
        filename: str,
        content_type: str = "application/octet-stream",
        prefix: str = "",
    ) -> dict[str, str]:
        """Store ``data`` and return ``{ref, url, filename}``.

        ``ref`` is the stable storage key to persist on a record; ``url`` is a
        best-effort location for immediate access.
        """
        ref = _make_ref(filename, prefix)

        if self._use_local:
            url = self._local_write(ref, data)
        else:
            self._ensure_container()
            from azure.storage.blob import ContentSettings

            blob_client = self._container_client.get_blob_client(ref)  # type: ignore[union-attr]
            blob_client.upload_blob(
                data,
                overwrite=True,
                content_settings=ContentSettings(content_type=content_type),
            )
            url = blob_client.url
            logger.info("Uploaded blob: %s", ref)

        return {"ref": ref, "url": url, "filename": filename}

    def get_file(self, ref: str) -> tuple[bytes, str]:
        """Return ``(data, url)`` for a stored file. Raises FileNotFoundError if absent."""
        if self._use_local:
            full_path = LOCAL_STORAGE_DIR / ref
            if not full_path.is_file():
                raise FileNotFoundError(ref)
            return full_path.read_bytes(), full_path.as_uri()

        self._ensure_container()
        blob_client = self._container_client.get_blob_client(ref)  # type: ignore[union-attr]
        try:
            data = blob_client.download_blob().readall()
        except Exception as exc:  # noqa: BLE001
            raise FileNotFoundError(ref) from exc
        return data, blob_client.url

    def get_url(self, ref: str) -> str:
        """Return a download URL for a stored file (SAS for Azure, file:// for local)."""
        if self._use_local:
            return (LOCAL_STORAGE_DIR / ref).as_uri()

        self._ensure_container()
        from azure.storage.blob import BlobSasPermissions, generate_blob_sas

        account_key = getattr(
            self._blob_service_client.credential, "account_key", None  # type: ignore[union-attr]
        )
        blob_client = self._container_client.get_blob_client(ref)  # type: ignore[union-attr]
        if not account_key:
            return blob_client.url
        sas_token = generate_blob_sas(
            account_name=self._blob_service_client.account_name,  # type: ignore[union-attr]
            container_name=self._container_name,
            blob_name=ref,
            account_key=account_key,
            permission=BlobSasPermissions(read=True),
            expiry=datetime.now(timezone.utc) + timedelta(hours=1),
        )
        return f"{blob_client.url}?{sas_token}"

    def list_files(self, prefix: str = "") -> list[dict[str, Any]]:
        """List stored files (optionally under ``prefix``).

        Each entry has keys: ref, url, size, last_modified.
        """
        if self._use_local:
            return self._local_list(prefix)

        self._ensure_container()
        results: list[dict[str, Any]] = []
        blobs = self._container_client.list_blobs(name_starts_with=prefix or None)  # type: ignore[union-attr]
        for blob in blobs:
            results.append(
                {
                    "ref": blob.name,
                    "url": f"{self._container_client.url}/{blob.name}",  # type: ignore[union-attr]
                    "size": blob.size,
                    "last_modified": blob.last_modified.isoformat()
                    if blob.last_modified
                    else None,
                }
            )
        return results

    # ------------------------------------------------------------------
    # Local storage helpers
    # ------------------------------------------------------------------

    def _local_write(self, ref: str, data: bytes) -> str:
        full_path = LOCAL_STORAGE_DIR / ref
        full_path.parent.mkdir(parents=True, exist_ok=True)
        full_path.write_bytes(data)
        logger.info("Wrote local file: %s", full_path)
        return full_path.as_uri()

    def _local_list(self, prefix: str) -> list[dict[str, Any]]:
        results: list[dict[str, Any]] = []
        if not LOCAL_STORAGE_DIR.exists():
            return results
        for file_path in LOCAL_STORAGE_DIR.rglob("*"):
            if not file_path.is_file():
                continue
            relative = file_path.relative_to(LOCAL_STORAGE_DIR).as_posix()
            if prefix and not relative.startswith(prefix):
                continue
            stat = file_path.stat()
            results.append(
                {
                    "ref": relative,
                    "url": file_path.as_uri(),
                    "size": stat.st_size,
                    "last_modified": datetime.fromtimestamp(
                        stat.st_mtime, tz=timezone.utc
                    ).isoformat(),
                }
            )
        return results


# Module-level singleton for easy import.
storage_service = BlobStorageService()
