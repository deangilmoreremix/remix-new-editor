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
| V4 | oto3 /oto3/ | AI Agent Studio, $97 | 12-13 min | tours 6 min, reels 3 min |
| V5 | oto4 /oto4/ | Ultimate Editing & Viral, $127 | 12-13 min | 3 min of reels plus 55 min of timeline clips |
| D1 | oto1 /ds1/ | $57 once, or $9.97/mo | 10 min | from V2 |
| D2 | oto2 /ds2/ | $147 once, or $29.97/mo | 10 min | from V3 |
| D3 | oto3 /ds3/ | $67 once, or $14.97/mo | 12 min | from V4 |
| D4 | oto4 /ds4/ | $97 once, or $19.97/mo | 12 min | from V5 |
| B1 | bundles /bundle/ | Complete lifetime bundle, $397 | 45 min webinar replay | from V1-V5 |

Every main and downsell video is 10-15 minutes, OTO3 and OTO4 included.
About 155 minutes in total. A $49.97/mo ending for /monthly/ can be cut from B1.

### Downsells
Same product and demonstrations as the upgrade, with a new opening ("not ready for the
full price?") and a new offer section. The offer section states, as the page does, that
the lower price has lower cloud allowances and that monthly access ends on cancellation.

### Bundle webinar replay
Welcome and agenda; the workflow end to end; one segment per offer (front end, then
upgrades 1-4) reusing V1-V5 footage; offer stack ($545 bought separately, $397 bundled);
questions from the page FAQ; close. No staged live chat, attendee counts or countdowns.

## Approaches
1. **Screen-footage VSL (picked as recommendation).** AI voiceover over the completed
   product videos, with new text and price cards. Uses the `hybrid` pipeline.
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
| assets | asset-director | .agents/skills: text-to-speech, elevenlabs, music | yes |
| edit | edit-director | creative/video-editing, sound-design | no |
| compose | compose-director | meta/bespoke-composition, .agents/skills/hyperframes*, ffmpeg | no |
| publish | publish-director | subtitles, chapters, poster | yes |

## Conversion structure (timings for 13 min)
These are sales letters, not tours. Footage is proof for a claim, never the subject.

| Time | Beat | Job | Footage |
|------|------|-----|---------|
| 0:00-0:30 | Hook | A finished result and one promise | personalized before/after clips |
| 0:30-2:00 | Problem and cost of doing nothing | Lost time, tool switching, generic videos | studio clips plus on-screen words |
| 2:00-3:00 | The new way | Name the offer and what changes | platform tour, reels |
| 3:00-8:30 | Three or four "so you can" blocks | Outcome, then proof, then who pays for that work | studio tours and reels |
| 8:30-9:00 | Feature wall | Show the breadth; audited features not listed in the blocks above scroll by here | reel montage |
| 9:00-10:30 | Value stack and price | What you get, then the price; soft call to action | studio thumbnails in motion |
| 10:30-12:00 | Objections | Page FAQ: skill, time, fit, what is included | short clips answering each |
| 12:00-13:00 | Close | Two choices, recap, call to action | best results |

- Calls to action: one light mention near 3:00, then at the price and at the close.
- Every block ends on a benefit, not a button name. Tour captions name controls, so
  crop or cover them where the voiceover is selling.
- Change the picture every 5-10 s in the first 3 minutes.
- V1 gets two alternative 30 s hooks, so the page can test them.
- Proof is the product's own output. No testimonials were found on the sampled pages.

## Clip rule
Every product shot comes from a completed video: reels, tours, timeline clips, promos,
personalized clips and the walkthrough picture. The only new material is voiceover,
music and the text, price and feature cards. The clip log lists the source file of each
shot. No new recording, stock footage or generated clips.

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

### Feature tours (every offer)
The public `tour-videos` bucket holds a full tour per studio (base URL in
`src/data/guideVideos.json`): silent, 1440 wide, captions burned in. About 80 minutes
across the five offers. These are the backbone, with reels for openings and montages.
Their scripts (`scripts/guide-videos/narration/`) are the starting voiceover text.

This replaces the earlier "OTO3 gap": tours, reels and timeline clips are enough for
all offers, so no new recording is planned.

## Feature coverage rule
See `2026-12-28-smartvid-vsl-feature-audit.md`: 914 features (147 front end, 319 OTO1,
302 OTO2, 53 OTO3, 93 OTO4). Every one appears in its offer video. The main ones are
demonstrated and narrated; the rest appear as on-screen feature lists beside the
footage of their studio. Downsells carry the same list. A script is not approved until
every box in its section is ticked. 28 entries mention keys, providers or credits and
are reworded. Studio notes and limitations are checked before a claim is made.

Director (OTO3) needs a video loaded from the Render studio, which is not listed in any
offer. Confirm buyers have it before the video shows Director.

## Tools and budget
- The tours are silent, so the five main videos need voiceover nearly throughout.
  Downsells and the bundle reuse that audio. Estimate: about 76,000 ElevenLabs credits
  against about 74,000 left, which is not enough. Buy more, wait for the reset, or
  use OpenAI TTS for drafts.
- Music: ElevenLabs or Pixabay, ducked under speech, final loudness -14 LUFS.
- Render: HyperFrames (installed) or Remotion (needs install). Recommendation: HyperFrames.
- No generated video clips. Any paid generation is quoted first.

## Order of work
1. Clip log: every feature mapped to a clip, with key/credit screens marked.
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

## Conversion blockers on the pages
- No checkout link is configured, so a call to action cannot sell yet.
- The refund policy page is a placeholder. The videos promise no guarantee. An approved
  one would be the strongest single addition to the offer section.
- Real customer results, with permission, would be the next strongest.

## Note on cost disclosure
The pages state that AI provider charges are billed separately. The videos will not
mention it, by the owner's choice; a viewer who only watches will not learn it there.

## Open decisions
1. Lengths: keep as tabled (recommended), or stretch V3 (302 features) to 15 minutes.
2. Voice credits: top up, wait for the reset, or use OpenAI TTS for part.
3. Voiceover only (recommended) or presenter; HyperFrames (recommended) or Remotion.
