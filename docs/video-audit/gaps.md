# Video gaps and how to close them

Production goes through OpenMontage pipelines (`AGENT_GUIDE.md`, Rule Zero). Costs are rough.

| Gap | Pipeline | Needs | Status |
|---|---|---|---|
| Narrated walkthrough demo (~23 min, matches SuperPlug's: captions, chapter tags, use-case chapters, logo close) | `hybrid` or `screen-demo` (real_capture) | ElevenLabs voice, existing tours and landing clips, music plan | Planned, first priority |
| Narrated studio tours (54) | existing `scripts/guide-videos` | `tts.mjs` (added; pass `--force` when changing the voice, otherwise existing mp3s are skipped), re-record with `FORCE=1`, `assemble:videos` | Tooling ready; needs voice choice and credits |
| Sales video (VSL, 8-12 min cut) | `hybrid` | Same footage as the walkthrough | Optional follow-up |
| Webinar / launch replay | `clip-factory` (beta) | A real recording | Blocked on footage |
| Promo / review-video kit for partners | `hybrid` | Thumbnails, banners, review footage | Not started |
| Unboxing | `hybrid` | Real product footage | Blocked on footage |
| Faceless YouTube channel sample | `animated-explainer` | TTS, stock or generated images, about $2 | Not started |
| Reference video remade for our product | `animated-explainer` / `cinematic` with `video-reference-analyst` | Video generation key, about $2-6 | Not started |
| Testimonial montage | `hybrid` | Real customer clips and written consent (never synthesize testimonials) | Blocked on footage |
| One photo to 30 s commercial, five locations | `cinematic` | Image-to-video provider, about $3-10, label drift risk | Not started |
