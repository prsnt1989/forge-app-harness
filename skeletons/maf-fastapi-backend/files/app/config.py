"""Application settings for {{project_name}}.

All configuration is read from environment variables / the project ``.env`` via
pydantic-settings. Credentials never live in code.
"""
from __future__ import annotations

from pathlib import Path

from pydantic_settings import BaseSettings


def _find_env() -> str:
    """Locate the project .env by walking up from this file (robust to whether
    the package lives at ./app or ./backend/app)."""
    here = Path(__file__).resolve()
    for parent in here.parents:
        candidate = parent / ".env"
        if candidate.exists():
            return str(candidate)
    # Default to the repo root (two levels up from app/config.py).
    return str(here.parent.parent / ".env")


_ENV_FILE = _find_env()


class Settings(BaseSettings):
    # --- Azure OpenAI (the single LLM seam; see app/shared/maf_client.py) ---
    azure_openai_endpoint: str = ""
    azure_openai_api_key: str = ""
    azure_openai_deployment: str = "{{azure_deployment}}"
    azure_openai_api_version: str = "{{azure_api_version}}"

    # --- Storage / data ---
    output_dir: str = "deployment/outputs"
    knowledge_dir: str = "deployment/knowledge"
    data_dir: str = "deployment/data"
    db_path: str = "deployment/data/{{project_slug}}.db"

    datastore_backend: str = "{{datastore_backend}}"  # "sqlite" | "postgres" | "none"
    postgres_dsn: str = ""

    session_store: str = "{{session_store}}"  # "memory" | "json-file"

    # --- Server ---
    host: str = "0.0.0.0"
    port: int = {{backend_port}}
    cors_origins: str = "http://localhost:{{frontend_port}}"

    class Config:
        env_file = str(_ENV_FILE)
        extra = "ignore"

    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
