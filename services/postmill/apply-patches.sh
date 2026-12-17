#!/usr/bin/env bash
# Apply SmartVideo's carried patches to a COPY of the verbatim upstream snapshot (never to vendor/postmill itself).
# Usage: services/postmill/apply-patches.sh <dir containing a copy of vendor/postmill>
set -euo pipefail
target="${1:?usage: apply-patches.sh <copy of vendor/postmill>}"
here="$(cd "$(dirname "$0")" && pwd)"
case "$(cd "$target" && pwd)" in */vendor/postmill) echo "refusing to patch vendor/postmill in place; patch a copy" >&2; exit 2;; esac
for p in "$here"/patches/*.patch; do
  echo "applying $(basename "$p")"
  git -C "$target" apply --check "$p" 2>/dev/null || (cd "$target" && patch -p1 --dry-run < "$p" >/dev/null)
  (cd "$target" && patch -p1 < "$p")
done
# The SmartSocial brand layer (icons, titles, interface strings) runs after the code patches; see brand/apply-brand.mjs.
node "$here/brand/apply-brand.mjs" "$target"
