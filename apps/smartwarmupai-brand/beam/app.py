"""Deploys the SmartWarmupAI backend (Postgres, Redis, NATS and the Go API in one container) as a Beam Pod.

    beam deploy apps/smartwarmupai-brand/beam/app.py:pod        (run from the repository root)

Secrets must exist first; see README.md. Every name below is taken from Beam's Pod and DurableDisk docs.
Optional groups of secrets are passed only when their switch is set in the shell that runs `beam deploy`, because Beam
refuses a deploy that names a secret which does not exist:

    SWAI_SMTP=1      platform mail through SMTP (otherwise it is written to the log)
    SWAI_GOOGLE=1    the Google OAuth app for connecting Gmail mailboxes
    SWAI_OUTLOOK=1   the Microsoft OAuth app for connecting Outlook mailboxes
    SWAI_ORIGINS=1   APP_URL / STUDIO_ORIGINS, only to override the smartvid.app defaults in env.sh
    SWAI_ACCESS=1    SMARTVIDEO_ACCESS_MAX_AGE / SMARTVIDEO_BACKGROUND_MAX_AGE, only to shorten the paid-access windows
"""
import os

from beam import DurableDisk, Image, Pod

# entrypoint.sh refuses to start unless each of these is set, well formed and not a published development value.
SECRETS = [
    "KMS_LOCAL_MASTER_KEY", "CREDENTIALS_ENCRYPTION_KEY", "AUTH_SECRET", "PORTAL_EDGE_TOKEN", "INTERNAL_API_TOKEN",
    "POSTGRES_APP_PASSWORD", "CLERK_ISSUER", "CLERK_SECRET_KEY", "CLERK_AUTHORIZED_PARTIES",
]
OPTIONAL_SECRETS = {
    "SWAI_SMTP": ["SMTP_HOST", "SMTP_PORT", "SMTP_SECURITY", "SMTP_USERNAME", "SMTP_PASSWORD", "EMAIL_ADDRESS"],
    "SWAI_GOOGLE": ["BOX_GOOGLE_CLIENT_ID", "BOX_GOOGLE_CLIENT_SECRET"],
    "SWAI_OUTLOOK": ["BOX_OUTLOOK_CLIENT_ID", "BOX_OUTLOOK_CLIENT_SECRET"],
    "SWAI_ORIGINS": ["APP_URL", "STUDIO_ORIGINS"],
    "SWAI_ACCESS": ["SMARTVIDEO_ACCESS_MAX_AGE", "SMARTVIDEO_BACKGROUND_MAX_AGE"],
}
for switch, names in OPTIONAL_SECRETS.items():
    if os.environ.get(switch) == "1":
        SECRETS += names

pod = Pod(
    name="smartwarmupai-backend",
    image=Image.from_dockerfile("apps/smartwarmupai-brand/beam/Dockerfile", context_dir="."),
    ports=[8080],
    entrypoint=["tini", "--", "/app/entrypoint.sh"],
    cpu=2,
    memory="4Gi",
    disks=[DurableDisk(name="smartwarmupai-data", size="20Gi", mount_path="/data")],
    secrets=SECRETS,
    # Clerk is the only way in: a person Clerk has signed in (verified email) gets an account on first visit, and only
    # with SmartVideo full access (checked by the backend on every request). Direct registration and password sign-in
    # stay closed (env.sh).
    env={"SSO_AUTO_PROVISION": "true"},
    # Always on (owner decision, 2026-12-04): warmup, scheduled sends and mailbox sync run inside the pod, so it never sleeps.
    # About $102 a month on the performance tier, priced into what buyers pay. -1 is Beam's "never spin down".
    keep_warm_seconds=-1,
    authorized=False,  # the dashboard calls the API from the browser, so the URL must be public; the API has its own auth
)
