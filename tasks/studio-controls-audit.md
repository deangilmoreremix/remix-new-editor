# Studio controls audit

Compared with the live MuAPI catalog (`GET https://api.muapi.ai/api/v1/models`, 874 models, read 2026-11-27).
The studios build their settings from the bundled schemas in `src/lib/models.js` (auto-generated, "from models_dump.json").
`src/lib/muapi/liveModels.json` was regenerated on 2026-11-27 (854 models). Its `fields` come from `openapi.json`, which
often shares one schema across a family and so lists settings an endpoint ignores (see below); its `declared` list is
what the model list says the endpoint takes.

## Live settings the bundled copy does not list

| Group | Models | Not in live catalog | With a live setting not shown | Most common |
|---|---|---|---|---|
| Text to image | 84 | 3 | 0 | - |
| Image edit | 92 | 10 | 1 | Change Angle: aspect_ratio, loras, output_format |
| Text to video | 115 | 7 | 22 | resolution (9), camera_fixed (6), generate_audio (6), draft (3) |
| Image to video | 188 | 7 | 34 | resolution (17), last_image (16), draft (9) |
| Video to video | 77 | 0 | 20 | resolution (10), aspect_ratio (3), duration (2), language (2) |
| Lip sync | 16 | 1 | 3 | seed, align_audio, open_scenedet, separate_vocal |
| Audio | 24 | 1 | 6 | model (4), style / custom_mode / title (3 each) |
| Avatar | 13 | 1 | 5 | resolution (5), seed |
| Training | 3 | 1 | 2 | aspect_ratio, resolution, quality, duration |
| Video tools | 13 | 3 | 10 | resolution (4), aspect_ratio (3), language (2) |

