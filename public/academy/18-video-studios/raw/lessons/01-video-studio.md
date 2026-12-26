# Turn a Prompt or One Photo into a Shareable Video Clip

> Pick the right Video Studio mode, generate a short clip from text, a photo or existing footage, then caption and publish it.

**Track:** Video Studios  
**Time:** ~35 minutes  
**Prerequisites:** None

## The Problem

You run a small shop or channel and need a fresh 6-second clip every day, but you have no footage, no editor and no shoot budget. You lose an hour comparing models and get clips that do not look like your product.

## The Concept

- Video Studio picks the mode for you: prompt only is text-to-video, a start image is image-to-video, an uploaded video is video-to-video.
- Attaching or clearing media resets the model to the first in that list, so pick your model again afterwards.
- Use image-to-video when the subject must look exactly like your picture; the prompt then only describes motion.
- The workflow menu holds special jobs: 'Keyframes (start + end)', 'References', 'Edit video', 'Extend uploaded video' and 'Motion transfer'.
- Style Preset only appends a phrase like 'cinematic style' to your prompt, so set it to None if it fights your wording.
- Keep one subject and one action per prompt, and name the camera move, such as 'slow dolly in'.

## Do It

### Step 1: Write a one-action text prompt

With nothing attached, Video Studio runs text-to-video. Keep one subject and one action, and name the camera move so the model has a clear job. Choose 9:16 and 5s for a social clip, then press Generate.

* *Example:* A barista pours latte art into a white cup, slow dolly in
* *You should see:* The progress overlay finishes and the result screen shows your clip.

### Step 2: Regenerate and keep the better take

Click Regenerate to get a second take with the same settings, then compare the two. Download the one you prefer straight away, because the History strip should not be your only copy.

* *Example:* Regenerate once, then Download
* *You should see:* You have two takes and one saved file you can explain choosing.

### Step 3: Animate a product photo

Attach a product photo as the start frame; the studio switches to image-to-video and the prompt only needs to describe motion. Attaching media resets the model, so pick your model again afterwards.

* *Example:* Slow orbit around the product, soft studio light
* *You should see:* The prompt placeholder reads 'Describe the motion or effect (optional)' and the clip starts from your photo.

### Step 4: Compare two models on one photo

Run the same photo and prompt in two different models, changing only the model. Keep the one that preserves your product's shape and label best.

* *Example:* Same photo, same prompt, two models
* *You should see:* You can name the model that kept the product recognisable.

### Step 5: Try Keyframes between two pictures

Open the workflow menu and choose 'Keyframes (start + end)', then attach a start frame and an end frame. Describe the transition in the prompt so the clip moves from one picture to the other.

* *Example:* A plain room, then the same room furnished
* *You should see:* The clip begins on your start frame and ends on your end frame.

### Step 6: Caption and send it on

On the result screen click 'Add AI Captions' and wait for the preview to update. Then use 'Open in Render' to keep editing or 'Publish to Social' to post.

* *Example:* Add AI Captions, then Publish to Social
* *You should see:* The preview shows captions, and Render or the publish dialog opens.

## Launch It

- Sell a pack of vertical product clips: three client photos animated, captioned and delivered as downloads.
- Use text-to-video for b-roll cutaways on your own channel instead of hunting stock footage.
- Offer clean-up for footage clients own: run watermark removal and deliver the cleaned copy.
- Log which model works best per product type so repeat jobs go faster.

## Exercises

- Easy: generate one 5 second text-to-video clip at 9:16, then Regenerate. Success: two downloads and a reason you prefer one.
- Medium: animate one product photo in two models with the same prompt. Success: you name the model that kept the product shape.
- Hard: make a 3 clip captioned vertical mini-campaign (photo animation, keyframes, b-roll). Success: three captioned downloads in one look and ratio.

---

## Reference

## What it is

Video Studio is a prompt bar with a model picker. If you only type a prompt, it runs a text-to-video model. If you attach a start-frame image, it switches to an image-to-video model and animates your picture. If you attach a video, it switches to a video-to-video tool. The default tool for an uploaded video is the AI Video Watermark Remover. You can pick others, such as editing, extending, motion transfer and upscaling.

Controls for aspect ratio, duration, resolution and quality appear and change depending on which model is selected. Not every control is available for every model.

After a run you get a result screen with Regenerate, Download, Extend (when the model supports it), Open in Render, Publish to Social and Add AI Captions. A History strip shows your earlier results. The routes #/text-to-video, #/image-to-video, #/video-to-video and #/video-watermark are explanatory landing pages. Their buttons send you into this same studio.

