# Dub Any Clip or Make a Portrait Speak with Lip Sync

> Use Portrait Image mode to make a photo talk, or Video mode to re-sync a clip to new audio, and choose a resolution that fits.

**Track:** Video Studios  
**Time:** ~30 minutes  
**Prerequisites:** None

## The Problem

A client wants their promo in Spanish, or a script changed after the shoot and the voice no longer matches the mouth. Re-filming is costly and subtitles alone feel cheap. Or you only have a headshot that needs to deliver a greeting.

## The Concept

- Portrait Image mode turns one photo plus audio into a talking video; Video mode re-syncs the mouth in a clip to new audio.
- Switching mode resets the model to the first in that group, so choose mode first, then model.
- You supply the audio from Audio Studio; the optional prompt only describes talking style and appears on some models.
- Resolution shows only for models that offer it, such as Infinite Talk (480p, 720p) and LTX (up to 1080p).
- Clear front-facing faces and clean audio under about 60 seconds give the best results.
- History keeps 30 entries in this browser only, so download what matters.

## Do It

### Step 1: Make the audio first

Lip Sync Studio is driven by an audio file, not typed text. Create a short greeting in Audio Studio without music and download it.

* *Example:* Thanks for your order, here is how to get started
* *You should see:* You have a clean audio file of about 20 seconds.

### Step 2: Use Portrait Image mode

Keep '🖼 Portrait Image' selected, upload a front-facing photo under 10 MB and the audio file. Keep the default model and resolution.

* *Example:* A front-facing portrait
* *You should see:* Both uploads show a READY state.

### Step 3: Generate and check the lips

Click 'Generate ✨' and wait. If you reload mid-run, the studio resumes the job and adds it to History. Check the mouth is in time with the words, then download.

* *Example:* Download lipsync-<id>.mp4
* *You should see:* The canvas shows a talking video that follows your audio.

### Step 4: Raise the resolution

Infinite Talk, the default Portrait Image model, offers 480p and 720p. Pick 720p, press '↻ Regenerate' to reuse your inputs, and compare sharpness against waiting time.

* *Example:* 480p versus 720p
* *You should see:* You can state the quality gain and time cost.

### Step 5: Dub a clip in Video mode

Switch to '🎬 Video' and upload a short clip under 50 MB and the new audio. The model resets to the first Video model, Sync Lipsync; pick another from the Video group if you prefer.

* *Example:* Sync Lipsync
* *You should see:* The result shows the same clip with lips matched to the new audio.

### Step 6: Caption and keep the result

Click '💬 Add AI Captions' on the best result and download it. History keeps only 30 entries in this browser, so save what matters.

* *Example:* Add AI Captions, then Download
* *You should see:* A captioned preview and a downloaded file.

## Launch It

- Offer language versions of a client's short ads: they send translated audio, you return a lip-synced cut.
- Make personalised greeting videos from one approved portrait and a recorded message.
- Fix script changes without a reshoot by replacing the speech, and bill it as a revision.
- Confirm the client owns the footage and has permission for any voice used.

## Exercises

- Easy: make a portrait speak a 10 second clip on defaults. Success: a downloaded MP4 where the lips follow the audio.
- Medium: re-sync a 15 second clip to new audio in Video mode. Success: matching lips with the background intact.
- Hard: render one portrait at two resolutions and caption the better one. Success: two downloads, a time note and one captioned final.

---

## Reference

## What it is

Lip Sync Studio has two input modes. In Portrait Image mode, you upload one clear face photo plus an audio file, and the studio produces a talking video of that person. In Video mode, you upload an existing video plus new audio. The studio changes the lip movement so it matches the new audio. This is useful for dubbing or replacing a voice-over.

You choose from a list of lip sync and talking-avatar models. You can optionally set a resolution and optionally type a prompt for talking style. Then click Generate.

Finished videos play in a result canvas where you can download, regenerate, publish to social, or add AI captions. A History panel keeps your recent results.

**Best for:** Beginners and creators who want a talking-head video from a photo and a voice recording, or who want to dub or replace the speech in a short video clip without re-filming.

## When to use it

- You have a portrait photo and an audio recording (voice-over, narration, song) and want the person in the photo to appear to speak it.
- You have a video of someone talking and want the mouth movement to match new or translated audio.
- You want to turn text-to-speech or a cloned voice from Audio Studio into a talking face video.
- You want a quick talking-head clip for a social post, explainer, or personalized message.

## Key features

