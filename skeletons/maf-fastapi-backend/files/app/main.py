"""{{project_name}} — FastAPI application entrypoint.

Wires:
- CORS for the frontend origin(s),
- an ``X-Session-Id`` middleware that binds the current session id into a
  contextvar (so specialists/tools can read it without threading it through),
- a ``/api/health`` endpoint used by docker-compose + the harness verifier,
- session CRUD endpoints,
- the MAF AG-UI agent mounted at ``/api/agent`` (built in app/agent.py).

Domain routes and the agent's specialist tools are added in app/agent.py and any
domain routers the plan introduces.
"""
from __future__ import annotations

import contextvars
import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware

from .config import settings
from .session_store import session_store

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Bound per-request; specialists read this instead of receiving a session arg.
current_session_id: contextvars.ContextVar[str | None] = contextvars.ContextVar(
    "current_session_id", default=None
)

app = FastAPI(title="{{project_name}} API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class SessionMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        sid = request.headers.get("X-Session-Id")
        token = current_session_id.set(sid)
        try:
            return await call_next(request)
        finally:
            current_session_id.reset(token)


app.add_middleware(SessionMiddleware)


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "app": "{{project_slug}}"}


@app.post("/api/session")
async def create_session() -> dict[str, str]:
    return {"session_id": session_store.create_session()}


@app.get("/api/sessions")
async def list_sessions() -> list[dict]:
    return session_store.list_sessions()


# --- Datastore + Agent / AG-UI wiring -------------------------------------
# When a datastore is configured, initialize it and expose it on app.state so
# domain routes/agents can use it (backend.insert_one/get_one/update_one/list_all).
# app/agent.py exposes `register_agent(app)` (sync or async) that mounts the
# AG-UI endpoint at /api/agent and adds the domain routes.
@app.on_event("startup")
async def _startup() -> None:
    if settings.datastore_backend and settings.datastore_backend != "none":
        try:
            from .datastore.sqlite_backend import SQLiteBackend

            backend = SQLiteBackend(settings.db_path)
            await backend.initialize()
            app.state.datastore = backend
            logger.info("Datastore initialized (%s)", settings.db_path)
        except Exception as e:  # noqa: BLE001
            logger.warning("Datastore init failed: %s", e)

    # register_agent MUST return fast: it mounts routes + the AG-UI endpoint (those
    # must exist before we accept requests) and should launch any slow, LLM-backed
    # seeding in the BACKGROUND via seed_in_background(...) — never await seeding here,
    # or /api/health stays unreachable until data generation finishes. See that helper.
    try:
        from .agent import register_agent  # noqa: E402

        result = register_agent(app)
        if hasattr(result, "__await__"):
            await result
    except Exception as e:  # noqa: BLE001 — agent.py is a fill-slot; app still boots for health checks.
        # Loud + full traceback: if register_agent throws (e.g. a fill-slot dropped a
        # symbol a shipped module imports), NO domain routes mount and every route 404s
        # while /api/health stays up. Surface the real cause in the boot log.
        logger.error(
            "AGENT REGISTRATION FAILED (%s) — domain routes will 404; only /api/health is available.",
            e,
            exc_info=True,
        )


def seed_in_background(app: FastAPI, coro_factory) -> None:
    """Run one-time synthetic-data seeding OFF the startup/readiness path.

    register_agent must call this instead of ``await``-ing seeding directly, so the
    server can answer /api/health immediately while rows are generated in the
    background. Seeding is skipped when SEED_ON_STARTUP is falsy (the harness verify
    boot sets SEED_ON_STARTUP=0 so it can prove health without Azure keys / LLM calls).

    ``coro_factory`` is a zero-arg callable returning the seeding coroutine, e.g.
        seed_in_background(app, lambda: seed_database(ds, TABLES, context="…"))
    """
    import asyncio
    import os

    if os.getenv("SEED_ON_STARTUP", "1").lower() in ("0", "false", "no"):
        logger.info("Seeding skipped (SEED_ON_STARTUP disabled).")
        return

    async def _run() -> None:
        try:
            await coro_factory()
        except Exception as e:  # noqa: BLE001
            logger.warning("Background seeding failed: %s", e)

    asyncio.create_task(_run())


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host=settings.host, port=settings.port, reload=False)