**Best for:** Beginners and creators who want to turn a prompt or a single picture into a short clip. It also suits those who want to try different video models side by side, extend a clip, or clean up an existing video (for example, remove a watermark) without leaving one screen.

## When to use it

- You want a short AI video clip from a text description (text-to-video).
- You have a photo, product shot, character or illustration and want it to move (image-to-video, 'Animate image').
- You have a start image and an end image and want the AI to fill the motion between them ('Keyframes (start + end)').
- You have an existing video and want to edit it, extend it, transfer motion onto a character image, remove a watermark, or run another video-to-video tool.
- You want to compare several video model families (Seedance, Kling, Veo, Wan, Pixverse, Hunyuan, Runway, Sora, MiniMax Hailuo, Vidu, LTX and others) using the same prompt.
- You want to extend a Seedance 2.0 result or upscale a result to 4K when the continuation model is available.

## Key features

- Three automatic modes: text-to-video (prompt only), image-to-video (an image is attached) and video-to-video (a video is attached). The studio switches model lists for you when you attach or clear media.
- A workflow menu with these exact options: 'Text to video', 'Animate image', 'Keyframes (start + end)', 'References', 'Edit video', 'Extend uploaded video', 'Motion transfer'.
- A catalog model picker (button labeled with the current model name, tooltip 'Select AI video model') with a large list of text-to-video, image-to-video and video-to-video models.
- Per-model controls: aspect ratio, duration (shown like '5s'), resolution (default label '720p' if the model gives none) and quality (default label 'basic'). Only the values the selected model supports are offered.
- Attachment buttons for start frame, end frame, image and video. A button to browse stock photos for the reference image, one to browse stock videos for video-to-video, and a button that pulls the last frame out of a video file for image-to-video.
- Advanced panel with 'Native Audio' and 'Character Lock' toggles plus extra model-specific controls such as negative prompt and seed when the model supports them.
- Motion & Style panel with a 'Camera Speed' slider and a Style Preset row (None, Cinematic, Anime, Realistic, Watercolor, Noir).
- Prompt helpers in a three-dot menu: GTM Boost, Recipes, Prompts. Also a Personalize button and a Thumbnail button.
- Result screen: Regenerate, Download, Extend (or Upscale to 4K), Open in Render, + New, Publish to Social, Add AI Captions, a scrubber and a History strip.
- Interrupted jobs are recovered: if a generation finished while you were away, a toast says 'Recovered a generation that finished while you were away'.
- Source button (tooltip 'Video source / workflow') whose menu holds the seven workflows; a model picker with category tabs, provider filter and 'Search models...'.
- Generate button with cost estimate ('≈ N credits' for video-to-video), progress overlay and Cancel; on failure it turns into '↻ Retry' with an inline error.
- Start-frame helpers: stock photo button ('Browse stock photos for i2v reference'), 'Use last frame of a video as I2V source' and the end-frame button.
- Result screen extras: 'Get link' (file link + watch page), 'Create landing page', frame scrubber and a right-hand History strip with Download and Delete on each thumbnail.
- Example Gallery with 'View Prompt' and 'Create This Style', and a 'MiniMax H3 Example Styles' rail at the bottom of the page.
- Prefill from other places: a prompt from the studio landing pages or GTM Boost, a sketch from Image Studio, template / academy links, and 'Edit in Video Studio' hand-offs (optionally starting Generate automatically).

## Modes

- **Text-to-video**: Prompt only. Uses a text-to-video model. Default model is the first in the catalog list (Seedance Lite). Use it for: Concept clips, b-roll, ideas without source art.
- **Image-to-video**: A start-frame image is attached. Uses an image-to-video model; the studio picks the first one in the list until you choose another. Use it for: Animate product shots, portraits, illustrations.
- **Video-to-video**: A video is attached. The studio switches to the video-to-video list; the first entry is AI Video Watermark Remover. Use it for: Edit, extend, motion transfer, remove watermark, upscale.
- **Extend**: Continues a previous result using a continuation model (for Seedance 2.0 it uses the stored request id of your last generation). Use it for: Make a clip longer or upscale to 4K.

## Every feature, one by one

### Text to video

Type a description in the prompt box (placeholder 'Describe the video you want to create') and press Generate. The studio runs the selected text-to-video model.

**Why use it:** Fastest way to get a clip when you have no source picture.

**You need:** A prompt. Without one you see 'Please enter a prompt to generate a video.'

