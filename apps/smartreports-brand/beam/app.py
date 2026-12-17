"""Deploys SmartReports (the vendored open-source service behind its single-sign-on gateway) as a Beam Pod.

    beam deploy apps/smartreports-brand/beam/app.py:pod        (run from the repository root)

Create the secret first; see docs/SMARTREPORTS_DEPLOYMENT.md. Exactly one instance: SmartReports keeps its data in one SQLite file.
"""
from beam import DurableDisk, Image, Pod

# Beam secrets are shared by the whole workspace, so the name is specific to this app. It is the only secret the pod needs: it holds no Clerk keys.
# The service's own Google / AI keys are entered once in its Settings page and kept on the durable disk, so they are not Beam secrets.
SECRETS = ["SMARTREPORTS_SSO_SECRET"]

# The SmartVideo sites that may frame the service and whose servers sign the sign-in token.
HOST_ORIGINS = "https://smartvid.app,https://www.smartvid.app,https://go.smartvid.app"

pod = Pod(
    name="smartreports",
    # The build context is just apps/ with apps/.dockerignore letting only smartreports and smartreports-brand through.
    image=Image.from_dockerfile("apps/smartreports-brand/Dockerfile", context_dir="apps"),
    ports=[3000],
    entrypoint=["tini", "--", "/app/start.sh"],
    cpu=1,
    cpu_tier="shared",  # not preemptible, about a third of the performance tier's price
    memory="4Gi",  # Chromium (screenshots, Lighthouse) needs room next to the server; 2Gi is enough with BROWSER_WORKER=0
    disks=[DurableDisk(name="smartreports-data", size="5Gi", mount_path="/data")],
    secrets=SECRETS,
    env={"HOST_ORIGINS": HOST_ORIGINS},
    # An audit keeps running inside the server after the request that started it returns. Keep the pod up long enough that closing the tab
    # does not stop a running audit; it still scales to zero when idle (a report left "processing" by a stop is not recovered by upstream).
    keep_warm_seconds=600,
    authorized=False,  # the browser reaches it through smartreports.smartvid.app; the gateway does the sign-in
)
