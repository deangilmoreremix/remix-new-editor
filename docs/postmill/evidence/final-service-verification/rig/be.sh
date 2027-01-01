#!/bin/bash
RIG=/tmp/claude-0/s/590833020237/scratchpad/pf10b/rig; source $RIG/env.sh
cd $RIG/../patched/apps/backend
NODE_OPTIONS="--import $RIG/dnsmap.mjs" exec node --experimental-require-module ./dist/apps/backend/src/main.js
