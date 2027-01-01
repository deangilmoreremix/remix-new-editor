# SmartSocial explainer videos: design spec, shot-card mapping and storyboards

Mode: autonomous free creation (video-shotcraft). Six videos, each rendered for two apps: SmartVideo AI (`ai`) and SmartVideo GO AI (`go`).
All claims come from the product's own guide (`src/data/askKb/social.json`, the public SmartSocial page and the demo at `#/smartsocial-demo`).

## 1. Product check (read-only)

| Question | Answer (evidence) |
|---|---|
| What is it | SmartSocial: the social workspace inside the app. Post composer, content calendar, Bulk Create, approval before publishing, locked preview. One sign-in (the app's own account). |
| Audience | Agency owners and marketers who want one place to plan, produce personalized videos in bulk and publish only what was approved. |
| The five features | Post composer (per-channel previews and length limits, save as draft). Calendar (planning only: a date never publishes). Bulk Create (spreadsheet or saved business profiles mapped to video layers; each row becomes an editable project; videos render one at a time in the browser). Approval before publishing (exact content shown, published only after approval; nothing posts on its own). Locked preview (not on the plan: screenshots plus an upgrade prompt; no workspace or account is created). |
| Claims we must not make | Auto-posting or scheduled posting, platforms beyond those the composer samples name, prices, metrics, testimonials, "AI writes your posts". |
| Data | Only the public demo's made-up sample data (Nair Dental, Keystone Realty, ...) and the real workspace screenshots that the public page already shows. No customer, personal or live data. |
| Real-page textures | `capture/vendor/SmartSocialDemo.tsx` (the demo component, identical in both repos) captured at 3x by `scripts/capture-textures.mjs`; the locked preview is the real `SocialPreview` component with the real workspace screenshots (`public/social-preview/*.webp`). |

## 2. Design spec (extracted, not invented)

Source: the CSS of `SmartSocialDemo.tsx` and the inline styles of `SocialPreview.tsx`.

| Token | Value |
|---|---|
| Font | Inter (product screenshots use it; system-ui falls back to it). Video type: Inter 780 for titles (letter-spacing -0.035em), 420-560 for sentences |
| Surfaces | page `#0b0d12`, panel `#0f121a`, card `#10131b`, raised `#161a25`, borders `#232734` / `#2b3144` |
| Text | `#e7e9ee`, secondary `#aab1c2`, tertiary `#8b93a7` |
| Radii | cards 10-14 px, chips 999 px, panels 14 px |
| Product UI accents (stay inside the captured pixels) | blue `#2563eb`, ok `#7be0ad`, waiting `#f0cf73`, preview badge `#f59e0b` |
| Brand accent, SmartVideo AI | lime `#d4ec4f` (its supplied SmartSocial icon and favicon), "Social" half of the wordmark `#00d4f5` as in the supplied logo |
| Brand accent, SmartVideo GO AI | violet `#8b7cf6` with gradient `#22d3ee -> #8b5cf6` (supplied logo and the app's upgrade button) |
| Density | One idea per shot, real UI at 1.4-1.9x, at most one sentence of caption (34 px) |
| Motion personality | Social/consumer-friendly but a workspace product: preset "lively" softened to the professional end. Entrances `bezier(0.22,1,0.36,1)` ~22 f, one soft overshoot per scene (landing only), holds >= 30 f. Three words: calm, tactile, exact. |
| Deviation | None from the product look. Brand accent replaces the product blue only in video graphics (seams, hero word, pills). |

Audio: original procedural SFX plus a quiet ambient pad (`scripts/make-audio.py`). Freesound is not used: its API terms are non-commercial only and the skill's `sfx-source.py` is disabled without a commercial agreement (`docs/freesound-terms-finding.md` in the skill repo). No third-party audio anywhere.

## 3. Shot-card mapping (all six videos)

Every card is resolved in `gallery/api/library.json` (style-key = card name unless noted) and implemented from the card doc plus the demo TSX below. Pitfall parameters are kept (see the notes column).

| Video | Card (style-key) | Demo TSX | Pitfall parameters kept |
|---|---|---|---|
| overview, title | typography/blur-slide (`blur-slide`) | `demos/typography/blur-slide/BlurSlide.tsx` | y, blur and opacity share one progress `p`; word gap 4 f, hero word last with a longer window; sub words 2.2 f (12 words: gap compressed as the card says) |
| overview, composer | ui-entrance/list-reveal (`list-reveal`) | `demos/ui-entrance/list-reveal/ListReveal.tsx` | stagger 10 f, window 24 f, scale .82->1, y 44->0, blur 8->0, soft back bezier(.3,1.18,.5,1); container drift is a separate slow layer; drift total reduced to 40 px because the 2x2 list fills the height (noted deviation: grid instead of a single column) |
| overview, calendar | ui-entrance/row-embed (`row-embed`) | `demos/ui-entrance/row-embed/RowEmbed.tsx` | cues 14/24/33/41/48, fly 12 f, bezier(.5,0,.8,.75), `perspective(900px) rotateX(16deg)`, slot patch + dashed slot hint, 2 px accent seam on the bottom edge only, clipped to the card; flyers are cut from the page texture, not redrawn |
| overview, bulk | ui-entrance/list-stack-press (`list-stack-press`) | `demos/ui-entrance/list-stack-press/ListStackPress.tsx` | cues every 12 f, fly 22 f, bezier(.45,.05,.25,1.12), alternating +-2 deg, press 6 px over 8 f on the settled cards, digit roll per landing (8 f < 12 f), one glaze sweep at the end, anticipation beat for the counter (6 f) |
| overview, approval | typography/pill-slot-cycle (`pill-slot-cycle`) | `demos/typography/pill-slot-cycle/PillSlotCycle.tsx` | beat 24 f (card: 21 f, pills here are longer phrases), swap 8 f, in +120 / out -130 px, stem anchored (never centred while cycling), single overshoot only on the conclusion, centring after the conclusion, hold >= 45 f |
| overview, locked preview | transition/card-flip-reveal (`card-flip-reveal`) | `demos/transition/card-flip-reveal/CardFlipReveal.tsx` | perspective 1600, 4 f anticipation -10 deg, 16 f flip to 194 deg, spring (damping 15) back to 180, stagger 14 f, face shading by angle, edge light band peaking at 90 deg, back face = one big word + one line (no metrics) |
| overview, outro | outro/ui-to-brand-morph (`icon-flip-bloom`) | `demos/outro/ui-to-brand-morph/IconFlipBloomLogo.tsx` | anticipation wobble 12-34 f, flip to scaleX .04 in 12 f with ease-in cubic and two ghosts, swap only at scaleX <= .05, bloom spring (11/130), per-letter scale 1.9->1 with blur 14->0, stagger 2.6 f, hold >= 1.5 s |
| composer (implemented) | interaction/type-and-filter (`type-and-filter`) | `demos/interaction/type-and-filter/TypeAndFilter.tsx` | typing on the real textarea (texture states `comp-0` -> `comp-2`), previews update; do not skip the click/focus beat |
| calendar (implemented) | data/timeline-travel (`timeline-travel`) | `demos/data/timeline-travel/TimelineTravel.tsx` | camera travels along Mon..Sun on `cal-0`/`cal-1`; each day pops a short card spring; end on `cal-1` note "it was not posted" |
| bulk-create (implemented) | interaction/canvas-materialize-moves (`panel-to-canvas`) | `demos/interaction/canvas-materialize-moves/PanelToCanvasMaterialize.tsx` | sheet rows (texture `bulk-0` cards/facts) fly along an arc to become project cards; counter "N projects created" separate from "M videos rendered" |
| approval (implemented) | effects/scan-bracket-sweep (`scan-bracket-sweep`) | `demos/effects/scan-bracket-sweep/ScanBracketSweep.tsx` | the exact post content is scanned (brackets + sweep) on the `appr-*` panel, then the approve checkbox (`appr-3b`) ticks and Publish is pressed by the user |
| locked-preview (implemented) | effects/spotlight-sweep-moves (`glow-wake-sleep-panel`) | `demos/effects/spotlight-sweep-moves/GlowWakeSleepPanel.tsx` | a light wakes the dimmed locked-preview tile (`locked-*` textures per brand) and leaves; ends on the banner "Unlock Social" |

No card is used twice across the five feature videos and the overview uses seven further cards. Same-verb cards are never combined in one scene.

## 4. Storyboards

All times at 30 fps. Brand: header bar (SmartSocial mark + "in {host}") appears from scene 1; the rail shows the five features.

### 4.1 smartsocial-overview (1680 f = 56.0 s) - implemented

| # | Frames | Scene | Main action | Caption / on-screen text | SFX |
|---|---|---|---|---|---|
| 0 | 0-150 | Title | blur-slide words: "Plan it, make it, / approve it, publish it." (hero word italic, brand accent), sub "The social workspace inside {host}. Nothing is posted until you approve it." Real SmartSocial logo as eyebrow | same | whoosh f10, sparkle f70 |
| 1 | 150-390 | Composer | list-reveal of four real channel previews (X 85/280, LinkedIn 85/3000, Instagram 85/2200, TikTok 85/2200) with slow drift; then the real "53 characters over: trim ..." warning slides in | "One post, every channel." "Each channel has its own preview and length limit. Nothing is sent from here." | pops per card, tick at the warning |
| 2 | 390-630 | Calendar | row-embed: five posts drop into their day slots of the real week grid with an accent seam; then one post is moved (Thu -> Sat, real second state) with a glow | "Plan the week on a calendar." "Move posts between days to plan the week." then "A date is only a plan. It never publishes a post; you approve and publish it yourself." | thunk per landing, tick at the move |
| 3 | 630-900 | Bulk Create | list-stack-press: six real cards (one per spreadsheet row) rise into the grid, counter rolls to 6 "editable video projects created"; line "Videos then render one at a time, in your browser." | "A spreadsheet in, one project per row." "Map spreadsheet columns or saved business profiles to video layers. Each row opens in the editor." | thunks, sparkle on glaze |
| 4 | 900-1170 | Approval | pill-slot-cycle "Every post is [a draft / sent for approval / approved by the client / ready to publish] -> published on purpose." The real status flow and buttons below step in sync (`appr-0..3b`) | "You see the exact content first. It is published only after you approve it. Nothing posts on its own." | slot-roll per beat, impact on the conclusion |
| 5 | 1170-1410 | Locked preview | real locked-preview banner with this app's own line; three real workspace screenshots flip to Plan / Write / Make | "Not on your plan? You see screenshots and an upgrade prompt. No workspace or account is created." | flip per card |
| 6 | 1410-1680 | Outro | icon-flip-bloom: {host} icon flips into the SmartSocial icon, wordmark letters land; "Included with {host} full access. No second login." + host URL; hold 2 s+ | same | whoosh, impact, sparkle |

### 4.2 smartsocial-composer (15-25 s, recipe type-and-filter) - implemented

1. 0-60 Title: "Post composer" as one plain line in the brand accent (no shot card; blur-slide belongs to the overview).
2. 60-200 Real textarea (`comp-0` textarea box) types the sample post; X / LinkedIn previews update live (type-and-filter grammar: typing drives the result set).
3. 200-330 Instagram and TikTok switched on (`comp-1`): four previews, each with its own limit.
4. 330-460 Long text (`comp-2`): X preview shows "53 characters over: trim before this channel can take it."
5. 460-560 "Save as draft" (`comp-3`): the draft note ("Saved as a draft ... Nothing was posted"). Hold 1 s.
Captions: "Write once." / "See each channel's preview." / "Watch every length limit." / "Save it as a draft."

### 4.3 smartsocial-calendar (recipe timeline-travel) - implemented

1. Camera starts on the empty week (patched `cal-0`), travels Mon -> Sun; each day's post springs in as the camera passes (timeline-travel: each tick pops a short card).
2. Camera stops; one post moves to Sat (`cal-1`), seam glow; note line "it was not posted" zooms large.
3. Caption: "A date is only a plan. Nothing posts on its own."

### 4.4 smartsocial-bulk-create (recipe panel-to-canvas) - implemented

1. Sheet-like panel (`bulk-0` mapping selects + mode cards), columns highlighted and mapped to "Headline layer" / "Subtitle layer".
2. Rows fly out along arcs and materialize as the six project cards (panel-to-canvas), the row with no offer shows "layer left off".
3. Counter "6 projects created" then a separate "videos render one at a time" progress line (do not invent a number of rendered videos; show "0 of 6" only as an idle state if needed and caption it "you choose how many to render now").
4. Modes row (Free / Hybrid / Full AI) from the real panel; caption "Free mode needs no paid AI generation."

### 4.5 smartsocial-approval (recipe scan-bracket-sweep) - implemented

1. The post panel appears; four L-brackets land, a scan band sweeps the exact post text (the same copy that will be published).
2. Status flow advances Draft -> Sent for approval -> Approved by client -> Ready to publish (`appr-0..3`).
3. Checkbox "I approve publishing this post" ticks by the user's hand, Publish pressed (`appr-3b`, `appr-4` without its demo-only note).
4. Caption: "Exact content, your approval, then publish. Nothing posts on its own."

### 4.6 smartsocial-locked-preview (recipe glow-wake-sleep-panel) - implemented

1. Dark tile (the real `locked-*` screenshot, brand-specific banner line) in the dark; a light wakes it, moves across, leaves.
2. Banner "Preview: upgrade to {host} full access to use Social" and "Unlock Social" highlighted.
3. Caption: "Not on your plan? You see screenshots and an upgrade prompt. No workspace or account is created."

## 5. Textures available (`public/textures/layout.json`)

`cal-0 cal-1` (calendar), `comp-0..3` (composer), `bulk-0..2` (Bulk Create), `appr-0..4` and `appr-3b` (approval flow), all 1200 CSS px wide at 3x; boxes per element (`post`, `day`, `preview`, `card`, `flow`, `step`, `note`, ...). Locked previews per brand: `public/brand/<ai|go>/locked-{calendar,composer,bulk-create}.png` with `locked-layout.json`. Use `Crop` and `PageView` from `src/shared/tex.tsx`; never redraw these screens by hand. The demo header (`top` box) shows the AI app's SmartSocial icon in every texture: keep it out of frame.