**Watch out:** Available aspect ratios, durations and resolutions depend on the selected model.

### Animate image (image-to-video)

Attach a start frame image. The studio switches to the first image-to-video model and the prompt box placeholder becomes 'Describe the motion or effect (optional)'.

**Why use it:** Gives more predictable results because the first frame is your own picture. The built-in help tips also suggest starting with image-to-video for more predictable results.

**You need:** An image. Without one you see 'Please upload a start frame image first.' The prompt is optional.

**Watch out:** Shared upload limits in the app code are 10MB for images and 50MB for videos.

### Keyframes (start + end)

Workflow option that selects the model 'seedance-2-first-last-frame' so the clip starts on your start frame and ends on your end frame. The end frame can be added with the end frame button (tooltip 'Upload end frame image for I2V'); click it again to clear the end frame.

**Why use it:** Use for transformations or controlled transitions between two pictures.

**You need:** A start frame and an end frame image.

**Watch out:** Only models that have an end-frame input use the end frame.

### References

Workflow option that selects the model 'seedance-2-omni-reference' so you can guide the result with reference media.

**Why use it:** Use when you want the output to follow the look of reference images.

**You need:** Reference media attached with the attachment buttons.

**Watch out:** Exact reference counts and types are defined by the model and not confirmed here.

### Edit video / Extend uploaded video / Motion transfer

Three video-to-video workflows. 'Edit video' selects wan2.2-edit-video and needs a prompt describing the change. 'Extend uploaded video' selects wan2.7-video-extend. 'Motion transfer' selects wan2.2-animate and needs both a source video and a character image.

**Why use it:** Change, lengthen or re-animate footage you already have.

**You need:** An uploaded video. Motion transfer also needs the character image ('Please add the character image to animate.'). Edit needs a prompt ('Please describe the change you want.').

**Watch out:** When a video is attached the prompt can be disabled for tools that do not use text (for example watermark removal shows 'Video ready - click Generate to remove watermark').

### Video watermark removal

Attach a video with the video button (tooltip 'Upload video to remove watermark'). The studio switches to the video-to-video list whose first model is 'AI Video Watermark Remover' (id video-watermark-remover, described as removing watermarks, logos, captions and unwanted text). The prompt box is disabled and says 'Video ready - click Generate to remove watermark'.

**Why use it:** Clean a clip of overlays without writing a prompt.

**You need:** A video file.

**Watch out:** Upload limit for video is 50MB in the shared limits.

### Extend / Upscale to 4K

After a result appears, an Extend button shows when a compatible continuation model exists for the model you used. With one target it is labeled for that target (for example 'Upscale to 4K' or 'Extend (Seedance 2.0)'); with several it reads 'Extend / 4K' and opens a small menu. For Seedance 2.0 a banner reads 'Extending previous Seedance 2.0 generation - add an optional prompt to guide the continuation'.

**Why use it:** Make a clip longer or higher resolution without starting over. Clicking Extend does not generate by itself: it puts the continuation model into the prompt bar (prompt placeholder 'Optional: describe how to continue the video...') and you press Generate. With several targets the menu is titled 'Continue this video'.

**You need:** A finished generation from a supported model. Otherwise: 'No Seedance 2.0 generation found to extend. Generate a video first.'

**Watch out:** Not every model has a continuation model. If the continuation model is missing from the catalog you get 'Extend model not found in catalog'.

### Advanced: Native Audio and Character Lock

Open the Advanced button to reveal two toggles. Native Audio asks audio-capable models to produce sound. Character Lock reuses a stored character reference so the same character carries across clips.

Switching Character Lock on while a start frame image is attached stores that image as the reference. Later runs send it along as a reference image. Native Audio is hidden for models without an audio input and in video-to-video mode. Character Lock is hidden for models without character or reference-image input.

**Why use it:** Keep a character consistent or ask for generated sound.

**You need:** None, just switch them on.

**Watch out:** Only has an effect on models that support the matching input; which models do is not confirmed here.

### Motion & Style panel

The panel button reads 'Motion & Style' (and 'Less' while open). It opens with a Camera Speed slider (1-10, default 5) and Style Preset buttons (None, Cinematic, Anime, Realistic, Watercolor, Noir). A chosen style adds text like 'cinematic style' to your prompt for text and image runs. Moving Camera Speed away from 5 adds a phrase such as 'slow camera speed (2/10)' to the prompt.

**Why use it:** Quick style nudge without rewriting the prompt.

**You need:** None.

