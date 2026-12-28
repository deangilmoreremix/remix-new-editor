#!/usr/bin/env bash
# export-smartsales-source.sh — build the AGPL "corresponding source" bundle for SmartSales AI.
#
#   ./scripts/export-smartsales-source.sh [git-ref] [output-dir]
#   ./scripts/export-smartsales-source.sh feature/smartsales-ai /tmp/smartsales-ai-source
#
# What it produces: apps/decroche exactly as the container runs it — the vendored upstream tree with the host overlay
# ACTUALLY APPLIED (not just the raw overlay) — plus MODIFICATIONS.md, the licence, UPSTREAM.md and Dockerfile.beam. That is
# the source a customer interacting with the service over the network is entitled to under AGPL-3.0 §13.
#
# It does not publish anything and it never includes the private SmartVideo repository, databases, transcripts or generated
# audio: only the app's code tree. Publishing the result (a public repository or a stable download) is a separate,
# authorised action; see docs/SMARTSALES_AI_LICENSING.md §1.
#
# The export is verified before it is written: the overlay must apply cleanly (every anchored patch) and the licence must be
# present, or the script fails and leaves nothing usable behind.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REF="${1:-HEAD}"
OUT="${2:-/tmp/smartsales-ai-source}"
APP="apps/decroche"

cd "$REPO_ROOT"

if ! git rev-parse --verify "$REF^{commit}" >/dev/null 2>&1; then
  echo "Unknown git ref: $REF" >&2
  exit 1
fi

SHA="$(git rev-parse "$REF^{commit}")"
UPSTREAM_SHA="$(sed -n 's/.*Imported commit | `\([a-f0-9]\{40\}\)`.*/\1/p' "$APP/UPSTREAM.md" | head -1)"
if [ -z "$UPSTREAM_SHA" ]; then
  echo "Could not read the upstream commit from $APP/UPSTREAM.md" >&2
  exit 1
fi

rm -rf "$OUT" "$OUT.tgz"
mkdir -p "$OUT"
git archive "$REF" "$APP" | tar -x -C "$OUT"

cd "$OUT/$APP"

if ! grep -q "GNU AFFERO GENERAL PUBLIC LICENSE" LICENSE; then
  echo "LICENSE is not the AGPL text; refusing to produce a source bundle." >&2
  exit 1
fi

# The running tree, not the repository tree: upstream files are patched by the overlay at build time.
node host/apply.mjs --apply >/dev/null
node host/apply.mjs --check >/dev/null

{
  echo "# SmartSales AI — modifications to Décroche"
  echo
  echo "This is the corresponding source of the SmartSales AI service: Décroche (AGPL-3.0-or-later) at upstream commit"
  echo "\`$UPSTREAM_SHA\`, with the SmartVideo host layer applied (the same \`host/apply.mjs\` the container runs at build)."
  echo
  echo "| | |"
  echo "|---|---|"
  echo "| Corresponding source bundle | \`$SHA\` (repository commit exported) |"
  echo "| Upstream | https://github.com/mbetixio/decroche @ \`$UPSTREAM_SHA\` |"
  echo "| Host layer | \`host/\` — tenants, single sign-on, per-tenant BYOK, framing policy, health, migration, plan gating |"
  echo "| Licence | AGPL-3.0-or-later, see \`LICENSE\` (unchanged) |"
  echo "| Build | \`Dockerfile.beam\` (Beam) or upstream \`Dockerfile\`/\`compose.yaml\`; see \`host/README.md\` |"
  echo
  echo "## Changes in this deployment"
  echo
  echo '```'
  git -C "$REPO_ROOT" log --oneline "$SHA" -- "$APP" | head -40
  echo '```'
  echo
  echo "## How to build and run"
  echo
  echo '```bash'
  echo "docker compose up -d --build      # upstream local install, port 7077"
  echo "# or, for Beam:"
  echo "beam deploy --dockerfile Dockerfile.beam --name smartvideo-smartsales-ai --port 8080 \\"
  echo "  --disk smartvideo-smartsales-ai-data:/data:10Gi --scale-to-zero --min-replicas 0 --max-replicas 1"
  echo '```'
  echo
  echo "The host overlay has already been applied in this bundle. Re-applying it is a no-op (\`node host/apply.mjs --check\`)."
} > MODIFICATIONS.md

cd "$OUT"
tar czf "$OUT.tgz" "$APP"

echo "[source] exported $SHA (upstream $UPSTREAM_SHA)"
echo "[source] patched tree + MODIFICATIONS.md in $OUT"
echo "[source] bundle: $OUT.tgz ($(du -h "$OUT.tgz" | cut -f1))"
echo "[source] publishing this bundle is a separate, authorised action — see docs/SMARTSALES_AI_LICENSING.md"
