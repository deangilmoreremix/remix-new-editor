#!/usr/bin/env bash
# Builds the browser harness for the real Personalization modal (scripts/modal-browser-check). The app's own style sheet is bundled with it.
set -euo pipefail
cd "$(dirname "$0")/.."
npx vite build --config scripts/modal-browser-check/vite.config.mjs
