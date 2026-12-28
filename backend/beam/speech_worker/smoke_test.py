"""Check a deployed Smart Speech worker end to end and print what it cost in GPU time.

    python smoke_test.py <worker url> <token> [--language en] [--voice Ryan] [--out sample.wav]

Standard library only. One short line is sent (about 60 characters), so one run is a few cents of GPU time plus the cold start.
It does the same calls the app does: GET /v1/health, POST /v1/jobs, poll the job, GET the audio, DELETE the job.
Exit code 0 only when a real WAV (PCM, more than a second long, not silent) came back.
"""
import argparse
import json
import struct
import sys
import time
import urllib.error
import urllib.request

LINE = {
    "en": "Hello Alex, this video was made just for you.",
    "es": "Hola Alex, este video fue hecho solo para ti.",
    "de": "Hallo Alex, dieses Video wurde nur für dich gemacht.",
    "fr": "Bonjour Alex, cette vidéo a été faite pour vous.",
    "ja": "こんにちは、アレックスさん。この動画はあなたのために作りました。",
    "zh": "你好，亚历克斯，这个视频是专门为你制作的。",
}


def call(base, token, path, method="GET", body=None, raw=False):
    req = urllib.request.Request(base + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Authorization": f"Bearer {token}", **({"Content-Type": "application/json"} if body is not None else {})})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            data = r.read()
            return data if raw else json.loads(data or b"{}")
    except urllib.error.HTTPError as e:
        raise SystemExit(f"{method} {path} -> HTTP {e.code}: {e.read()[:300].decode(errors='replace')}")


def wav_stats(data):
    if data[:4] != b"RIFF" or data[8:12] != b"WAVE":
        return None
    ch, rate, bits = struct.unpack("<HIxxxxxxH", data[22:36])
    i = data.find(b"data")
    pcm = data[i + 8:]
    n = len(pcm) // (bits // 8)
    if bits != 16 or not n:
        return {"seconds": 0, "peak": 0}
    s = struct.unpack(f"<{n}h", pcm[: n * 2])
    return {"seconds": round(n / ch / rate, 2), "peak": max(abs(x) for x in s) / 32768}


def main():
    a = argparse.ArgumentParser()
    a.add_argument("url")
    a.add_argument("token")
    a.add_argument("--language", default="en")
    a.add_argument("--voice", default="Ryan")
    a.add_argument("--out", default="sample.wav")
    a = a.parse_args()
    base = a.url.rstrip("/")
    t0 = time.time()
    h = call(base, a.token, "/v1/health")
    t_health = time.time() - t0
    print(f"health ok in {t_health:.1f}s: engine={h['engine']} gpu={h.get('gpu')} usdPerHour={h.get('usdPerHour')} maxChars={h['maxChars']} languages={len(h['languages'])}")
    body = {"text": LINE.get(a.language, LINE["en"]), "language": a.language}
    body.update({"exaggeration": 0.5, "cfg": 0.5} if h["engine"] == "chatterbox" else {"speaker": a.voice})
    t1 = time.time()
    job = call(base, a.token, "/v1/jobs", "POST", body)["id"]
    status = {}
    while time.time() - t1 < 600:
        time.sleep(1.5)
        status = call(base, a.token, f"/v1/jobs/{job}")
        if status["status"] in ("done", "failed", "cancelled"):
            break
    gen = time.time() - t1
    if status.get("status") != "done":
        call(base, a.token, f"/v1/jobs/{job}", "DELETE")
        raise SystemExit(f"job ended as {status.get('status')}: {status.get('error')}")
    audio = call(base, a.token, f"/v1/jobs/{job}/audio", raw=True)
    call(base, a.token, f"/v1/jobs/{job}", "DELETE")
    open(a.out, "wb").write(audio)
    st = wav_stats(audio)
    rate = h.get("usdPerHour")
    cost = f"about ${(t_health + gen) * rate / 3600:.3f} (health + job, at ${rate}/h)" if rate else "unknown (set USD_PER_HOUR when deploying)"
    print(f"job done in {gen:.1f}s, wav {len(audio)} bytes, {st}, GPU time cost {cost}; saved {a.out}")
    if not st or st["seconds"] < 1 or st["peak"] < 0.02:
        raise SystemExit("the audio is missing, too short or silent")
    print("PASS. Delete the deployment when done (see README: Tear down).")


if __name__ == "__main__":
    sys.exit(main())
