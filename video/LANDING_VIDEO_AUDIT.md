# Video audit of smartvid.app and where the 48 studio reels go

Audit date: from the live page (headless browser, scrolled end to end) plus the code on `origin/develop`.

## A. Videos on the live landing page today (top to bottom)
| # | Section | What is there | Type |
|---|---|---|---|
| 1 | Top hero ("Create Anything. Personalize Everything.") | 1 generated sample clip | autoplay muted loop |
| 2 | Hero headline ("Create Cinematic Personalized AI Videos...") | `a-hero-loop` (webm + poster) | autoplay muted loop, 18 s |
| 3 | "36 AI Creative Apps" strip | none | images only |
| 4 | Hook ("Stop buying scattered AI tools") | none | text |
| 5 | "One demo. Every business made the star." | 9 generated personalised clips | autoplay muted loops |
| 6 | "Endless ways to make one video yours." | 12 caption-look clips | autoplay muted loops |
| 7 | Product demo ("See the whole platform in under a minute") | `b-feature-reel` | click-to-play player |
| 8 | Timeline Editor demos | 1 click-to-play player + 17 images | click-to-play |
| 9 | "Inside The AI Video Agency Studio Platform" (six engines) | 6 loops: c01 prompt, c11c effects, c06 director, c10 lip sync, c13 video agent, c12 templates | autoplay muted loops, ~7 s |
| 10 | "60+ AI Features" guide list | links only | no video |
| (code) | Apps grid, Studio demos (tour picker), Workflow steps | Apps grid and Workflow carry per-app loops (c01..c12); Studio demos is a click-to-play picker of the narrated tours | mixed |

## B. Other video that already exists (do not duplicate)
- Narrated studio tours, 54 studios, 54-190 s each, captioned, hosted in Supabase storage (`src/data/guideVideos.json`). Shown in the Studio demos picker and on each `/guides/<studio>` page.
- Per-guide "extra videos" list (`src/data/featureVideos.json`): a ready-made slot on any guide page for more videos.
- Hover preview clips on the guide tiles (`clipPreview.js`).

## C. Where the new reels fit
The 48 reels are silent, music-timed, 45-57 s step-by-step walkthroughs. They are too long for autoplay loops, so:
1. **Studio demos section** (landing): add each landing studio's reel as the "Watch the 50-second reel" option next to its narrated tour. 15 landing studios first.
2. **Every `/guides/<studio>` page** (the demo pages): add the reel through `featureVideos.json`, above the tour. All 48 map to a guide slug.
3. **Product demo and Timeline demo sections**: keep `b-feature-reel`; add the Timeline reel to the Timeline Editor demos.
4. **Six engines + Apps grid loops (autoplay)**: cut an 8 s loop from the result chapter of the matching reel instead of the old idle-page clips.
5. Leave sections 1, 5 and 6 alone (generated showcase clips and caption looks).

## D. Hosting
48 reels x ~10 MB is too heavy for the repo or the Netlify deploy. Re-encode to about 3-4 MB (720p) and host in the same Supabase `tour-videos` bucket as the tours, then reference by URL.
