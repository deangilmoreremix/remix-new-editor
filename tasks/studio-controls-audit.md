# Edit Studio controls and prompts audit

Scope: the studios inside the **Edit Studio** only, meaning the 72 muapi apps and the 16 built-in tools. Nothing else.
Checked against MuAPI's live catalog (`GET https://api.muapi.ai/api/v1/models`, read 2026-11-27) and its real
`estimate-cost` endpoint.

## The 72 apps

* **Backend prompts.** Every app has a prompt; seven described inputs the app does not have (Outfit Swap, Outfit Shot,
  Character Swap, Transitions) or said "as described" with nothing described (Angles, Zooms, Color Grading) and were rewritten.
  `src/data/muapiAppPrompts.json`. The four apps that take no prompt (Skin Enhancer, Face Swap, Video Face Swap, Video
  Background Remover) hide the prompt box.
* **Prompt box.** Each app has its own hint (15 hand-written, the rest by kind: video, product ad, styled image, plain image),
  and the text is cleared when you switch apps.
* **Controls.** Every app shows a control for every setting its definition lists (presets, sliders, the 3D camera, aspect ratio,
  resolution, duration, true/false switches). Settings the live API also takes were added from
  `src/data/muapiAppModelControls.json`: MiniMax H3 duration 5-15 s, face index 0-10 (Video Face Swap), all 9 Video Background
  Remover formats.
* Guarded by `src/test/edit-studio-apps.test.js` (prompts, controls and the prompt box for all 72) and
  `src/test/muapi-app-model-controls.test.js`, which checks every app setting against
  `src/test/fixtures/muapi-live-input-fields.json` (the live catalog's declared fields for the apps' models).

### Left out on purpose
* **Seedance 2 apps (41) have no Resolution or High bitrate.** `openapi.json` lists them for `seedance-2-image-to-video`, but the
  real estimate endpoint prices 720p and 4k the same ($1.25) and with high bitrate on or off, while doubling the duration doubles
  it, so the endpoint ignores them. 1080p and 4k are separate, pricier endpoints.
* **Seed, negative prompt and audio on/off:** none of the apps' models declares them.

## The 16 built-in tools

`src/test/edit-studio-tool-controls.test.js`: for 23 of the 25 model and tool combinations that exist in the live catalog, every
setting the API accepts is already shown. Known gaps, listed in that test:
* `num_images` on Flux Kontext Pro and Max: the studio shows one result, so extra images would be paid for and never seen.
* Change Angle: its settings come from the angle model's own definition (rotate, move, angle, lens), which the generic live schema
  lists differently. Needs a check against the real endpoint.

## Not verified
* Generations. Nothing here made a paid generation call, so the prompts are checked against each app's inputs, not against actual
  outputs.

## Other studios
Not part of this work. An earlier pass audited and changed the Video, Audio, Video Tools, Lip Sync and Avatar studios; it was reverted
from this branch and remains in git history (commits `0d311f1a` to `92577009`).
