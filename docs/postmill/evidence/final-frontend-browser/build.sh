#!/bin/bash
export PATH=/opt/node24/bin:$PATH NEXT_TELEMETRY_DISABLED=1
T=/tmp/claude-0/s/590833020237/scratchpad/fe-run/patched
cd $T
echo "== prisma generate $(date +%T)"; node_modules/.bin/prisma generate --schema libraries/nestjs-libraries/src/database/prisma/schema.prisma 2>&1 | tail -3
echo "== nest build $(date +%T)"
(cd apps/backend && NODE_ENV=production NODE_OPTIONS=--max-old-space-size=6144 ../../node_modules/.bin/nest build 2>&1 | tail -20; echo "nest exit ${PIPESTATUS[0]}")
echo "== next build $(date +%T)"
cd apps/frontend
export NODE_OPTIONS=--max-old-space-size=6144 NODE_ENV=production
export NEXT_PUBLIC_BACKEND_URL="https://social.smartvid.test:8601/api" SMARTVIDEO_FRAME_ANCESTORS="https://app.smartvid.test:8602,https://go.smartvid.test:8603" FRONTEND_URL="https://social.smartvid.test:8601" MAIN_URL="https://social.smartvid.test:8601" NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads STORAGE_PROVIDER=local IS_GENERAL=true NEXT_PUBLIC_POSTMILL_OAUTH_DISPLAY_NAME=SmartVideo
../../node_modules/.bin/next build 2>&1 | tail -n 40; echo "next exit ${PIPESTATUS[0]}"
echo "== done $(date +%T)"
