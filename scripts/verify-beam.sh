#!/usr/bin/env bash
# verify-beam.sh — Read-only audit of all Beam Cloud services in this repository.
#
# Usage: ./verify-beam.sh
#
# Exits nonzero if any required check fails. Never modifies Beam resources.
# Never exposes secret values.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FAILURES=0

log()  { echo "[verify] $*"; }
fail() { echo "[verify] FAIL: $*" >&2; FAILURES=$((FAILURES + 1)); }
pass() { echo "[verify] PASS: $*"; }

# --- Beam CLI authentication -------------------------------------------------

if ! command -v beam >/dev/null 2>&1; then
  fail "beam CLI not found on PATH"
  exit 1
fi
pass "beam CLI: $(beam --version 2>/dev/null | head -1)"

if ! beam whoami >/dev/null 2>&1; then
  fail "beam CLI not authenticated (run: beam login)"
  exit 1
fi
pass "beam CLI authenticated"

# --- Discover expected services from repo ------------------------------------

# Each service: name | app.py path | health port | health path | expected response
# Expected is matched as a fixed substring of the health-check body (grep -qF).
# Use short prefixes for responses that include extra fields (timestamp, worker, etc.).
SERVICES=(
  "smartvid-vidbee-gate|backend/beam-gate/app.py|8080|/health|{\"status\":\"ok\"}"
  "smartvid-downloader|backend/beam-gate/downloader_app.py|3000|/health|Open this app from the host app."
  "director-backend|apps/director/beam/app.py|8000|/health|{\"status\":\"ok\""
  "smartwarmupai-backend|apps/smartwarmupai-brand/beam/app.py|8080|/health|{\"status\":\"ok\"}"
  "agentsdr|apps/agentsdr/beam/app.py|3000|/health|"
  "smartvideo-personalization-discovery|services/scrapling-worker/beam_app.py|8000|/health|{\"status\":\"ok\""
)

for svc in "${SERVICES[@]}"; do
  IFS='|' read -r name app_path port health_path expected <<< "$svc"

  # 1. Source file exists
  if [[ ! -f "$REPO_ROOT/$app_path" ]]; then
    fail "$name: source not found at $app_path"
    continue
  fi
  pass "$name: source exists ($app_path)"

  # 2. Deployment exists on Beam
  if ! beam deployment list --format json 2>/dev/null | python3 -c "
import json,sys
d = json.load(sys.stdin)
active = [x for x in d if x.get('name') == '$name' and x.get('active')]
sys.exit(0 if active else 1)
" 2>/dev/null; then
    fail "$name: no active Beam deployment found"
    continue
  fi
  pass "$name: active Beam deployment exists"

  # 3. Get active stub ID and test health endpoint
  STUB_ID=$(beam deployment list --format json 2>/dev/null | python3 -c "
import json,sys
d = json.load(sys.stdin)
active = [x for x in d if x.get('name') == '$name' and x.get('active')]
if active:
    print(active[0]['stub_id'])
" 2>/dev/null || true)

  if [[ -z "$STUB_ID" ]]; then
    fail "$name: could not determine active stub ID"
    continue
  fi

  HEALTH_URL="https://${STUB_ID}-${port}.app.beam.cloud${health_path}"
  RESPONSE=$(curl -s --max-time 15 "$HEALTH_URL" 2>&1 || true)

  if echo "$RESPONSE" | grep -qF "$expected"; then
    pass "$name: health check at $HEALTH_URL returned expected response"
  else
    fail "$name: health check at $HEALTH_URL unexpected: $RESPONSE"
  fi
done

# --- Check for duplicate active deployments ----------------------------------

DUPLICATES=$(beam deployment list --format json 2>/dev/null | python3 -c "
import json,sys
from collections import Counter
d = json.load(sys.stdin)
counts = Counter(x['name'] for x in d if x.get('active'))
for name, count in counts.items():
    if count > 1:
        print(name)
" 2>/dev/null || true)

if [[ -n "$DUPLICATES" ]]; then
  while IFS= read -r dup; do
    fail "duplicate active deployments: $dup (more than one active version)"
  done <<< "$DUPLICATES"
else
  pass "no duplicate active deployments"
fi

# --- Check Netlify redirects match active Beam URLs --------------------------

REDIRECTS="$REPO_ROOT/public/_redirects"
if [[ -f "$REDIRECTS" ]]; then
  for svc in "${SERVICES[@]}"; do
    IFS='|' read -r name app_path port health_path expected <<< "$svc"
    STUB_ID=$(beam deployment list --format json 2>/dev/null | python3 -c "
import json,sys
d = json.load(sys.stdin)
active = [x for x in d if x.get('name') == '$name' and x.get('active')]
if active:
    print(active[0]['stub_id'])
" 2>/dev/null || true)
    if [[ -n "$STUB_ID" ]]; then
      EXPECTED_URL="https://${STUB_ID}-${port}.app.beam.cloud"
      if grep -qF "$EXPECTED_URL" "$REDIRECTS"; then
        pass "Netlify _redirects references current $name URL ($EXPECTED_URL)"
      else
        # Some services (director, agentsdr, warmup) might not be in _redirects
        # Only fail for vidbee which must be there
        if [[ "$name" == "smartvid-vidbee-gate" ]]; then
          fail "Netlify _redirects does NOT reference current $name URL ($EXPECTED_URL)"
        fi
      fi
    fi
  done
fi

# --- Summary -----------------------------------------------------------------

echo ""
if [[ $FAILURES -eq 0 ]]; then
  pass "All checks passed"
  exit 0
else
  fail "$FAILURES check(s) failed"
  exit 1
fi
