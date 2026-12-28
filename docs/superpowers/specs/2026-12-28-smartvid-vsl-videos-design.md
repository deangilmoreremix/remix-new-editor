# SmartVideo AI long-form VSLs: production plan (draft, awaiting approval)

## Intent
One 10-15 minute video sales letter (VSL), with b-roll, for each sales page of the
SmartVideo AI funnel, made with the OpenMontage pipeline and skills in this repo.
Assumed goal: more buyers on each page.

## Videos
| # | Page | Offer / price on page | Studios | Target |
|---|------|-----------------------|---------|--------|
| V1 | smartvideo-ai-frontend | Create & Personalize, $47 | 11 | 13-14 min |
| V2 | smartvideo-ai-oto1 /oto1/ | Create & Publish, $77 | 21 | 14 min |
| V3 | smartvideo-ai-oto2 /oto2/ | Marketing & Client Acquisition, $197 | 9 | 13 min |
| V4 | smartvideo-ai-oto3 /oto3/ | AI Agent Studio, $97 | 3 | 10 min |
| V5 | smartvideo-ai-oto4 /oto4/ | Ultimate Editing & Viral, $127 | 3 | 10 min |

About 60 minutes of finished video. Not in scope unless asked: 2-3 minute downsell
videos (ds1 $57, ds2 $147, ds3 $67, ds4 $97), bundle ($397) and monthly ($49.97/mo).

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
| 2:00-3:00 | The mechanism: bring your own AI keys, pay once; what is free and what the provider bills |
| 3:00-8:30 | Demonstrations in 3-4 chapters of real screens, each ending on a business use |
| 8:30-10:00 | A worked example from start to finish |
| 10:00-11:30 | Offer stack, price, what is and is not included |
| 11:30-13:00 | Objections (from the page FAQ), recap, call to action |

Pattern change every 45-90 s; 150-160 words per minute (about 2,000 words per 13 min).

## Angle per video
- V1: "Make and personalize marketing videos without paying credits per video."
  Demos: personalization modal, captions and speech, templates, lead and brand finder.
- V2: "One workspace from idea to published post." Group the 21 studios into Create,
  Characters & Voice, Edit & Enhance, Publish. Show 6-8 in depth, the rest in a montage.
- V3: "Find a business, make it the star of a video, follow up." One prospect carried
  through Lead Finder, Personalizer, Video Pages, outreach. No income claims.
- V4: "A production team of agents." Director, Motion Director, Animation Agent, one job each.
- V5: "Full creative control." Timeline Editor, Workbench, Smart Video Viral.
- V2-V5 open with "you already have X, here is the gap" and end with yes/no choices.

## Footage and b-roll (about 70% product, 20% graphics, 10% stock)
- Already in the repo: `public/guide-reels` (49 clips, 42 min), `public/landing-videos`
  (53, 25 min), `public/guides` (11, 15 min), `public/promo-videos` (4, 16 min).
- On the live pages: personalized before/after clips and an 11.7 min walkthrough (a
  how-to, not a sales letter; reusable for b-roll).
- Gaps: record at 1080p with Playwright on the QA test account. Many clips are 720p.
- Stock: Pexels, for problem and lifestyle moments only.

## Tools and budget
- Voice: ElevenLabs connector, one voice for all five. About 74,000 credits are left this
  cycle; five scripts need roughly 55,000, leaving little for retakes. This runs outside
  the pipeline's own TTS tool, so log it in `decision_log`. OpenAI TTS is the fallback.
- Music: ElevenLabs or Pixabay, ducked under speech, final loudness -14 LUFS.
- Render: HyperFrames (installed) or Remotion (needs `npm install` in `remotion-composer`).
  AGENT_GUIDE requires your choice. Recommendation: HyperFrames.
- No generated video clips by default. Any paid generation is quoted first.

## Order of work
1. Approve this plan and the open decisions.
2. V1 brief and script. You approve the words before any audio is made.
3. V1 60-90 s sample (hook plus one demo) to lock voice and look.
4. V1 full render. Then reuse its opening/offer system for V2, V3, V4, V5.
5. Each: 1080p MP4, captions, chapters, poster, script file, in `projects/<name>/`.

## Before these go live
- The pages say "This site is a preview: checkout, legal terms and infrastructure
  allowances are pending owner approval", and the checkout link is not configured.
  Prices in the videos could change. Confirm them before rendering offer sections.
- No invented testimonials, user counts, earnings, guarantees or scarcity. Show the $47
  "coupon from $67" only if it is real. State that provider API costs are extra.
- Personalized demo businesses are labelled as examples.
- The landing page sources are not in this repo, so embedding the videos needs access to
  those sites.

## Blockers to clear
- Pexels rejected the saved key (401). Fix it, or b-roll uses Pixabay or generated stills.
- Remotion is not installed (only matters if picked).

## Open decisions
1. Voiceover only (recommended) or presenter.
2. HyperFrames (recommended) or Remotion.
3. OTO3/OTO4 at 10 minutes (recommended; only three studios each) or longer.
4. Downsell and bundle videos too, or later.
