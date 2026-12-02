"""Deploys AgentSDR (PostgreSQL 16 + the Next.js server in one container) as a Beam Pod.

    beam deploy apps/agentsdr/beam/app.py:pod        (run from the repository root)

Create the secrets first; see docs/AGENTSDR_DEPLOYMENT.md. Exactly one instance: AgentSDR's scheduled jobs run inside the app.
"""
from beam import DurableDisk, Image, Pod

# Beam requires every secret listed here to exist, so only the four AgentSDR cannot start without are listed.
# Optional extras: create the secret first (`beam secret create NAME VALUE`), then add its name to this list and redeploy.
#   RESEND_API_KEY + AUTH_EMAIL_FROM (sign-up / reset emails; upstream requires them in production), CRON_SECRET,
#   GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET (Google sign-in).
SECRETS = ["BETTER_AUTH_SECRET", "INTEGRATION_CREDENTIALS_KEY", "UNSUBSCRIBE_SECRET", "APP_URL"]

pod = Pod(
    name="agentsdr",
    image=Image.from_dockerfile("apps/agentsdr/Dockerfile.beam", context_dir="."),
    ports=[3000],
    entrypoint=["tini", "--", "/app/beam-entrypoint.sh"],
    cpu=2,
    memory="4Gi",
    disks=[DurableDisk(name="agentsdr-data", size="20Gi", mount_path="/data")],
    secrets=SECRETS,
    env={"AUTH_SIGNUP": "invite-only"},
    keep_warm_seconds=1800,  # scheduled jobs pause while the pod is scaled to zero; keep it warm longer than the default
    authorized=False,  # the browser reaches it directly (agentsdr.smartvid.app); AgentSDR has its own sign-in
)
