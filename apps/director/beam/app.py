"""Deploys the VideoDB Director backend as a Beam Pod.

    beam deploy apps/director/beam/app.py:pod        (run from the repository root)

Create the secrets first; see README.md. Parameter names were checked against the installed beam-client SDK (0.2.243).

Cost shape: CPU only (no GPU), scales to zero (no minimum container), one container (a Pod runs one). Nothing wakes it
for a visitor: the Netlify proxy answers a visitor's /health itself and forwards only a buyer's signed requests; anything
unsigned that reaches the Beam URL directly is refused by the app. The pod is not kept warm — it scales to zero when idle
and cold-starts on the next buyer request.
A Pod has no request-timeout or autoscaler setting; the Netlify proxy gives up after 24 s. See README.md for the planned
move of quick calls to an `asgi` app and long agent runs to a `task_queue` (with max_containers, timeouts and retries).
"""
from beam import DurableDisk, Image, Pod

# DIRECTOR_GATE_SECRET is required (the same value as Netlify's DIRECTOR_GATE_SECRET; the app refuses to start without it).
# The rest are the keys Director's agents read; create only the ones you use and list them here.
SECRETS = ["DIRECTOR_GATE_SECRET", "OPENAI_API_KEY", "SERVER_SECRET_KEY"]

pod = Pod(
    name="director-backend",
    image=Image.from_dockerfile("apps/director/beam/Dockerfile", context_dir="."),
    ports=[8000],
    entrypoint=["python", "/app/beam_serve.py"],
    cpu=1,
    cpu_tier="shared",  # not preemptible; about a third of the performance tier's price. Benchmark before relying on it: docs/BEAM_COST_OPTIMIZATION.md
    memory="2Gi",
    # gpu is left at its default (none): Director's agents call provider APIs; nothing here needs a GPU.
    disks=[DurableDisk(name="director-data", size="5Gi", mount_path="/data")],
    secrets=SECRETS,
    env={"SERVER_ENV": "production"},  # also set in the Dockerfile; serve.py refuses to start without it
    # Not kept warm: scales to zero when idle and cold-starts on the next buyer request. Never always-on.
    authorized=False,  # Netlify cannot send a Beam token today; the app's own gate (gate.py) refuses unsigned requests
)
