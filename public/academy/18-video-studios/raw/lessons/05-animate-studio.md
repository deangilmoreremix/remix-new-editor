# Bring Any Still Image to Life with Controlled Motion

> Write one motion prompt, choose duration and resolution, and turn a product photo, poster or illustration into a 3 to 12 second clip.

**Track:** Video Studios  
**Time:** ~30 minutes  
**Prerequisites:** None

## The Problem

You have strong product photos and posters but platforms reward motion and you have no video. Hiring an editor for a slow pan on every image is overkill, and other tools warp the subject or ignore your prompt.

## The Concept

- Animate is image-to-video: one image, a Motion Prompt, Duration (3, 5, 10, 12s) and Resolution (480p, 720p, 1080p), then Animate.
- The default is Seedance Lite; press the Model button to 'Choose a model', and actually pick one or it falls back silently.
- Describe one motion; a chip fills the box only when clicked, and an empty prompt in default mode uses the slow pan.
- Test at 5s and 480p first, since the page does not check what each model supports.
- Morphing comes from big moves on complex images; use a gentler prompt, shorter length or a Negative Prompt.
- Reference, First Last Frame and Omni Reference models need extra inputs, so use Video Studio.

## Do It

### Step 1: Upload a clean source image

Choose Upload image and add one high-contrast photo with a clear subject, under 10 MB. Only images are accepted here.

* *Example:* A product photo on a plain background
* *You should see:* A small preview appears under the picker.

### Step 2: Pick a motion with a chip

Click a suggestion chip to fill the Motion Prompt, since it only fills when clicked. Describe one motion only.

* *Example:* Zoom into the subject with gentle focus pull
* *You should see:* The Motion Prompt box shows the chip text.

### Step 3: Start cheap, then animate

Keep Duration at 5 seconds and Resolution at 480p for a test, then press Animate. Check the subject stays stable.

* *Example:* 5 seconds, 480p
* *You should see:* The result card shows the clip with its length and resolution.

### Step 4: Compare another model

Press the Model button until it reads 'Choose a model', pick an entry from MuAPI Model (I2V), and run the same image and prompt. If you pick none it uses Seedance Lite.

* *Example:* Same image and prompt, different model
* *You should see:* You can compare both clips in your generation history.

### Step 5: Finish with a negative prompt and higher quality

With a model chosen, add a Negative Prompt and raise Resolution to 720p or 1080p for the keeper. Step back if the model rejects a setting, then Download.

* *Example:* distortion, flicker
* *You should see:* A sharper clip with less warping is downloaded.

### Step 6: Animate a Photo Studio shoot

Switch the source to 'From Photo Studio', select a saved photoshoot and animate it. This needs at least one photoshoot saved in this browser.

* *Example:* Particle dust floating in light beams
* *You should see:* The result card shows an animation of your shoot.

## Launch It

- Offer photos-to-motion packs: each product photo becomes a 5 second clip for stories and listings.
- Animate your own poster or cover art for a looping visual on your channel.
- Turn approved storyboard frames into clips for a pitch reel.
- Join several clips in Timeline for a longer piece, since each clip is one move.

## Exercises

- Easy: animate one photo with a chip at 5s and 480p. Success: a downloaded clip where the subject does not warp.
- Medium: run one photo and prompt in two models. Success: you name the truer model and raise its resolution for the final.
- Hard: animate three product photos with three single motions and join them in Timeline. Success: a 15 second sequence with no distortion.

---

## Reference

## What it is

Animate Studio is a simple image-to-video page. The source can be an uploaded image or a photoshoot you made earlier in Photo Studio.

You write a Motion Prompt, or tap one of five suggestion chips such as Slow pan across the scene with subtle motion. You then pick a Duration (3, 5, 10 or 12 seconds) and a Resolution (480p, 720p or 1080p), and press Animate. In the default mode the studio calls the Seedance Lite image-to-video model with your prompt, duration and resolution.

If you want another model, press the Model button so it reads Choose a model. Then pick from the MuAPI Model (I2V) list. You can optionally open extra controls (Negative Prompt, Seed, Steps, Guidance Scale, Denoise Strength, CFG Scale, Thumbnail URL, Prompt Extend).

The finished video plays in a result card with a Download button. It is saved to your generation history, and when a brand exists it appears under Animation History. A Use My Brand row lets you connect brand details through a personalization window. Storyboard Studio can also send a frame and its motion prompt straight to this page.

**Best for:** Anyone who wants to bring a photo, product shot, poster or generated image to life with a short camera move or ambient motion, and wants control over the motion prompt, length and model.

## When to use it

