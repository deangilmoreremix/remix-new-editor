#!/usr/bin/env bash
# Apply SmartVideo's carried patches to a COPY of the verbatim upstream snapshot (never to vendor/postmill itself).
# Usage: services/postmill/apply-patches.sh <dir containing a copy of vendor/postmill>
#
# Complete v2.0.0 set: every top-level patch in services/postmill/patches/*.patch is applied, then the SmartSocial brand script
# (brand/apply-brand.mjs). Anything left in patches/pending-v2/ is never applied and is announced below (the folder is empty today).
# SMARTVIDEO_SKIP_BRAND=1 skips the brand script only, for an investigation. See patches/README.md and docs/postmill/V2_MOVE_STATUS.md.
#
# Patches apply in glob (byte) order with no fuzz: 0001, 0002-postmill-..., 0002-smartvideo-... (x2), 0003, 0004, 0005, 0006, 0007, 0008, 0009, 0010, 0011, 0012, 0013, 0014, 0015, 0016, 0017, 0018, 0019, 0020, 0021, 0022 (shared classification table + gate), 0023 (Mastodon family hardening, enabled by the table), 0024 (the remaining ten providers, hardened and enabled by the table), 0025 (the removed workflows restored, event-driven where minutely), 0026 (backend brand and openapi.yml), 0030, 0031, 0040, 0050, 0060 (the eight MuAPI platforms as planning-only muapi-* channels), 0070 (native action foundation: capability table, target id validators, action approvals; no provider call is wired), 0071 (approved reply and like on one comment), 0072 (threads and first comment), 0073 (approved remote delete), 0080 (customer-clicked import of already published posts; the upstream automatic import stays closed), 0090 (autopost sources generate drafts only when the customer clicks; the hourly autopost loop stays closed), 0091 (automated paths store drafts only), 0100 (the AI assistant on the customer's own OpenAI key only, fail-closed runtime, run limits), 0101 (brand profile for the specialists, SmartVideo tool guide, embeddings only on the customer's OpenAI account), 0110 (team invitations under SSO: copyable one-time link with a server-side ledger, acceptance through the invitee's own host session, no e-mail needed or matched, synthetic addresses never mailed), 0111 (planning-only calendar share links for workspace admins, every logged-out share family behind SMARTVIDEO_CALENDAR_SHARE=1, Settings under SSO: host-managed billing, password, e-mail and account deletion), 0120 (in-app notices of action results and account events, written inline in the existing feed on the in-app channel only), 0121 (webhooks fired inline when an approved action completes, signed, SSRF-hardened, redirects refused, capped, best effort; Settings lists only events that can fire; Telegram and LINE chat not offered under SSO), 0130 (upstream security fixes without a version upgrade: pnpm overrides and lockfile for five advisories, no member names sent to ui-avatars.com), 0131 (upstream composer and data-integrity fixes without a version upgrade: calendar day view slots and DST, dialog focus trap, earlier-posts picker, group edit settings leak, post-not-found Close), then the brand script.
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
