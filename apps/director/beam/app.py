"""Deploys the VideoDB Director backend as a Beam Pod.

    beam deploy apps/director/beam/app.py:pod        (run from the repository root)

Create the secrets first; see README.md. Parameter names were checked against the installed beam-client SDK.
"""
from beam import DurableDisk, Image, Pod

# DIRECTOR_GATE_SECRET is required. The rest are the keys Director's agents read; create only the ones you use and list them here.
SECRETS = ["DIRECTOR_GATE_SECRET", "VIDEO_DB_API_KEY", "OPENAI_API_KEY", "SERVER_SECRET_KEY"]

pod = Pod(
    name="director-backend",
    image=Image.from_dockerfile("apps/director/beam/Dockerfile", context_dir="."),
    ports=[8000],
    entrypoint=["python", "/app/beam_serve.py"],
    cpu=1,
    memory="2Gi",
    disks=[DurableDisk(name="director-data", size="5Gi", mount_path="/data")],
    secrets=SECRETS,
    keep_warm_seconds=300,  # scales to zero 5 minutes after the last request; Pods cold-start on the next one (see README)
    authorized=False,  # the app-level gate in serve.py answers 401 to anything without the shared secret
)
