# MuAPI media capability matrix

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

Basis: what the existing SmartVideo MuAPI clients expose in code. **Unverified against live MuAPI**: no key was used, no generation was run, and no price was read. Model-level support (which model accepts which parameter) lives in each repo's model catalog (`src/lib/models.js` / `lib/models*` and, in OHB, `catalogs/muapi-catalog-latest.json`) and is not re-audited here.

| Capability | remix-new-editor (`src/lib/muapi.js`, `MuapiClient`) | OpenHiggsBolt (`src/lib/muapi.js` for image, video, upload, lip sync; the rest from `packages/studio/src/muapi.js`, a workspace package; which app screens call each function was not traced) | Live-verified |
|---|---|---|---|
| Text to image | `generateImage` | `generateImage` | no |
| Image to image / edit | `generateImage` with image inputs, `imageEdit` | `generateI2I` | no |
| Text to video | `generateVideo` | `generateVideo` | no |
| Image to video | `generateVideo` (image input) | `generateI2V` | no |
| Video to video / video tools | `processVideoTool` | `processV2V`, `estimateV2VCost` | no |
| Lip sync | `processLipSync` | `processLipSync` (both files) | no |
| Audio / music | `generateAudio`, `generateMusic` | `generateAudio` (packages/studio) | no |
| Avatar / video effects | `generateAvatar`, `generateVideoEffect` | not found | no |
| Captions | not found as a dedicated method | `generateCaptions` | no |
| Text generation / vision (LLM) | `generateText`, `generateTextStream`, `text`, `vision` | not found | no |
| Motion graphics / recast / motion control | `runMotionGraphics`, `processRecast`, `processMotionControl` | `runMotionGraphics`, `processRecast`, `processMotionControl` | no |
| Marketing studio ad | `generateMarketingStudioAd` | `generateMarketingStudioAd` | no |
| LoRA training | `trainLora` | not found | no |
| Image upscale, background removal, expand | via `processVideoTool` / models | `upscaleImage`, `removeBackground`, `expandImage` | no |
| Layer decomposition | not found | `decomposeLayers` | no |
| Upload a file | `uploadFile` | `uploadFile` (+ `muapiUpload.ts`) | no |
| Poll / resume / cancel | `pollForResult`, `cancelRequest`, `cancelAllRequests` | `pollForResult`, `resumeGeneration` | no |
| Balance | `getBalance`, `checkKey` | `getUserBalance` | no |
| **Cost estimate before running** | `calculateDynamicCost` (calls MuAPI; response shape not verified) | `calculateDynamicCost`, `estimateV2VCost` (packages/studio) | no |
| History / delete | `getHistory`, `deleteMedia` | `getHistory`, `deleteMedia` | no |
| Workflows and agents (MuAPI-side) | not found | many (`executeWorkflow`, agent chat, node runs) | no |

## Honest implications
- The Bulk Video Factory's generation planner (`planGeneration`, `createGenerationLedger`) takes a **provider function and a unit cost as inputs**. It was tested with fake providers; it is **not connected** to any of the methods above, and its cost field is `null` when no price is supplied (it never guesses). `PM-SV-muapi-media-adapter` is `not-started`.
- Which of these routes is billed, and at what price, is unknown here. Hybrid and Full AI modes cannot be proven end to end without paid calls, which require explicit approval and a budget.
- Postmill's own media providers (`PROV-MEDIA`, 37 imported entries) use per-organization provider keys inside Postmill; routing them to MuAPI is the planned adapter, not existing behaviour.
- remix uses a Supabase edge function `muapi-proxy`; OHB calls MuAPI through its own Next/Netlify routes. Behaviour was compared by reading, not by running both.
