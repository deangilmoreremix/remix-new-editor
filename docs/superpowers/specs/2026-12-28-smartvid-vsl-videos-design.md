# SmartVideo AI long-form sales videos: production plan (draft, awaiting approval)

## Intent
Long sales videos for every offer in the SmartVideo AI funnel, built mainly from video
content already made, with the OpenMontage pipeline. Assumed goal: more buyers.

## Rules set by the owner
- Do not mention using your own API keys. It is not the selling point.
- Use the video content already completed. New footage only where none exists.
- Downsells and the bundle get long videos too. The bundle becomes a webinar replay.

It follows that no script says "no credits", "no extra costs", "unlimited" or "free
generation". Without the key explanation those would mislead.

## Videos
| # | Page | Offer / price on page | Target | Finished footage available |
|---|------|-----------------------|--------|----------------------------|
| V1 | frontend | Create & Personalize, $47 | 13 min | ample |
| V2 | oto1 /oto1/ | Create & Publish, $77 (21 studios) | 14 min | 17 min of studio reels |
| V3 | oto2 /oto2/ | Marketing & Client Acquisition, $197 | 13 min | about 17 min |
| V4 | oto3 /oto3/ | AI Agent Studio, $97 | 10 min | **about 3 min: gap** |
| V5 | oto4 /oto4/ | Ultimate Editing & Viral, $127 | 10 min | 3 min of reels plus 55 min of timeline clips |
| D1 | oto1 /ds1/ | $57 once, or $9.97/mo | 10 min | from V2 |
| D2 | oto2 /ds2/ | $147 once, or $29.97/mo | 10 min | from V3 |
| D3 | oto3 /ds3/ | $67 once, or $14.97/mo | 10 min | from V4 |
| D4 | oto4 /ds4/ | $97 once, or $19.97/mo | 10 min | from V5 |
| B1 | bundles /bundle/ | Complete lifetime bundle, $397 | 45 min webinar replay | from V1-V5 |

About 145 minutes in total. A $49.97/mo ending for /monthly/ can be cut from B1.

