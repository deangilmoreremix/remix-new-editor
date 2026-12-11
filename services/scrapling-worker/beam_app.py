"""Beam deployment for the SmartVideo discovery worker (native Scrapling, CPU only, scales to zero).

    beam deploy services/scrapling-worker/beam_app.py:pod --name smartvideo-personalization-discovery   (run from the repo root)

Before the first deploy create the shared secret, with the SAME value as BEAM_DISCOVERY_SECRET in Netlify:
    beam secret create BEAM_DISCOVERY_SECRET <value>
Optional, for checkpoints that survive a container restart (otherwise they sit on the container's local disk and are lost):
    beam secret create SUPABASE_URL <url> ; beam secret create SUPABASE_SERVICE_ROLE_KEY <key>   then add both names to SECRETS.

Exactly one container: job state is held in memory, so a second replica could not answer status polls for jobs the first one started.
Never raise keep_warm_seconds a lot: that is the idle time you pay for after the last request.
"""
from beam import Image, Pod

SECRETS = ["BEAM_DISCOVERY_SECRET"]

pod = Pod(
    name="smartvideo-personalization-discovery",
    image=Image.from_dockerfile("services/scrapling-worker/Dockerfile", context_dir="services/scrapling-worker"),
    ports=[8000],
    entrypoint=["python", "-m", "uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"],
    cpu=2,
    cpu_tier="shared",  # not preemptible; the tier the cost estimate assumed
    memory="4Gi",
    secrets=SECRETS,
    keep_warm_seconds=10,
    authorized=False,  # the worker checks the x-internal-service-token header itself (app.py); Beam's own token would also be needed by Netlify otherwise
)
