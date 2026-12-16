#!/usr/bin/env bash
# audit-beam.sh — Read-only audit of Beam Cloud services and configuration.
#
# Usage: ./audit-beam.sh [--json]
#
# Produces a per-service report. Never modifies Beam resources or secrets.
# Secret values are never printed; only secret names are listed.

set -euo pipefail

JSON_MODE=0
if [[ "${1:-}" == "--json" ]]; then JSON_MODE=1; fi

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

log()  { if [[ $JSON_MODE -eq 0 ]]; then echo "[audit] $*"; fi }
section() { if [[ $JSON_MODE -eq 0 ]]; then echo ""; echo "=== $* ==="; else echo ""; fi }

# --- Beam CLI authentication -------------------------------------------------

if ! command -v beam >/dev/null 2>&1; then
  echo "ERROR: beam CLI not found on PATH" >&2
  exit 1
fi
log "Beam CLI: $(beam --version 2>/dev/null | head -1)"

if ! beam whoami >/dev/null 2>&1; then
  echo "ERROR: beam CLI not authenticated (run: beam login)" >&2
  exit 1
fi
log "Authenticated workspace: $(beam whoami 2>/dev/null | grep workspace_id | awk '{print $2}')"

# --- Deployment inventory ----------------------------------------------------

section "Deployment inventory"

beam deployment list --format json 2>/dev/null | python3 -c "
import json, sys
d = json.load(sys.stdin)
print(f'{\"name\":<40} {\"ver\":>3} {\"state\":<10} {\"stub_id\"}')
print('-' * 90)
for x in sorted(d, key=lambda x: (x.get('name',''), x.get('version',0))):
    active = 'ACTIVE' if x.get('active') else 'stopped'
    print(f\"{x.get('name','?'):<40} {x.get('version','?'):>3} {active:<10} {x.get('stub_id','?')}\")
print()
print(f'Total deployments: {len(d)}')
active_count = sum(1 for x in d if x.get('active'))
print(f'Active deployments: {active_count}')
print(f'Stopped deployments: {len(d) - active_count}')
"

# --- Secret inventory (names only, no values) --------------------------------

section "Secret inventory (names only)"

beam secret list 2>/dev/null | python3 -c "
import json, sys
# beam secret list outputs a table; just show header and count
lines = sys.stdin.read().strip().split('\n')
print(f'Total secrets: {len(lines) - 1}' if len(lines) > 1 else 'Total secrets: 0')
print()
for line in lines[1:]:
    parts = line.split()
    if parts:
        print(f'  {parts[0]}')
"

# --- Disk inventory ----------------------------------------------------------

section "Durable disk inventory"

beam disk list 2>/dev/null | python3 -c "
import sys
lines = sys.stdin.read().strip().split('\n')
for line in lines:
    print(line)
"

# --- Duplicate active deployments check --------------------------------------

section "Duplicate active deployments"

DUPLICATES=$(beam deployment list --format json 2>/dev/null | python3 -c "
import json, sys
from collections import Counter
d = json.load(sys.stdin)
counts = Counter(x['name'] for x in d if x.get('active'))
for name, count in sorted(counts.items()):
    if count > 1:
        print(f'{name}: {count} active versions')
" 2>/dev/null || true)

if [[ -n "$DUPLICATES" ]]; then
  echo "WARNING: duplicate active deployments found:"
  echo "$DUPLICATES"
else
  echo "No duplicate active deployments"
fi

# --- Container status --------------------------------------------------------

section "Container status"

beam container list 2>/dev/null || echo "(beam container list not available or no containers)"

# --- Source file verification ------------------------------------------------

section "Source file verification (this repository)"

SERVICES=(
  "smartvid-vidbee-gate|backend/beam-gate/app.py"
  "smartvid-downloader|backend/beam-gate/downloader_app.py"
  "director-backend|apps/director/beam/app.py"
  "smartwarmupai-backend|apps/smartwarmupai-brand/beam/app.py"
  "agentsdr|apps/agentsdr/beam/app.py"
  "smartvideo-personalization-discovery|services/scrapling-worker/beam_app.py"
)

for svc in "${SERVICES[@]}"; do
  IFS='|' read -r name app_path <<< "$svc"
  if [[ -f "$REPO_ROOT/$app_path" ]]; then
    echo "OK: $name -> $app_path"
  else
    echo "MISSING: $name -> $app_path"
  fi
done
