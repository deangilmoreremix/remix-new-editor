#!/usr/bin/env bash
set -euo pipefail

###############################################################################
# beam-status-all.sh — Beam deployment status report
#
# Reports, for every deployment: deployment ID, name, active version, running
# replicas (from beam container list filtered by deployment id), CPU allocation,
# memory allocation, GPU allocation, idle timeout, scale-to-zero status, last
# activity, and estimated running cost.
#
# Read-only: never starts / stops / scales / deletes a deployment; never pings
# public endpoints (does not wake anything).
#
# Fields not available via the Beam CLI print exactly:
#   N/A — obtain from Beam console
# (CPU/RAM/GPU/idle-timeout/scale-to-zero/last-activity/cost are not returned by
# `beam deployment list`. They must be sourced from the Beam web console or
# deployment config.)
###############################################################################

usage() {
  cat <<EOF
Usage: $(basename "$0") [--help]

Status report for all Beam deployments in the authenticated workspace.

Options:
  --help, -h  Show this help and exit.

Examples:
  $(basename "$0")
  $(basename "$0") --help
EOF
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then usage; exit 0; fi

command -v beam >/dev/null 2>&1 || { echo "ERROR: 'beam' CLI not found on PATH" >&2; exit 1; }
beam whoami >/dev/null 2>&1 || { echo "ERROR: not authenticated with Beam (run 'beam login')" >&2; exit 1; }

NA="N/A — obtain from Beam console"

python3 - <<'PY'
import json, subprocess
from collections import Counter

def beam(*args):
    r = subprocess.run(["beam", *args, "--format", "json"],
                       capture_output=True, text=True)
    if r.returncode != 0:
        return None
    try:
        return json.loads(r.stdout)
    except Exception:
        return None

NA = "N/A — obtain from Beam console"

deployments = beam("deployment", "list", "--details") or []
containers = beam("container", "list") or []

replicas = Counter()
for x in containers:
    if str(x.get("status", "")).upper() == "RUNNING":
        replicas[str(x.get("deployment_id", ""))] += 1

print(f"{'DEPLOYMENT ID':<40} {'NAME':<28} {'VER':<4} {'ACT':<4} {'REPLICAS':<9} {'CPU':<10} {'MEM':<10} {'GPU':<8} {'IDLE TIMEOUT':<14} {'SCALE-TO-ZERO':<14} {'LAST ACTIVITY':<16} {'EST. RUNNING COST':<18}")
print("-" * 190)
for x in deployments:
    did = str(x.get("id", ""))
    name = str(x.get("name", ""))[:26]
    ver = str(x.get("version", ""))
    active = "yes" if x.get("active") else "no"
    nrep = replicas.get(did, 0)
    print(f"{did:<40} {name:<28} {ver:<4} {active:<4} {nrep:<9} {NA:<10} {NA:<10} {NA:<8} {NA:<14} {NA:<14} {NA:<16} {NA:<18}")
print()
print(f"Total deployments: {len(deployments)}")
print()
print("Legend: REPLICAS = running replica count from 'beam container list'.")
print(f"All other per-deployment fields print '{NA}' because the Beam CLI does not")
print("return CPU/RAM/GPU/idle-timeout/scale-to-zero/last-activity/cost. Obtain")
print("those from the Beam web console or the deployment config.")
PY
