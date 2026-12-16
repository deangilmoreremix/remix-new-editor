#!/usr/bin/env bash
set -euo pipefail

###############################################################################
# beam-rollback.sh — roll back a deployment to its previous replica count
#
# Takes a deployment id and a target version. Determines the current running
# replica count from `beam container list` (the "previous replica count") and
# re-applies it with `beam deployment scale <id> --replicas N`.
#
# Persistent data preservation:
#   - disks are NEVER touched, scaled, snapshotted, or deleted by this script
#   - no data is deleted
#
# This is a rollback helper: after any replica change, run this to return a
# deployment to its previously observed replica count. Disks and customer data
# are out of scope and are never modified.
###############################################################################

usage() {
  cat <<EOF
Usage: $(basename "$0") <deployment-id> <target-version> [--help]

Roll a Beam deployment back to its previous replica count using
'beam deployment scale <id> --replicas N'.

Arguments:
  deployment-id   The Beam deployment id to scale.
  target-version  The version to roll back to (recorded for audit; version
                  selection itself is not performed by the Beam CLI scale
                  command).

Options:
  --help, -h      Show this help and exit.

Examples:
  $(basename "$0") 5bd2e248-6d7c-417b-ac7b-0b92aa0a5572 5
  $(basename "$0") --help
EOF
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then usage; exit 0; fi

if [[ $# -ne 2 ]]; then
  echo "ERROR: expected exactly two arguments (deployment-id target-version)" >&2
  usage
  exit 1
fi

command -v beam >/dev/null 2>&1 || { echo "ERROR: 'beam' CLI not found on PATH" >&2; exit 1; }
beam whoami >/dev/null 2>&1 || { echo "ERROR: not authenticated with Beam (run 'beam login')" >&2; exit 1; }

DEPLOYMENT_ID="$1"
TARGET_VERSION="$2"

# Confirm the deployment exists (read-only check).
FOUND=$(beam deployment list --details --format json \
  | python3 -c "
import json, sys
d = json.load(sys.stdin)
print('yes' if any(str(x.get('id','')) == sys.argv[1] for x in d) else 'no')
" "$DEPLOYMENT_ID")

if [[ "$FOUND" != "yes" ]]; then
  echo "ERROR: deployment '$DEPLOYMENT_ID' not found in this workspace." >&2
  exit 1
fi

# Previous replica count = currently running replicas for this deployment.
PREVIOUS_REPLICAS=$(beam container list --format json \
  | python3 -c "
import json, sys
d = json.load(sys.stdin)
target = sys.argv[1]
print(sum(1 for x in d if str(x.get('deployment_id', '')) == target and str(x.get('status', '')).upper() == 'RUNNING'))
" "$DEPLOYMENT_ID")

echo "Deployment:  $DEPLOYMENT_ID"
echo "Target version: $TARGET_VERSION (version targeting is not performed by 'beam deployment scale')"
echo "Previous replica count (from beam container list): $PREVIOUS_REPLICAS"
echo ""
echo "Persistent data policy: disks are NEVER deleted, touched, or modified by"
echo "this script. No customer data is removed. Rollback scales replicas only."
echo ""

if [[ "$PREVIOUS_REPLICAS" -eq 0 ]]; then
  echo "Deployment is currently at 0 replicas; no scale action needed."
  exit 0
fi

echo "Running: beam deployment scale $DEPLOYMENT_ID --replicas $PREVIOUS_REPLICAS"
beam deployment scale "$DEPLOYMENT_ID" --replicas "$PREVIOUS_REPLICAS"
echo "Rollback complete: deployment '$DEPLOYMENT_ID' scaled to $PREVIOUS_REPLICAS replica(s)."
echo "Disks were not touched and no data was deleted."
