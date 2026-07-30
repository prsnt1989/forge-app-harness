"""Persona registry + credential defaults for {{project_name}}.

FILL-SLOT — refine this per app.
Replace the generic personas below with one entry per persona from the interview.
Both the login route (app/auth/routes.py) and the frontend persona picker read
from this registry, so keep the ``id`` values in sync with the frontend
``src/lib/personas.ts``.

Each persona is a plain dict:
    - id:           stable slug (matches the frontend persona id)
    - name:         display name
    - role:         short role/title label
    - allowedPages: route paths this persona may visit (route-gating)
    - allowedTools: agent tool/specialist names this persona may invoke

Credentials are demo-grade only. Prefer setting ``app_username`` /
``app_password`` in app/config settings (read from the project ``.env``); these
defaults are the fallback so the app works before configuration.
"""
from __future__ import annotations

from typing import Any

# Demo default credentials (fallback when settings don't define them).
# Do NOT ship real secrets here — override via .env / app.config.
DEMO_USERNAME: str = "admin"
DEMO_PASSWORD: str = "changeme"

# Generic starter personas so the app works before refinement.
PERSONAS: list[dict[str, Any]] = [
    {
        "id": "admin",
        "name": "Administrator",
        "role": "Platform Admin",
        "allowedPages": ["/"],
        "allowedTools": [],
    },
    {
        "id": "user",
        "name": "Standard User",
        "role": "User",
        "allowedPages": ["/"],
        "allowedTools": [],
    },
]
