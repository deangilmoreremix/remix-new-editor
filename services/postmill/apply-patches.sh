#!/usr/bin/env bash
# Apply SmartVideo's carried patches to a COPY of the verbatim upstream snapshot (never to vendor/postmill itself).
# Usage: services/postmill/apply-patches.sh <dir containing a copy of vendor/postmill>
#
# PARTIAL STATE (upstream v2.0.0 move): only the top-level patches in services/postmill/patches/*.patch are applied. Whatever is still in
# patches/pending-v2/ (0006 seamless login, until slice B3a returns it) is never applied and is announced below. The SmartSocial brand
# layer (patch 0007 + brand/apply-brand.mjs) and the planning labels (0011) are back on v2.0.0 and run by default; SMARTVIDEO_SKIP_BRAND=1
# still skips the brand script (only) for an investigation. See patches/README.md and docs/postmill/V2_MOVE_STATUS.md.
#
# Patches apply in glob (byte) order with no fuzz: 0001, 0002-postmill-..., 0002-smartvideo-... (x2), 0003, 0004, 0005, 0007, 0008, 0009, 0010, 0011, then the brand script.
# SMARTVIDEO_PATCH_FUZZ=<n> raises the allowed fuzz for a one-off investigation; the default of 0 fails on any context drift.
set -euo pipefail
target="${1:?usage: apply-patches.sh <copy of vendor/postmill>}"
here="$(cd "$(dirname "$0")" && pwd)"
case "$(cd "$target" && pwd)" in */vendor/postmill) echo "refusing to patch vendor/postmill in place; patch a copy" >&2; exit 2;; esac
fuzz="${SMARTVIDEO_PATCH_FUZZ:-0}"
if [ -d "$here/patches/pending-v2" ] && ls "$here"/patches/pending-v2/*.patch >/dev/null 2>&1; then
  echo "NOTE: PARTIAL patch set. Not applied (pending rebase onto v2.0.0): $(cd "$here/patches/pending-v2" && ls *.patch | tr '\n' ' ')" >&2
fi
shopt -s nullglob
for p in "$here"/patches/*.patch; do
  echo "applying $(basename "$p")"
  (cd "$target" && patch -p1 --dry-run --no-backup-if-mismatch -F "$fuzz" < "$p" >/dev/null)
  (cd "$target" && patch -p1 --no-backup-if-mismatch -F "$fuzz" < "$p")
done
if [ "${SMARTVIDEO_SKIP_BRAND:-}" = "1" ]; then
  echo "SMARTVIDEO_SKIP_BRAND=1: brand script skipped on request (patch 0007 and 0011 were applied)" >&2
else
  # The SmartSocial brand layer (icons, titles, interface strings) runs after the code patches; see brand/apply-brand.mjs.
  node "$here/brand/apply-brand.mjs" "$target"
fi
