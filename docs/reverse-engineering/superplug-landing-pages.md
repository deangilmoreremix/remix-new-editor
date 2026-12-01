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

Note: the Teams screenshot shows large empty bands (y≈3.2k–5k, ≈6.2k). These are scroll-reveal sections that did not fire in a headless full-page capture, so treat them as the same dark/cream alternation as the rest.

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