- You have one image (product shot, portrait, artwork, storyboard frame) and want a short moving clip.
- You want to describe the motion yourself, for example slow pan, zoom in with focus pull, or floating dust particles.
- You want to compare different image-to-video models on the same image.
- You want to animate a photoshoot created in Photo Studio.
- You are continuing from Storyboard Studio and want to animate a frame.

## Key features

- Three source types: Upload image, From Photo Studio, or From campaign asset.
- Motion Prompt box with five one-click suggestion chips.
- Duration choices 3, 5, 10 and 12 seconds; Resolution choices 480p, 720p and 1080p.
- Default model Seedance Lite, or Choose a model with a large list of image-to-video models.
- Optional advanced fields when choosing a model: Negative Prompt, Seed, Steps, Guidance Scale, Denoise Strength, CFG Scale, Thumbnail URL, Prompt Extend.
- Use My Brand / Connect Personalization row for brand details.
- Result card with video player, details line and Download button.
- Animation History grid of the latest 8 animations for your brand.
- Hand-off from Storyboard Studio of frame image, motion prompt and duration.
- Source tab From campaign asset: pick an image from your brand's campaign assets.
- Result card buttons: 💬 Free Captions and Download.
- Video Pages button to put the finished video on a landing page.
- Clear checks and errors: "Please upload an image first" toast and an "Animation failed" banner.

## Modes

- **Default (Seedance Lite)**: Sends your prompt, source image, duration and resolution to the seedance-lite-i2v model. Use it for: Fast, simple animation with no setup.
- **Choose a model**: Uses the model you pick from MuAPI Model (I2V) and forwards the advanced fields you filled in. Use it for: Comparing models or using a higher end one.
- **From Photo Studio source**: Uses a saved photoshoot image as the source. Use it for: Animating branded product photos.
- **Storyboard hand-off**: Opens with the frame image, motion prompt and duration already filled when sent from Storyboard Studio. Use it for: Turning storyboard frames into clips.

## Every feature, one by one

### Source: Upload image

Uses the upload picker to add one image. After you choose it a small preview appears under the picker.

**Why use it:** The normal way to start.

**You need:** One image.

**Watch out:** Images only (videos and documents are not accepted here). The MuAPI image limit is 10 MB.

### Source: From Photo Studio

Shows a drop-down labeled Select a photoshoot... listing photoshoots you created in Photo Studio for your current brand, in the form category and style.

**Why use it:** Animate a branded product image you already made.

**You need:** At least one saved photoshoot. Otherwise you see: No photoshoots found. Create one in Photo Studio first.

**Watch out:** Reads photoshoots stored in this browser for the current brand (the one chosen in Brand DNA or last used, otherwise your first saved brand).

### Motion Prompt and suggestion chips

A text area with the placeholder 'Describe the motion or effect (optional)'. Five chips fill it for you. They are 'Slow pan across the scene with subtle motion', 'Zoom into the subject with gentle focus pull', 'Drift camera to the right with parallax'. The last two are 'Fade in from black with soft light bloom' and 'Particle dust floating in light beams'.

**Why use it:** Quick, safe motion ideas.

**You need:** Optional.

**Watch out:** The first chip looks highlighted from the start. However, the text box is pre-filled with a default sentence for the active source tab, not with that chip. The defaults are 'Cinematic motion that suits the image...' for Upload image, 'Slow rotational camera move around the product...' for From Photo Studio, and 'Subtle hero motion...' for From campaign asset.

Switching tabs swaps the default only while you have not edited it. If you clear the box, the default Seedance Lite mode uses the first suggestion (Slow pan across the scene with subtle motion).

### Duration and Resolution

Two drop-downs. Duration: 3, 5 (default), 10, 12 seconds. Resolution: 480p, 720p (default), 1080p.

**Why use it:** Pick length and sharpness; start at 480p for quick tests (change it from the 720p default).

**You need:** Optional, defaults apply.

**Watch out:** The page offers all values to every model. If a chosen model does not support a value the service may reject the request or adjust it; this is not checked in the code.

### Model: Seedance Lite (default) / Choose a model

A toggle button beside the label Model. In the default state it reads Seedance Lite (default). Press it and it reads Choose a model, a MuAPI Model (I2V) drop-down appears with Select a model... as the first entry, plus the advanced fields.

**Why use it:** Try a different look, higher fidelity or different length limits.

**You need:** Pick a model after switching, otherwise the studio quietly uses the default Seedance Lite.

**Watch out:** The list is built from the image-to-video models in the catalog, excluding the effect presets. It contains well over 100 entries (184 at the time of review), such as Kling, Veo, Seedance, Wan, Runway, Pixverse, Vidu, MiniMax Hailuo, Sora, LTX and others. Some entries need extra inputs, such as reference or first and last frames, that this page does not provide.

