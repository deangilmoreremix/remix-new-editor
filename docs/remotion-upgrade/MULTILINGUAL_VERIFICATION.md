# Multilingual text verification (Phase 4)

Script: `harness/ml/multilingual.mjs` (strings in `harness/ml/strings.mjs`, page `harness/ml.html`). For every language, at 16:9 (1920x1080) and 9:16 (1080x1920), for the
business name, the headline and the call-to-action (114 cases), the production composition is drawn in the live Player and rendered through the production
export-still path; the PNG is decoded and checked. Result: **114 / 114 pass**. Report: `evidence/ml/ml-report.json`; fonts actually used: `evidence/ml/platform-fonts.json`;
contact sheets of the exported pixels: `evidence/ml/sheet-16x9-headline.png`, `sheet-9x16-headline.png`, `sheet-16x9-name-cta.png`.

Checks per case: (1) every drawn line inside the frame (DOM) and the exported ink does not touch or leave the frame (decoded PNG); (2) every line has ink in the export;
(3) glyph probe: each grapheme cluster is drawn on a canvas with the layer's real font stack and compared with `.notdef` references (U+10FFFF, U+FFFF) and blank
(negative control: Tangut and Egyptian hieroglyph, which no installed font covers, are flagged as tofu); (4) wrapped lines re-join to the source (NFC) and no break falls inside a grapheme
cluster, none starts with a combining mark / ZWJ / variation selector; (5) paragraph direction (rtl only for RTL strings), centred lines share a centre, edge-aligned lines share an edge;
(6) for mixed strings, a Latin phrase reads left-to-right and an Arabic/Hebrew phrase right-to-left on the same line. Then the sheets were read by eye.

| Language | Status | Drawn with (this machine) | Notes from the exported pixels |
|---|---|---|---|
| English | Supported | Inter | wraps in 2 lines (16:9), 7 (9:16) |
| Spanish | Supported | Inter | accents and inverted marks correct |
| French | Supported | Inter | oe ligature, apostrophe, accents correct |
| German | Supported | Inter | sharp s, umlauts, en dash correct |
| Portuguese | Supported | Inter | tilde and cedilla correct |
| Italian | Supported | Inter | accents correct |
| Arabic | Supported | DejaVu Sans | joined letters, right-aligned run, direction rtl, marks (hamza) intact |
| Hebrew | Supported | Liberation Sans Bold | direction rtl, word order right-to-left |
| Hindi | Supported | FreeSans | conjuncts and matras intact, no split cluster |
| Japanese | Supported | WenQuanYi Zen Hei | wraps by character, no line starts with a closing mark in this sample (0 kinsoku warnings) |
| Chinese | Supported | WenQuanYi Zen Hei | wraps by character; a two-character word may be split across lines (browser breaking) |
| Korean | Supported | WenQuanYi Zen Hei (+ Inter for the digits/latin) | syllables intact |
| Thai | Supported | Loma | marks above/below intact; wrapped on word boundaries by the browser |
| Russian | Supported | Inter | guillemets correct |
| Greek | Supported | Inter | accents (tonos) correct |
| Mixed LTR/RTL (Arabic first, Hebrew first-Latin) | Supported after a fix | DejaVu Sans, Liberation Sans | see "Defect found" |
| Emoji (ZWJ family, flag, skin tone, sparkles, moon, rocket) | Supported | Noto Color Emoji | sequences never split across lines (9:16 included) |
| Combining marks (NFD input) | Supported | Inter | layout normalises to NFC; Vietnamese stacked marks correct |

"Supported" here means the exported pixels on this host show correct text. Limits that were NOT verified or are known:

- **Host fonts.** The bundled face is a Latin subset. Every non-Latin script, and emoji, is drawn by the operating system's fallback font (table above), in the preview and in the export alike.
  The result on a machine without a font for a script is the browser's tofu box; the probe detects that, but only this machine was run. No font stack change was made: a named
  system-font list cannot be proven here (those fonts are not installed), and adding embedded non-Latin fonts would be a new font system, out of scope.
- Scripts not in this list (Tamil, Bengali, Georgian, Armenian, Khmer, Tibetan, ...) were not run; whether they draw depends on the host fonts.
- Chinese/Japanese have no kinsoku (line-start/line-end prohibition) enforcement beyond what the browser does; the sample strings produced none.
- Arabic text is drawn in a regular-weight fallback even at the 800 weight the roles ask for (no bold face installed here), so it looks lighter than the Latin text beside it.
- A phone number with U+2011 (non-breaking hyphen) inside an RTL sentence reorders its two groups (the bidi algorithm treats U+2011 as neutral): `اتصل 555‑0100` shows as 0100-555. An ASCII hyphen does not. Fixed in `slice-typo2.md` (`normalizeBidiHyphen`: ASCII hyphen plus an LTR isolate around the number; after an Arabic letter even an ASCII hyphen reorders, because digits there are Arabic-Indic numbers by rule W2).
- Per-character stagger animation on Thai/Indic text, and captions, were not part of this run.

## Defect found and fixed

Headlines and names enter word by word: each word was an `inline-block` span. An inline-block is an atomic inline in the bidi algorithm, so it takes the paragraph direction and the **word order
of an embedded phrase of the other direction was reversed**: in an Arabic sentence, "Open all week" was drawn "week all Open" (and an Arabic phrase inside an English line read left-to-right).
The checker caught it (`LTR phrase words are in reversed visual order 575,512,378`; with the fix reverted the check fails again, with it applied it passes). Fix: `hasMixedDirection(text)`
(`preview/textLayout.ts`); for a text with strong letters of both directions the words are plain inline spans (fade only, no vertical lift), so the browser sees one bidi run
(`PersonalizationComposition.tsx`). The decision is made for the whole text, because a wrapped line that holds only the Latin words of an Arabic sentence has no Arabic in it
(my first fix decided per line and the 9:16 case still failed; the whole-text version passes). Single-direction texts are unchanged.

Rerun: `PORT=5311 CHROMIUM_PATH=/opt/pw-browsers/chromium node ml/multilingual.mjs <outDir>` from `docs/remotion-upgrade/harness` (vite: `npx vite --config vite.layers.config.mjs --port 5311`), then
`node ml/platformfonts.mjs <out.json>` and `python3 ml/sheet.py <outDir> <png> 16x9 headline`.