**Watch out:** Both are added to the prompt text, so they are suggestions to the model, not guarantees. They are not added for Extend or video-to-video runs. Models that have their own Guidance Scale show it as a slider in their model settings instead.

### Result actions

Regenerate re-runs the generation. Download (the 'Download MP4' button) saves the file. Get link saves it to your library and shows a File link, a Watch page and your link, with Copy and Open buttons. Create landing page opens the landing-page builder with the clip.

Open in Render saves the video as an asset and opens Render. + New returns to the prompt bar. Publish to Social opens the social publish dialog. Add AI Captions adds captions and updates the preview ('Preview updated with captions').

**Why use it:** Finish, share or continue editing your clip.

**You need:** A completed result.

**Watch out:** Open in Render can fail with 'Could not open in Render: ...' followed by the reason.

### Source button and model picker

The pill labeled 'Source' (tooltip 'Video source / workflow') opens the menu titled 'Source' with the seven workflows. The model button (tooltip 'Select AI video model') opens a split-pane picker with category tabs All, Text to Video, Image to Video and Video Tools, an 'All Providers' filter and a 'Search models...' box. Choosing a model in another tab switches the studio between text, image and video modes and refreshes the ratio, duration, resolution and quality buttons.

**Why use it:** Move between modes without leaving the page and find a model quickly.

**You need:** None.

**Watch out:** The Seedance entries also offer a speed (Standard speed or Fast) and profile choices (such as International, VIP, Mini, Spicy). Typing in the search box resets the provider filter to All.

### Aspect ratio, duration, resolution and quality buttons

Up to four buttons appear next to the model button. They are aspect ratio (tooltip 'Change aspect ratio'), duration ('Set video duration', shown like '5s'), resolution ('Set output resolution', '720p' when the model gives none) and quality ('Set output quality', 'basic' by default). Each opens a small list of the values the selected model supports.

**Why use it:** Choose shape, length and sharpness before generating.

**You need:** Optional; the first value of the model is picked automatically when you change model.

**Watch out:** A button is hidden when the model has no such option. In video-to-video mode all four are hidden. Duration and resolution are only sent when the model has them.

### Start frame helpers (stock photos, last frame, end frame)

Next to the image picker are three helpers. The first is a stock photo button (tooltip 'Browse stock photos for i2v reference'). The second is a button that takes a video file and uses its last frame as the start image (tooltip 'Use last frame of a video as I2V source'; toast 'Last frame loaded for I2V'). The third is the end-frame button ('Upload end frame image for I2V'; toast 'End frame loaded'). A video button ('Browse stock videos for v2v input') offers stock clips for video-to-video.

**Why use it:** Get a start image without leaving the studio, or chain clips by reusing the last frame.

**You need:** An image or a video file, or a stock pick.

**Watch out:** Frame extraction can fail with 'Failed to extract last frame: ...'. End-frame upload errors read 'Failed to upload end frame: ...'. Uploading these files needs an API key or sign-in. Otherwise the sign-in window opens.

### Generate, cost estimate, Cancel and Retry

Generate ✨ starts the job after a plan-access check. A 'Generating video...' overlay with a progress bar and the line 'Generating video (this may take a few minutes)...' appears and the button gets a Cancel option. For video-to-video runs an estimate like '≈ 3 credits' (or the currency the service returns) shows beside the button when it can be calculated. If a run fails, an inline error appears and the button reads '↻ Retry'.

**Why use it:** Start, stop and retry a generation and see the cost before spending.

**You need:** See the individual workflows for what is needed.

**Watch out:** The estimate is best-effort and only appears for video-to-video tools. Prompt messages: 'Please enter a prompt to generate a video.', 'Please upload a start frame image first.', 'Please upload a video first.'. If the page is reloaded mid-run, the finished clip is recovered into History.

### Result screen: History strip, scrubber and links

The finished clip plays on a canvas (muted, looping) with a 'Frame' scrubber and a time readout. A 'History' strip on the right lists this visit's clips; hovering a thumbnail shows Download and Delete (asks for confirmation), clicking one shows that clip again with its Extend options. Under the player are ↻ Regenerate, ↗ Extend, 🎬 Open in Render, + New, 💬 Add AI Captions, Download MP4, Get link, Publish to Social and Create landing page.

**Why use it:** Compare clips, scrub frames and share or reuse a result.

**You need:** A finished generation.

**Watch out:** Get link saves the clip to your library first. The History strip shows clips from this visit; Delete asks for confirmation and then removes the thumbnail. Created clips are also saved to your general generation history.

