"""Deploys ChatCut (OpenChatCut) as a Beam Pod: the per-person supervisor plus one private editor per signed-in person.

    beam deploy apps/video-agent-studio/beam/app.py:pod        (run from the repository root)

Create the secret first; see docs/CHATCUT_DEPLOYMENT.md. OpenChatCut is a single-user editor, so the pod's only public process is
beam/supervisor.mjs: it checks the signed sign-in from netlify/functions/chatcut-session.js and starts each person's own editor on demand.
Exactly one pod (max one container): the per-person editors, their ports and their idle timers live in that one process.
"""
from beam import DurableDisk, Image, Pod

# Beam requires every secret listed here to exist. CHATCUT_SSO_SECRET: at least 32 random characters, the SAME value as the Netlify
# environment variable of that name (it signs the 60-second sign-in token and keys the session cookie and the per-person folder ids).
SECRETS = ["CHATCUT_SSO_SECRET"]

pod = Pod(
    name="chatcut",
    # The build context is just apps/video-agent-studio, not the whole repository.
    image=Image.from_dockerfile("apps/video-agent-studio/Dockerfile.beam", context_dir="apps/video-agent-studio"),
    ports=[8080],
    entrypoint=["/app/beam/entrypoint.sh"],
    cpu=2,
    cpu_tier="shared",  # not preemptible
    memory="8Gi",       # each running editor is a Vite dev server plus its media tools; CHATCUT_MAX_ACTIVE_USERS caps how many run at once
    disks=[DurableDisk(name="chatcut-data", size="20Gi", mount_path="/data")],
    secrets=SECRETS,
    env={
        "CHATCUT_USERS_DIR": "/data/users",
        "CHATCUT_MAX_ACTIVE_USERS": "2",
        "CHATCUT_USER_IDLE_MINUTES": "15",
        "CHATCUT_FRAME_ANCESTORS": "'self' https://smartvid.app https://go.smartvid.app",
    },
    # Scales to zero two minutes after the last request, and cold-starts on the next one. Never always-on (the old openchatcut deployment was).
    keep_warm_seconds=120,
    authorized=False,  # the browser reaches it from smartvid.app; the supervisor refuses every request without a valid session cookie
)
