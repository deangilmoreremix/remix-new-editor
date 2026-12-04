# SuperPlug landing pages: reverse-engineering spec (for the SmartVideo AI rebuild)

Source: nine pages on thesuperplug.com, fetched 2026-12-01 and rendered in Chromium (1440 and 390 px). Sections 1–8 come from direct rendering and computed styles; **section 9 comes from running REA ([morluto/rea](https://github.com/morluto/rea), `rea-agents` CLI) against the live pages** to recover scripts, behaviour and asset inventory.
This is a design and structure analysis. Rebuild the *system* (layout, tokens, motion, funnel logic) with SmartVideo branding and your own copy and imagery. Do not copy SuperPlug's logo, product boxes, mascot, testimonials, or verbatim copy.

## 0. Page inventory

| URL | What it really is | Height (desktop) | Theme |
|---|---|---|---|
| `/partners/` | Affiliate/JV launch page (prizes, dates, funnel breakdown, swipes) | ~24.9k px | Light base + dark bands, lime→cyan |
| `/world-premiere/` | **Not a page.** 463-byte meta-refresh + JS redirect to `/bundle/` | n/a | n/a |
| `/bundle/` | Webinar replay + bundle sales page (85% off, coupon, 5 product cards, bonuses) | ~26.2k px | Dark hero, light/dark alternating |
| `/bundle-split/` | Short "3 payments of $147" checkout page; the only hand-written, dependency-free page | ~3.7k px | Light hero → dark card, lime→cyan |
| `/specialv2/` | Main long-form sales page (the template for all others) | ~54k px | Dark hero, white body, dark feature bands |
| `/unlimited/` | OTO 1: Pro Unlimited ($67) | ~22.8k px | Dark hero, light/dark alternating, green CTA |
| `/max/` | OTO 2: Max integrations ($67) | ~16k px | Black/violet hero, lavender illustrations |
| `/agency/` | OTO 3: Agency ($67) | ~18.2k px | Navy/blue neon hero, black feature cards |
| `/teams/` | OTO 4: Teams ($47) | ~11.5k px | Wine/gold hero, cream body |

**Funnel logic worth keeping:** front-end (specialv2) → 4 one-time upgrades, each re-skinned in its own accent colour (green→ violet → blue → gold) → bundle page that sells all of them, with a split-payment variant. `world-premiere` just forwards to the bundle.

Note: the Teams screenshot shows large empty bands (y≈3.2k–5k, ≈6.2k). These are scroll-reveal sections that did not fire in a headless full-page capture, so their colours and layout are **inferred, not observed**: assume the same dark/cream alternation as the rest until a full capture confirms it.

## 1. Stack and build approach

- Hand-written static HTML + one shared `css/style.css` (bundle-split references `css/style.css`, `images/…`). No framework; `_next` and "Framer" hits are from embedded snippets, not the page builder.
- **GSAP 3.12.5 + ScrollTrigger** from cdnjs on partners, bundle, specialv2 (reveal, parallax, pinned sections). OTO pages use CSS keyframes + IntersectionObserver-style reveals (`.rv` class on bundle-split).
- **Vimeo iframes** (autoplay, muted, `dnt=1`, `controls=0`, `background=1` for loops) wrapped in a custom frame with a gradient play button. Vimeo Player API (`player.js`) is used for the custom play/jump-to-timestamp UI.
- Third-party: GTM, Facebook pixel, Microsoft Clarity, Cloudflare Insights (skip all of these in the rebuild, or wire to your own).
- Countdown: iframe from countingdownto.com on bundle/specialv2 (replace with a native timer).
- Fonts: **Google Sans Flex** (display + body, variable weight 100–1000 and width axis) and **Google Sans Code** (mono labels); **Geist** for card titles on OTO pages; Comic Sans/Neue for handwritten annotations on max/agency.

## 2. Design tokens

### Shared core (specialv2 / bundle-split / partners)
```css
:root{
  --lime:#CBF036; --mint:#7EEE8C; --cyan:#00E9F8;
  --grad:linear-gradient(115deg,#CBF036 0%,#7EEE8C 45%,#00E9F8 100%);   /* brand gradient */
  --gradT:linear-gradient(115deg,#7DB800 0%,#1FB88C 48%,#00A3BD 100%); /* darker, for gradient TEXT on white */
  --ink:#07090B; --head:#141017; --text:#2E2934; --muted:#6D6573; --line:#E7E2EA;
  --green:#4CB648;        /* check icons, "regular price / included" */
  --red:#E5243B;          /* urgency strip, strike-throughs */
  --display:"Google Sans Flex","Google Sans","Helvetica Neue",Arial,sans-serif;
  --mono:"Google Sans Code",ui-monospace,Menlo,Consolas,monospace;
  --gut:clamp(16px,5vw,64px);                 /* page gutter */
  --u:clamp(.82px,calc(100vw/1920),1px);      /* fluid unit used in specialv2 */
}
```
Dark surfaces: `#05080C`, `#07090B`, `#0B1014`, `#0E1317`, `#11171C`, card `rgba(17,23,28,.86)`. Light surfaces: `#FBF9FC`, `#F2EFF4`, `#F6F7F8`, `#EEF3F4`, white.

### Per-OTO accent (this is the re-skin trick, swap 4–6 variables, same layout)
| Page | Accent | Variables |
|---|---|---|
| unlimited | green/teal on near-black `#0B1014` | brand gradient + `#3DB54A` |
| max | violet/pink on black | `--pink:#de5dbc; --violet:#891abb; --green1:#178c1c; --green2:#17966a; --wrap:1170px` |
| agency | electric blue on navy | `--night:#020818; --blue:linear-gradient(90deg,#4FC6FF,#4F8BFF 50%,#8A6BFF)` |
| teams | gold on wine | `--ink:#13050A; --night:#260A12; --wine:#4A1019; --cream:#FBF5EC; --team:linear-gradient(95deg,#FFDE8F,#F2AE45 55%,#D4802A)` |

All four keep the **same green CTA** (`linear-gradient(90deg,#178C1C,#17966A)`) so the buy button reads identically on every page. Keep that: one universal "buy" colour, accent colour only for decoration.

### Type scale (desktop)
| Role | Size | Weight | Notes |
|---|---|---|---|
| Hero H1 | 70–132 px (partners 132, bundle 94, unlimited 91, bundle-split 89, teams 78, max 70) | 800–900 | tight leading (~0.95–1.0), `letter-spacing:-0.02em`; mixed solid + gradient-fill span for the key phrase |
| Section H2 | 36–72 px | 700–900 | same gradient-span trick; some pages ALL-CAPS (partners, teams) |
| Card H3 | 22–28 px | 800–900 (Geist on OTOs) | |
| Body | 15–26 px | 300–500 | hero sub-lines are *light* weight (300) with a few bold inline phrases, a signature of these pages |
| Eyebrow/label | 11–13 px mono | 400–600 | uppercase, `letter-spacing:.12–.2em`, e.g. "INTRODUCING", "STEP 3", "OCT 28" |
| Button | 13–32 px | 600–800 | hero CTA large (≈26–32 px), card CTAs 13–16 px |

Effects: gradient text via `background-clip:text`; highlighter-style marks (lime/yellow block behind words, e.g. "Every Bonus" in bundle-split, "Your Whole Team" in teams); hand-drawn underline/red-circle on single words ("Never").

### Shape, depth, spacing
- Radii: pills `999px`; cards 20–30 px (specialv2 hero card 33–37 px; agency feature cards 32–48 px); buttons 9 px (small), 33–44 px (hero CTA).
- Primary button: `--grad` fill, `--ink` text, glow `0 10px 28px -12px rgba(0,233,248,.7)`. Hero CTA on OTOs: green gradient, white text, round white "⚡" bubble at right, `0 12px 40px rgba(0,0,0,.14)` shadow.
- Dark cards: 1 px inset white hairline `rgba(255,255,255,.06)`, glass fill `rgba(255,255,255,.05–.07)`, lime/cyan 1 px border + outer glow on the "featured" card.
- Section padding ≈ 100 px vertical (`--sec:104px`, `--head-gap:56px` on teams); content width ≈ 1170 px; gutters `clamp(16px,5vw,64px)`.
- Background texture: faint grid/dot pattern (white sections) and radial aurora blobs (dark sections); the hero "horizon" is a big lime→cyan conic/radial arc sweeping behind the headline (bundle-split, specialv2).

## 3. Recurring components (build these once)

1. **Eyebrow pill**: dark pill with a small solid tag + mono caption ("BUNDLE | EVERY UPGRADE. ONE DEAL.").
2. **Hero stack**: logo → pill → H1 (solid + gradient span) → light sub-line → framed video (rounded, gradient border, neon glow beneath) → CTA → "14-day money-back" seal → platform badges (macOS / Windows / Chrome OS, "No download required").
3. **Video frame**: dark rounded container, lime/cyan hairline border, corner brackets (`[ ]` ticks) and mono caption ("DEMO", "JV INVITE"), centred gradient circular play button. Poster only until clicked; Vimeo loaded lazily.
4. **Check-list rows**: green circle ✓ + label + optional pill ("Worth $42"). Bundle card = list; bundle/product cards = list + "Regular Price: $47 / Included In Your Purchase!" footer.
5. **Feature card (OTO)**: dark rounded card, 2-column (copy | 3D/isometric illustration), alternating sides (agency, max). Soft glow in the accent colour.
6. **Stat strip**: big gradient numerals + mono-ish captions ("50% / $15,000 / 7 days").
7. **Prize/pricing cards**: one dark "featured" card + light siblings (partners prizes; bundle-split `$147 × 3` with 3-step progress dots).
8. **Timeline/dates card**: dark panel, four tiles with state tag (DONE), event title, date, time zone.
9. **Orbit/ecosystem diagram**: glowing logo orb centre, app chips on a circle with animated connector lines (`spFlow`, `lnFlow`, `lnHub` keyframes).
10. **Chat mock**: ChatGPT-style dark window, "What can I help with?" input; used as the "see it in action" device frame.
11. **Marquee ribbon**: lime→cyan band, uppercase, ◆ separators, auto-scrolling (`spMarq`).
12. **Receipt/"cost of doing nothing" card**: tilted paper receipt with strike-through lines (unlimited).
13. **Guarantee band**: dark strip with numbered "14" seal.
14. **Coupon/urgency block**: code in a dashed yellow-highlight box, countdown timer, "Limited copies left".
15. **FAQ accordion** and **footer card** (black rounded panel on a lime→cyan gradient frame with oversized ghosted wordmark, legal links).
16. **Sticky mini-CTA / floating chip** ("Want swipes for this workflow? Grab the JV kit").

## 4. Section order, per page (what to replicate)

### specialv2 (front-end, the master template)
Hero (H1, video, "final $10 off" coupon bar) → feature chips (6) → ONE-TIME PAYMENT CTA → 3 simple steps (Connect / Tell / Get) → "What will you create first?" gallery carousels → "Find the opportunity" browser-mockup → asset galleries (offers, voice, expertise/decks, blog→video) → "Turn skills into services" → "Stop being the copy-paste glue" → tool integrations → testimonials ("Why our customers love us") → connect/ask/create → example prompts → state-of-the-art feature lists (3 groups) → recap/stack + price → "Why we built" → FAQ → final CTA.
Pattern: **alternating dark and white bands**, each opened by a two-tone H2 and a one-line sub; short sections (≈800–1,200 px) separated by a repeated CTA.

### unlimited / max / agency / teams (OTO template)
1. Urgency strip (red/orange): "Your order is almost complete".
2. Hero: pill → H1 with highlighted phrase → black rounded value-prop box → video → price line → green CTA → guarantee → platform badges.
3. **Problem** section on light bg ("You've got the power. But there's a catch").
4. **Cost of the problem** (receipt / "Think about it" chat bubble / "Imagine…" cards).
5. **Reveal**: dark band, product name wordmark, device + boxes with satellite app chips.
6. Alternating **feature cards** (illustration | copy), 5–8 of them.
7. "Everything you unlock" stat/feature grid.
8. Comparison or "think how much time you save".
9. Guarantee band.
10. Price stack + CTA, then FAQ (unlimited), final CTA, footer.

### bundle
Broadcast pill → hero H1 "FOR 85% OFF" in a gradient block with orbiting app chips → check pills → coupon + countdown → webinar video + chapter chips (0:00 Welcome, 30:00 Live demo…) → "No upgrade limits / No FOMO / No buying separately" cards → value total → "Here's everything you unlock" **5-column product cards** (box art, bullets, regular price) → "Look what your next conversation could create" (3 chat mocks, alternating) → 3 steps → demo + coupon → bonuses (long) → "just added" bonus → guarantee → footer.

### bundle-split
Single column: logo → pill → H1 → check pills → bundle image card → "3 Easy Payments" → dark pricing card (`$147 × 3`, 3-dot step tracker, "Here's everything you're getting" list with "Worth $X" chips, CTA, compat badges) → black footer card. Ideal first page to rebuild: ~3.7k px, no JS libraries.

### partners (affiliate page)
Top ticker → modal "choose your version" (classy vs sassy variant of the page) → hero "$15,000 in cash & prizes" → prize cards → dates → "warm up your list" 4-step flow → 50% / $15k / 7 days stats → ecosystem orbit → JV invite video → "Supercharged" intro → demo → "Made with…" video carousel → demos → funnel breakdown (dark) → contest sections ($5k / $3k) → team/bios → promo toolkit → "why promote" → footer. The version-switch modal is a notable pattern (persist choice, corner card to switch).

## 5. Motion catalogue

Keyframe names found on the pages and what they do: `spPulse/spFlick/spBlink` (live-status dots, "BROADCASTING"), `spWire/spFlow/lnFlow/lnHub/mcpFlow` (animated connector lines and data-flow along orbit/hub diagrams), `spBob/spFloat/hFloat/floaty/fFloat` (floating chips and mascots), `spMarq` (marquee ribbon), `spScan/footSweep/dxSweep/lvSweep` (light sweep across cards and footer), `spCaret` (typing caret in prompts), `hdArcFlow/hdShine/hdRing/hdZap/hdWiggle` (hero badge shine and ring), `toolsSlide` (logo carousel), `lvFill/lvPop/lvIn/lvShake/lvInk/lvDash` (limit-bar fills, shake on "capped", ink-draw underline), `fPing/fWave/fBreath/fTick` (max: ping, voice wave, breathing glow), `halo/twinkle/shine/pulse` (teams: gold halo, sparkles).

Scroll behaviour: `.rv` class = fade-up reveal on enter (stagger on `.ln` lines inside headlines); GSAP ScrollTrigger on partners/specialv2 for parallax, pinned device frames and counting numbers. Respect `prefers-reduced-motion`.

## 6. Mobile (390 px) observations

Single column everywhere; H1 drops to ~36–48 px; feature cards stack with illustration first; 5-column bundle cards become a vertical stack; gutters 16 px; sticky bottom CTA appears on OTO pages; pill rows wrap to two lines.

## 7. Recommended SmartVideo AI rebuild plan

1. **Tokens first.** Create `smartvideo-landing.css` using the variable structure above. Pick your own accent gradient (don't reuse lime→cyan 1:1 if you want to avoid looking like a clone) plus one universal buy-green.
2. **Build the 16 components in §3** as Tailwind/React components (repo uses React). Highest value first: hero stack, video frame, check-list card, feature card, price card, FAQ, footer card.
3. **Assemble pages from one config** (`sections: [...]` array + `theme` object) so front-end, 4 OTOs and a bundle share one template, which is exactly how SuperPlug does it.
4. **Ship order:** bundle-split-style checkout page → front-end long-form → one OTO → remaining OTOs by changing four theme variables → partners page last.
5. **Assets to make yourself:** product box/device mockups, isometric feature illustrations, 3D app-chip icons, gallery stills, testimonial photos, demo videos (OpenMontage can produce these; run the pipeline per AGENT_GUIDE).
6. **Performance fix:** the originals ship 1 MB+ HTML and 400+ images on specialv2; lazy-load below-fold images, use AVIF/WebP and only mount Vimeo/GSAP when in view.

## 8. Raw data kept alongside

Screenshots (desktop 1440 and mobile 390, full page) and `extract.json` (computed styles, CSS variables, section map, keyframe names) were generated in the session scratchpad and are not committed. Re-run the Playwright capture if you want them in the repo.

## 9. REA findings (script and behaviour layer)

Method: launched the pre-installed Chromium with a loopback debug port, then ran REA's CLI (`npx rea-agents@latest`) per page: `list-browser-targets`, `inspect-web-page --include-script-sources --include-accessibility-text`, `analyze-web-bundle`, `capture-web-screenshot`. All 7 pages with scripts completed (bundle-split ran as a pilot). The MCP/skill install (`npx rea-agents setup`) needs an agent restart, so it was not used. The CLI exposes the same tools.

**What REA established**
- **No backend API surface.** `analyze-web-bundle` found zero endpoints, routes, source maps and WebMCP declarations on every page. These are static pages. The only network call in page code is a Vimeo oEmbed `fetch` for video length. Checkout is an outbound link, not an embedded form.
- **No build step.** Scripts are hand-written inline IIFEs (about 200 KB of script text across all pages; `partners` 82 KB, `bundle` 70 KB, `specialv2` 27 KB, the OTO pages 1–9 KB). No bundler, no minification, no framework runtime. GSAP and ScrollTrigger are the only libraries (partners, bundle, specialv2).
- **Images dominate weight**: observed image bytes bundle ≈ 4.7 MB, specialv2 ≈ 2.4 MB, bundle-split ≈ 1.9 MB (mostly the hero product art), partners ≈ 0.2 MB, max ≈ 0.5 MB; stylesheet ≈ 15 KB. Assets are WebP, with PNG for logos/cut-outs.
- **Coverage caveat:** REA attaches after load, so resource and network lists only include what loaded during its observation window; unlimited and agency showed 0 resources. Treat the byte numbers as lower bounds.

**Reusable mechanisms (rebuild these)**

1. **Link/config map + `data-link`.** Every page starts with one `LINKS` object; markup carries `data-link="buy"` and a loop sets `href`, adding `target=_blank rel=noopener` for absolute URLs. One place to change checkout URLs, support and legal links. Also holds the launch timestamp and demo prompts.
2. **Event tracking via a tiny `track()`**: pushes to `dataLayer` (and Clarity if present). Events: `jv_click` (link name, text, section), `section_view` (IntersectionObserver at 35% per section id), `demo_play`, `workflow_played/completed`, `hero_video_play`, `create_tab`. Use a SmartVideo-owned analytics layer; do not reuse their IDs.
3. **Reveal on scroll**: `.rv` elements get `.in` via IntersectionObserver (`rootMargin: 0 0 -6/-8% 0`), staggered `transition-delay` of `(i%3 or 4)*70–80 ms`, instant fallback when `prefers-reduced-motion` or no IO. CSS handles the transition; the script only toggles a class.
4. **Count-up numbers**: `data-count`, `data-prefix`, `data-suffix`; 1.4 s, ease-out cubic `1-(1-t)^3`, `toLocaleString('en-US')`, started once when the block first enters view.
5. **Live-only-when-visible animations**: each animated "live" tile is started on intersect (threshold 0.25) and stopped on leave (batch queue of 20 jobs ticking at 260 ms, language chips rotating every 1.5 s). Saves CPU; copy the start/stop controller pattern.
6. **Real-clock countdown and status badges**: fixed target `new Date('…-05:00')`, ticks per second with zero-padded D/H/M/S; schedule cards compute `UPCOMING / LIVE NOW / DONE` from `data-at` and `data-end` ISO dates. Add-to-calendar buttons generate `.ics` files client-side.
7. **Scripted "chat demo" engine** (the signature widget; `Player` in partners and bundle). A demo is pure data: `{id, prompt, input[], list[] (tool steps), badge, reply, res (result layer), fu: {follow-up prompt/list/reply/res}, music?, thumb}`. The player types the prompt (~47 chars/s), sends, streams a "Working…" checklist, shows a tool badge + reply, swaps in a result layer (image/video/site/audio mock), holds ~4.2 s, types a follow-up, repeats, then shows Replay / Next. Cancellation via an incrementing id so stale timers abort. Pauses when scrolled out of view; sound is opt-in with a mute toggle. For SmartVideo, ship 6–8 demos as JSON and one player component.
8. **Pointer choreography** (specialv2 `wsShow`): fake cursor moves from the typed prompt to the send button and "presses", then cross-fades between website clips; clips get a simulated camera move (lean/sway/orbit) driven by video `currentTime`.
9. **Vimeo click-to-play with chapters**: poster button loads the iframe on demand; chapter buttons (`MOMENTS = [{t:'30:00', name:'Live demo'}…]`) use `postMessage` (`setCurrentTime`, `play`, `timeupdate`) and highlight the active chapter. Falls back to reloading the iframe with `#t=<seconds>s`. Length label comes from the oEmbed API.
10. **Tabbed galleries** ("See what you can create", "Big brand appearance"): one image or clip per tab, tab buttons swap layers, tracked with `create_tab`.
11. **Hero effects**: rotating word in the hero, binary-digit "data strips", text scramble on headings, animated tab title (document title cycles while the tab is hidden), GSAP timeline intro, and a video card that tilts flat as it scrolls in (ScrollTrigger scrub).
12. **Ecosystem orb**: SVG curved wires computed at runtime from each node's position into the central orb, redrawn on resize; "cables" and a wireframe orb canvas for the story section.
13. **Reduced motion everywhere**: every script checks `matchMedia('(prefers-reduced-motion: reduce)')` and either skips animation or applies the final state.

**Practical differences from section 1–8's static read**
- The original page's long scroll is mostly *interactive demos and reveals driven by data*, not unique markup per section. Build the engine once and feed it content.
- Analytics hooks and the link map are part of the design contract; include them from day one.
- The "version choice" modal on partners and the sticky "Grab the JV kit" chip are plain DOM state (no storage keys were found, so no remembered preference): add persistence if you want it.

**Not covered by REA:** server-side checkout and JVZoo behaviour, the member area, and anything behind login. Verified limits are listed in each REA evidence record (policy-filtered origins such as Vimeo and Google Fonts were excluded by REA's same-origin default).

## 10. REA deep pass: verified design system

Second, fuller REA run. Tools used and what each contributed:

| REA tool | Used for | Result |
|---|---|---|
| `list-browser-targets`, `inspect-web-page`, `analyze-web-bundle` | passive DOM, scripts, resources | section 9 |
| `capture-browser-scenario` (21 runs: 7 pages × desktop 1440 / tablet 820 / mobile 390, reduced-motion off, response bodies retained) | rendered DOM, accessibility tree, viewport screenshot, **retained stylesheets, WOFF2 fonts, images, HTML** | CSS tokens, breakpoints, keyframes, fonts, asset weights below |
| `capture-browser-scenario` with `click` actions | accordion, version modal | interaction states (10.7) |
| `export-web-scripts` → `analyze-javascript-application` | exported page scripts, AST statistics | 10.9 |
| `inspect-web-event-listeners` | listeners on CTAs | 10.9 |
| `validate-browser-scenario`, `capture-web-screenshot` | scenario checks, viewport frames | n/a |

What did **not** work, so nothing below depends on it: `specialv2` fails inside REA's scenario runner (its heavy autoplay video page; only the passive section-9 evidence exists for it, plus my own Playwright capture); REA's launch mode cannot navigate here because it strips the proxy environment, so all scenarios used connect mode; `compare-web-captures` needs same-viewport before/after captures, so it cannot diff desktop and mobile; there is no hover or scroll action, and scenario screenshots are viewport-only; the `bundle` "See what you can create" tabs could not be located in the rendered DOM, so their behaviour comes from the script only. The full-page screenshots behind sections 1–8 were rendered **before** Google Fonts and cdnjs were reachable, so they show fallback type and no GSAP motion. The computed type sizes and tokens in sections 2–3 are still right, but use the REA-retained CSS and fonts below as the typographic source of truth.

Machine-readable tokens: [`superplug-design-tokens.json`](superplug-design-tokens.json) (custom properties, media queries, easings, keyframe names, z-index scales, radii, gradient and shadow samples, class prefixes, DOM statistics per page). It covers `bundle-split`, `partners`, `bundle`, `unlimited`, `max`, `agency` and `teams`; it has **no entry for `specialv2`**, because that page failed in REA's scenario runner (see above).

### 10.1 Typography (verified from retained CSS and font files)

- **Google Sans Flex**: variable, `font-weight 100–1000`, `font-stretch 25%–151%`, optical-size axis. Latin subset ≈ 360 KB; this is the heaviest font and every page loads it.
- **The signature look is the width axis.** Headlines use `font-stretch` 62–100% (partners 62/78/92/96, bundle 78/84/88/92, unlimited 78/88/90, teams 88/90/92/95, agency 100) with weights 800–900, giving the tight, condensed heavy headings. `font-variation-settings: "opsz" 36` and `"opsz" 120` appear on unlimited, max and agency for display versus text sizes. A rebuild needs a variable font with a width axis, or it will look noticeably wider and softer. Static weights 400–900 at 100% width are also loaded as a fallback set.
- **Google Sans Code** 400 and 600 (≈ 34 KB): all uppercase mono labels and eyebrows.
- **Geist** (variable 100–900, and static 400/700): card titles and UI on the OTO pages.
- **Handwritten accents:** Comic Neue 400/700 (`--hand`, `--comic`) on bundle, max and agency; Caveat 700 on partners; Allura is requested by specialv2.
- **Fluid sizing, not breakpoints.** Hero H1: `clamp(46px, 9.2vw, 136px)` (partners), `clamp(46px, 9.2vw, 94px)` (bundle), `clamp(40px, 6.3vw, 96px)` (unlimited), `clamp(38px, 6.2vw, 96px)` (bundle-split), `clamp(36px, 5vw, 74px)` (teams). Body `clamp(14px, 1.05vw, 17px)` to `clamp(17px, 1.55vw, 23px)`. Gutter `clamp(16px, 5–6vw, 64–72px)`. Max page width 1170–1240 px (`--wrap`, `--rw: min(1240px, calc(100% - 2*var(--gut)))`).
- **Container-query scaling (max):** `--u: calc(100cqw/579)` makes illustration cards scale their inner text proportionally, so mockups never reflow.

### 10.2 Colour systems (two real themes plus per-OTO accents)

- **partners = light theme**: `--bg #FBF9FC`, `--bg2 #F2EFF4`, `--panel #FFFFFF`, `--panel2 #F4F6F7`, `--text/--head #141017`, `--muted #6D6573`, `--line #E6DFE9`, `--line2 #E0E4E7`, `--hot #FF3D6E` (warning/"sassy" accent), `--acc #5E8F00`, `--acc2 #0093A8` (readable lime/cyan on white), dot-matrix colours `--dotL #A9D400`, `--dotC #00C3D6`.
- **bundle = dark theme with the same variable names**: `--bg #07090B`, `--bg2 #0C1014`, `--panel #11171C`, `--panel2 #161D23`, `--text #EEF3F4`, `--muted #8B979C`, `--line rgba(255,255,255,.08)`, `--line2 .14`, `--acc #CBF036`, `--acc2 #00E9F8`, `--gradT: var(--grad)`. The same component CSS flips light/dark by swapping variables only. This is the correct way to build SmartVideo's theming.
- **No page has a `prefers-color-scheme` rule.** Light/dark is an authored choice per page, never a user setting.
- OTO accents confirmed from retained CSS: unlimited green gradients (`#B4E21C → #6EE07A → #00D8EA`), max pink/violet (`#de5dbc`, `#891abb`), agency blue (`#4FC6FF → #4F8BFF → #8A6BFF`) on `--night #020818`, teams gold (`#FFE3A3 → #F5B94F → #D98A2B`) on wine/cream (`--night #260A12`, `--wine #4A1019`, `--cream #FBF5EC`, `--deep #2A0A10`).

### 10.3 Breakpoints (from every `@media` rule)

Primary mobile-first collapse points, ranked by use: **≤ 640/620/600 px** (phone), **≤ 900/860 px** (tablet portrait), **≤ 1100/1000/980 px** (small laptop), plus **≤ 520, 420 and 390 px** micro-adjustments. Large-screen rules exist at **≥ 1101, 1200, 1251, 1280, 1420** px, and several pages cap with `max-width: 1250/1280/1400/1460`. Practical rebuild set: **390 / 640 / 900 / 1100 / 1280 px**. `partners` and `bundle` use the most (`≤ 860` and `≤ 1100` each used 4–6 times); `bundle-split` uses only two (`≤ 1100`, `≤ 640`).

### 10.4 Motion system

- **Easing vocabulary** (use these curves): standard out `cubic-bezier(.2,.8,.2,1)`; settle `cubic-bezier(.6,0,.25,1)` and `(.6,0,.2,1)`; **overshoot/spring** `(.2,.9,.25,1.15–1.4)`, `(0.17,0.88,0.32,1.28)`, `(.3,1.6–1.8,.5,1)`; stepped `steps(1/2/3)` for blinking carets and pixel effects.
- **Keyframe counts:** bundle 70, partners 39, max 39, teams 28, unlimited 21, agency 5, bundle-split 0. Name prefixes are per-page (`sp*`, `hd*`, `ct*`, `f*`/`fx*`, `dx*`, `lv*`, `mcp*`), with shared ones: `*Bob`/`*Float` (floating chips), `*Pulse`/`*Ping` (live dots), `*Wire`/`*Flow` (connector lines), `*Sweep`/`*Shine` (light sweep), `*Caret`/`*Blink` (typing), `*Marq` (marquee), `*Wiggle`/`*Zap`/`*Ring` (hero badge).
- Every page has a `prefers-reduced-motion: reduce` block (bundle 14 rules, partners 8, teams 7).
- Pop-in/overshoot is the dominant micro-interaction; the page rarely relies on opacity-only fades.

### 10.5 Surface effects

- **Gradient inventory:** 89 distinct gradient declarations on teams, 93 on partners and bundle, 40 on unlimited, 26 on max, 11 on agency, 8 on bundle-split. Types: brand button/text gradients, radial "aurora" backgrounds (`radial-gradient(ellipse 80% 60% at 30% 20%, rgba(203,240,54,.28), transparent 70%)` stacked with a cyan one over `#0B1014`), grid lines (`linear-gradient(rgba(255,255,255,.06) 1.5px, transparent 1.5px)` × 2), dot-matrix corners (`radial-gradient(circle, var(--dotL) 1.25px, transparent 1.7px)`), vertical fade masks (`linear-gradient(180deg, #000 58%, transparent 92%)`).
- **Shadow recipes:** colour-tinted glow under CTAs `0 10px 28px -12px rgba(0,233,248,.7)` (hover: `0 14px 34px -12px …,.9`); large soft cards `0 50px 90px -40px rgba(0,0,0,.8), 0 0 0 1px rgba(255,255,255,.2)`; accent halo `0 0 70px -10px rgba(23,154,76,.45)`; OTO CTA `0 12px 76px rgba(97,222,130,.43)`; agency card `0 0 0 1px rgba(255,255,255,.4), 0 30px 80px -20px rgba(16,90,255,.65), 0 0 120px rgba(16,90,255,.35)`; inset hairline `inset 0 1px 0 rgba(255,255,255,.2)`. Negative spread values keep shadows from bleeding sideways, a consistent technique.
- **Backdrop blur** is used sparingly: `blur(4–8px)`, once with `saturate(160%)`, on sticky bars and overlays.
- **Radius scale:** 2–4 px (code chips), 8–13 px (buttons, small cards), 16–22 px (cards), 24–46 px and `clamp(24px, 2.6vw, 40px)` (hero cards), `999px` pills, `50%` icons; agency and max use extra-round 44–80 px frames and `74px 74px 0 0` "arch" tops.
- **z-index scale:** modal/overlays 9989–9990 (bundle), 200 (partners dialog), sticky headers 60/70, content layers 0–10, backgrounds −2…−1.

### 10.6 Component namespaces (DOM class prefixes)

Each page namespaces its own components, with no shared utility framework: bundle-split `bs-*`, `foot-*`; partners `sp-`, `wc-`, `vp-`, `fs-`, `jv-`, `fc-`, `vs-` (version switcher), `lp-`, `eco-` (ecosystem), `wf-`/`wp-` (workflow player), `pl-`; bundle `bo-`, `pt-` (pricing tiles), `scr-`, `bn-`, `hd-` (hero), `st-` (steps), `tl-` (timeline), `tc-`; unlimited `c-`, `v-`, `cmp-`, `lim-`, `cta-`, `mcp-`, `stor-`; max `el-`, `tv-`, `fx-`, `f-`, `btn-`, `feat-`, `time-`; agency `br-`, `spf-`, `ptop-`; teams `dx-`, `im-`, `hp-`, `mg-`, `fam-`. Rebuild with one shared component library and per-page theme variables instead.

DOM statistics (rendered): partners 21 sections / 19 h2 / 35 h3 / 36 buttons / 115 inline SVG / 4 `<video>` / 1 canvas; bundle 11 / 13 / 24 / 7 / 56 / 0 iframes 4; unlimited 11 / 10 / 15 / 7 `<details>` (FAQ); max 10 / 7 / 10; agency 9 / 7 / 17; teams 10 / 9 / 10; bundle-split 4 sections, 3 SVG, no JS beyond a reveal observer.

### 10.7 Interaction states recovered

- **FAQ accordion (unlimited):** native `<details>/<summary>`, white pill-shaped cards with a lime hairline border when open, a round dark "+" that morphs to "×" with a lime glyph; several can be open at once; no JavaScript.
- **Version-choice modal (partners):** `role="dialog" aria-modal="true"`; two cards ("The classy one" light, "The sassy one" dark with mascot), "OR" medallion between them, scrollable on short viewports. Choosing **sassy** is a true theme variant: a hot-pink `#FF3D6E` WARNING pill ("May cause sudden 'Babe, come look at this!'"), a scramble-text word rotator inside a lime→cyan highlight with `{ }` brace glyphs, drifting binary-digit strips, crosshair `+` ticks on the page margins, dotted gradient corners. Same content, different voice.
- **Sticky bars (bundle):** top status pill ("BROADCASTING: Webinar Replay In Progress ↓", dark pill with a red record dot, pulses) and a bottom coupon bar with a lime hairline on top: dashed lime "COPY CODE: SUPERPLUG100" chip, countdown slot, green gradient "Grab The Bundle →" button.
- **Top ticker (partners):** dark strip with a "NOV 4" lime pill, headline, and an inline "Get your link →" action.
- **Tabs (bundle "See what you can create"):** auto-advance every 6 s with a per-tab progress bar and a sliding indicator element sized to the active tab; user click stops auto-play (script-derived, could not be exercised live).
- **Delegated CTAs:** `a.btn-grad`, `a.cta`, `a.btn` have no element-level listeners. One document-level capture-phase click handler does tracking. Only the bundle hero video button has its own `click` listener.

### 10.8 Asset catalogue and weights (retained response sizes)

| Page | Total | Fonts | Images | HTML | Notes |
|---|---|---|---|---|---|
| bundle-split | 2.3 MB | 394 KB | 1.85 MB (7 PNG) | 10 KB | `bannerbg.png` 1.04 MB, `footbg.png` 439 KB are the problem |
| partners | 1.65 MB | 949 KB (7 files) | 225 KB (WebP + 3 PNG) | 326 KB (115 inline SVG) | heaviest typography; lazy-loads most imagery |
| bundle | 5.67 MB | 422 KB | 4.63 MB (27 PNG, 9 WebP) | 343 KB | 66 of 102 images `loading=lazy` |
| unlimited | 1.54 MB | 394 KB | **inlined** | 1.03 MB | 35 base64 data-URI images inside the HTML |
| max | 0.92 MB | 180 KB | 501 KB (13 WebP, 14 PNG, 3 JPG) | 91 KB | lightest page; `hero-bg.jpg` 274 KB |
| agency | 1.73 MB | 407 KB | **inlined** | 1.23 MB | 56 data-URI images in the HTML, 293 KB of inline `<style>` |
| teams | 1.38 MB | 587 KB | **inlined** | 684 KB | 25 data-URI images |

Image formats are mixed PNG and WebP; **no page uses `srcset`, `<picture>` or AVIF**, so there is no responsive image delivery. Alt text: many decorative images have empty alt (bundle 29 of 102, max 73 of 87), but no page has structured data, Open Graph or Twitter card tags, and only bundle-split, unlimited and max have a meta description. `viewport-fit=cover` is set on partners, bundle and unlimited (safe-area aware).

### 10.9 Script-level facts

Static analysis of the exported scripts: partners 6 files / 82 KB / 16.7k AST nodes / ~1.1k call-flow relations; bundle 7 files / 70 KB / 13.3k AST nodes / ~1k relations; 0 modules, 0 IPC, 0 Electron boundaries, 0 parse failures on every page. External scripts are only analytics (GTM, Clarity, Facebook pixel, Cloudflare beacon), the JVZoo tracking pixel, Turnstile, a countdown iframe, Vimeo and GSAP/ScrollTrigger 3.12.5.

### 10.10 What to do differently in the SmartVideo rebuild

1. **One component library, theme by variables** (light = partners tokens, dark = bundle tokens, OTO accents as four variable sets). No per-page class namespaces.
2. **Ship a variable font with a width axis** and keep `font-stretch`/`opsz` usage; subset to Latin and preload only the one file (the original loads 3–7 font files per page, up to 949 KB).
3. **Keep fluid `clamp()` type** and the 390 / 640 / 900 / 1100 / 1280 breakpoint set.
4. **Reuse the easing vocabulary** and honour reduced motion from day one (the originals do).
5. **Fix what the originals skip:** responsive images (`srcset`, AVIF/WebP), external image files instead of base64 in HTML (1.2 MB documents), OG/Twitter/description tags and JSON-LD, meaningful alt text, a real `prefers-color-scheme` response, and lazy mounting of Vimeo/GSAP.
6. Add the **version switcher** idea as a genuine A/B voice toggle with persistence (the original stores no preference).