### Example Gallery and MiniMax H3 Example Styles

Below the prompt bar, an Example Gallery ('Click any card to view the prompt or create in this style') offers sorting, tag chips, View Prompt, Create This Style and Personalize This Demo on each card. A 'MiniMax H3 Example Styles' rail ('Click any clip for details, or create in this style') sits at the bottom.

**Why use it:** Start from a proven look and see its prompt.

**You need:** A click on a card.

**Watch out:** Create This Style fills the prompt and settings; you still press Generate. The gallery hides while a result is showing.

### Prefill and hand-offs

Video Studio can open with things already filled in. This includes a prompt and model chosen on the Text to Video, Image to Video or Video to Video pages or in GTM Boost. It also includes a sketch sent from Image Studio as the start frame.

Links with template, academy-template, prompt, style, aspect_ratio or duration also prefill the studio. So do 'Edit in Video Studio' hand-offs. These can carry a start image and a 9:16 or 16:9 ratio, and they can even start Generate automatically.

**Why use it:** Continue work from another studio without retyping.

**You need:** None.

**Watch out:** A model name that Video Studio does not have is ignored and the default model is used. The remembered prompt is used once.

### Finished video viewer

The generated video plays in the shared viewer with Improve Picture, captions, zoom, frame stepping, Loop Section, mini-player, frame capture (PNG/JPEG/copy) and a short GIF.

**Why use it:** To check colours, captions and detail on a result before you download or publish it.

**You need:** A finished video result.

**Watch out:** Viewing-only and in your browser: the downloaded or published file is not changed. Captured frames and GIFs are saved only when you choose to download them.

## How to use it

