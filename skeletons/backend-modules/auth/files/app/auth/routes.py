"""Demo-grade authentication routes for {{project_name}}.

Exposes:
- ``POST /api/auth/login`` — accepts ``{username?, password?, persona?}``. If a
  ``persona`` id is supplied and it exists in the registry, the login succeeds
  and that persona is returned. Otherwise ``username``/``password`` are checked
  against ``app.config`` settings (``app_username`` / ``app_password``) when
  available, falling back to the demo defaults in ``domain.py``.
- ``GET /api/auth/personas`` — returns the persona registry from ``domain.py``.

This is intentionally simple/demo-grade: it is a login *gate*, not a real IdP.
Credentials come from settings or a domain default — there are no hardcoded
secrets here beyond that demo default.

The router is NOT auto-mounted. Because the spine's ``main.py`` calls
``app.agent.register_agent(app)``, include this router from the agent fill-slot
(``app/agent.py``)::

    from app.auth.routes import router as auth_router
    app.include_router(auth_router)

or simply::

    from app.auth.routes import register_auth
    register_auth(app)
"""
from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, FastAPI, HTTPException
from pydantic import BaseModel

# PERSONAS is the module's core contract (the login + personas routes need it). The
# demo credential constants are OPTIONAL: routes.py prefers app.config settings and
# only falls back to these, so a fill-slot domain.py that omits them must NOT crash
# the import (which would abort register_agent and 404 every domain route).
from .domain import PERSONAS

try:
    from .domain import DEMO_USERNAME
except ImportError:
    DEMO_USERNAME = "admin"
try:
    from .domain import DEMO_PASSWORD
except ImportError:
    DEMO_PASSWORD = "changeme"

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _expected_credentials() -> tuple[str, str]:
    """Prefer credentials from app.config settings; fall back to domain demo
    defaults. Settings are optional so this module also works standalone."""
    username, password = DEMO_USERNAME, DEMO_PASSWORD
    try:
        from app.config import settings  # type: ignore

        username = getattr(settings, "app_username", None) or username
        password = getattr(settings, "app_password", None) or password
    except Exception:  # noqa: BLE001 — settings may not define auth creds.
        pass
    return username, password


def _find_persona(persona_id: str) -> Optional[dict[str, Any]]:
    for p in PERSONAS:
        if p.get("id") == persona_id:
            return p
    return None


class LoginRequest(BaseModel):
    username: Optional[str] = None
    password: Optional[str] = None
    persona: Optional[str] = None


@router.post("/login")
async def login(req: LoginRequest) -> dict[str, Any]:
    # Path 1: persona-based login (matches the frontend persona picker).
    if req.persona:
        persona = _find_persona(req.persona)
        if persona is not None:
            return {"authenticated": True, "persona": persona}
        raise HTTPException(status_code=401, detail="Unknown persona")

    # Path 2: username/password login against settings or the demo default.
    expected_user, expected_pass = _expected_credentials()
    if req.username == expected_user and req.password == expected_pass:
        # Return the first persona as a sensible default identity, if any.
        persona = PERSONAS[0] if PERSONAS else None
        return {"authenticated": True, "persona": persona}

    raise HTTPException(status_code=401, detail="Invalid credentials")


@router.get("/personas")
async def list_personas() -> list[dict[str, Any]]:
    return PERSONAS


def register_auth(app: FastAPI) -> None:
    """Convenience wiring: include the auth router on ``app``."""
    app.include_router(router)