- Two input modes: Portrait Image (photo + audio -> talking video) and Video (existing video + audio -> re-synced video).
- A model picker that lists image-mode models and video-mode models in separate groups.
- Resolution picker (for models that offer one): 480p, 720p, and on some models 1080p.
- Optional prompt box: 'Optional: describe the talking style or motion...' (only shown for models that accept a prompt).
- Upload buttons for portrait image, source video and audio, with progress and a READY state; drag and drop is supported.
- Pexels stock photo and stock video browsers for portrait or video sources.
- Result canvas with Download, Regenerate, New, Publish to Social, and Add AI Captions buttons.
- History panel of recent generations (stored in your browser, up to 30 entries).
- Resumes generations that were still running if you refresh the page (banner: 'Resuming N pending generation(s)...').
- Extra tools menu with GTM Boost, Recipes, Prompts; a Thumbnail button; and a Personalize trigger.
- Upload slots with percentage progress, READY state, drag and drop, and click-to-clear.
- Play/pause preview of the uploaded audio.
- Advanced Options panel with the selected model's extra settings.
- Native Audio switch for models that support it.
- Create landing page and Retarget buttons on the result.
- History strip: click to reopen, hover to download or delete.
- Generate button checks and error messages, plus Pexels attribution chip.

## Modes

- **Portrait Image**: Animates one still face photo so it speaks your audio. Use it for: Talking-head intros, avatars, explainers from a single photo.
- **Video**: Re-syncs the mouth in an existing video to new audio. Use it for: Dubbing, translating, replacing narration.

## Every feature, one by one

### Portrait Image mode

Turns one face photo into a talking video driven by your audio file. This is the default mode when you open the studio.

**Why use it:** You only have a photo (not a video) of the person or character.

**You need:** A portrait image and an audio file.

**Watch out:** Image uploads are limited to 10MB and audio uploads to 10MB under the app's shared MuAPI upload limits (see notConfirmed for the exact audio limit).

### Video mode

Takes an existing video and your audio, and changes the lip movement to match the audio.

**Why use it:** Dubbing, replacing a voice-over, or fixing the mouth movement after changing the speech.

**You need:** A source video and an audio file.

**Watch out:** Video uploads are limited to 50MB under the shared upload limits.

### Model selector

Click the model button to open a list. The list is grouped into 'Portrait Image' and 'Video' models. Switching mode automatically selects the first model of that mode.

**Why use it:** Different models differ in quality, speed and which extra options they offer.

**You need:** None.

**Watch out:** You can only use models that belong to the current mode. Switch between Portrait Image and Video to see the other group.

### Resolution picker

A resolution button appears only for models that offer a resolution choice. Infinite Talk, Wan 2.2 and Infinite Talk V2V offer 480p and 720p (default 480p). LTX 2.3 and LTX 2 19B offer 480p, 720p and 1080p (default 720p).

**Why use it:** Higher resolution looks sharper but is expected to take longer.

**You need:** None (a default is chosen for you).

**Watch out:** Hidden for models with no resolution option such as Sync Lipsync, LatentSync, Creatify and Veed.

### Optional prompt

A text box with the placeholder 'Optional: describe the talking style or motion...'. If filled, it is sent only to models that accept a prompt.

**Why use it:** To hint at the expression or style of the talking performance.

**You need:** None.

**Watch out:** The box is hidden for models that do not support prompts (for example Sync Lipsync, LatentSync, Creatify, Veed).

### Pending job recovery and History

Each submitted job is remembered. If you reload the page while a job is running, the studio resumes waiting for it and adds it to History when ready. History is kept in your browser, newest first.

**Why use it:** Long generations do not get lost if you close or refresh the tab.

**You need:** None.

**Watch out:** History keeps up to 30 entries and lives in this browser only.

### Result actions

After a video is ready you see it in a canvas with '+ New', '↻ Regenerate', '↓ Download', 'Publish to Social' and '💬 Add AI Captions'.

**Why use it:** To save, repeat, share or caption the result.

**You need:** A finished generation.

**Watch out:** Regenerate reuses the current inputs and clicks Generate again.

### Upload slots (IMAGE, VIDEO, AUDIO)

Each source is a small square button. These are 'IMAGE' (title 'Upload portrait image'), 'VIDEO' (title 'Upload source video', shown only in Video mode) and 'AUDIO' (title 'Upload audio file'). While uploading, the slot shows a percentage. When done, it shows READY and the status line shows a check mark with the file name.

