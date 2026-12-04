# Recipes: live QA checklist (needs a MuAPI key and credits)

The recipe engine, modal, cancel and history are covered by unit tests against a fake client. These checks need the real MuAPI and cannot run in CI.
Each run spends credits (2 paid calls for most recipes). Use short prompts.

| # | Recipe | Setup | Expected |
|---|--------|-------|----------|
| 1 | Product Commercial | Upload a clear product photo. Scene prompt: "on wet asphalt at night, neon reflections" | Step 1 (`ai-product-shot`) returns an image of the product in that scene; step 2 (`wan-3.0-i2v`) returns a clip animating that image. Both links open. |
| 2 | Character Promo | Upload a face photo. Prompt: "in a neon city" | Step 1 (`flux-pulid`) returns the same person; step 2 animates it. |
| 3 | Social Ad Bundle | Prompt only: "a red sneaker on a white pedestal" | Hero image, then a video of it. |
| 4 | Cinematic Short | Prompt only: "a lighthouse in a storm" | A clip and a separate soundtrack link. |
| 5 | Music Track | Prompt only | One music link. |
| 6 | Upscale Workflow | Prompt only | A clip, then an upscaled version of that same clip. |

Also check:
- **Cancel:** start any two-step recipe, press Cancel during step 1. The log says "Recipe cancelled.", no second step starts, Run is enabled again. Note whether the provider still charged for step 1.
- **Close mid-run:** close the modal during a run; confirm the run stops (no further steps in the log of the next open).
- **Library:** every finished output appears in the Library (and "Edit in Workbench" is offered). Reload the app: "Recent runs" for that recipe still lists the run.
- **Photo field:** with no photo, Run is disabled for recipes 1 and 2. Switching photo mid-upload keeps the latest one.
- **Failure:** use an invalid photo link; the error shows in the log and step status turns red, nothing is reported as finished.

If a recipe fails, note the step, the model id in the step row, and the log line, and open an issue: the model id or field mapping in `src/lib/recipeEngine.js` is the first place to look.
