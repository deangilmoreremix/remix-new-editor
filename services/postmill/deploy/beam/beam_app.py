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

Exactly one container: the identity broker keeps its replay guard in memory.

Sleeping: SMARTVIDEO_SCALE_TO_ZERO=1 (set below) turns on carried patches 0005 and 0025: Postmill's minutely and hourly Inngest jobs are not registered (media-job
polling, the comments refresh and the Matrix poll are event-driven, started by a user action), so the only scheduled wake-ups left are
upstream's own daily and weekly jobs (purges, analytics, digests, expiry). See docs/postmill/DEPLOYMENT_RUNBOOK.md ("Beam").
"""
import os
from urllib.parse import urlparse

from beam import Image, Pod, Volume

# Secret values live in Beam secrets (`beam secret create NAME`), never in this file. Names match services/postmill/deploy/env.example.
SECRET_NAMES = [
    "DATABASE_URL", "REDIS_URL", "JWT_SECRET", "INNGEST_EVENT_KEY", "INNGEST_SIGNING_KEY",
    "SSO_SIGNING_SECRET", "SSO_CLIENT_SECRET", "POSTMILL_OAUTH_CLIENT_SECRET", "SSO_HOST_APPS",
]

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
    # One container, so Redis runs inside it (loopback, password from REDIS_URL, no persistence). REDIS_URL must be redis://:<pw>@127.0.0.1:6379
    "SMARTVIDEO_EMBEDDED_REDIS": "1",
}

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
    secrets=SECRET_NAMES,
    env=ENV,
    volumes=[Volume(name="smartvideo-postmill-uploads", mount_path="/uploads")],
    keep_warm_seconds=int(os.environ.get("POSTMILL_KEEP_WARM_SECONDS", "600")),
    authorized=False,  # Postmill authenticates its own users; the Inngest callback is verified with INNGEST_SIGNING_KEY
)
