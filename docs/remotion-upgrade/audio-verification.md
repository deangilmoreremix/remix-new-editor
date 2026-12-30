# Audio verification (real exported MP4s)

Everything below was measured on MP4 files written by the production `exportPersonalizedVideo` (Remotion `renderMediaOnWeb`, headless Chromium, H.264 + AAC, 1920x1080, 30 fps, 150 frames = 5.000 s) and then decoded with `ffmpeg` to 48 kHz PCM. Tones are generated with ffmpeg (`harness/avcap/gen-test-audio.sh`), so every expected value is known. Amplitudes come from a Goertzel filter on the decoded PCM (`harness/avcap/env.py`); onsets from a 2 ms RMS window (`harness/avcap/analyze.py`). Raw tables: `evidence/avcap/audio-measurements.txt`; driver: `harness/avexport.mjs` with `harness/avcap/cases-*.json`; second-pass driver: `harness/secondpass.mjs`.

## Audit of the existing path (`preview/audioMix.ts`, `PersonalizationComposition.tsx`, `webExport.ts`)
Pure frame math (`trackGainAt`, `videoGainAt`, `trackWindow`) drives both the live Player and the export, because each track is a `<Sequence from=startFrame><Audio trimBefore volume={frame => gain}/></Sequence>` of `@remotion/media`. The audit found no timing, fade, mute or solo bug in the measured cases below. Gaps: no volume keyframes, no loop, no ducking (the spec asks for voiceover priority) - added below through the same architecture.

## Results (expected vs measured)
| Case | Setting | Expected | Measured |
|---|---|---|---|
| Presence | music.wav (1 kHz tone amp 0.5, click at file 1.000 s), volume 1 | audio present; tone rms 0.3536; click at 1.000 s | AAC track present, rms 0.3535, click onset 0.999 s (error 1 ms, frame = 33.3 ms) |
| Start + trim + volume | start 1.0 s, skip 0.5 s, volume 0.5 | click at 1.0 + (1.0 - 0.5) = 1.500 s; amplitude x0.5 | onset 1.499 s; amplitude 0.1768 rms (= 0.5 x 0.3535) |
| Source video sound | video's own 600 Hz tone (amp 0.5) + 3 kHz click at 0.500 s | tone 0.5; click at 0.500 s | 0.495-0.498; click found at 0.498 s |
| Fade in / out | fadeIn 1 s, fadeOut 1 s on amp 0.5 | linear 0 -> 0.5 over 0-1 s, 0.5 -> 0 over 4-5 s | 0.054, 0.179, 0.304, 0.429 then 0.500 (0.25 s windows; ramp slope 0.125 per 0.25 s as expected; first window includes AAC start-up); fade-out 0.445, 0.321, 0.195, 0.071, 0.000 |
| Mute | track muted | silence | 0.000 in every window |
| Play length | start 1 s, length 2 s, fadeOut 0.5 s | plays 1-3 s, ramp 2.5-3 s, silent after | 0.500 at 1-2.5 s, 0.267 (ramp) in 2.5-3 s, 0.000 after |
| Two tracks | music 0.5 + voiceover 1.0 (400 Hz file tone at 1.5-3.0 s) | music 0.25 throughout, voice 0.5 only 1.5-3.0 s | music 0.249-0.250 throughout; voice 0.499 in 1.5-3.0 s, 0.000 elsewhere |
| Video volume / fade-in / music | videoVolume 0.4, videoFadeIn 1 s, music volume 0.5 | video 0.5 x 0.4 = 0.20 after the 1 s fade; music 0.25 | video 0.047, 0.144, then 0.198; music 0.250 |
| Video muted + music | videoMuted | video 600 Hz absent, music present | 600 Hz 0.000; music 0.249 |
| **Library-animation second pass** | the 'video volume / fade / music' MP4 re-rendered through `exportModel` (the timeline runner library animations use) | identical audio | identical to 3 decimals in every window (0.047 / 0.144 / 0.198 and music 0.250), AAC track kept |
| Loop (new) | 1.5 s file with a click at its start, loop on, 5 s video | clicks at 0, 1.5, 3.0, 4.5 s | 0.000, 1.498, 2.998, 4.498 s |
| Volume points (new) | points 0:1, 2:0.2, 4:1 on amp 0.5 | V-shaped level, minimum 0.1 at 2 s | 0.453 -> 0.153 (1.5-2.0 s window) -> 0.146 (2.0-2.5 s) -> 0.500 at 4 s |
| Ducking (new) | music vol 1 under a voiceover heard 1.5-3.5 s, level 0.3, attack 0.3 s, release 0.6 s | music 0.5 -> 0.15 by 1.5 s, back to 0.5 by 4.1 s | 0.500 until 1.0 s, 0.315 (ramp) at 1.25 s, 0.150 from 1.5 to 3.25 s, 0.213/0.357/0.483 at 3.5/3.75/4.0 s, 0.500 at 4.25 s; the same mix without ducking stays 0.499 |

## What changed
* `preview/audioMix.ts`: optional `loop`, `volumeKeys` (seconds from the track start, linear), `fileDuration`; mix-level `audioDuck` (`enabled`, `level`, `attack`, `release`); pure `volumeKeyGain`, `duckGainAt`, `normalizeVolumeKeys`, `normalizeAudioDuck`; `trackGainAt` takes an optional mix argument and multiplies in the keys and the duck. Old saved projects have none of these fields and are unchanged (covered by tests).
* `PersonalizationComposition.tsx`: passes `loop` and the mix to the per-track gain (3 lines). `presets.ts` / `types.ts`: normalize and type `audioDuck`.
* `guided/AudioPanel.tsx`: Loop checkbox and a "Volume points" field (`0:1, 2:0.3`) per track; "Lower music under the voiceover" toggle with a level slider (only when a voiceover and music exist); the waveform's file length is stored so ducking ends with the voiceover file. The waveform strip already existed.
  * Superseded in the Smart Speech release: the Audio panel now shows ONE ducking control (the measured one: depth, fade down, fade back). A project saved with `audioDuck` still loads and ducks the same way; the control shows it as `level` -> depth (0.3 -> 70 %), and the first edit moves it to `ducking` and drops `audioDuck` (`audioMix.ts duckingFromLegacy / effectiveDucking`, test `audioDuckingConsolidated.test.ts`).
* Ducking is computed from the voiceover's window (start, length or file length), not from its waveform: a voiceover with long silences still ducks the music for its whole window. Said plainly so nobody expects speech detection.

## Not verified / limits
* Library-animation pass: only the audio carry-through was measured (the pass re-rendered a real MP4 with no overlay layers). The animation catalog is fetched from GitHub at render time (`BlockClip.jsx`), which this sandbox blocks (`refused: source does not match the pinned sha256`), so a real animation could not be drawn. An intro/outro offset was not measured.
* Tracks start counting from the beginning of the video, after any opening scene (they live inside the video's own sequence); that is existing behaviour and was not changed.
* Browsers: Chromium only. AAC adds about 13 ms of tail (5.013 s audio vs 5.000 s video) and a start-up ramp in the first AAC frame; measured onsets are within 1-2 ms.
* Loop was verified for a 1.5 s file over 5 s; a file with a long silent lead-in or a track whose `length` ends mid-loop was not.
* Live preview audio playback was not heard (no audio device); the preview uses the same `volume` callbacks, proven by unit tests (`preview/__tests__/audioMix.test.ts`), not by listening.
