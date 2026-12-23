#!/bin/bash
# restart vite on 5333 (its file watcher does not see edits in this container). CFG=vite.layers.config.mjs also serves the real editor (needs the app aliases).
CFG=${CFG:-vite.layers.config.mjs}
pkill -f "vite --config vite.*config.mjs --port 5333" 2>/dev/null; pkill -f "vite.js --config vite.*config.mjs --port 5333" 2>/dev/null; sleep 1
cd "$(dirname "$0")"
(PORT=5333 PZ_VITE_CACHE=/tmp/ui3 nohup npx vite --config $CFG --port 5333 > /tmp/ui3-vite.log 2>&1 & echo $! > /tmp/ui3-vite.pid)
sleep 6; head -3 /tmp/ui3-vite.log
