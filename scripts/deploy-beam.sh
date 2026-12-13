#!/usr/bin/env bash
# deploy-beam.sh — Deploy individual Beam services from this repository.
#
# Usage: ./deploy-beam.sh <service-name>
#
# Supported services:
#   smartvid-vidbee-gate      backend/beam-gate/app.py:pod
#   smartvid-downloader       backend/beam-gate/downloader_app.py:pod
#   director-backend          apps/director/beam/app.py:pod
#   smartwarmupai-backend     apps/smartwarmupai-brand/beam/app.py:pod
#   agentsdr                  apps/agentsdr/beam/app.py:pod
#   smartvideo-personalization-discovery  services/scrapling-worker/beam_app.py:pod
#
# Idempotent: safe to re-run. Creates a new deployment version each time
# (Beam does not update in place). Old versions remain until explicitly
# stopped with `beam deployment stop <id>`.
#
# Secrets must already exist on Beam before deploying. The script does not
# create or modify secrets. It does not print secret values.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

SERVICE_NAME="${1:-}"
if [[ -z "$SERVICE_NAME" ]]; then
  echo "Usage: $0 <service-name>" >&2
  echo ""
  echo "Supported services:"
  echo "  smartvid-vidbee-gate"
  echo "  smartvid-downloader"
  echo "  director-backend"
  echo "  smartwarmupai-backend"
  echo "  agentsdr"
  echo "  smartvideo-personalization-discovery"
  exit 1
fi

# Map service name to Beam deploy command
case "$SERVICE_NAME" in
  smartvid-vidbee-gate)
    DEPLOY_PATH="backend/beam-gate/app.py:pod"
    DEPLOY_CWD="$REPO_ROOT"
    ;;
  smartvid-downloader)
    DEPLOY_PATH="backend/beam-gate/downloader_app.py:pod"
    DEPLOY_CWD="$REPO_ROOT"
    ;;
  director-backend)
    DEPLOY_PATH="apps/director/beam/app.py:pod"
    DEPLOY_CWD="$REPO_ROOT"
    ;;
  smartwarmupai-backend)
    DEPLOY_PATH="apps/smartwarmupai-brand/beam/app.py:pod"
    DEPLOY_CWD="$REPO_ROOT"
    ;;
  agentsdr)
    DEPLOY_PATH="apps/agentsdr/beam/app.py:pod"
    DEPLOY_CWD="$REPO_ROOT"
    ;;
  smartvideo-personalization-discovery)
    DEPLOY_PATH="services/scrapling-worker/beam_app.py:pod"
    DEPLOY_CWD="$REPO_ROOT"
    ;;
  *)
    echo "Unknown service: $SERVICE_NAME" >&2
    echo "Supported: smartvid-vidbee-gate, smartvid-downloader, director-backend, smartwarmupai-backend, agentsdr, smartvideo-personalization-discovery" >&2
    exit 1
    ;;
esac

echo "[deploy] Deploying $SERVICE_NAME ($DEPLOY_PATH) from $DEPLOY_CWD"
echo "[deploy] This creates a new Beam deployment version. The URL will change."

beam deploy --no-input "$DEPLOY_PATH" --cwd "$DEPLOY_CWD"

echo ""
echo "[deploy] Deployment complete. Check the output above for the new Beam URL."
echo "[deploy] If this is the vidbee gate or downloader, update VIDBEE_WEB_URL on the gate"
echo "[deploy] and redeploy the gate so it can reach the new downloader address."
echo "[deploy] Then update public/_redirects to point at the new gate URL."
