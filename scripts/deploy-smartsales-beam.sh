#!/usr/bin/env bash
# deploy-smartsales-beam.sh — Deploy SmartSales AI (apps/decroche) to Beam from its Dockerfile.
#
#   ./scripts/deploy-smartsales-beam.sh --env-file ~/.smartsales-ai.env
#   ./scripts/deploy-smartsales-beam.sh --env-file ~/.smartsales-ai.env --dry-run
#   ./scripts/deploy-smartsales-beam.sh --env-file ~/.smartsales-ai.env --registered
#
# What it does: `beam deploy --dockerfile Dockerfile.beam` for apps/decroche with the sizing this app needs
# (2 CPU / 4 GiB, one durable disk mounted at /data, scale to zero, ONE replica because the database is SQLite and
# the voice server is in-process), then prints the new address. With --registered it goes through
# scripts/beam-deploy-registered.mjs instead, so the address is also written to public.service_endpoints.
#
# Secrets: they live in the env file (KEY=VALUE, never committed) and are passed one by one with `--env`, so they do
# not appear in the shell history. Required at minimum: AI_API_KEY and SMARTSALES_SSO_SECRET (the same value as the
# Netlify function's SMARTSALES_SSO_SECRET). Optional: AI_BASE_URL, AI_*_MODEL, AI_*_REASONING, SMARTSALES_HOSTED,
# APP_TIMEZONE.
#
# Idempotent: re-running creates a new deployment version (Beam never updates in place). The old version keeps
# running until you stop it with `beam deployment stop <id>`.
#
# After a deploy the address changes: update SMARTSALES_URL in Netlify (and VITE_SMARTSALES_URL if you set one).
# Nothing here touches production unless you run it; it does not create Beam secrets.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NAME="smartvideo-smartsales-ai"
PORT="8080"
APP_DIR="apps/decroche"

ENV_FILE=""
DRY_RUN=""
REGISTERED=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env-file) ENV_FILE="${2:-}"; shift 2 ;;
    --dry-run) DRY_RUN="1"; shift ;;
    --registered) REGISTERED="1"; shift ;;
    -h|--help) sed -n '2,26p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
done

if ! command -v beam >/dev/null 2>&1; then
  echo "beam CLI not found. Install it: python3 -m pip install --upgrade beam-client" >&2
  exit 1
fi

if [[ -n "$ENV_FILE" && ! -f "$ENV_FILE" ]]; then
  echo "Env file not found: $ENV_FILE" >&2
  exit 1
fi

# Fail early, without printing values, when a required key is absent from the env file.
if [[ -n "$ENV_FILE" ]]; then
  for key in AI_API_KEY SMARTSALES_SSO_SECRET; do
    if ! grep -Eq "^[[:space:]]*(export[[:space:]]+)?${key}=" "$ENV_FILE"; then
      echo "Missing ${key} in $ENV_FILE (see docs/SMARTSALES_AI_DEPLOYMENT.md)." >&2
      exit 1
    fi
  done
fi

# KEY=VALUE lines -> repeated --env arguments. Values are never echoed.
ENV_ARGS=()
if [[ -n "$ENV_FILE" ]]; then
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ -z "${line//[[:space:]]/}" ]] && continue
    [[ "$line" == \#* ]] && continue
    [[ "$line" != *=* ]] && continue
    key="${line%%=*}"
    key="${key#export }"
    key="${key//[[:space:]]/}"
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    value="${line#*=}"
    if [[ "$value" =~ ^\".*\"$ || "$value" =~ ^\'.*\'$ ]]; then
      value="${value:1:${#value}-2}"
    fi
    ENV_ARGS+=(--env "$key=$value")
  done < "$ENV_FILE"
fi

SIZING=(
  --dockerfile Dockerfile.beam
  --cpu 2
  --memory 4Gi
  --disk "${NAME}-data:/data:10Gi"
  --scale-to-zero
  --min-replicas 0
  --max-replicas 1
  --keep-warm-seconds 900
)

if [[ -n "$REGISTERED" ]]; then
  CMD=(node "$REPO_ROOT/scripts/beam-deploy-registered.mjs" --name "$NAME" --port "$PORT" --cwd "$APP_DIR")
  [[ -n "$ENV_FILE" ]] && CMD+=(--env-file "$ENV_FILE")
  CMD+=(-- "${SIZING[@]}")
else
  CMD=(beam deploy --no-input --name "$NAME" --port "$PORT" "${SIZING[@]}" "${ENV_ARGS[@]}")
fi

if [[ -n "$REGISTERED" ]]; then
  echo "[deploy] ${CMD[*]}"
else
  # Print the command without the secret values.
  echo "[deploy] (cd $APP_DIR && beam deploy --dockerfile Dockerfile.beam --name $NAME --port $PORT \\"
  echo "[deploy]    --cpu 2 --memory 4Gi --disk ${NAME}-data:/data:10Gi \\"
  echo "[deploy]    --scale-to-zero --min-replicas 0 --max-replicas 1 --keep-warm-seconds 900 \\"
  echo "[deploy]    $(( ${#ENV_ARGS[@]} / 2 )) environment variable(s) from ${ENV_FILE:-none})"
fi

if [[ -n "$DRY_RUN" ]]; then
  echo "[deploy] --dry-run: nothing was deployed."
  exit 0
fi

if [[ -n "$REGISTERED" ]]; then
  "${CMD[@]}"
else
  (
    cd "$REPO_ROOT/$APP_DIR"
    "${CMD[@]}"
  )
fi

echo ""
echo "[deploy] Done. Copy the new https://<id>-${PORT}.app.beam.cloud address from the output above into:"
echo "[deploy]   - Netlify: SMARTSALES_URL (used by netlify/functions/smartsales-session.js)"
echo "[deploy]   - Optional frontend default: VITE_SMARTSALES_URL"
echo "[deploy] Then check GET /health on the new address before announcing it."