1. Open Video Studio (#/video) from the side menu.
2. Type your prompt in 'Describe the video you want to create', or attach media first.
3. Pick a workflow and model if you do not want the default.
4. Set aspect ratio, duration, resolution and quality for the chosen model.
5. Press Generate and wait for the progress overlay to finish.
6. Review the result, then download, extend, send to Render, caption or publish it.

## Inputs

- **Prompt**: Text description of the scene and motion. Placeholder changes by mode.
- **Start frame image** (optional): Image that becomes the first frame. Uploaded from your computer, from a URL or stock photo browser, or taken from the last frame of a video.
- **End frame image** (optional): Optional last frame for models with an end-frame input.
- **Source video** (optional): A video you upload for video-to-video tools.
- **Aspect ratio** (optional): Shape of the video (for example 16:9). Default comes from the model, otherwise 16:9.
- **Duration** (optional): Clip length in seconds, shown like 5s. Default comes from the model, otherwise 5.
- **Resolution** (optional): Output resolution; button label falls back to 720p if the model lists none.
- **Quality** (optional): Quality tier where a model has one; label falls back to 'basic'.
- **Style Preset** (optional): None, Cinematic, Anime, Realistic, Watercolor or Noir. Adds a style phrase to the prompt.

## What you get

- A generated video clip shown on the result screen
- Downloadable video file
- History entry (kept in the History strip)
- Optional captioned preview
- Optional saved asset in Render

## Example workflows

### Animate a product photo

1. Open Video Studio.
2. Attach your product photo as the start frame.
3. Type 'Slow orbit around the product, soft studio light' (optional).
4. Pick an image-to-video model and a 9:16 or 16:9 aspect ratio.
5. Click Generate, then Download.

### Text-to-video concept clip

1. Leave the workflow on 'Text to video'.
2. Type a one-action prompt.
3. Choose a model and duration.
4. Click Generate and review; use Regenerate for another take.

### Remove a watermark from a clip

1. Click the video button and choose your file.
2. Check the model shows 'AI Video Watermark Remover'.
3. Click Generate when the prompt box says 'Video ready - click Generate to remove watermark'.
4. Download the cleaned video.

### Make a longer Seedance clip

1. Generate a clip with a Seedance 2.0 model.
2. Click Extend / 4K (or Extend) on the result.
3. Optionally type how the clip should continue ('Optional: describe how to continue the video...').
4. Click Generate.

## Use cases

### Social media short

Create a vertical clip for a reel.

1. Choose 9:16.
2. Write a short action prompt.
3. Generate, then Add AI Captions, then Publish to Social.

**Result:** A captioned vertical video ready to post.

### Bring artwork to life

Animate an illustration or a portrait.

1. Attach the artwork.
2. Describe subtle motion.
3. Generate.

**Result:** A short animated clip starting from your artwork.

### Clean up footage

Remove logos or overlay text.

1. Upload the video.
2. Run the watermark remover.
3. Download.

**Result:** A cleaned copy of the video.

## Limits to know about

- **Model-specific controls**: A button you expect (for example Quality) may show only one value or nothing useful. Workaround: Switch to a model that lists more options, or accept the default.
- **50MB video upload limit**: Large source videos may be rejected. Workaround: Trim or compress the clip before uploading.
- **Extend availability**: No Extend button on some results. Workaround: Use 'Extend uploaded video' in the workflow menu with the downloaded clip, or choose a model with a continuation model.
- **Credits required**: Generation will not start without an API key and credits. Workaround: Sign in and add credits when prompted.

## Troubleshooting

- **Prompt box is greyed out** Why: A video is attached and the selected tool does not use text (for example watermark removal). Fix: Clear the video (click the video button again) to type a prompt, or just click Generate to run the tool.
- **Model changed by itself** Why: Attaching an image switches to the first image-to-video model, attaching a video switches to the first video-to-video model, and clearing media switches back to the first text-to-video model. Fix: Pick your model again after attaching or clearing media.
- **Style looks different than expected** Why: The Style Preset adds a phrase to the prompt and the model may interpret it loosely. Fix: Set Style Preset to None and describe the style in your own words.
- **Open in Render failed** Why: Saving the clip to the asset store failed. Fix: Use Download and import the file manually.

## FAQ

**What is the difference between text-to-video and image-to-video?**

Text-to-video builds a clip from words only. Image-to-video starts from a picture you attach and animates it; the prompt then only describes the motion.

**Where did Text to Video, Image to Video, Video to Video and Video Watermark go?**

#/text-to-video, #/image-to-video, #/video-to-video and #/video-watermark are landing pages that explain each mode. Their buttons (for example 'Start Creating Videos', 'Get Started Free') take you into Video Studio, where all of those modes live.

**Which model should I pick?**

The studio does not rank models for you. The in-app descriptions call Kling V3.0 Pro cinematic, Kling O1 high-resolution and Wan 2.2 5B Fast fast. The comparison table gives relative scores only. Try the same prompt in two models and compare.

**How long can my video be?**

Duration options come from the selected model (the button shows values like 5s). The default is the model's default or 5 seconds. The built-in help text mentions about 3 to 10 seconds, but the actual list depends on the model.

**Can I add sound?**

Open Advanced and switch on Native Audio. It only has an effect on models that can produce audio. You can also use the Audio studio separately.

**How do I keep the same character across videos?**

Switch on Character Lock under Advanced. It reuses a stored character reference.

**How do I extend a video?**

On the result screen click Extend (or Extend / 4K). For your own file use the 'Extend uploaded video' workflow.

**Can I send the video to editing?**

Yes. Click Open in Render on the result screen to save it as an asset and open Render. You can also Download it or add captions.

**Does Video Studio keep my past videos?**

A History strip on the page lists your results; completed generations are also saved to your generation history. Jobs that finish while you are away are recovered when you come back.

## Tips

- Keep prompts to one subject and one action.
- Name the camera move in words, for example 'slow dolly in' or 'static shot'.
- Use image-to-video when you need the subject to look exactly like your picture.
- Test a cheaper or faster model first, then switch to a higher-quality one for the final.
- Match aspect ratio to where the video will be posted before you generate.
- Use Regenerate to get a new take with the same settings.
- Change one setting at a time when comparing models.
- Write what you want to see, not what you do not want, unless the model has a negative prompt field.
- Download results you like; do not rely only on the History strip.
- Use Add AI Captions before Publish to Social for silent autoplay feeds.

## Related studios

- **Cinema Studio**: Cinema Studio builds camera, lens and film-look into a video prompt. Move there when: When you want real cinematography controls.
- **Cinema Templates**: Cinema Templates are guided, ready-made cinematic formats. Move there when: When you want a trailer, brand film or ad structure with simple form fields.
- **Storyboard Studio**: Storyboard Studio plans still frames for a story. Move there when: Before generating video, to plan shots.
- **Animate Studio**: Turn any image or product shot into a 3-12s video with AI motion.
- **Video Tools**: Upscale, extend, translate, clean up and enhance videos, plus Recast and Motion control.
- **Lip Sync Studio**: Make a portrait talk or re-sync any video to new audio.
- **Upscale Suite**: Enlarge and sharpen images with AI (AI Upscaler, Topaz, Seed Upscale).
- **Video Render**: Render is where clips are assembled and exported. Move there when: After a clip is ready.