You can also drop a file on a slot. If the file type is wrong, you see 'Drop an image file here.', 'Drop a video file here.' or 'Drop an audio file here.', depending on the slot. Clicking a slot that is READY clears it so you can pick another file. Switching between Portrait Image and Video mode clears the file of the other mode.

**Why use it:** Add or swap the face, the video or the voice quickly.

**You need:** An image (Portrait Image mode) or a video (Video mode), plus an audio file.

**Watch out:** You must be signed in to upload; failed uploads show 'Image upload failed', 'Video upload failed' or 'Audio upload failed' with the reason.

### Audio preview

Once an audio file is READY a small round play button appears next to the 'No audio' / file-name status. Press it to listen to the uploaded audio and press it again to pause.

**Why use it:** Check that you picked the right voice track before spending credits.

**You need:** An uploaded audio file.

**Watch out:** Plays the uploaded file only, not the generated video.

### Advanced options

The 'Advanced' button opens an 'Advanced Options' panel (the button then reads 'Less'; an X inside the panel also closes it). It lists the extra settings of the selected model, such as a seed on models that have one, and changes when you switch model. Resolution is not repeated there because it has its own button.

**Why use it:** Fine-tune a model beyond resolution and prompt.

**You need:** None.

**Watch out:** Which settings appear depends on the model; a model with no extra settings shows an empty panel.

### Native Audio toggle

A 'Native Audio' on/off switch appears only for models that list native audio support, and is hidden (and reset to off) for the others. Switching input mode resets it according to the first model of that mode. When it is on, the request asks the model to generate its own native audio.

**Why use it:** Use it with models that can produce their own sound along with the picture.

**You need:** None.

**Watch out:** Hidden for most models.

### Create landing page and Retarget

The result canvas also has 'Create landing page' and 'Retarget'. 'Create landing page' opens the landing page picker with the finished video loaded. 'Retarget' turns the video into a tracked video with a shareable link, switches Retarget on and opens its Retarget view in Analytics.

**Why use it:** Publish the clip on a page or follow up with people who watched it.

**You need:** A finished video with an https link.

**Watch out:** Retarget needs you to be signed in ('Sign in to use Retarget...') and a finished video; otherwise it says 'Retarget needs a finished video with a link.'

### History thumbnails: reopen, download, delete

The History strip on the right shows one square video per result (the newest has a highlight). Click one to load it into the result canvas. Hover it for a download button (saved as lipsync-<id>.mp4) and a delete button, which asks 'Delete this generation? This cannot be undone.' before removing it.

**Why use it:** Reuse or clean up earlier results.

**You need:** At least one result.

**Watch out:** The strip keeps up to 30 entries in this browser. Every finished result is also saved to your generation library.

### Generate button and checks

'Generate ✨' runs several checks. It checks your plan. It checks that an audio file is uploaded ('Please upload an audio file first.'). It checks that a portrait image ('Please upload a portrait image first.') or source video ('Please upload a source video first.') is there. It also checks that you are signed in.

While running, the button reads 'Generating...'. On failure, it briefly shows 'Error: ...' with the reason. If you picked a stock photo or video with the compass buttons, a Pexels attribution chip is shown under the upload row.

**Why use it:** Tells you exactly what is missing before credits are used.

**You need:** Audio plus an image (Portrait Image mode) or a video (Video mode).

**Watch out:** If you made a thumbnail with the Thumbnail button, it is sent along with the request.

### Finished video viewer

The lip-sync video plays in the shared viewer with Improve Picture, captions, zoom, frame stepping, mini-player and frame capture.

**Why use it:** To check the lip sync closely, frame by frame, before you download or publish it.

**You need:** A finished lip-sync video.

**Watch out:** Viewing-only: the downloaded file is not changed.

## How to use it

1. Choose the input mode: Portrait Image or Video.
2. Upload a portrait image (Portrait Image mode) or a source video (Video mode).
3. Upload the audio file that should drive the lips.
4. Pick a model from the model list.
5. Pick a resolution if the studio shows one.
6. Optionally add a prompt describing the talking style.
7. Click Generate and wait for the result.
8. Download, regenerate, publish or caption the result.

## Inputs

