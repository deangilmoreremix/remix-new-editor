"""Contract tests with a stub synthesiser (no GPU, no models, no Beam). Run: python -m unittest test_worker  (needs fastapi + httpx for the HTTP part)."""
import os
import tempfile
import threading
import time
import unittest

import numpy as np

import engines
from jobs import CANCELLED, DONE, FAILED, JobStore, KeyConflict, Runner, write_wav


def stub_synth(params, path):
    if params["text"] == "boom":
        raise RuntimeError("model exploded")
    if params["text"] == "slow":
        time.sleep(0.4)
    write_wav(path, np.sin(np.linspace(0, 440, 2400)), 24000)


def wait(store, job_id, status, t=3):
    end = time.time() + t
    while time.time() < end:
        if store.get(job_id)["status"] == status:
            return
        time.sleep(0.02)
    raise AssertionError(f"{job_id} never became {status}: {store.get(job_id)}")


class Jobs(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.store = JobStore(self.dir, ttl_seconds=10)
        self.runner = Runner(self.store, stub_synth)

    def test_done_writes_a_real_wav(self):
        j = self.runner.submit({"text": "hi"})
        wait(self.store, j, DONE)
        self.assertGreater(os.path.getsize(self.store.audio_path(j)), 44)

    def test_failure_is_reported(self):
        j = self.runner.submit({"text": "boom"})
        wait(self.store, j, FAILED)
        self.assertIn("model exploded", self.store.get(j)["error"])

    def test_cancel_running_discards_the_audio_and_queued_never_start(self):
        a = self.runner.submit({"text": "slow"})
        b = self.runner.submit({"text": "hi"})
        time.sleep(0.1)
        self.assertEqual(self.runner.cancel(b), CANCELLED)
        self.assertEqual(self.runner.cancel(a), CANCELLED)
        time.sleep(0.7)
        self.assertFalse(os.path.exists(self.store.audio_path(a)))
        self.assertFalse(os.path.exists(self.store.audio_path(b)))

    def test_ttl_sweep_removes_old_jobs_and_leftovers(self):
        j = self.runner.submit({"text": "hi"})
        wait(self.store, j, DONE)
        os.makedirs(os.path.join(self.dir, "leftover"))
        self.store.clock = lambda: time.time() + 100
        self.assertEqual(self.store.sweep(), 2)
        self.assertEqual(os.listdir(self.dir), [])

    def test_ids_cannot_escape_the_jobs_directory(self):
        with self.assertRaises(KeyError):
            self.store.get("../etc")

    def test_replayed_idempotency_key_returns_the_same_job_and_runs_once(self):
        calls = []
        def counting(params, path):
            calls.append(params["text"])
            stub_synth(params, path)
        runner = Runner(self.store, counting)
        p = {"text": "hi", "language": "en"}
        a = runner.submit(p, key="retry-1")
        b = runner.submit(dict(p), key="retry-1")
        self.assertEqual(a, b)
        wait(self.store, a, DONE)
        self.assertEqual(calls, ["hi"])
        self.assertNotEqual(runner.submit(p, key="retry-2"), a)  # another key is another job
        self.assertNotEqual(runner.submit(p), a)                 # no key is never deduplicated
        with self.assertRaises(KeyConflict):
            runner.submit({"text": "other", "language": "en"}, key="retry-1")

    def test_racing_retries_with_one_key_create_one_job(self):
        runner = Runner(self.store, stub_synth)
        ids = []
        ts = [threading.Thread(target=lambda: ids.append(runner.submit({"text": "x", "language": "en"}, key="race"))) for _ in range(8)]
        [t.start() for t in ts]; [t.join() for t in ts]
        self.assertEqual(len(set(ids)), 1)
        self.assertEqual(len([n for n in os.listdir(self.dir)]), 1)


class Contract(unittest.TestCase):
    def test_no_cloning_or_reference_audio_fields(self):
        for eng in ("chatterbox", "qwen3"):
            with self.assertRaises(ValueError):
                engines.clean(eng, {"text": "x", "language": "en", "audio_prompt_path": "a.wav"})
            with self.assertRaises(ValueError):
                engines.clean(eng, {"text": "x", "language": "en", "ref_audio": "a.wav"})

    def test_validation_and_clamping(self):
        c = engines.clean("chatterbox", {"text": " hola ", "language": "es", "exaggeration": 9, "cfg": -1})
        self.assertEqual((c["text"], c["exaggeration"], c["cfg"]), ("hola", 2.0, 0.0))
        with self.assertRaises(ValueError):
            engines.clean("qwen3", {"text": "x", "language": "ar"})  # Qwen3-TTS has no Arabic
        with self.assertRaises(ValueError):
            engines.clean("qwen3", {"text": "x", "language": "en", "speaker": "SomeoneElse"})

    def test_http(self):
        try:
            from fastapi.testclient import TestClient
        except Exception:
            self.skipTest("fastapi/httpx not installed")
        os.environ["SPEECH_WORKER_TOKEN"] = "t0k"
        from service import build_app
        c = TestClient(build_app("qwen3", synth=stub_synth, root=tempfile.mkdtemp()))
        H = {"Authorization": "Bearer t0k"}
        self.assertEqual(c.get("/v1/health").status_code, 401)
        self.assertEqual(c.get("/v1/health", headers={"Authorization": "Bearer nope"}).status_code, 401)
        h = c.get("/v1/health", headers=H).json()
        self.assertEqual((h["engine"], h["maxChars"]), ("qwen3", 500))
        self.assertEqual(c.post("/v1/jobs", headers=H, json={"text": "x" * 501, "language": "en"}).status_code, 422)
        self.assertEqual(c.post("/v1/jobs", headers=H, json={"text": "x", "language": "en", "ref_audio": "u"}).status_code, 422)
        jid = c.post("/v1/jobs", headers=H, json={"text": "hi", "language": "en", "speaker": "Ryan", "instruct": "Very happy."}).json()["id"]
        for _ in range(100):
            if c.get(f"/v1/jobs/{jid}", headers=H).json()["status"] == "done":
                break
            time.sleep(0.03)
        r = c.get(f"/v1/jobs/{jid}/audio", headers=H)
        self.assertEqual((r.status_code, r.headers["content-type"], r.content[:4]), (200, "audio/wav", b"RIFF"))
        K = {**H, "Idempotency-Key": "k-1"}
        first = c.post("/v1/jobs", headers=K, json={"text": "again", "language": "en"})
        again = c.post("/v1/jobs", headers=K, json={"text": "again", "language": "en"})
        self.assertEqual((first.status_code, again.status_code, first.json()["id"] == again.json()["id"]), (202, 202, True))
        self.assertEqual(c.post("/v1/jobs", headers=K, json={"text": "different", "language": "en"}).status_code, 409)
        self.assertEqual(c.post("/v1/jobs", headers={**H, "Idempotency-Key": "bad key!"}, json={"text": "x", "language": "en"}).status_code, 422)
        self.assertEqual(c.delete(f"/v1/jobs/{jid}", headers=H).json()["status"], "done")
        self.assertEqual(c.get(f"/v1/jobs/{jid}", headers=H).status_code, 404)


if __name__ == "__main__":
    unittest.main()