### Advanced model fields

After Choose a model is on: Negative Prompt (Things to avoid...), Seed (-1 for random), Steps (20), Guidance Scale (7.5), Denoise Strength (0.7), CFG Scale (0.5), Thumbnail URL (https://...), and a Prompt Extend checkbox. Placeholders show typical values; empty fields are not sent.

**Why use it:** Reproducibility and steering for models that support these settings.

**You need:** Optional.

**Watch out:** Not every video model supports every field; unsupported ones may be ignored.

### Use My Brand

A card labeled Use My Brand with the text Connect your brand: business name, colors, logos and reference frames. The Connect Personalization button opens the personalization window.

**Why use it:** Keep animations on-brand.

**You need:** Optional.

**Watch out:** The page does not state how the personalization data is applied to the animation request.

### Result and Animation History

After Animate, a card shows the looping video with the length and resolution (for example 5s, 720p), the label Image to Video and a Download button. Below, Animation History (Recent animations for your brand.) shows up to 8 saved animations.

**Why use it:** Review and download.

**You need:** A completed animation.

**Watch out:** History is only shown and saved when a brand exists in this browser. Every animation is also saved to the general generation history.

### Source: From campaign asset

The third source tab. It shows a drop-down labeled Select a campaign asset... listing every campaign asset of your current brand that has an image, in the form format (or platform) and headline (or Untitled). Choosing one loads its image and shows a small preview.

**Why use it:** Turn an ad or post image from a campaign you already generated into a short motion clip.

**You need:** At least one campaign asset with an image. Otherwise you see: No campaign assets found. Generate a campaign first.

**Watch out:** Reads brands and campaigns stored in this browser. Switching tab clears the current image and result.

### Hand-off from Storyboard Studio

When you send a frame from Storyboard Studio, Animate opens with that frame as the source image and its motion prompt already in the Motion Prompt box. If the frame came from a campaign asset the From campaign asset tab is selected, and the frame's duration is used (rounded and kept between 3 and 12 seconds).

**Why use it:** Animate storyboard frames without re-uploading them.

**You need:** A frame sent from Storyboard Studio.

**Watch out:** The hand-off is read once when the page opens; reopening Animate directly starts blank.

### Free Captions

In the result card, the 💬 Free Captions button opens the captions window for the finished video. When captioning finishes the preview and the Download link switch to the captioned version and a toast says Preview updated with captions.

**Why use it:** Add subtitles to the clip before downloading.

**You need:** A finished animation.

**Watch out:** If captioning fails a toast shows the error message and the original clip stays. The captioned version is a temporary in-browser file, so download it before leaving the page.

### Video Pages button

Under the Animate button, the Video Pages button (tooltip Put this video or picture on a landing page) opens the landing-page picker with your finished animation loaded. If there is no animation yet it uses the newest video or picture made in this session, or your newest in the history.

**Why use it:** Publish the animation on a landing page.

**You need:** None; it works best after Animate has finished.

**Watch out:** Only the finished video is sent, never the source image.

### Checks and errors

Pressing Animate without a source image shows the toast Please upload an image first and nothing starts. While running, the button reads Animating… and an overlay says Animating image.... If the request fails, the error toast appears and a red Animation failed banner with the message stays under the form so you can read it.

**Why use it:** Understand why nothing happened or why a run failed.

**You need:** None.

**Watch out:** Messages come from the service (for example insufficient credits); the page does not validate duration or resolution per model.

## How to use it

1. Open #/animate.
2. Pick Upload image, From Photo Studio or From campaign asset and add your source.
3. Write a Motion Prompt or tap a suggestion chip.
4. Set Duration and Resolution.
5. Optionally press the Model button to Choose a model.
6. Press Animate.
7. Download the result.

## Inputs

- **Source image**: The image to animate, from Upload image, From Photo Studio or From campaign asset. Without it you see the toast: Please upload an image first.
- **Motion Prompt** (optional): Text describing the motion.
- **Duration** (optional): 3, 5, 10 or 12 seconds.
- **Resolution** (optional): 480p, 720p or 1080p.
- **Model** (optional): Seedance Lite (default) or any entry from the MuAPI Model (I2V) list.
- **Advanced fields** (optional): Negative Prompt, Seed, Steps, Guidance Scale, Denoise Strength, CFG Scale, Thumbnail URL, Prompt Extend.

## What you get

- One video from 3 to 12 seconds, at 480p, 720p or 1080p as requested.
- A looping preview in the result card with a Download button.
- An entry in your generation history and, if a brand exists, Animation History.

## Example workflows

### Quick product animation

1. Open Upload image and add a product photo.
2. Click Zoom into the subject with gentle focus pull.
3. Keep 5 seconds and 480p.
4. Press Animate and watch the result.
5. If happy, rerun at 1080p and Download.

### Compare two models

1. Upload your image and write one motion prompt.
2. Run once with Seedance Lite (default).
3. Press the Model button to Choose a model and select another entry.
4. Press Animate again and compare both clips in your generation history.

### Animate a branded photoshoot

1. Create a photoshoot in Photo Studio.
2. In Animate pick From Photo Studio.
3. Choose Select a photoshoot... entry.
4. Pick Particle dust floating in light beams.
5. Press Animate and Download.

## Use cases

### Ad teaser from a product shot

Add a slow camera drift to a still.

1. Upload the shot.
2. Use Drift camera to the right with parallax.
3. Animate at 720p.

**Result:** A 5 second product video.

### Bring an illustration to life

Add floating particles or light to artwork.

1. Upload artwork.
2. Use the particle dust chip.
3. Animate.

**Result:** A looping atmospheric clip.

### Storyboard frame to clip

Turn a storyboard frame into video.

1. Send the frame from Storyboard Studio.
2. Review the prefilled prompt and duration.
3. Press Animate.

**Result:** A short video for that scene.

## Limits to know about

- **Options are not filtered per model**: A model may not support 1080p or 12 seconds and could reject or change the request. Workaround: Use 5s and 480p/720p if you see an error, then increase gradually.
- **Choose a model without picking one**: The studio silently falls back to Seedance Lite. Workaround: Pick an entry from MuAPI Model (I2V) before pressing Animate.
- **Reference-style models**: Models named Reference, First Last Frame or Omni Reference need extra inputs that Animate does not collect. Workaround: Use Video Studio (#/video) for those models.

## Troubleshooting

- **The subject distorts or morphs** Why: Large motions on complex images are hard for image-to-video models. Fix: Use a gentler prompt (subtle camera move), a shorter duration or a different model.
- **Prompt is not followed** Why: Some models weigh the image more than the text. Fix: Simplify the prompt to one motion, add Negative Prompt, or try another model.
- **Clip is shorter than expected** Why: The chosen model may cap duration. Fix: Pick a different model or shorter setting; join clips in Timeline.

## FAQ

**What model does Animate use by default?**

Seedance Lite (model id seedance-lite-i2v). The Model button reads Seedance Lite (default) until you switch it.

**How long can the video be?**

You can choose 3, 5, 10 or 12 seconds. Default is 5.

**Which resolutions are available?**

480p, 720p (default) and 1080p. Whether a specific model supports each is not checked by the page.

**Do I have to write a prompt?**

No. In the default mode an empty prompt uses Slow pan across the scene with subtle motion. A specific prompt usually gives better control.

**Can I animate a video?**

No. Animate takes images only. For video, use Video Tools or Video Studio.

**Where do my animations go?**

You get a result card with Download, an entry in your generation history, and (when a brand exists) an Animation History entry.

**Why is Animation History empty?**

It is tied to a brand saved in this browser. Without one, history is not shown there.

**What is Use My Brand?**

A button that opens a personalization window to connect your business name, colours, logos and reference frames.

## Tips

- Describe only one motion at a time.
- Start at 480p to save time; upscale later if needed.
- Use clean, high contrast images with a clear subject.
- Add a Negative Prompt such as distortion or flicker when using Choose a model.
- Test with the default model first, then compare one or two others.
- Keep the same image and prompt when comparing models.
- Download the clip you like straight away.

## Related studios

- **Effects Studio**: Preset effects instead of free prompts. Move there when: When you want a named effect like Cakeify or Dolly In.
- **AI VFX Studio**: Hollywood camera moves, explosive VFX and AI effects from a single image.
- **Video Studio**: Full video generation with every model option. Move there when: When you need start and end frames, reference clips or audio.
- **Storyboard Studio**: Can send a frame, motion prompt and duration to Animate. Move there when: When you are planning a multi-shot sequence.
- **Image Studio**: Generate images from text or reference photos with 80+ AI models.
- **Video Tools**: Post-processing for finished clips. Move there when: To upscale or caption an animation.
- **Lip Sync Studio**: Makes an image or video speak. Move there when: When the subject should talk.
- **Brand Studio**: Paste any website URL - get your Brand DNA, on-brand campaigns, product photos and videos.
- **Timeline Editor**: Multi-track timeline for editing and rendering your videos, with built-in AI tools.
