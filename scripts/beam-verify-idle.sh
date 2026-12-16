#!/usr/bin/env bash
set -euo pipefail

###############################################################################
# beam-verify-idle.sh — verify a deployment has zero running replicas
#
# Takes a deployment id argument. Checks `beam container list` filtered by
# deployment id and reports whether the deployment is idle (0 running replicas).
#
# Read-only: never starts / stops / scales / deletes a deployment; does NOT
# ping public endpoints (does not wake anything).
###############################################################################

usage() {
  cat <<EOF
Usage: $(basename "$0") <deployment-id> [--help]

Verify a Beam deployment is idle (zero running replicas) by inspecting
`beam container list` filtered by deployment id.

Arguments:
  deployment-id  The Beam deployment id to check.

Options:
  --help, -h     Show this help and exit.

Examples:
  $(basename "$0") 5bd2e248-6d7c-417b-ac7b-0b92aa0a5572
  $(basename "$0") --help
EOF
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then usage; exit 0; fi

if [[ $# -ne 1 ]]; then
  echo "ERROR: expected exactly one argument (deployment-id)" >&2
  usage
  exit 1
fi

command -v beam >/dev/null 2>&1 || { echo "ERROR: 'beam' CLI not found on PATH" >&2; exit 1; }
beam whoami >/dev/null 2>&1 || { echo "ERROR: not authenticated with Beam (run 'beam login')" >&2; exit 1; }

DEPLOYMENT_ID="$1"

COUNT=$(beam container list --format json | python3 -c "
import json, sys
d = json.load(sys.stdin)
target = sys.argv[1]
print(sum(1 for x in d if str(x.get('deployment_id', '')) == target and str(x.get('status', '')).upper() == 'RUNNING'))
" "$DEPLOYMENT_ID")

if [[ "$COUNT" -eq 0 ]]; then
  echo "IDLE: deployment '$DEPLOYMENT_ID' has 0 running replicas."
  exit 0
else
  echo "NOT IDLE: deployment '$DEPLOYMENT_ID' has $COUNT running replica(s)."
  exit 1
fi
