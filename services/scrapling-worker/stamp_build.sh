#!/usr/bin/env bash
# Run just before `beam deploy`: records which commit is being deployed, so GET /health can say so afterwards.
# Usage (from the repo root):  bash services/scrapling-worker/stamp_build.sh
set -euo pipefail
cd "$(dirname "$0")"
sha="$(git rev-parse HEAD)"
at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
printf '{"sha": "%s", "at": "%s"}\n' "$sha" "$at" > build_info.json
echo "stamped $sha at $at"
