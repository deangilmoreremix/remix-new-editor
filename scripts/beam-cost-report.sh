#!/usr/bin/env bash
set -euo pipefail

###############################################################################
# beam-cost-report.sh — Beam account cost estimate
#
# Produces an estimated monthly cost for the Beam account.
#
#   - replica-hours are measured from running containers (beam container list)
#     where data exists; otherwise assumptions are stated explicitly.
#   - cost is separated into: compute, GPU, persistent storage, network,
#     fixed charges, credits, external AI provider fees.
#
# Read-only: never starts / stops / scales / deletes a deployment; never pings
# public endpoints (does not wake anything).
#
# IMPORTANT: actual invoice data is NOT available via the Beam CLI. Every dollar
# figure below is an ESTIMATE built on clearly-stated assumptions, not a bill.
# Treat it as a range for planning only.
###############################################################################

usage() {
  cat <<EOF
Usage: $(basename "$0") [--help]

Estimate the monthly Beam account cost from live replica-hours plus stated
assumptions. Prints estimated ranges (low/high), never actual invoice data.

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
import json, subprocess, re

def beam(*args):
    r = subprocess.run(["beam", *args, "--format", "json"],
                       capture_output=True, text=True)
    if r.returncode != 0:
        return None
    try:
        return json.loads(r.stdout)
    except Exception:
        return None

containers = beam("container", "list") or []
disks_raw = beam("disk", "list") or []
disks = disks_raw.get("disks", []) if isinstance(disks_raw, dict) else disks_raw

# ---------- measured replica-hours from live containers ----------
def parse_uptime_hours(uptime):
    """Parse '18 hours' / '1 minutes' style strings into hours (float)."""
    if not uptime:
        return 0.0
    m = re.search(r"([0-9.]+)\s*(minute|minutes|min|hour|hours|hr|h|day|days|d)", str(uptime), re.I)
    if not m:
        return 0.0
    val = float(m.group(1))
    unit = m.group(2).lower()
    if unit in ("minute", "minutes", "min"):
        return val / 60.0
    if unit in ("day", "days", "d"):
        return val * 24.0
    return val  # hour/hours/hr/h

total_replica_hours = sum(parse_uptime_hours(x.get("uptime", "")) for x in containers)
running_containers = [x for x in containers if str(x.get("status", "")).upper() == "RUNNING"]

# ---------- assumption rates (clearly stated placeholders) ----------
# These rates are NOT from Beam. They are planning assumptions to produce ranges.
ASSUMED = {
    "compute_usd_per_replica_hour": (0.30, 0.90),   # per running replica-hour
    "gpu_usd_per_replica_hour":      (0.80, 2.40),  # per GPU replica-hour (on top of compute)
    "storage_usd_per_gb_month":      (0.08, 0.15),  # per GB-month
    "network_usd_per_gb":            (0.00, 0.12),  # per GB egress (unknown usage)
    "fixed_usd_per_month":           (0.00, 50.00), # platform fixed charges
    "credits_usd_per_month":         (0.00, 0.00),  # applied credits (unknown)
    "external_ai_usd_per_month":     (0.00, 200.00),# external provider fees (OpenAI key present)
}

def lohi(key):
    return ASSUMED[key]

# Compute estimate from measured replica-hours
compute_low  = total_replica_hours * lohi("compute_usd_per_replica_hour")[0]
compute_high = total_replica_hours * lohi("compute_usd_per_replica_hour")[1]

# GPU estimate: no GPU allocation data via CLI -> range covers 0 to all replica-hours on GPU
gpu_low  = 0.0
gpu_high = total_replica_hours * lohi("gpu_usd_per_replica_hour")[1]

# Storage estimate from live disks
total_gb = 0
for x in disks:
    m = re.search(r"([0-9.]+)\s*Gi?", str(x.get("size", "")), re.I)
    if m:
        total_gb += float(m.group(1))
storage_low  = total_gb * lohi("storage_usd_per_gb_month")[0]
storage_high = total_gb * lohi("storage_usd_per_gb_month")[1]

network_low  = lohi("network_usd_per_gb")[0]   # usage unknown -> 0
network_high = lohi("network_usd_per_gb")[1] * max(total_gb, 1)  # rough proxy only
fixed_low, fixed_high = lohi("fixed_usd_per_month")
credits_low, credits_high = lohi("credits_usd_per_month")
ai_low, ai_high = lohi("external_ai_usd_per_month")

def money(v): return f"${v:,.2f}"

print("=================================================================")
print(" BEAM ACCOUNT — ESTIMATED MONTHLY COST REPORT (PLANNING ONLY)")
print("=================================================================")
print()
print("SOURCE OF TRUTH: live replica-hours from 'beam container list'; all rate")
figures = [
    ("Running containers (live)", str(len(running_containers))),
    ("Measured replica-hours (current uptime)", f"{total_replica_hours:.2f} h"),
    ("Total persistent disk (live)", f"{total_gb:.0f} GiB"),
]
for k, v in figures:
    print(f"  {k:<45} {v}")
print()
print("ACTUAL INVOICE DATA: unavailable via the Beam CLI. Every figure below is an")
print("ESTIMATE built on stated assumptions. These are projected ranges, not a bill.")
print()
print("ASSUMPTIONS (not from Beam):")
for key, label in [
    ("compute_usd_per_replica_hour", "compute rate per replica-hour"),
    ("gpu_usd_per_replica_hour", "GPU rate per replica-hour (additional)"),
    ("storage_usd_per_gb_month", "persistent storage rate per GB-month"),
    ("network_usd_per_gb", "network egress rate per GB"),
    ("fixed_usd_per_month", "fixed monthly charges"),
    ("credits_usd_per_month", "applied credits"),
    ("external_ai_usd_per_month", "external AI provider fees"),
]:
    low, high = lohi(key)
    print(f"  {label:<40} {money(low)} – {money(high)} / month (assumed)")
print()
print("-----------------------------------------------------------------")
print(" ESTIMATED MONTHLY COST BY CATEGORY")
print("-----------------------------------------------------------------")
cats = [
    ("Compute", compute_low, compute_high),
    ("GPU", gpu_low, gpu_high),
    ("Persistent storage", storage_low, storage_high),
    ("Network", network_low, network_high),
    ("Fixed charges", fixed_low, fixed_high),
    ("Credits (applied)", -abs(credits_high), -abs(credits_low)),
    ("External AI provider fees", ai_low, ai_high),
]
total_low = sum(c[1] for c in cats)
total_high = sum(c[2] for c in cats)
for name, lo, hi in cats:
    print(f"  {name:<28} {money(lo):>12} – {money(hi):>12}")
print("-----------------------------------------------------------------")
print(f"  {'TOTAL ESTIMATED MONTHLY COST':<28} {money(total_low):>12} – {money(total_high):>12}")
print("-----------------------------------------------------------------")
print()
print("NOTES:")
print("  - Compute/GPU are estimated from measured replica-hours; actual vCPU/GPU")
print("    allocation per replica is not returned by the CLI and must be obtained")
print("    from the Beam console, so the compute/GPU figures are ranges.")
print("  - Network usage is unknown via CLI; the network line is a placeholder range.")
print("  - Credits and external AI provider fees cannot be measured via CLI.")
print("  - Savings/optimization figures are PROJECTED, not measured or guaranteed.")
PY
