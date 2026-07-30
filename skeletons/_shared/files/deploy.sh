#!/usr/bin/env bash
# {{project_name}} — build & push both images and deploy to Azure Container Apps.
# Fill in the RESOURCE_GROUP / ENVIRONMENT / REGISTRY variables below (or export
# them) before running. This is a thin, editable starting point — not magic.
set -euo pipefail

APP_SLUG="{{project_slug}}"
RESOURCE_GROUP="${RESOURCE_GROUP:-${APP_SLUG}-rg}"
ENVIRONMENT="${ENVIRONMENT:-${APP_SLUG}-env}"
REGISTRY="${REGISTRY:-}"           # e.g. myregistry.azurecr.io
BACKEND_PORT="{{backend_port}}"
TAG="${TAG:-$(date +%Y%m%d%H%M%S)}"

if [[ -z "$REGISTRY" ]]; then
  echo "Set REGISTRY (e.g. myregistry.azurecr.io) before deploying." >&2
  exit 1
fi

echo "Building images (tag=$TAG)…"
docker build --platform linux/amd64 -f docker/backend/Dockerfile  -t "$REGISTRY/$APP_SLUG-backend:$TAG"  .
docker build --platform linux/amd64 -f docker/frontend/Dockerfile -t "$REGISTRY/$APP_SLUG-frontend:$TAG" .

echo "Pushing images…"
docker push "$REGISTRY/$APP_SLUG-backend:$TAG"
docker push "$REGISTRY/$APP_SLUG-frontend:$TAG"

echo "Deploying to Azure Container Apps…"
az containerapp update -n "$APP_SLUG-backend"  -g "$RESOURCE_GROUP" --image "$REGISTRY/$APP_SLUG-backend:$TAG"
az containerapp update -n "$APP_SLUG-frontend" -g "$RESOURCE_GROUP" --image "$REGISTRY/$APP_SLUG-frontend:$TAG"

echo "Done. Backend port: $BACKEND_PORT (internal). Frontend is the public entrypoint."
