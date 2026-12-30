"""HTTP contract (all under /v1, bearer token from the SPEECH_WORKER_TOKEN secret):

GET    /v1/health            -> { ok, engine, model, languages, voices, controls, maxChars, gpu, usdPerHour, coldStartSec, keepWarmSec, ttlSec }
POST   /v1/jobs   {text, language, ...engine fields} -> 202 { id }
                         optional Idempotency-Key header: replaying a key returns the same job (no second billed run);
                         the same key with different fields -> 409
GET    /v1/jobs/{id}         -> { id, status: queued|running|done|failed|cancelled, elapsedSec, error? }
GET    /v1/jobs/{id}/audio   -> audio/wav (only when done)
DELETE /v1/jobs/{id}         -> { status } cancels if unfinished, always deletes the job and its audio
"""
import hmac
import os
import time

import engines
import re

from jobs import DONE, JobStore, KeyConflict, Runner

MAX_CHARS = int(os.environ.get("MAX_CHARS", "500"))
KEY_RE = re.compile(r"^[A-Za-z0-9._:-]{1,128}$")


def build_app(engine, synth=None, root=None):
    from fastapi import Depends, FastAPI, HTTPException, Request
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.responses import FileResponse

    store = JobStore(root or os.environ.get("JOBS_DIR", "/jobs"), ttl_seconds=int(os.environ.get("JOB_TTL_SECONDS", "3600")))
    runner = Runner(store, synth or engines.make_synth(engine))
    app = FastAPI(title=f"Smart Speech worker: {engine}")
    origins = [o for o in os.environ.get("ALLOWED_ORIGINS", "").split(",") if o]
    app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST", "DELETE"], allow_headers=["Authorization", "Content-Type", "Idempotency-Key"])

    def auth(request: Request):
        token = os.environ.get("SPEECH_WORKER_TOKEN", "")
        given = request.headers.get("authorization", "")[7:]
        if not token or not hmac.compare_digest(given.encode(), token.encode()):  # no token configured = nothing is served
            raise HTTPException(401, "Bad or missing token.")

    def job_or_404(job_id):
        try:
            return store.get(job_id)
        except KeyError:
            raise HTTPException(404, "No such job (it may have expired).")

    @app.get("/v1/health", dependencies=[Depends(auth)])
    def health():
        store.sweep()
        rate = os.environ.get("USD_PER_HOUR")
        return {"ok": True, **engines.describe(engine), "maxChars": MAX_CHARS, "gpu": os.environ.get("GPU", ""),
                "usdPerHour": float(rate) if rate else None, "coldStartSec": float(os.environ.get("COLD_START_SEC", "90")),
                "keepWarmSec": float(os.environ.get("KEEP_WARM_SECONDS", "180")), "ttlSec": store.ttl}

    @app.post("/v1/jobs", status_code=202, dependencies=[Depends(auth)])
    def create(body: dict, request: Request):
        key = request.headers.get("idempotency-key")
        if key is not None and not KEY_RE.match(key):
            raise HTTPException(422, "Idempotency-Key must be 1-128 letters, digits or . _ : -")
        if len(str(body.get("text", ""))) > MAX_CHARS:
            raise HTTPException(422, f"Text is longer than {MAX_CHARS} characters.")
        try:
            params = engines.clean(engine, body)
        except (ValueError, TypeError) as e:
            raise HTTPException(422, str(e))
        store.sweep()
        try:
            return {"id": runner.submit(params, key)}
        except KeyConflict:
            raise HTTPException(409, "That Idempotency-Key was already used with different text or settings.")

    @app.get("/v1/jobs/{job_id}", dependencies=[Depends(auth)])
    def status(job_id: str):
        job = job_or_404(job_id)
        out = {"id": job["id"], "status": job["status"], "elapsedSec": round(time.time() - job["createdAt"], 1)}
        if job.get("error"):
            out["error"] = job["error"]
        return out

    @app.get("/v1/jobs/{job_id}/audio", dependencies=[Depends(auth)])
    def audio(job_id: str):
        if job_or_404(job_id)["status"] != DONE:
            raise HTTPException(409, "The audio is not ready.")
        return FileResponse(store.audio_path(job_id), media_type="audio/wav")

    @app.delete("/v1/jobs/{job_id}", dependencies=[Depends(auth)])
    def remove(job_id: str):
        try:
            final = runner.cancel(job_id)
        except KeyError:
            return {"status": "gone"}
        store.delete(job_id)
        return {"status": final}

    return app
