"""Job store and single-GPU runner for the Smart Speech worker. No GPU, Beam or web-framework imports, so it is unit-testable.

Every job lives in its own directory under the jobs volume (job.json + audio.wav) and is deleted on request, on cancel,
or when it is older than the TTL (sweep). Nothing is kept for longer than JOB_TTL_SECONDS.
"""
import json
import os
import shutil
import threading
import time
import uuid
import wave
from queue import Queue

QUEUED, RUNNING, DONE, FAILED, CANCELLED = "queued", "running", "done", "failed", "cancelled"


def write_wav(path, samples, sample_rate):
    """16-bit mono PCM from a float array in [-1, 1] (numpy array, list or torch tensor already moved to cpu)."""
    import numpy as np
    a = np.asarray(samples, dtype="float32").reshape(-1)
    pcm = (np.clip(a, -1.0, 1.0) * 32767.0).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(int(sample_rate))
        w.writeframes(pcm.tobytes())


class JobStore:
    def __init__(self, root, ttl_seconds=3600, clock=time.time):
        self.root, self.ttl, self.clock = root, ttl_seconds, clock
        self.lock = threading.Lock()
        os.makedirs(root, exist_ok=True)

    def _dir(self, job_id):
        if not job_id.isalnum():  # ids are uuid hex: refuse anything that could leave the directory
            raise KeyError(job_id)
        return os.path.join(self.root, job_id)

    def create(self, params):
        job_id = uuid.uuid4().hex
        os.makedirs(self._dir(job_id))
        self._write(job_id, {"id": job_id, "status": QUEUED, "createdAt": self.clock(), "params": params})
        return job_id

    def _write(self, job_id, job):
        tmp = os.path.join(self._dir(job_id), "job.json.tmp")
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(job, f)
        os.replace(tmp, os.path.join(self._dir(job_id), "job.json"))

    def get(self, job_id):
        try:
            with open(os.path.join(self._dir(job_id), "job.json"), encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            raise KeyError(job_id)

    def update(self, job_id, only_if=None, **fields):
        """Atomically change fields; only_if is a set of statuses the job must currently have (else returns None)."""
        with self.lock:
            job = self.get(job_id)
            if only_if is not None and job["status"] not in only_if:
                return None
            job.update(fields)
            self._write(job_id, job)
            return job

    def audio_path(self, job_id):
        return os.path.join(self._dir(job_id), "audio.wav")

    def delete(self, job_id):
        shutil.rmtree(self._dir(job_id), ignore_errors=True)

    def sweep(self):
        removed = 0
        now = self.clock()
        for name in os.listdir(self.root):
            try:
                created = self.get(name)["createdAt"]
            except KeyError:
                created = 0  # a directory without a readable job.json is leftover: remove it
            if now - created > self.ttl:
                self.delete(name)
                removed += 1
        return removed


class Runner:
    """One GPU, one job at a time. synth(params, wav_path) writes the WAV and returns nothing."""

    def __init__(self, store, synth):
        self.store, self.synth = store, synth
        self.queue = Queue()
        threading.Thread(target=self._loop, daemon=True).start()

    def submit(self, params):
        job_id = self.store.create(params)
        self.queue.put(job_id)
        return job_id

    def cancel(self, job_id):
        """Queued jobs never start; a running one cannot be interrupted, but its result is discarded. Returns the final status."""
        job = self.store.update(job_id, only_if={QUEUED, RUNNING}, status=CANCELLED)
        return job["status"] if job else self.store.get(job_id)["status"]

    def _loop(self):
        while True:
            job_id = self.queue.get()
            try:
                started = self.store.update(job_id, only_if={QUEUED}, status=RUNNING, startedAt=self.store.clock())
                if not started:
                    continue  # cancelled or deleted while waiting
                try:
                    self.synth(started["params"], self.store.audio_path(job_id))
                    self.store.update(job_id, only_if={RUNNING}, status=DONE, finishedAt=self.store.clock())
                except Exception as e:  # report to the client; never hide it
                    self.store.update(job_id, only_if={RUNNING}, status=FAILED, error=f"{type(e).__name__}: {e}"[:500])
                if self.store.get(job_id)["status"] == CANCELLED:
                    try:
                        os.remove(self.store.audio_path(job_id))
                    except OSError:
                        pass
            except KeyError:
                continue  # deleted while running
