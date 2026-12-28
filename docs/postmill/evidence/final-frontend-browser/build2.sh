#!/bin/bash
export PATH=/opt/node24/bin:$PATH NEXT_TELEMETRY_DISABLED=1
cd patched/apps/frontend
export NODE_OPTIONS=--max-old-space-size=6144 NODE_ENV=production
export NEXT_PUBLIC_BACKEND_URL="https://social.smartvid.test:8601/api" SMARTVIDEO_FRAME_ANCESTORS="https://app.smartvid.test:8602,https://go.smartvid.test:8603" FRONTEND_URL="https://social.smartvid.test:8601" MAIN_URL="https://social.smartvid.test:8601" NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads STORAGE_PROVIDER=local IS_GENERAL=true NEXT_PUBLIC_POSTMILL_OAUTH_DISPLAY_NAME=SmartVideo
../../node_modules/.bin/next build 2>&1 | tail -n 60; echo "next exit ${PIPESTATUS[0]}"; echo "== done $(date +%T)"
