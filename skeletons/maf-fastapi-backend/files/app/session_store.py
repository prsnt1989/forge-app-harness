"""Session store for {{project_name}}.

Two backends, selected by ``settings.session_store``:
- ``memory``    : process-local dict, lost on restart (fine for demos/PoCs).
- ``json-file`` : same API, persisted per-session as JSON under ``data_dir/sessions``.

The store keeps a bounded message history and a free-form ``state`` dict that
specialists/workflows use to stash phase outputs. Session ids are UUIDs; the
frontend passes one via the ``X-Session-Id`` header (see main.py middleware).
"""
from __future__ import annotations

import json
import logging
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from .config import settings

logger = logging.getLogger(__name__)

_MAX_MESSAGES = 50


class SessionStore:
    def __init__(self, backend: str, persist_dir: str) -> None:
        self._backend = backend
        self._sessions: dict[str, dict[str, Any]] = {}
        self._persist_dir = Path(persist_dir)
        if self._backend == "json-file":
            self._persist_dir.mkdir(parents=True, exist_ok=True)
            self._load_all()

    # --- persistence (json-file backend only) ---
    def _load_all(self) -> None:
        for path in self._persist_dir.glob("*.json"):
            try:
                self._sessions[path.stem] = json.loads(path.read_text())
            except Exception as e:  # noqa: BLE001
                logger.warning("Failed to load session %s: %s", path.name, e)

    def _persist(self, session_id: str) -> None:
        if self._backend != "json-file":
            return
        session = self._sessions.get(session_id)
        if not session:
            return
        try:
            (self._persist_dir / f"{session_id}.json").write_text(
                json.dumps(session, default=str)
            )
        except Exception as e:  # noqa: BLE001
            logger.error("Failed to persist session %s: %s", session_id, e)

    # --- lifecycle ---
    def create_session(self) -> str:
        session_id = str(uuid.uuid4())
        self._sessions[session_id] = {
            "created_at": datetime.now(timezone.utc).isoformat(),
            "phase": "start",
            "state": {},
            "messages": [],
        }
        self._persist(session_id)
        return session_id

    def get_session(self, session_id: str) -> Optional[dict[str, Any]]:
        return self._sessions.get(session_id)

    def get_or_create(self, session_id: Optional[str] = None) -> tuple[str, dict[str, Any]]:
        if session_id and session_id in self._sessions:
            return session_id, self._sessions[session_id]
        new_id = self.create_session()
        return new_id, self._sessions[new_id]

    # --- mutation ---
    def update(self, session_id: str, key: str, value: Any) -> None:
        if session_id in self._sessions:
            self._sessions[session_id][key] = value
            self._persist(session_id)

    def set_state(self, session_id: str, key: str, value: Any) -> None:
        if session_id in self._sessions:
            self._sessions[session_id].setdefault("state", {})[key] = value
            self._persist(session_id)

    def get_state(self, session_id: str, key: str, default: Any = None) -> Any:
        session = self._sessions.get(session_id)
        return (session or {}).get("state", {}).get(key, default)

    def add_message(self, session_id: str, role: str, content: str) -> None:
        if session_id in self._sessions:
            messages = self._sessions[session_id]["messages"]
            messages.append({"role": role, "content": content})
            if len(messages) > _MAX_MESSAGES:
                self._sessions[session_id]["messages"] = messages[-_MAX_MESSAGES:]
            self._persist(session_id)

    def delete_session(self, session_id: str) -> bool:
        if session_id in self._sessions:
            del self._sessions[session_id]
            path = self._persist_dir / f"{session_id}.json"
            if path.exists():
                path.unlink()
            return True
        return False

    def list_sessions(self) -> list[dict[str, Any]]:
        results = [
            {
                "session_id": sid,
                "phase": s.get("phase"),
                "created_at": s.get("created_at"),
            }
            for sid, s in self._sessions.items()
        ]
        return sorted(results, key=lambda x: x.get("created_at") or "", reverse=True)


session_store = SessionStore(
    backend=settings.session_store,
    persist_dir=str(Path(settings.data_dir) / "sessions"),
)
