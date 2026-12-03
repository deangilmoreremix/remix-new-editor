# Video audit (2026-12-01)

Full list: [`video-inventory.csv`](video-inventory.csv). It has 1,115 rows, one per video, with title, what it shows, duration, resolution, audio track, voice or speech, a transcript sample, location and notes. The total is about 9.9 hours.

## Summary by group

| Group | Videos | Total length | With a voice | Notes |
|---|---:|---:|---:|---|
| Studio tours (hosted, `tour-videos/studios`) | 54 | 101 min | 0 | Captioned screen recordings, 0:30 to 3:10 each, no audio track |
| Topic compilations (`tour-videos/topics`) | 6 | 102 min | 0 | 3 to 28 min each, no audio track |
| Demo reel (`tour-videos/reel`) | 1 | 105 min | 0 | "Watch What You Can Make", no audio track |
| Studio highlight clips (`tour-videos/clips`) | 41 | 5 min | 0 | Audio track present but silent |
| Landing page videos (`public/landing-videos`) | 26 | 20 min | 0 | Hero loop, feature reel, c01–c12 clips, 10 Retarget walkthroughs, social 9:16. 12 have a silent audio track, 11 have none, 3 have music only |
| Academy course clips (`public/academy`) | 47 | 4 min | 3 to verify | Short 5 s clips. The three speech hits have garbled transcripts, so check them by ear |
| Shotcraft shots (current library) | 143 | 11.6 min | 0 | Remotion source, 1920×1080 at 30 fps, renders silent. 12 are flagged "needs its sound" and are meant to be paired with sound effects |
| Shotcraft shots (retired) | 66 | 4.1 min | 0 | Kept so old projects open |
| Template library (hosted AI clips, `demo-template-videos`) | 541 | 183 min | 193 yes, 24 maybe | MiniMax H3, Seedance 2.5 and Zero Lu clips. Speech is generated dialogue, and some clips have sung lyrics |
| Prompt-showcase clips (local copies in `public/media`) | 163 | 52 min | 52 yes, 11 maybe | minimax-h3, seedance-2.5, promptfeed, awesome-seedance, seedance-1 |
| Product demo and sample assets | 11 | 3 min | 5 | **Real narration**: Zack D swallow-gum demo and its beat clips, and the Outreach presenter sample |
| Dev, test and evidence files | 16 | 2 min | 1 | `docs/stage-11/evidence/export-local-ai.mp4` has a generated voiceover |

## Findings

- **No studio tour, topic video, reel or Shotcraft video has a voice.** The tour README says the voiceover is "a separate, later step". The scripts exist in `scripts/guide-videos/narration/`, but no narrated version has been produced.
- **The only videos with deliberate human-style narration** are:
  - the Zack D swallow-gum demo and its clips,
  - `public/media/outreach-sample/presenter.mp4`,
  - `docs/stage-11/evidence/export-local-ai.mp4`.
- **The 26 landing videos are all silent.**
- **Shotcraft shots are Remotion compositions, not rendered files**, so their durations come from each shot's `*_DURATION` frame count at 30 fps. `ClipCardLooping` has no catalogue card.
- **Local and hosted copies overlap.** Many `public/media/*` clips also exist in the hosted template library. They are listed once per location and cross-referenced in the Notes column.
- **Not itemised:** the `uploads` bucket holds about 80 user-uploaded videos. That is customer content, not ours. About 2,400 `ai-viral` catalogue entries are third-party CDN links, and I did not count them as videos we made.
- **Not found:** `public/guides/<slug>/tour.mp4` is not committed. The tours exist only in Supabase storage.

## Method and caveats

- **Duration, resolution and audio stream:** `ffprobe` on every local file and every hosted URL, so these are exact.
- **Voice:** each audio track was decoded and run through a local Whisper model (`base`, with voice-activity filtering). "Yes" means 4 or more words were recognised. "Maybe" means 1 to 3 words.
- **This is automatic detection.** It can read sung lyrics as speech, and it can hallucinate a few words from loud music. Garbled transcripts in the CSV are the ones to check by ear.
- **"What it shows"** comes from the in-repo catalogues (`featureVideos.json`, the demo library registry, the template library) and from filenames where no catalogue entry exists. I did not watch every video.
