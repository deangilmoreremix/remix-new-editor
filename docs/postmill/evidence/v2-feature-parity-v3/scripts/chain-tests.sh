#!/bin/bash
S=/tmp/claude-0/s/590833020237/scratchpad
export PARITY_ROOT=$S/p3 VITEST_WORKERS=3
cd $S/p3
bash scripts/run-tests.sh patched
bash scripts/run-tests.sh prev
echo chain-backend-done > out/chain.done
