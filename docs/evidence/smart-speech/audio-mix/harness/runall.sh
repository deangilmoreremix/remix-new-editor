#!/bin/bash
cd /tmp/claude-0/s/371114032132/scratchpad/ms
for j in before after afterNoDuck narrBefore narrAfter musicOnly musicDuckOnly hot; do
  for try in 1 2 3; do
    OUT=/tmp/claude-0/s/371114032132/scratchpad/ms/out JOBS="[\"$j\"]" node run.cjs > run_$j.log 2>&1
    [ -f out/$j.mp4 ] && break
  done
  echo "$j $(ls out/$j.mp4 2>&1)" >> runall.log
done
echo ALLDONE >> runall.log
