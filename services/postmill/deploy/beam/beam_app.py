"""Beam definition for the ONE shared Postmill service (serves smartvid.app and go.smartvid.app). NOT DEPLOYED.

    beam deploy services/postmill/deploy/beam/beam_app.py:pod --name smartvideo-postmill      (run from the repository root)

Nothing here has run. Deploying is chargeable and needs the owner's approval; see docs/postmill/DEPLOYMENT_RUNBOOK.md ("Beam").

Facts taken from Beam's docs (read 2026-12-16) that shaped this file:
  * A Dockerfile-built image has its entrypoint overridden and its ports not exposed, so both are set below.
  * Each exposed port gets its own URL: https://<app>-<id>-latest-<port>.app.beam.cloud . Custom domains are NOT documented for Pods.
  * Pods stop after `keep_warm_seconds` (default 600) without an active connection to the hosted URL. Whether an open WebSocket
    counts as active, and any request timeout, are not documented.
  * A /tmp or container disk is deleted when the container spins down. Uploads therefore need a Beam Volume or durable disk
    (`UPLOAD_DIRECTORY=/uploads`), or the S3_* variables. Persistence across scale-to-zero is not documented for Volumes.

Refuses to run if FRONTEND_URL is a *.beam.cloud address: upstream sets the login cookie for the registrable domain of FRONTEND_URL
(libraries/helpers/src/subdomain/subdomain.management.ts), which for a Beam URL is ".beam.cloud", i.e. every other Beam tenant.
Put the service on an origin we control (a custom domain on Beam, or a proxy in front) before deploying.

Exactly one container at a time (a replica count above one is not set anywhere). Single-use state (SSO handoff ids, invitation ledger, publish
idempotency records, rate limits) lives in an EXTERNAL durable Redis named by the REDIS_URL secret: this container sleeps, and anything held in
the container, including a Redis run inside it, is erased at every sleep. SMARTVIDEO_EMBEDDED_REDIS is therefore NOT set here and preflight.mjs
refuses it.

SCALE TO ZERO (the owner's requirement, never an always-on container):
  * `keep_warm_seconds` is short (default 300, hard limits 60 to 900 enforced below; Beam documents no minimum, so the lowest value Beam accepts is
    UNMEASURED) and nothing in this file raises it above 900. A very large value would be an always-on container: the module refuses it.
  * SMARTVIDEO_SCALE_TO_ZERO=1 leaves only daily and weekly Inngest schedules (9 crons at most, patches 0005 and 0025).
  * The wake-up is a request to WAKE_HEALTH_PATH (GET /api/health/live): the host apps' handoff function sends it before opening the iframe
    (netlify/functions/postmill-session.js, POSTMILL_WAKE_PROBE) and shows "starting" until it answers. Beam has no separate readiness setting that we
    rely on; the first answer from that path is the cold-start measurement.
  * Graceful shutdown: entrypoint.sh traps SIGTERM and INT, forwards TERM to the broker and to upstream's supervisor, waits, and exits 0. Beam's
    grace period before SIGKILL is not documented (UNMEASURED); in-memory state (webhook delivery status, agent rate counters) is lost at every sleep by design.
  * Secrets are Beam secrets (`beam secret create NAME`), referenced by name in SECRET_NAMES (required) and in the optional list named by
    POSTMILL_BEAM_OPTIONAL_SECRETS; no secret value is read from, or written into, this file or ENV below.

Sleeping: SMARTVIDEO_SCALE_TO_ZERO=1 (set below) turns on carried patches 0005 and 0025: Postmill's minutely and hourly Inngest jobs are not registered (media-job
polling, the comments refresh and the Matrix poll are event-driven, started by a user action), so the only scheduled wake-ups left are
upstream's own daily and weekly jobs (purges, analytics, digests, expiry). See docs/postmill/DEPLOYMENT_RUNBOOK.md ("Beam").
"""
import os
from urllib.parse import urlparse

from beam import Image, Pod, Volume