The catalog lists setting **names** only, not their allowed values or ranges, so a value list still has to come from
somewhere else (the old snapshot, the provider's docs, or a real call).

## Video Resolution: done

Of the text-to-video and image-to-video models, 26 declare `resolution` in the live model list while the bundled copy
lacked it. For **each of the 26** the real `estimate-cost` endpoint prices resolution (lowest vs highest value differ,
for example Seedance 2 VIP 720p $1.50 vs 4k $6.75, Seedance 2.5 480p $0.68 vs 4k $6.80, Grok Imagine 480p $0.125 vs
720p $0.25), so they are now listed in a marked block at the end of `src/lib/models.js` (`LIVE_VIDEO_RESOLUTION`).
`src/test/models-live-resolution.test.js` fails if a model that the live list declares `resolution` for is missing it.

* **`openapi.json` is a superset.** `seedance-2-image-to-video` lists `resolution` and `high_bitrate` in its request
  schema, but its price is $1.25 at 720p and at 4k (and with high_bitrate on), while duration doubles it. It ignores
  them, so the studios do not offer them. 1080p and 4k are separate endpoints. Use the model list's `input_fields`
  (`declared` in `liveModels.json`) to decide what to show, not the request schema.
* `scripts/build-muapi-catalog.mjs` regenerates `src/lib/muapi/liveModels.json` (854 models, +67). `src/lib/models.js`
  has no generator: its header comment ("auto-generated from models_dump.json") is stale and `models_dump.json` holds only
  about 60 entries. The Video and Cinema studios read `models.js`, so changes there are made by hand or by a block like
  the one above.
* Two older entries list `4K` where the schema says `4k`; the API prices both the same, so they were left alone.

## Other video settings: done in the Video Studio (2026-11-29)

Added from the live model list, each in the Video Studio's Advanced panel (and sent through `extraParams`):

* **Generate audio** (6 text-to-video models: Seedance 1.5 Pro and Fast, Kling 3.0 Pro and Standard, LTX-2 Pro and Fast).
  It is priced by the real estimate-cost endpoint (Seedance 1.5 Pro $0.34 on vs $0.17 off, Kling 3.0 Pro $0.80 vs $0.55),
  so users can now switch it off to save money.
* **Fixed camera** (`camera_fixed`, 7 models), Kling 2.6 **Sound**, Wan 2.6 **Shot type**, Grok Imagine **Mode**,
  PixVerse 5.5 **Style / Thinking / Multi clip**. These do not change the price; the live model list is the evidence.
* **End frame field** for 13 image-to-video models (Kling 2.1 Pro, Kling O1, Kling 3.0, Wan 2.2, Seedance Lite and 1.5 Pro,
  Veo 3.1, Vidu Q2 start-end): the studio's end-frame upload was sent as `last_image_url`, not the `last_image` these
  models take, so it was ignored. They now name `last_image`.
* **Aspect ratio** for Grok Imagine image-to-video.
* A real bug fixed on the way: `generateVideo` (text to video) never merged `extraParams`, so settings passed from a
  studio were silently dropped there. Image-to-video, image-to-image and video-to-video already merged them.

Checked in the built app: with Generate audio off, the request to `seedance-v1.5-pro-t2v` carries `generate_audio: false`.
Guarded by `src/test/models-live-resolution.test.js` and `src/test/muapi-extra-params.test.js`.

## Audio Studio: done (2026-11-30)

* **A bigger bug than the missing settings.** `generateAudio` and `generateMusic` forwarded only a fixed list of fields, so
  every setting the studio drew from a model's schema was silently dropped: ElevenLabs TTS Turbo sent only `prompt` and
  `speed` (voice, stability, similarity and language never reached the API), Suno Add Vocals sent only `prompt` and `style`
  (vocal gender, style weight, weirdness, title, negative tags dropped). Both now merge `extraParams`, and the studio passes
  its schema values through it. Flat lists of URLs (`audios_list`) are accepted there too.
* **Six stub models had no `inputs` at all**, so none of their settings could show: MiniMax Speech 2.6 Turbo and HD (Voice ID,
  Volume, Emotion, English normalization, Sample rate, Bitrate, Channel, Format, Language boost), MiniMax Voice Clone
  (Custom voice ID, noise reduction, volume normalization, Accuracy) and Suno Create / Extend / Remix (Custom mode, Title,
  Persona, Instrumental, Negative tags, Vocal gender, Style / Weirdness / Audio weight, Continue at). They now list them.
* MiniMax speech endpoints require `voice_id`; the studio's Voice picker sent `voice`. It is now also sent as `voice_id`
  (MiniMax models only, and only when no Voice ID was typed).
* Voice Clone now asks for the sample text the live endpoint requires.
* Checked in the real Audio Studio: with Format wav, Sample rate 44100 and Language boost English chosen, the MiniMax Speech
  HD request carries all three plus `voice_id`.
* The other 18 audio models already match the live catalog exactly.

Left out on purpose: **Pitch** for MiniMax (an integer -12..12; the studio's Pitch control is a 0.5-2.0 multiplier, so
wiring it would send a wrong value).

### Model version selector (2026-11-30)
* The studio now shows **Model version** for the 7 Suno models and MiniMax Voice Clone. Versions are the live request schema's:
  Create / Extend / Remix V3_5 ... V6_WILD (default V6), Add Vocals / Add Instrumental V4 to V5, Mashup adds V4_5ALL, Generate
  Sounds adds V5_5, MiniMax Voice Clone speech-02-hd ... speech-2.6-turbo. The older bundled lists were stale subsets (no V6).
* Until a version is chosen the API's default applies, so the control shows it and nothing extra is sent.
* A bug fixed on the way: for the Suno models that go through `generateAudio` (Add Vocals, Mashup, Add Instrumental, Sounds) the
  payload's `model` was the studio's own id (for example `suno-add-vocals`), where the API takes a version. It is now the picked
  version, or absent. The estimate endpoint does not validate this value, so I could not prove the old value was rejected; it was
  simply wrong. The control also now shows an enum's default instead of "Select option" until a choice is made.
* Checked in the real Audio Studio: Suno Create with V5 sends `model: "V5"` to `suno-create-music`; Add Vocals with V4 sends
  `model: "V4"`; the default sends no `model`; Generate Sounds with V5_5 sends `model: "V5_5"`.

Guarded by `src/test/audio-live-settings.test.js` and `src/test/muapi-extra-params.test.js`.

## Video-to-video and Video Tools: done (2026-11-30)

* **47 settings added across 20 video-to-video and 10 Video Tools models**, from the live model list: Resolution on the
  upscalers, Seedance 2.5 edit / extend, Dance Effects, Wan 2.2 and Gemini Omni (the estimate-cost endpoint prices it, for
  example upscaler 720p $0.05 vs 4k $0.20); Topaz upscale factor; translate and caption Language and Theme; motion-control
  orientation and sound; reframe aspect ratio and duration; clipping highlight count; background-remover colour, format and
  audio; face-swap target and index; Gemini Omni trim, duration, seed and resolution. Topaz factor and a few durations do not
  change the estimate (flat or per-second pricing), so those rest on the live list alone.
* **The generic control engine drew every choice as a free text box.** Bundled schemas write a choice as `type: "string"`
  (or int) plus `enum`; the engine dispatched on `type` only. Any setting with an `enum` is now a dropdown (more than 6
  values) or a row of buttons, and the picked value keeps its type (4, not "4"). This also fixes the Video Studio settings I
  added earlier (Wan 2.6 Shot type, PixVerse Style / Thinking, Grok Mode), which would have been text boxes.
* **Video Studio, video-to-video mode** hid every control and its Advanced panel was limited to seed and negative prompt; it
  now draws the model's own settings there and sends them (only that model's own, non-empty values).
