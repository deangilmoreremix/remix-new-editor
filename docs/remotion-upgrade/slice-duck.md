# Slice duck: live-Player ducking no longer collapses into one step

## Cause (read from node_modules, Remotion 4.0.540)
`@remotion/media` `<Audio volume={fn}>` evaluates `fn(frame)` during React render and writes `gainNode.gain.value = x` in a layout effect
(`setVolume`, `index.mjs` ~l.3273 / l.1394). That is one write per RENDERED frame. When the main thread stalls no frame renders, the audio thread keeps
playing at the stale gain, and the whole ramp lands as one step afterwards. The gain node is private to the media player, so it cannot be scheduled from outside.

## Fix (live Player only; export untouched)
- `preview/audioEnvelope.ts` (pure): samples the plan's gain once per frame (`trackGainAt` / `videoGainAt`, the same functions the export uses) and maps frames to the
  audio clock (`audioSyncAnchor`).
- `preview/LiveEnvelopeAudio.tsx`: decodes the file once, plays it with an `AudioBufferSourceNode` on the Player's own shared `AudioContext` (same anchor, master gain
  and mute), and hands the whole remaining window to the audio thread as one `setValueCurveAtTime`. Re-plans on seek, re-anchor, pause/resume, rate change, and when the mix plan changes.
- `PersonalizationComposition.tsx`: music/voiceover tracks, the cutout/focus audio-only element and the main footage's own sound (plain, cut list, freeze) use it; the footage
  `<Video>` is silenced only while the engine plays that sound.
- Falls back to the previous Remotion `<Audio>` (so nothing regresses) while rendering/exporting, with no audio context, when fetch/decode fails or the file is over 80 MB,
  and with `globalThis.__PZ_LEGACY_LIVE_AUDIO__ = true` (used by the before/after measurement). The export path never reaches the new code.

## Verified (real Chromium 1 headed-less, real Player, audio-thread AudioWorklet tap, `harness/duck.mjs`)
Steady 440 Hz track, plan ducks by 0.7 over 0.5 s before t=4 s (smooth: at most -0.075 per 50 ms bin). Main thread blocked mid-ramp.
| case | main-thread stall | worst drop in any 50 ms bin | ramp bins (expect 10) | time held low (expect 2.0 s) |
|---|---|---|---|---|
| before (Remotion volume fn) | 0 ms | -0.090 | 9 | 2.08 s |
| before | 600 ms | -0.189 (earlier run -0.343) | 18 | 1.65 s |
| before | 1500 ms | -0.274 | 34 | 0.69 s |
| after (envelope) | 0 ms | -0.075 | 10 | 2.02 s |
| after | 600 ms | -0.075 | 10 | 2.02 s |
| after | 1500 ms | -0.075 | 9 | 2.02 s |
Footage's own sound (`VIDEO=1`), 600 ms stall: before -0.258 per 50 ms, after -0.080; level not doubled (steady RMS identical). Transport (`TRANSPORT=1`): paused = silence (0.0000),
seek while paused then play = full level, seek while playing = no silent 10 ms bin. Raw 10 ms samples: `evidence/duck/*.json`.

## Not done / caveats
- Footage whose own `Loop`/freeze "hold" extends the line past the picture keeps Remotion's per-frame volume (its frames are looped frames); the stall step can still occur there.
- A fresh tab still needs a user gesture before any Web Audio plays (browser autoplay policy); Remotion's Player already resumes the shared context on the first click/key.
- Files over 80 MB, or ones the browser cannot decode, play through the old path.
