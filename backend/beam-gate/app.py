"""Deploys the SmartVidDownloader gate (sign-in check + proxy to the downloader pod) as a small Beam Pod.

    beam deploy backend/beam-gate/app.py:pod        (run from the repository root)

Secrets must exist first; see README.md.
"""
from beam import Image, Pod

# SmartVidDownloader is free for every signed-in SmartVid account; guests are refused. The old VIDBEE_ALLOWED_USERS secret
# is no longer read and can be deleted (`beam secret delete VIDBEE_ALLOWED_USERS`).
SECRETS = [
    "VIDBEE_GATE_TOKEN",       # shared with the downloader pod; the pod refuses requests that do not carry it
    "VIDBEE_SESSION_SECRET",   # signs the 8-hour session cookie
    "VIDBEE_WEB_URL",          # the downloader pod's address (changes with every deploy of the pod)
    "SUPABASE_URL",
    "SUPABASE_ANON_KEY",       # the public (publishable) key, as shipped in the web app
    "SUPABASE_JWT_SECRET",     # the same value as on Netlify: the app's sign-in token is signed with it, and the gate checks that signature
]

pod = Pod(
    name="smartvid-vidbee-gate",
    image=Image.from_dockerfile("backend/beam-gate/Dockerfile", context_dir="."),
    ports=[8080],
    entrypoint=["node", "/app/gate-server.mjs"],
    cpu=1,
    memory=1024,
    secrets=SECRETS,
    # VIDBEE_PER_USER: also set on the downloader pod: private library per person.
    # Kill switch: add "VIDBEE_DISABLED": "1" and redeploy, and the gate refuses new sessions with 503 (nothing on the downloader wakes).
    # VIDBEE_SSE_IDLE_SECONDS (default 600): a live-update stream with no real event for this long is closed, so an open tab
    # that nobody uses stops keeping the pods awake.
    env={"NODE_ENV": "production", "PORT": "8080", "VIDBEE_PER_USER": "1"},
    keep_warm_seconds=120,  # scales to zero two minutes after the last request
    authorized=False,       # the browser reaches it through smartvid.app; the gate does its own sign-in check
)