* Checked in the real app: Video Tools Studio shows AI Captions Language (45) and Theme (18), Topaz Upscale Factor 1/2/4,
  HeyGen's 178 languages, Luma aspect ratio and duration, Wan Animate Mode and Resolution, AI Video Upscaler Resolution and
  Copy Audio; the Video Studio opened in video-to-video mode shows the same for Topaz, Upscaler Pro and HeyGen. Request
  building is covered by unit tests; I could not complete a mocked upload in the browser, so the end-to-end send for these two
  studios is not browser-verified.

Left out on purpose: lists of ids (`character_ids`, `audio_ids` on Gemini Omni video edit) and media inputs (the watermark
image on Add Video Watermark needs an upload picker, not a control).
Guarded by `src/test/models-live-v2v.test.js`, `src/test/controls-choices.test.js` and `src/test/muapi-extra-params.test.js`.

## Lip Sync, Avatar and Training: done (2026-11-30)

* **A bug in the shared Advanced-panel helper, bigger than the missing settings.** `createAdvancedControls(...).update(newModel)`
  only hid or showed controls already drawn for the first model; it never drew the new model's controls, and the payload was
  still built from the first model. The Lip Sync Studio and the Video Studio's Advanced panel create the panel once and call
  `update` on a model change, so after switching models a user saw stale controls and never sent the new model's settings
  (Lip Sync's Advanced panel stayed empty even for Volcengine, which has real settings). `update` now redraws, builds the payload
  from the new model, keeps values that still apply (a seed, a negative prompt) and drops the rest. The Image Studio calls it
  too. My earlier browser checks of the Video Studio missed this because I chose the model before opening the panel; with the
  panel open, switching Seedance Lite to 1.5 Pro to Wan 2.6 to PixVerse now shows each model's own settings.
* **`generateAvatar` forwarded a fixed list of fields**, so every setting the Avatar Studio drew was dropped. It now forwards the
  model's own settings (and `extraParams`), like Lip Sync and Video Tools.
* **`processLipSync` listed `mode`, `separate_vocal`, `align_audio`, `align_audio_reverse`, `open_scenedet` and
  `templ_start_seconds` as "already forwarded" but nothing sent them**, so Volcengine's existing `mode` control was dropped too.
  They are forwarded now.
* **Settings added:** Resolution for five avatar models (InfiniteTalk image and video, LTX 19B, LTX 2.3, Wan 2.2 speech-to-video;
  priced by the estimate endpoint, for example InfiniteTalk $0.20 at 480p vs $0.40 at 720p), Seed for LTX 2.3, OmniHuman Fast
  mode, and the Volcengine lip-sync switches (Align audio, Align audio in reverse, Detect scene changes, Separate vocal, Start
  from). Fast mode and the Volcengine switches do not change the price, so the live list is the evidence.
* **Training:** nothing to do. No studio draws the training models (the `training` route redirects to Apps and `trainingModels` is
  read by nothing but `models.js`), so adding settings would be dead data.
* Checked in the real app: Avatar Studio shows Resolution (and Seed for LTX 2.3) per model; Lip Sync Studio shows Volcengine's Mode
  and five switches, OmniHuman's Output Resolution and Fast mode, LTX 2.3's Seed. I could not complete a mocked upload, so the
  final request from these studios is covered by unit tests rather than the browser.

Guarded by `src/test/models-live-avatar.test.js`, `src/test/studio-controls-update.test.js` and `src/test/muapi-extra-params.test.js`.

## Not done
* MiniMax Pitch (above).
* `draft` / `draft_request_id` (12 Seedance 2.5 models): a two-step preview-then-final workflow, not a single setting.
* Change Angle's own settings, and `aigc_watermark` on one MiniMax H3 model.
* The Cinema Studio reads the same model definitions, so it should show the same settings, but I only exercised the Video Studio.

## Already handled
* The 72 Edit Studio apps. Settings added from `src/data/muapiAppModelControls.json`: MiniMax H3 duration 5-15 s,
  face index 0-10 (Video Face Swap), all 9 Video Background Remover formats. Guarded by
  `src/test/muapi-app-model-controls.test.js`, which also checks every app setting against
  `src/test/fixtures/muapi-live-input-fields.json` (the live catalog's declared fields for the apps' models).
* **Seedance 2 apps do not get Resolution or High bitrate.** The live `seedance-2-image-to-video` endpoint declares only
  `aspect_ratio` and `duration`; 1080p and 4k are separate, pricier endpoints (`...-1080p` about 2.7x, `...-4k` about 5.4x
  the base price).
* Seed, negative prompt and audio on/off are not offered: none of the apps' models declares them.
* The 16 built-in Edit Studio tools: `src/test/edit-studio-tool-controls.test.js` (known gaps listed in the test).
