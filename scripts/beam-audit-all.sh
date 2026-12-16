#!/usr/bin/env bash
set -euo pipefail

###############################################################################
# beam-audit-all.sh — read-only Beam account audit
#
# Lists: workspaces (active context from beam whoami), all deployments
# (--details --format json), running containers, disks, databases, and secrets
# (names only). Emits one table per resource type.
#
# Read-only guarantees:
#   - never starts / stops / scales / deletes a deployment
#   - never pings public endpoints (does not wake anything)
#   - only read commands: whoami, deployment list, container list, disk list,
#     db list, secret list
###############################################################################

usage() {
  cat <<EOF
Usage: $(basename "$0") [--help]

Read-only audit of the Beam account reachable by the authenticated CLI context.
Emits one table per resource type. All values come from the Beam CLI; nothing is
guessed or prompted. The script never wakes endpoints.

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

python3 - <<'PY'
import json, subprocess

def beam(*args):
    r = subprocess.run(["beam", *args, "--format", "json"],
                       capture_output=True, text=True)
    if r.returncode != 0:
        return None
    try:
        return json.loads(r.stdout)
    except Exception:
        return None

def table(headers, rows):
    widths = [len(str(h)) for h in headers]
    for row in rows:
        for i, c in enumerate(row):
            widths[i] = max(widths[i], len(str(c)))
    def line(row):
        return "  ".join(str(c).ljust(widths[i]) for i, c in enumerate(row))
    print(line(headers))
    print("  ".join("-" * w for w in widths))
    for row in rows:
        print(line(row))
    print()

print("=== Beam whoami (auth context / active workspace) ===")
r = subprocess.run(["beam", "whoami"], capture_output=True, text=True)
print(r.stdout if r.returncode == 0 else r.stderr)
print()
print("Note: the Beam CLI has no workspace list command. 'beam whoami' above shows the")
print("active workspace/context; every other command below targets that workspace.")
print()

print("=== Deployments ===")
d = beam("deployment", "list", "--details") or []
rows = []
for x in d:
    rows.append([
        str(x.get("id", "")),
        str(x.get("name", "")),
        str(x.get("version", "")),
        "yes" if x.get("active") else "no",
        str(x.get("workspace_name", "")),
        str(x.get("created_at", "")),
    ])
table(["DEPLOYMENT ID", "NAME", "VERSION", "ACTIVE", "WORKSPACE", "CREATED AT"], rows)
print(f"Total deployments: {len(d)}")

print("=== Running containers ===")
c = beam("container", "list") or []
rows = []
for x in c:
    rows.append([
        str(x.get("container_id", "")),
        str(x.get("deployment_id", "")),
        str(x.get("status", "")),
        str(x.get("uptime", "")),
    ])
table(["CONTAINER ID", "DEPLOYMENT ID", "STATUS", "UPTIME"], rows)
print(f"Total running containers: {len(c)}")

print("=== Disks ===")
dl = beam("disk", "list") or []
disks = dl.get("disks", []) if isinstance(dl, dict) else dl
rows = []
for x in disks:
    rows.append([
        str(x.get("id", "")),
        str(x.get("name", "")),
        str(x.get("size", "")),
        str(x.get("mount_path", "")),
    ])
table(["DISK ID", "NAME", "SIZE", "MOUNT PATH"], rows)
print(f"Total disks: {len(disks)}")

print("=== Databases ===")
db = beam("db", "list") or []
rows = []
for x in db:
    rows.append([
        str(x.get("name", "")),
        str(x.get("kind", "")),
        str(x.get("deployment_id", "")),
        "yes" if x.get("active") else "no",
    ])
table(["NAME", "KIND", "DEPLOYMENT ID", "ACTIVE"], rows)
print(f"Total databases: {len(db)}")

print("=== Secrets (names only) ===")
s = beam("secret", "list") or []
for x in s:
    print(str(x.get("name", "")))
print(f"Total secrets: {len(s)}")
PY
