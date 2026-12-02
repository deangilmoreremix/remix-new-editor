"""Deploys AgentSDR (PostgreSQL 16 + the Next.js server in one container) as a Beam Pod.

    beam deploy apps/agentsdr/beam/app.py:pod        (run from the repository root)

Create the secrets first; see docs/AGENTSDR_DEPLOYMENT.md. Exactly one instance: AgentSDR's scheduled jobs run inside the app.
"""
from beam import DurableDisk, Image, Pod

# Beam requires every secret listed here to exist, so only the ones AgentSDR cannot start without are listed.
# Sign-in is SmartVideo single sign-on only (host/README.md), so no email provider or Google keys are needed. Optional extras: create the
# secret first (`beam secret create NAME VALUE`), then add its name here and redeploy: RESEND_API_KEY + AUTH_EMAIL_FROM (only if you later
# enable team invitations), CRON_SECRET.
SECRETS = ["BETTER_AUTH_SECRET", "INTEGRATION_CREDENTIALS_KEY", "UNSUBSCRIBE_SECRET", "SMARTAGENTSDR_SSO_SECRET", "SMARTAGENTSDR_OPERATOR_EMAILS"]

# The public address (no trailing slash). Not a secret, and deliberately not read from a Beam secret: secrets are shared by the whole
# workspace, and a generic APP_URL there may belong to another app.
APP_URL = "https://agentsdr.smartvid.app"

pod = Pod(
    name="agentsdr",
    # The build context is just apps/agentsdr (44 MB, not the whole repository), so upstream's own .dockerignore applies.
    image=Image.from_dockerfile("apps/agentsdr/Dockerfile.beam", context_dir="apps/agentsdr"),
    ports=[3000],
    entrypoint=["tini", "--", "/app/beam-entrypoint.sh"],
    cpu=2,
    cpu_tier="shared",  # not preemptible, about a third of the performance tier's price
    memory="4Gi",
    disks=[DurableDisk(name="agentsdr-data", size="20Gi", mount_path="/data")],
    secrets=SECRETS,
    env={"APP_URL": APP_URL},
    keep_warm_seconds=1800,  # scheduled jobs pause while the pod is scaled to zero; keep it warm longer than the default
    authorized=False,  # the browser reaches it directly (agentsdr.smartvid.app); AgentSDR has its own sign-in
)
