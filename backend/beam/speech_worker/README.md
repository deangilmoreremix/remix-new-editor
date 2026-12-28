# Smart Speech worker (Chatterbox, Qwen3-TTS) on Beam

Neither model has a browser build, so Smart Speech can call an on-demand GPU worker that **you** deploy to **your** Beam workspace.
Nothing here is deployed by the app, and the app never calls it unless the person turns it on in the Smart Speech window and approves each job.

Two deployments, because the engines pin conflicting `transformers` versions: `chatterbox_app.py` (ResembleAI Chatterbox multilingual, 23 languages, exaggeration + cfg) and `qwen3_app.py` (Qwen3-TTS 1.7B CustomVoice, 9 built-in speakers, 10 languages, free-text style instruction).
Only built-in voices are exposed. Reference audio and voice cloning are not offered; the service rejects any such field.

## Deploy (costs money: needs the owner's approval)

```bash
pip install beam-client && beam configure default --token <beam token>
beam secret create SPEECH_WORKER_TOKEN <a long random string>      # the app asks for this same string
export ALLOWED_ORIGINS=https://smartvid.app USD_PER_HOUR=<your GPU rate>   # USD_PER_HOUR drives the cost shown before each job
cd backend/beam/speech_worker
beam deploy chatterbox_app.py:web
beam deploy qwen3_app.py:web
```

Defaults: GPU `A10G` (`SPEECH_WORKER_GPU`), scale to zero, at most one container, 180 s keep-warm, jobs deleted after 1 h (`JOB_TTL_SECONDS`) or when the app finishes or cancels them.
Model weights (a few GB each) download on the first job into the `smart-speech-models` volume; the first job is slow and billed.
The app is public to Beam (`authorized=False`) and checks the bearer token itself, because a browser preflight carries no token. Set `BEAM_AUTHORIZED=1` only after confirming Beam lets the preflight through.
Unauthenticated hits can still wake the container, so keep the URL private.

Then in Smart Speech: Worker voices, paste each deployment URL and the token, tick "Turn on".

## Check a deployment, then tear it down

```bash
python smoke_test.py <chatterbox url> <token> --language en --out chatterbox.wav
python smoke_test.py <qwen3 url> <token> --language en --voice Ryan --out qwen3.wav
```

Each run sends one short line, saves the audio, prints the GPU time and (when `USD_PER_HOUR` was set at deploy time) its cost, and deletes the job.
Listen to the file, or give it to the Whisper check in `scripts/speech-live/` to hear it back.

Tear down when finished, so nothing keeps billing: `beam deployment list`, then `beam deployment stop <id>` and `beam deployment delete <id>` for each.
Remove the stored weights with `beam volume delete smart-speech-models` (they download again on the next first job).

## Test without a GPU

`python -m unittest test_worker` (stub synthesiser; needs `numpy`, `fastapi`, `httpx`).
