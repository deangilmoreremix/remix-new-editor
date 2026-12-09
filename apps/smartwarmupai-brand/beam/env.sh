# Production settings for the SmartWarmupAI Beam Pod. Sourced by entrypoint.sh after the services start.
# Holds no secrets: every key, token and password comes from Beam secrets (see README.md), and entrypoint.sh refuses to
# start without them. The local development stack has its own file (../native-stack/env.sh) with upstream's dev keys.
export APP_ENV=prod GIN_MODE=release AWS_CONFIG_ENABLED=false DEPLOYMENT_MODE=self_hosted
export EVENTBUS_PROVIDER=nats NATS_URL=nats://127.0.0.1:4222 CODEC_PROVIDER=json KMS_PROVIDER=local ENCRYPTED_KEYS_PROVIDER=postgres
export TASKS_PROVIDER=local BILLING_PROVIDER=none CAPTCHA_PROVIDER=none PUBSUB_ENABLED=false REDIS=redis://127.0.0.1:16379
# The API is reached through the SmartVideo site, which proxies /smartwarmupai-api/* to this pod.
export API_HOST=0.0.0.0:8080 API_PUBLIC_URL=https://smartvid.app/smartwarmupai-api
export BLOB_PROVIDER=filesystem BLOB_PUBLIC_BASE_URL=https://smartvid.app/smartwarmupai-api/public
# The dashboard is served by the same site (APP_ORIGIN is where a mailbox OAuth window hands its result back; empty would
# mean any page). An APP_URL or STUDIO_ORIGINS Beam secret overrides or adds to these.
export APP_URL=https://smartvid.app/smartwarmupai-app APP_ORIGIN=https://smartvid.app CORS_ALLOW_ORIGINS=https://smartvid.app
# No separate hosts exist yet for hosted forms, the client portal or the realtime socket, so those features stay off.
# Open and click tracking also stays off: it needs a tracking hostname from the owner and upstream's separate tracking
# service (apps/warmbly-server/tracking, not part of this pod) answering on it. Setting TRACKING_DOMAIN without that service
# would break every link in sent mail (see README.md, "Still needed from the owner").
unset WEBSOCKET_URL FORMS_DOMAIN PORTAL_DOMAIN TRACKING_DOMAIN
# Nobody registers or signs in with a password here: everyone arrives through their SmartVideo (Clerk) login, and the
# backend checks SmartVideo full access on every request (SMARTVIDEO_ENTITLEMENT, forced to required by entrypoint.sh).
export SSO_AUTO_PROVISION=true DISABLE_REGISTRATION=true DISABLE_PASSWORD_LOGIN=true AUTH_LOGIN_CODE=off
# Platform mail (sign-in notices, alerts) is written to the log until SMTP secrets are set; entrypoint.sh decides.
export MAIL_TRANSPORT=log EMAIL_NAME=SmartWarmupAI EMAIL_ADDRESS=no-reply@smartvid.app EMAIL_BRAND_NAME=SmartWarmupAI
# MCP clients and OAuth: the consent screen lives in the SmartVideo studio (it has the SmartVideo sign-in and can send the whole window back to the client),
# and the metadata points readers at our Help site. Both are only these two links; override with a Beam secret if the routes ever move.
export OAUTH_AUTHORIZE_URL=https://smartvid.app/smartwarmupai/connect MCP_DOCUMENTATION_URL=https://smartvid.app/smartwarmupai-help/api/mcp/
export UPDATE_CHECK_ENABLED=false MAILVENDOR_SANDBOX_URL=
