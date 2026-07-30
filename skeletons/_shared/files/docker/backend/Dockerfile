# {{project_name}} — Backend (FastAPI + Microsoft Agent Framework)
# Build context is the repo root:  docker build -f docker/backend/Dockerfile .
FROM --platform=linux/amd64 python:3.12-slim

WORKDIR /app

# Build tools for any native wheels, plus curl for the healthcheck.
RUN apt-get update \
    && apt-get install -y --no-install-recommends gcc curl \
    && rm -rf /var/lib/apt/lists/*

# Install the `app` package + all deps from pyproject.
COPY backend/pyproject.toml ./
RUN pip install --no-cache-dir .

# Application code + the on-disk skill packages (read by /api/skills + prompt injection).
COPY backend/app ./app
COPY backend/skills ./skills

# Writable runtime dirs for any datastore + generated artifacts.
RUN mkdir -p deployment/data deployment/outputs

ENV HOST=0.0.0.0
ENV PORT={{backend_port}}
EXPOSE {{backend_port}}

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "{{backend_port}}"]
