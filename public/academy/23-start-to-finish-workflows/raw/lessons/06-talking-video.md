# Make a Photo Speak Your Script With Lip Sync

> Turn a portrait and a written script into a finished talking video by building the voice first and syncing it second.

**Track:** Start-to-Finish Workflows  
**Time:** ~40 minutes  
**Prerequisites:** None

## The Problem

A coach wants weekly tip videos but hates being on camera. A photo and a script can be enough, but the sync studios cannot take typed text; they run on an audio file. So the order is portrait, voice, sync, then check the mouth before you download.

## The Concept

- The order is Image Studio, optional Character Studio, Audio Studio, then Lip Sync Studio or Avatar Studio.
- Lip Sync Studio and Avatar Studio are alternatives; Avatar Studio is a simpler single form with Kling Avatar models.
- A clear, front-facing, well-lit portrait and clean speech help the mouth match the audio.
- Character Studio only keeps the same person in a new outfit or scene, so skip it for a one-off video.
- Keep audio under 60 seconds, test a short line first, and get permission for any face and voice.

## Do It

### Step 1: Make a portrait (or use your own)

If you have no clear front-facing portrait, describe one in 'Describe the image you want to create', click Generate and then Download. Front-facing, clear, well-lit faces work best for lip sync.

* *Example:* a front-facing portrait with the face clearly visible
* *You should see:* A portrait image file on your device.

### Step 2: Keep the same person across images (optional)

Upload a clear face under Reference Face and describe clothes and place in Character Description, not the face. Leave the model on Flux PuLID, click Generate Character and Download.

* *Example:* wearing a navy blazer, in a bright office
* *You should see:* A portrait of the same person on your device.

### Step 3: Create the narration

Choose a speech model (default Minimax Speech Turbo) and type the exact words in the Prompt box. Click Generate Audio, press Play to listen, then Download Audio; keep it under 60 seconds.

* *Example:* Welcome. Here is this week's tip.
* *You should see:* You played it and it says the right words.

### Step 4: Make the portrait talk in Lip Sync Studio

Set Input to Portrait Image, click Upload portrait image and Upload audio file, and wait for the check marks. Pick a model (Infinite Talk is preselected) and click Generate.

* *Example:* Portrait under 10MB, audio under 10MB
* *You should see:* Both uploads show a check mark with the file name and a talking video appears.

### Step 5: Or use Avatar Studio instead

Choose a model at the top (default LTX LipSync), upload the portrait under 'Source Video/Image' and narration under 'Audio (for lip sync)'. Leave Native Audio off and click 'Generate Avatar Video'.

* *You should see:* A talking avatar video on the Avatar Studio page.

### Step 6: Check the mouth match and download

Play the video and check the face looks like your photo and the mouth follows the audio. If not, click Regenerate, use a clearer portrait or cleaner speech, or try another model. Then click Download (Download Video in Avatar Studio).

* *You should see:* The finished video plays and the downloaded file plays on your device.

## Launch It

- Sell presenter videos for people who will not film themselves: tips, welcomes, course intros.
- Confirm in writing that you have permission for the face and any voice used.
- Build a series on your own channel with one portrait and a new short script each week.

## Exercises

- Easy: Generate a 10 second narration in Audio Studio. Success: it says exactly your script and is downloaded.
- Medium: Make a talking video in Lip Sync Studio from a front-facing portrait. Success: both uploads show check marks and the mouth follows the speech.
- Hard: Make the same video in Lip Sync Studio and Avatar Studio. Success: two downloads plus a note on which matched the mouth better.

---

## Reference

**Best for:** Creators who want a presenter, character or avatar to speak a script without filming anyone.

## What you need

- A MuAPI key saved in Settings -> API keys (the "Muapi API Key" form). Generation uses your own MuAPI credits. You must also be signed in.
- A script: the exact words to be spoken. Keep the audio under 60 seconds (the in-app tip).
- A clear, front-facing, well-lit portrait photo under 10MB, or an idea to create one in Image Studio or Character Studio.
- Permission to use the face and any voice you use.

## Steps

### Step 1: Make a portrait in Image Studio (or use your own photo).

**Studio:** Image Studio

**Buttons:** Describe the image you want to create, Generate, Download

If you already have a clear, front-facing portrait, skip to step 3. Otherwise open Image Studio and type a short description in 'Describe the image you want to create', for example a front-facing portrait with the face clearly visible. Click Generate, then Download. Front-facing, clear, well-lit faces work best for lip sync.

**Result:** A portrait image file on your device.

**Next:** Download it (or find it in Library). You will upload it in Lip Sync Studio or Avatar Studio later.

### Step 2: Optional: keep the same person across images in Character Studio.

**Studio:** Character Studio

**Buttons:** Reference Face, Character Description, Generate Character, Download

Use this only if you want the same face in a new outfit or scene. Under Reference Face, upload a clear, front-facing face photo (10MB max). In Character Description, describe the outfit, scene and mood, and keep it about clothes and place, not the face. Leave the model on Flux PuLID, or choose Subject Reference. Click Generate Character, then Download.

