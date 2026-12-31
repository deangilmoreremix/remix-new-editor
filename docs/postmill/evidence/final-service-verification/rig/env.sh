# throwaway rig values (local Postgres 16 main cluster :5432, Redis :7390). No secret is printed or stored in the repo; file is not committed.
R=/tmp/claude-0/s/590833020237/scratchpad/pf10b
RUN=/tmp/claude-0/s/590833020237/scratchpad/pf10b/rig/run
export PATH=/opt/node24/bin:$PATH
sec() { node -e "console.log(JSON.parse(require('fs').readFileSync('$RUN/secrets.json','utf8'))['$1'])"; }
export NODE_ENV=production
export DATABASE_URL="postgresql://postmill_runtime:<pw>@127.0.0.1:5733/pf10b?schema=postmill"
export POSTMILL_ALLOWED_DB_HOST=127.0.0.1
export REDIS_URL="redis://127.0.0.1:7390/0"
export JWT_SECRET=<from rig/run/secrets.json>
export FRONTEND_URL="https://social.smartvid.test:7601"
export MAIN_URL="https://social.smartvid.test:7601"
export NEXT_PUBLIC_BACKEND_URL="https://social.smartvid.test:7601/api"
export BACKEND_INTERNAL_URL="http://127.0.0.1:7600"
export PORT=7600
export IS_GENERAL=true
export USE_INNGEST=${USE_INNGEST:-false}
export STORAGE_PROVIDER=local
export UPLOAD_DIRECTORY=$RUN/uploads
export NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
export POSTMILL_GENERIC_OAUTH=true
export NEXT_PUBLIC_POSTMILL_OAUTH_DISPLAY_NAME=SmartVideo
export POSTMILL_OAUTH_AUTH_URL=https://social.smartvid.test:7601/sso/authorize
export POSTMILL_OAUTH_TOKEN_URL=https://social.smartvid.test:7601/sso/token
export POSTMILL_OAUTH_USERINFO_URL=https://social.smartvid.test:7601/sso/userinfo
export POSTMILL_OAUTH_CLIENT_ID=$(sec cid)
export POSTMILL_OAUTH_CLIENT_SECRET=<from rig/run/secrets.json>
export SSO_CLIENT_ID=$(sec cid)
export SSO_CLIENT_SECRET=<from rig/run/secrets.json>
export SSO_SIGNING_SECRET=<from rig/run/secrets.json>
export SSRF_ALLOWED_PRIVATE_CIDRS=127.0.0.0/8
export NODE_EXTRA_CA_CERTS=$RUN/cert.pem
export SMARTVIDEO_SSO=1
export DISABLE_REGISTRATION=true
export SMARTVIDEO_SCALE_TO_ZERO=1
export SMARTVIDEO_MASTRA_SCHEMA=postmill
export SMARTVIDEO_CALENDAR_SHARE=1
export SMARTVIDEO_AI_PROVIDERS=openai
export SSO_REPLAY_REDIS_URL=$REDIS_URL
export SMARTVIDEO_APPROVAL_PUBLIC_KEYS=$(node -e "const k=JSON.parse(require('fs').readFileSync('$RUN/hostkeys.json','utf8'));console.log(JSON.stringify({smartvid:k.smartvid.pub,go:k.go.pub}))")
unset SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS OPENAI_API_KEY NOT_SECURED
if [ "${USE_INNGEST}" = true ]; then export INNGEST_BASE_URL=http://127.0.0.1:9 INNGEST_EVENT_KEY=local-dummy-event-key INNGEST_SIGNING_KEY=signkey-test-0000000000000000000000000000000000000000000000000000000000000000 INNGEST_SERVE_ORIGIN=http://127.0.0.1:7600; fi