- **Portrait image**: A photo of the face you want to animate. Upload it, or pick one from the Pexels stock photo browser ('Select Portrait Photo').
- **Source video**: The video whose mouth movement will be re-synced. Upload it or pick one from the Pexels stock video browser.
- **Audio file**: The speech, singing or voice track that drives the lip movement. Any file the audio picker accepts (audio/*).
- **Model**: Which AI model does the lip sync. Preselected to the first model of the current mode.
- **Resolution** (optional): Output resolution for models that offer it.
- **Prompt** (optional): Optional text describing talking style or motion.

## What you get

- A lip-synced video (MP4) shown in the result canvas
- Downloadable file named like lipsync-<id>.mp4
- A History entry stored in your browser
- Optional AI-captioned preview

## Example workflows

### Talking portrait from a photo and a voice-over

1. Open Lip Sync Studio and keep '🖼 Portrait Image' selected.
2. Upload a clear front-facing photo.
3. Upload your voice-over audio.
4. Keep the default model and resolution.
5. Click 'Generate ✨', then '↓ Download'.

### Dub an existing clip

1. Click '🎬 Video'.
2. Upload the source video.
3. Upload the new audio (for example a translated voice-over).
4. Pick a model from the Video group, such as Sync Lipsync.
5. Click 'Generate ✨' and review the preview.

### Text to talking face

1. Create speech from your script in Audio Studio (#/audio) and download it.
2. Come back to Lip Sync Studio, upload the portrait and the speech file.
3. Generate, then use '💬 Add AI Captions' if you want subtitles.

## Use cases

### Personalized greeting video

Make a person in a photo say a custom message.

1. Record or generate the message audio.
2. Upload a portrait.
3. Upload the audio.
4. Generate.

**Result:** A short talking-head MP4.

### Dubbing a social clip into another language

Replace the original speech with translated speech and match the lips.

1. Switch to Video mode.
2. Upload the clip and the translated audio.
3. Pick a Video-group model.
4. Generate.

**Result:** The same clip with lip movement matched to the new audio.

## Limits to know about

- **No voice library**: You must bring your own audio file. Workaround: Create speech or a cloned voice in Audio Studio (#/audio), download it, then upload it here.
- **Upload size limits**: Large files are rejected. Workaround: Trim or compress the video to under 50MB and keep audio under 10MB.
- **Model groups are tied to the mode**: A video-only model cannot be used with a photo. Workaround: Switch the Input toggle to the mode that contains the model you want.

## Troubleshooting

- **I cannot find the resolution or prompt option** Why: These controls only appear for models that support them. Fix: Pick a model such as Infinite Talk or LTX 2.3 Lipsync, which offer resolution and a prompt.
- **The model list is different after I clicked Video** Why: The list depends on the mode, and switching mode resets the model to the first one in that group. Fix: Re-select the model you want after switching modes.
- **My earlier results disappeared** Why: History is stored in this browser only and keeps 30 entries. Fix: Download results you want to keep.

## FAQ

**What do I need to make a portrait talk?**

A portrait image and an audio file, in Portrait Image mode. Then click Generate.

**What is the difference between Portrait Image and Video mode?**

Portrait Image animates a still photo to speak your audio. Video re-syncs the mouth in an existing video to your audio.

**Which model is the default?**

In Portrait Image mode the first model, Infinite Talk, is selected (480p by default). In Video mode the first model, Sync Lipsync, is selected.

**Can I type what the person should say?**

No. This studio is driven by an audio file. Create speech from text in Audio Studio first, then upload it here. The optional prompt only describes talking style or motion.

**How long can the audio be?**

The in-app tips suggest keeping audio under 60 seconds for best results. The studio itself does not show a hard duration limit.

**Where are my results saved?**

In the History panel in your browser (up to 30 entries) and in your generation history. Always download anything important.

## Tips

- Clear, front-facing portraits work best.
- Keep audio files under 60 seconds for best results.
- Higher resolution models take longer but produce better quality.
- Use clean audio with little background noise.
- Test with a short clip before making a long one.
- Test your photo and audio at the default resolution first, then raise the resolution for the final render.
- Keep faces uncovered and large in frame.
- Download finished videos right away.
- Use Audio Studio to produce consistent voice tracks.

## Related studios

- **Avatar Studio**: Offers talking-avatar and lip sync models in a single-form layout. Move there when: When you prefer the Avatar Studio form or want its Native Audio toggle on supporting models.
- **Audio Studio**: Creates the voice or music you upload here. Move there when: When you need speech from text or a cloned voice.
- **Video Studio**: Generates new videos from prompts. Move there when: When you want a new scene instead of animating a face.
- **Video Tools**: Upscale, extend, translate, clean up and enhance videos, plus Recast and Motion control.
- **Character Studio**: Creates consistent character images. Move there when: When you need a portrait of a character before animating it.
