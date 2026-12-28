#!/bin/sh
# Runs the committed real-app Smart Speech specs one at a time and records pass/fail honestly.
#   APP=http://127.0.0.1:<port> sh scripts/speech-live/regression-run.sh <outdir> <spec-name>...
# A spec that takes the browser lock itself is run directly; the others are expected to be started under scripts/speech-live/run-locked.mjs.
OUT="$1"; shift
mkdir -p "$OUT"
for s in "$@"; do
  start=$(date +%s)
  log="$OUT/$s.log"
  SS_OUT="$OUT/$s" npx playwright test --config=playwright.smart-speech.config.js "tests/e2e/smart-speech-$s.spec.js" --reporter=list > "$log" 2>&1
  code=$?
  end=$(date +%s)
  printf '%s\t%s\t%ss\n' "$s" "$([ $code -eq 0 ] && echo PASS || echo FAIL)" "$((end - start))" | tee -a "$OUT/summary.tsv"
  grep -aE "passed|failed|flaky|skipped" "$log" | tail -2 >> "$OUT/summary.tsv"
done