**Result:** A portrait image of the same person on your device.

**Next:** Download it (or find it in Library), then upload it as the portrait in Lip Sync Studio or Avatar Studio.

### Step 3: Create the narration in Audio Studio.

**Studio:** Audio Studio

**Buttons:** Prompt, Generate Audio, Download Audio

Open Audio Studio and use the model picker to choose a speech model. The default is Minimax Speech Turbo. Type the exact words to be spoken in the Prompt box. For speech, the Voice list and the Speed slider (0.5x to 2.0x, in Advanced) may appear depending on the model. If you want a tone, describe it in the prompt. Click Generate Audio, press Play to listen, then click Download Audio.

**Result:** A speech audio file on your device (also in Audio Studio history).

**Next:** Download it, then upload it in Lip Sync Studio with 'Upload audio file', or in Avatar Studio under 'Audio (for lip sync)'.

### Step 4: Option A: make the portrait talk in Lip Sync Studio.

**Studio:** Lip Sync Studio

**Buttons:** Portrait Image, Upload portrait image, Upload audio file, Generate

Open Lip Sync Studio (#/lipsync). Next to 'Input:' choose Portrait Image. Click the portrait image button (Upload portrait image) and add your photo, then click Upload audio file and add your narration. The status labels change to a check mark with the file name. Pick a model from the Portrait Image group (the first one, Infinite Talk, is preselected at 480p) and, if shown, a resolution. Optionally type a talking style in the prompt box. Click Generate and wait. Limits: images 10MB, audio 10MB.

**Result:** A talking video of your portrait in the result canvas.

**Next:** Stay on the result canvas. Check it in step 6, or try Avatar Studio in step 5 if you prefer it.

### Step 5: Option B: use Avatar Studio instead (simpler single form).

**Studio:** Avatar Studio

**Buttons:** Source Video/Image, Audio (for lip sync), Generate Avatar Video

Open Avatar Studio (#/avatar), click the model button at the top and choose a model (the default is LTX LipSync; Kling Avatar models are described as Standard and Pro tiers). Under 'Source Video/Image' upload your portrait, then under 'Audio (for lip sync)' upload your narration. If a 'Prompt (optional)' box appears and the model requires it, fill it in. Leave 'Native Audio' off unless you want the model's own audio. Click 'Generate Avatar Video'. Pick Lip Sync Studio when you want the Portrait Image or Video toggle, a resolution picker and a history panel. Pick Avatar Studio when you want a simpler form, Advanced options and Kling Avatar models.

**Result:** A talking avatar video on the Avatar Studio page.

**Next:** Stay on the page and check it in the next step.

### Step 6: Check the mouth match and download the finished video.

**Studio:** Lip Sync Studio

**Buttons:** Download, Regenerate

Play the video. Check that the face looks like your photo and the mouth follows the audio. If the mouth does not match well, click Regenerate, use a clearer front-facing portrait, cleaner speech with little background noise, or try another model. When you are happy, click Download in Lip Sync Studio (or 'Download Video' in Avatar Studio). You can also click 'Add AI Captions'.

**Result:** You have a finished video: a talking video file you can play, which you downloaded with Download in Lip Sync Studio (or Download Video in Avatar Studio). Recent results also stay in the Lip Sync History panel and your generation history.

**Next:** Done. Play the downloaded file to check it.

## Checkpoints

- The portrait is clear and front-facing before you upload it.
- You played the narration audio in Audio Studio and it says the right words before you upload it.
- Both the portrait and the audio show as ready (a check mark with the file name) before you click Generate.
- The finished video plays, the face looks like your photo and the mouth follows the speech.
- The downloaded file plays on your device.

## Troubleshooting

- **I see 'Please upload an audio file first.' in Lip Sync Studio.** Upload an audio file with Upload audio file before clicking Generate.
- **I see 'Please upload a portrait image first.' in Lip Sync Studio.** You are in Portrait Image mode with no photo. Upload one, or switch to Video mode.
- **I see 'Upload a source video or image first' in Avatar Studio.** Upload your portrait under 'Source Video/Image', then click Generate Avatar Video again.
- **The mouth does not match the speech well.** Use a clear front-facing portrait, clean speech with little background noise, and try another model (for example Kling Avatar Pro in Avatar Studio).
- **Lip Sync shows 'No video URL returned by API'.** The model finished without a usable video. Try again, use another model, or a different photo or audio.
- **I see 'Please enter a prompt for this model.' in Audio Studio.** Type the words to be spoken in the Prompt box before clicking Generate Audio.
- **Generation will not start or a sign-in box appears ('Please sign in and add api credits.').** Sign in, make sure your MuAPI key is saved in Settings -> API keys, and that your account has credits.

## Tips

- Create the speech in Audio Studio first. Lip Sync Studio and Avatar Studio cannot take typed text; they are driven by an audio file.
- Keep the audio short. The in-app tip is to keep it under 60 seconds.
- For speech, write the exact words to be spoken in the Prompt box.
- Do a quick test with a short line before you generate a long one.
- Always download results you care about. Lip Sync History is stored only in your browser (up to 30 entries).