### Downsells
Same product and demonstrations as the upgrade, with a new opening ("not ready for the
full price?") and a new offer section. The offer section states, as the page does, that
the lower price has lower cloud allowances and that monthly access ends on cancellation.

### Bundle webinar replay
Welcome and agenda; the workflow end to end; one segment per offer (front end, then
upgrades 1-4) reusing V1-V5 footage; offer stack ($545 bought separately, $397 bundled);
questions from the page FAQ; close. No staged live chat, attendee counts or countdowns.

## Approaches
1. **Screen-footage VSL (picked as recommendation).** AI voiceover over real product
   recordings, animated sales graphics and b-roll. Uses the `hybrid` pipeline.
   Honest and cheap; no on-camera face.
2. **Presenter VSL.** An avatar or filmed host (`avatar-spokesperson`). More personal;
   the repo registry shows no avatar provider configured.
3. **Fully generated explainer** (`animated-explainer`). Fast, but shows less of the
   real product, which is weak for selling software.

## Skills and stages
Read `AGENT_GUIDE.md` first. Every video runs the `hybrid` pipeline, each stage with
its director in `skills/pipelines/hybrid/`, a checkpoint and `skills/meta/reviewer.md`.

| Stage | Director | Also uses | Your approval |
|-------|----------|-----------|---------------|
| idea (brief, angle) | idea-director | creative/storytelling, meta/creative-intake | yes |
| script | script-director | creative/long-form, meta/voice-performance-director | yes |
| scene_plan | scene-director | creative/broll-planning, meta/taste-direction | yes |
| assets | asset-director | .agents/skills: text-to-speech, elevenlabs, music, playwright-recording | yes |
| edit | edit-director | creative/video-editing, sound-design | no |
| compose | compose-director | meta/bespoke-composition, .agents/skills/hyperframes*, ffmpeg | no |
| publish | publish-director | subtitles, chapters, poster | yes |

## Structure of every VSL (timings for 13 min)
| Time | Beat |
|------|------|
| 0:00-0:30 | Hook: the result on screen, then the cost of credits / tool switching |
| 0:30-2:00 | Problem, plus a first proof (before/after) |
| 2:00-3:00 | The mechanism: one workspace, from a business to a finished, personalized video |
| 3:00-8:30 | Demonstrations in 3-4 chapters of real screens, each ending on a business use |
| 8:30-10:00 | A worked example from start to finish |
| 10:00-11:30 | Offer stack, price, what is and is not included |
| 11:30-13:00 | Objections (from the page FAQ), recap, call to action |

Pattern change every 45-90 s; 150-160 words per minute (about 2,000 words per 13 min).

## Angle per video
- V1: "Make and personalize professional marketing videos for any business."
  Demos: personalization modal, captions and speech, templates, lead and brand finder.
- V2: "One workspace from idea to published post." Group the 21 studios into Create,
  Characters & Voice, Edit & Enhance, Publish. Show 6-8 in depth, the rest in a montage.
- V3: "Find a business, make it the star of a video, follow up." One prospect carried
  through Lead Finder, Personalizer, Video Pages, outreach. No income claims.
- V4: "A production team of agents." Director, Motion Director, Animation Agent, one job each.
- V5: "Full creative control." Timeline Editor, Workbench, Smart Video Viral.
- V2-V5 open with "you already have X, here is the gap" and end with yes/no choices.

## Footage: completed content first
- `public/guide-reels`: 49 narrated studio reels, about 50 s each. The backbone.
- `public/timeline-demo`: 72 silent clips, 55 min (timeline, director stage, publishing).
- `public/guides`, `public/promo-videos`, `public/landing-videos`: tours, promos, loops.
- Live pages: personalized before/after clips and the 11.7 min walkthrough.

Key mentions to cut or cover: the walkthrough narration talks about credits and API keys,
so use its picture only. Skip `settings-api-keys.mp4`, and crop or skip the
`director-llm-picker` tooltip. In the reels' scripts, trim the website-builder
"provider keys" line and the lines about credits in personalizer and zack-d-studio.
Every chosen clip gets a frame check for key or credit screens.

Stock footage is not needed. Many clips are 720p; deliver at 1080p and accept some
softness. Reel narration is kept where it reads well; its voice must match the new one.

### OTO3 gap
Only the director, motion-director and video-agent reels and a few short loops exist.
The `director-*` timeline clips show the Timeline Editor's Director stage, not confirmed
to be the OTO3 studio. Choices: record about 6 minutes of the three agent studios
(recommended), or make V4 and D3 about 5 minutes from what exists.

## Tools and budget
- New voiceover only for openings, bridges, offers and closes, about 7,600 words or
  43,000 ElevenLabs credits (estimate). About 74,000 are left this cycle. Voicing all
  145 minutes afresh would not fit. OpenAI TTS is the fallback.
- Music: ElevenLabs or Pixabay, ducked under speech, final loudness -14 LUFS.
- Render: HyperFrames (installed) or Remotion (needs install). Recommendation: HyperFrames.
- No generated video clips. Any paid generation is quoted first.

## Order of work
1. Clip log: every finished clip mapped to a video, with key/credit screens marked.
2. V1 script, then a 60-90 s sample. Approve voice and look.
3. V1-V5 in turn, then D1-D4, then B1.
4. Each: 1080p MP4, captions, chapters, poster, script file, in `projects/<name>/`.

## Before these go live
- The pages say "This site is a preview: checkout, legal terms and infrastructure
  allowances are pending owner approval", and the checkout link is not configured.
  Prices in the videos could change. Confirm them before rendering offer sections.
- No invented testimonials, user counts, earnings, guarantees or scarcity. Show the $47
  "coupon from $67" only if it is real. State that provider API costs are extra.
- Personalized demo businesses are labelled as examples.
- The landing page sources are not in this repo, so embedding the videos needs access to
  those sites.

## Note on cost disclosure
The pages state that AI provider charges are billed separately. The videos will not
mention it, by the owner's choice; a viewer who only watches will not learn it there.

## Open decisions
1. OTO3: record new footage (recommended) or make V4 and D3 shorter.
2. Voiceover only (recommended) or presenter; HyperFrames (recommended) or Remotion.
