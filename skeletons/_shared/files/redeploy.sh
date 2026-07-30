#!/usr/bin/env bash
# {{project_name}} — quick local rebuild + restart via docker compose.
set -euo pipefail
docker compose down
docker compose up --build -d
echo "Waiting for backend health…"
for i in $(seq 1 30); do
  if curl -fsS "http://localhost/api/health" >/dev/null 2>&1; then
    echo "Up: http://localhost"
    exit 0
  fi
  sleep 2
done
echo "Backend did not become healthy in time; check: docker compose logs backend" >&2
exit 1
