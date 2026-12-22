#!/usr/bin/env bash
# Apply SmartVideo's carried patches to a COPY of the verbatim upstream snapshot (never to vendor/postmill itself).
# Usage: services/postmill/apply-patches.sh <dir containing a copy of vendor/postmill>
#
# PARTIAL STATE (upstream v2.0.0 move, slice B1): only the top-level patches in services/postmill/patches/*.patch are applied.
# 0006 and 0007 are not yet rebased onto v2.0.0 and live in patches/pending-v2/ (never applied). The brand layer needs 0007,
# so it is skipped only when SMARTVIDEO_SKIP_BRAND=1 is set explicitly. Without that variable the brand step runs and fails on the
# partial set. See patches/README.md and docs/postmill/V2_MOVE_STATUS.md.
#
# Patches apply in glob (byte) order with no fuzz: 0001, 0002-postmill-..., 0002-smartvideo-... (x2), 0003, 0004, 0005, 0008, 0009, 0010.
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
  echo "SMARTVIDEO_SKIP_BRAND=1: brand layer skipped (needs patch 0007, pending rebase onto v2.0.0)" >&2
else
  # The SmartSocial brand layer (icons, titles, interface strings) runs after the code patches; see brand/apply-brand.mjs.
  node "$here/brand/apply-brand.mjs" "$target"
fi
