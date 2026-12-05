"""Deploys the SmartVidDownloader pod (the upstream VidBee web app) to Beam as a new version of `smartvid-downloader`.

    beam deploy backend/beam-gate/downloader_app.py:pod        (run from the repository root)

The pod refuses every request that does not carry VIDBEE_GATE_TOKEN in the x-vidbee-gate header, so it is only usable through the gate
(backend/beam-gate/app.py), which holds the same secret. After a deploy this address changes: update the gate's VIDBEE_WEB_URL secret and
redeploy the gate. The 10Gi disk `smartvid-data` keeps downloads, history and settings across versions.
"""
from beam import DurableDisk, Image, Pod

pod = Pod(
    name="smartvid-downloader",
    image=Image.from_dockerfile("apps/vidbee/Dockerfile.beam", context_dir="apps/vidbee"),
    ports=[3000],
    entrypoint=["/app/start.sh"],
    cpu=2,
    memory="4Gi",
    disks=[DurableDisk(name="smartvid-data", size="10Gi", mount_path="/data", driver="snapshot")],
    secrets=["VIDBEE_GATE_TOKEN"],
    # One private library per signed-in person (their own downloads, history and settings, under /data/users). The gate sends who is asking
    # in x-smartvid-user; without this every allowed person would share one library. Needs VIDBEE_GATE_TOKEN (start.sh refuses to start without it).
    # Limits per person (defaults shown; see apps/vidbee/UPSTREAM.md, "Hosted lock-down"): downloads are deleted after
    # VIDBEE_RETENTION_DAYS, yt-dlp stops at VIDBEE_MAX_FILE_MB and skips videos longer than VIDBEE_MAX_DURATION_S, each
    # person runs at most VIDBEE_MAX_CONCURRENT_PER_USER downloads at once, no new download starts once their folder holds
    # VIDBEE_MAX_USER_MB, and none starts for anyone while the disk has less than VIDBEE_MIN_FREE_MB free.
    env={
        "VIDBEE_PER_USER": "1",
        "VIDBEE_RETENTION_DAYS": "3",
        "VIDBEE_MAX_FILE_MB": "2048",
        "VIDBEE_MAX_DURATION_S": "7200",
        "VIDBEE_MAX_CONCURRENT_PER_USER": "2",
        "VIDBEE_MAX_USER_MB": "4096",
        "VIDBEE_MIN_FREE_MB": "2048",
    },
    keep_warm_seconds=120,  # scales to zero two minutes after the last request (open tabs no longer hold it: see the gate's idle stream cut)
    authorized=False,       # the pod does its own check: it only answers requests carrying the gate's secret
)
