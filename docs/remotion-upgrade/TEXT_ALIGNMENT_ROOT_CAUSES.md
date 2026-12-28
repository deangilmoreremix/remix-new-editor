# Root causes (each finding re-checked against the code and, where noted, in a real browser)

| # | Finding | Verdict |
|---|---|---|
| 1 | `toBox` sizes text from `chars × 0.55 em` | **Confirmed.** The estimate over-sizes boxes ~8–10% for normal text and cannot know a URL's real width. Its over-wide box *also* had a side effect other code relied on: a short name in a left-margin column was pushed to the safe-area clamp and thereby left-aligned (see "Backward compatibility" in `TEXT_ALIGNMENT_FIXES.md`). |
| 2 | `TEXT_LINE_HEIGHT = 1.15` vs role heights 1.08/1.12/1.10/1.25/1.15 | **Confirmed.** Selection boxes, collision checks and scrims were 7% too tall for headlines and 8% too short for taglines. |
| 3 | `TextAlign = 'left' \| 'center'`, automatic by `LEFT_COLUMN_MAX_X` | **Confirmed.** No right/justify/start/end, no vertical anchor. |
| 4 | `nowrap` + `left:50%; translateX(-50%)` | **Partly confirmed.** The centering and rotation do *not* conflict (one transform list, rotation applied about the element's own centre; entrance transforms live on a different element). The real defects were different: (a) `nowrap` + an under-sized box let a long single line run off the frame, and (b) the browser's own line breaking (no break at `.` or `/` in a URL) disagreed with any estimate, so the preview wrapped where no layout predicted. |
| 5 | `@remotion/layout-utils` installed, unused | **Confirmed** for personalization (0 files); used only by recorder and editor primitives. |
| 6 | Fixed end-card font sizes | **Confirmed and reproduced** (baseline 9:16 end card: 7 runs outside the frame). |
| 7 | Existing font system | **Confirmed**; extended, not replaced (`brandFont.ts` now invalidates the layout cache when a face loads). |
| 8 | Caption transforms overwrite each other | **Confirmed in code** (`...place` then a second `transform` for `offsetY`; a dragged `positionY` lost its `translateY(-50%)` whenever an offset was set). Fixed; verified in jsdom only. |
| 9 | Existing effects/animation engines | Preserved; untouched. |

## Additional root causes found while verifying
* **`measureText` caches without font-load state.** `@remotion/layout-utils` keeps a module-level word cache keyed on text/font/size/spacing only; a width taken before a face loads would be served forever. Fixed with an inert epoch key.
* **A test double that mocks `getBoundingClientRect` makes `measureText` return nonsense.** The engine now probes that the document really lays text out and otherwise declines to measure.
* **RTL text in word-entrance mode ran left-to-right** (each word is an inline-block; no `direction`). Pre-existing; fixed.
* **Empty text must not count as "measured"** (it produced a 4 px box).
