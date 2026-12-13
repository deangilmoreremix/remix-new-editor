"""Beam deployment for the chatterbox Smart Speech worker. Deploy from this folder: beam deploy chatterbox_app.py:web  (see README.md; this costs money)."""
import os

from beam import Image, Volume, asgi

GPU = os.environ.get("SPEECH_WORKER_GPU", "A10G")
KEEP_WARM = int(os.environ.get("KEEP_WARM_SECONDS", "180"))

image = Image(python_version="python3.11", python_packages=["chatterbox-tts==0.1.7", "fastapi", "uvicorn", "numpy"]).with_envs(["HF_HOME=/models/hf"])


@asgi(
    name="smart-speech-chatterbox", gpu=GPU, cpu=4, memory="24Gi", image=image, timeout=600, keep_warm_seconds=KEEP_WARM, concurrent_requests=8,
    volumes=[Volume(name="smart-speech-models", mount_path="/models"), Volume(name="smart-speech-jobs", mount_path="/jobs")],
    secrets=["SPEECH_WORKER_TOKEN"], env={"GPU": GPU, "KEEP_WARM_SECONDS": str(KEEP_WARM), "USD_PER_HOUR": os.environ.get("USD_PER_HOUR", ""), "ALLOWED_ORIGINS": os.environ.get("ALLOWED_ORIGINS", "")},
    authorized=os.environ.get("BEAM_AUTHORIZED", "0") == "1",
)
def web():
    from service import build_app
    return build_app("chatterbox")
