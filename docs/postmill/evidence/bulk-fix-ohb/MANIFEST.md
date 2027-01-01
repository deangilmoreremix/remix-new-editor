# Manifest: bulk-fix-ohb (2026-12-30, local rig, not live)

Read README.md first. Files:

| File | What it is |
| --- | --- |
| 01..02 | reload mid "render all": history right after the reload (3 rendered, 7 resuming) and the finished 10 of 10 |
| 03..05 | render 3, reload, panel "Render next 7"; Open project opens the editor on the saved row |
| 06..10 | bad-logo row failed, cancel mid-batch, history after reload (cancelled rows wait), panel Retry, Open project |
| contact-sheet-*.jpg | labelled frames of every final MP4 (two per file) for the three runs |
| ffprobe-*.json | per-file ffprobe (h264 + aac, size, fps, duration), `ffmpeg -xerror` decode result, volume, tile and corner colour checks |
| network-audit.txt | per-run host counts and the count of MuAPI/OpenAI/Beam/Anthropic/ElevenLabs requests (0) |
| s3-*.log, s3b-*.log, s6-*.log | driver logs with the upload counts and gaps |

The 40 MP4 files themselves (about 70 MB) stay in the scratch folder of the session and are not committed.