# Secret values live in Beam secrets (`beam secret create NAME`), never in this file. Names match services/postmill/deploy/env.example.
# A secret that does not exist on Beam fails the deploy, so only the always-needed ones are listed here.
SECRET_NAMES = [
    "DATABASE_URL", "REDIS_URL", "JWT_SECRET", "WEBHOOK_SIGNING_SECRET", "INNGEST_EVENT_KEY", "INNGEST_SIGNING_KEY",
    "SSO_SIGNING_SECRET", "SSO_CLIENT_SECRET", "POSTMILL_OAUTH_CLIENT_SECRET", "SSO_HOST_APPS",
]
# Secrets that exist only when the owner turned the feature on: name them, comma separated, in POSTMILL_BEAM_OPTIONAL_SECRETS when deploying.
# SMARTVIDEO_APPROVAL_PUBLIC_KEYS: public keys, so not secret, but kept with the secrets so one place holds every deployment value.
OPTIONAL_SECRET_NAMES = {"SMARTVIDEO_APPROVAL_PUBLIC_KEYS", "POSTMILL_AGENT_ACTOR_PRIVATE_KEY", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"}
# Never a secret and never an env value on this service: a platform AI key, a host-app secret, an administrator connection string.
FORBIDDEN_NAMES = {
    "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "OPENROUTER_API_KEY", "MUAPI_API_KEY", "CLERK_SECRET_KEY",
    "SUPABASE_SERVICE_ROLE_KEY", "MIGRATION_DATABASE_URL", "POSTMILL_APPROVAL_SIGNING_KEY", "POSTMILL_BRIDGE_PRIVATE_KEY", "POSTMILL_SSO_PRIVATE_KEY",
    "SMARTVIDEO_EMBEDDED_REDIS", "SSO_REPLAY_STORE", "SSO_INSECURE_COOKIE", "SSRF_ALLOWED_PRIVATE_CIDRS", "INNGEST_DEV",
}
_optional = [n.strip() for n in os.environ.get("POSTMILL_BEAM_OPTIONAL_SECRETS", "").split(",") if n.strip()]
_unknown = [n for n in _optional if n not in OPTIONAL_SECRET_NAMES]
if _unknown:
    raise SystemExit(f"POSTMILL_BEAM_OPTIONAL_SECRETS names unknown secrets {_unknown}; allowed: {sorted(OPTIONAL_SECRET_NAMES)}")
ALL_SECRETS = SECRET_NAMES + [n for n in _optional if n not in SECRET_NAMES]
_forbidden = sorted(set(ALL_SECRETS) & FORBIDDEN_NAMES)
if _forbidden:
    raise SystemExit(f"{_forbidden} must never be a secret of this service")

# GET path the host apps call to wake the pod and to learn that it is up (same path the always-on compose healthcheck uses).
WAKE_HEALTH_PATH = "/api/health/live"

# Idle time before Beam stops the pod. Short on purpose; never above 900 (a large value is an always-on container).
KEEP_WARM_MIN, KEEP_WARM_MAX, KEEP_WARM_DEFAULT = 60, 900, 300
_keep_warm_raw = os.environ.get("POSTMILL_KEEP_WARM_SECONDS", str(KEEP_WARM_DEFAULT))
try:
    KEEP_WARM_SECONDS = int(_keep_warm_raw)
except ValueError:
    raise SystemExit(f"POSTMILL_KEEP_WARM_SECONDS must be a whole number of seconds (got {_keep_warm_raw!r})")
if not KEEP_WARM_MIN <= KEEP_WARM_SECONDS <= KEEP_WARM_MAX:
    raise SystemExit(f"POSTMILL_KEEP_WARM_SECONDS must be {KEEP_WARM_MIN} to {KEEP_WARM_MAX}: the service must sleep when nobody uses it")

# Non-secret settings; the URLs must be the origins people use, set when you deploy (export them first).
def _origin(name):
    value = os.environ.get(name, "")
    host = urlparse(value).hostname or ""
    if not value.startswith("https://"):
        raise SystemExit(f"{name} must be set to an https origin before deploying (got {value!r})")
    if host.endswith(".beam.cloud"):
        raise SystemExit(f"{name} is a Beam address ({host}); the login cookie would be scoped to .beam.cloud. Use an origin we control.")
    return value.rstrip("/")

FRONTEND_URL = _origin("FRONTEND_URL")
BACKEND_URL = _origin("NEXT_PUBLIC_BACKEND_URL")

ENV = {
    "MAIN_URL": FRONTEND_URL,
    "FRONTEND_URL": FRONTEND_URL,
    "NEXT_PUBLIC_BACKEND_URL": BACKEND_URL,
    "INNGEST_SERVE_ORIGIN": BACKEND_URL,
    "BACKEND_INTERNAL_URL": "http://localhost:3000",
    "IS_GENERAL": "true",
    "DISABLE_REGISTRATION": "true",
    "USE_INNGEST": "true",
    "VIDEO_RENDER_CONCURRENCY": "1",
    # Without this, upstream's minutely Inngest jobs call the service every minute and it never sleeps (patch 0005 removes them).
    "SMARTVIDEO_SCALE_TO_ZERO": "1",
    # No Postmill login page, popup, company prompt or setup wizard: the SmartVideo sign-in is passed along (patch 0006).
    "SMARTVIDEO_SSO": "1",
    # Read-only, expiring, revocable planning-calendar links for clients; also the analytics, campaign and design links (patches 0010 and 0111). Unset = every logged-out link answers 404.
    "SMARTVIDEO_CALENDAR_SHARE": "1",
    # The customer's own OpenAI key (Settings > AI) is the only AI key; the pod holds none (patch 0100).
    "SMARTVIDEO_AI_PROVIDERS": "openai",
    # Agent memory in the postmill schema, no DDL at runtime (patch 0013); the agents refuse to run without it (patch 0100).
    "SMARTVIDEO_MASTRA_SCHEMA": "postmill",
    "UPLOAD_DIRECTORY": "/uploads",
    "POSTMILL_ALLOWED_DB_HOST": "bzxohkrxcwodllketcpz",
    "POSTMILL_ALLOWED_DB_NAME": "postgres",
    "POSTMILL_GENERIC_OAUTH": "true",
    "POSTMILL_OAUTH_AUTH_URL": f"{FRONTEND_URL}/sso/authorize",
    "POSTMILL_OAUTH_TOKEN_URL": f"{FRONTEND_URL}/sso/token",
    "POSTMILL_OAUTH_USERINFO_URL": f"{FRONTEND_URL}/sso/userinfo",
    "POSTMILL_OAUTH_CLIENT_ID": "smartvideo-sso",
    "SSO_CLIENT_ID": "smartvideo-sso",
    "SSO_PORT": "5100",
    "NEXT_PUBLIC_POSTMILL_OAUTH_DISPLAY_NAME": "SmartVideo",
    # Empty = the providers the code table enables (patch 0022). A value can only narrow that set, never add one.
    "SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS": "",
    # No SMARTVIDEO_EMBEDDED_REDIS: Redis is external and durable (REDIS_URL secret, rediss://, must support EVAL).
}

# Optional tunables: copied from the deployer's environment when set, validated by preflight.mjs, never defaults of ours (the code has its own).
OPTIONAL_ENV_PASSTHROUGH = [
    "SMARTVIDEO_SSO_SESSION_SECONDS", "SMARTVIDEO_INVITE_TTL_HOURS", "SMARTVIDEO_WEBHOOKS_MAX_PER_ORG", "SMARTVIDEO_WEBHOOKS_MAX_PER_MINUTE", "WEBHOOK_TIMEOUT_MS",
    "SMARTVIDEO_AGENT_RATE_PER_USER_MIN", "SMARTVIDEO_AGENT_RATE_PER_ORG_MIN", "SMARTVIDEO_AGENT_MAX_STEPS", "SMARTVIDEO_AGENT_MAX_OUTPUT_TOKENS", "SMARTVIDEO_AGENT_TIMEOUT_MS",
    "SMARTVIDEO_AGENT_TOOLS_MODULE", "SMARTVIDEO_HOST_BASE_URL", "POSTMILL_AGENT_ACTOR_ORIGIN", "POSTMILL_AGENT_PAID_GENERATION", "POSTMILL_AGENT_MAX_SPEND_USD_PER_CALL",
]
for _name in OPTIONAL_ENV_PASSTHROUGH:
    if os.environ.get(_name, "") != "":
        ENV[_name] = os.environ[_name]
assert not (set(ENV) & set(ALL_SECRETS)), "a secret name must not also be an inline env value"
assert not (set(ENV) & FORBIDDEN_NAMES), "forbidden variable in ENV"

# Two ways to supply the image. A registry image is preferred: the build context here is the whole repository (vendor/postmill is large),
# and a build is done once, off Beam. Set SMARTVIDEO_POSTMILL_IMAGE to e.g. ghcr.io/<owner>/smartvideo-postmill:<tag>.
_registry_image = os.environ.get("SMARTVIDEO_POSTMILL_IMAGE")
image = (
    Image.from_registry(_registry_image)
    if _registry_image
    else Image.from_dockerfile("services/postmill/deploy/Dockerfile", context_dir=".")
)

pod = Pod(
    name="smartvideo-postmill",
    image=image,
    # 5000 = upstream's nginx (frontend, /api, /sso); 3000 = the NestJS backend on its own URL (the AI Designer socket needs the backend at
    # the root of its own origin). Both need our own hostnames in front before real use (see the docstring).
    ports=[5000, 3000],
    entrypoint=["bash", "/app/smartvideo/entrypoint.sh"],
    cpu=2,
    cpu_tier="shared",  # same tier the discovery worker uses; not preemptible
    memory="4Gi",
    secrets=ALL_SECRETS,
    env=ENV,
    volumes=[Volume(name="smartvideo-postmill-uploads", mount_path="/uploads")],
    keep_warm_seconds=KEEP_WARM_SECONDS,  # short idle timeout: the pod stops this long after the last request to its URL
    authorized=False,  # Postmill authenticates its own users; the Inngest callback is verified with INNGEST_SIGNING_KEY
)
