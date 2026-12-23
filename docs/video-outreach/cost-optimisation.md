# Cost optimisation

What costs nothing, what can cost money, and what the code does to avoid surprises. Details per service are in `FREE_API_IMPLEMENTATION_INVENTORY.md`. No infrastructure cost was measured anywhere in the repo, so there are no cost figures here.

## Runs free on the person's device

Recording and effects, captions (Whisper), pause removal (Silero VAD), noise removal (RNNoise), editing tools and filters (FFmpeg.wasm), face framing and presenter checks (MediaPipe), thumbnails, GIFs, QR codes, per-contact video render, local voiceovers (Kokoro), the local writer (SmolLM2) and the free template-based suggestions. Model files are one-time downloads after an explicit question, cached in the browser, removable.

## Can cost money, and is asked first

| Item | When it costs | Guard in code |
|---|---|---|
| Deep and Complete research (Scrapling on Beam) | Beam worker time | Asked first; with no Beam settings every scan stays on the free Quick path |
| Cloud voice and voice cloning (MuAPI) | Credits per distinct line | Consent; cached by exact line, voice and speed (`src/lib/outreach/draft.js`) |
| Cloud lip-sync (MuAPI `sync-lipsync`) | Credits per distinct greeting audio | Cost confirm shown first (`src/lib/outreach/lipsync.js`) |
| Paid AI writer | Credits | Opt-in, separate from the free writer (`src/lib/outreach/aiWriter.js`) |

Hosting published videos on Supabase storage and Netlify, and bandwidth for model downloads, are real costs that the free features do not remove.

## Ways the code avoids repeat spend

- Campaign video is stored once and reused for every prospect; running a batch twice starts nothing new.
- Voice and capture results are cached; retrying one prospect redoes only that prospect.
- Device presets (Light, Balanced, Best) choose smaller files and fewer frames on weaker devices (`src/lib/outreach/perfPresets.js`).
- The 300-contact scale run made no paid call with lip-sync off (`tests/e2e/outreach-scale/outreach-scale.spec.js`), and the production smoke spec listens to every request and checks that no paid host is contacted (`tests/e2e/outreach-scale/outreach-production.spec.js`).

## Open items

- Voiceover licence sign-off before shipping local voices (`FREE_API_LICENSE_MATRIX.md`, LM-02).
- Free eye-contact correction and in-browser lip-sync do not exist; the paid lip-sync is the only working path.
- FFmpeg's core is loaded from unpkg at run time; there is no recorded decision to bundle it.
