# Build a Batch of UGC Ads With One AI Creator

> Create one AI creator, give them a script and a voice, then repeat with new hooks to produce a testable batch of UGC-style ads.

**Track:** Start-to-Finish Workflows  
**Time:** ~60 minutes  
**Prerequisites:** None

## The Problem

A brand wants five talking-to-camera ads for one product to test different openings. Five random AI faces cannot be compared. A batch works when everything stays constant (face, product, proof, call to action) and you change one thing, usually the hook.

## The Concept

- The order is Character Studio, Video Studio, Audio Studio, Lip Sync Studio, Library, Timeline Editor.
- Character Studio has one reference and no training or seed lock, so reuse the same Reference Face and describe clothes and place, not the face.
- Write the script like speech: hook, pitch, proof, call to action. For a batch, change only the hook line.
- Lip Sync Studio takes a Video clip or a Portrait Image plus your audio; keep each audio file short (under 60 seconds).
- No studio hands off to the next; Library saves everything you generate, so collect the batch there and name files by ad number.
- Keep the hook in the first 2 seconds, and test each export with sound off and on.

## Do It

### Step 1: Make your AI creator

Leave the model on Flux PuLID and upload one clear front-facing face under Reference Face. Describe outfit, place and mood in Character Description, click Generate Character, use Generate Again for variations and Download your favorite.

* *Example:* wearing a casual hoodie, sitting in a car, natural daylight
* *You should see:* A portrait of your creator saved on your computer.

### Step 2: Animate the portrait into a clip

Attach the portrait as the start frame so the workflow becomes 'Animate image'. Describe one action, set the aspect ratio to 9:16 if offered, click Generate and Download.

* *Example:* The creator looks at the camera, smiles and holds up the product
* *You should see:* A short clip of your creator saved on your computer.

### Step 3: Turn your script into a voice-over

Pick a speech model such as Minimax Speech Turbo, write the exact spoken words in Prompt like a real person talks, Generate Audio and Download Audio. For a batch change only the hook line.

* *Example:* Hook line + same pitch and call to action
* *You should see:* A speech audio file for one ad that does not sound read-aloud.

### Step 4: Make your creator say the script

Next to Input choose Video (clip up to 50 MB) or Portrait Image (up to 10 MB), upload it and your audio with Upload audio file, and wait for the check marks. Click Generate, check the mouth against the audio, then Download.

* *You should see:* A talking video where the mouth matches the audio.

### Step 5: Collect the batch from Library

Click Videos, search with 'Search by prompt or model...' and sort by Newest first; use the Audio filter for voice files. Hover each item you need and click Download, then name the files by ad number and hook.

* *You should see:* Your clips and voice files are downloaded to your computer, ready to name by ad.

### Step 6: Assemble each ad on the timeline

Click New project, import your files and put the talking clip first. Use Add Track for product shots over the pitch and proof, cut with B, and keep the hook in the first 2 seconds.

* *You should see:* One ad plays from hook to call to action.

### Step 7: Export the ad, then repeat with a new hook

In the Export tab choose a Preset, Frame Rate and Aspect ratio, fix bars with Contain or Cover, click Render, then Open Export. Test with sound off and on, then change only the hook for the next ad.

* *Example:* 9:16 if offered
* *You should see:* The MP4 opens in a new browser tab and plays with the right aspect ratio, with sound on and off.

## Launch It

- Sell a test batch of three to five variants of one product with the same creator and a different hook each.
- Label every export by ad number and hook line, and report results against that one variable.
- Lock the constants, vary one thing and keep the winner; always have permission for any face and voice.

## Exercises

- Easy: Make one creator portrait in Character Studio from a reference face. Success: it is downloaded and clearly looks like the reference.
- Medium: Make one talking clip with an Audio Studio voice and Lip Sync Studio. Success: the mouth matches the audio and the file is downloaded.
- Hard: Export three ads sharing face, product and call to action with three hooks. Success: three MP4s named by hook that play with sound off and on.

---

## Reference

**Best for:** Marketers, freelancers and small brands who want several short talking-to-camera style ads of one product with the same AI creator, to test different hooks.

## What you need

- MuAPI key saved in Settings -> API keys (Muapi API Key). Generation in Character, Video, Audio and Lip Sync studios uses your own MuAPI credits. Cost per model is not documented in the studio guides.
- Character Studio and Lip Sync need you to be signed in; Character Studio can show an upgrade prompt if your plan lacks full access.
- One clear, front-facing, well-lit face photo (JPG/PNG/WebP, 10 MB or smaller) of a person you have permission to use, or a generated portrait.
- A short script for each ad: hook, pitch, proof and call to action (the Academy lesson How UGC Works suggests under 30 seconds spoken, about 75 to 90 words).
- Your product photo or product clips for b-roll (optional).

## Steps

### Step 1: Make your AI creator: one face, shown in a new look and setting.

**Studio:** Character Studio

**Buttons:** Flux PuLID, Reference Face, Character Description, Generate Character, Generate Again, Download

Open Character Studio (#/character). Leave the model on Flux PuLID. Under Reference Face upload one clear, front-facing face photo. In Character Description describe the outfit, place and mood, not the face, for example 'wearing a casual hoodie, sitting in a car, natural daylight'. Click Generate Character, then use Generate Again for a few variations and Download the one you like best. Keep this same reference photo and a similar description pattern for the whole batch. Note: the Academy lesson talks about anchor images and training a LoRA; Character Studio has one reference only, no training step and no seed lock, so reuse the same reference every time.

**Result:** A portrait image of your creator, saved on your computer.

**Next:** No one-click hand-off exists from Character Studio to Video Studio. Download the image, then upload it in Video Studio with the start frame image button.

### Step 2: Animate the portrait into a short clip of your creator.

**Studio:** Video Studio

**Buttons:** Animate image, Advanced, Native Audio, Character Lock, Generate, Download

Open Video Studio (#/video). Attach your portrait as the start frame image; the studio switches to an image-to-video model and the prompt box says 'Describe the motion or effect (optional)'. Describe one subject and one action, for example the creator looks at the camera, smiles and holds up the product. Match the aspect ratio to where you will post (the Academy lesson uses 9:16 for Reels, TikTok and Shorts) if the model offers it. Click Generate and then Download the clip. The Academy example made speech and mouth movement together in one image-to-video pass; Video Studio has a Native Audio toggle under Advanced, but which models support it is not confirmed. If your clip already has the voice you want, you can skip steps 3 and 4. To make a clip without a start image, use the 'Text to video' workflow instead.

**Result:** A short silent or generated-sound clip of your creator saved on your computer (the clip also appears in the Library and in the History strip).

**Next:** No one-click hand-off to Lip Sync Studio. Download the clip, then upload it in Lip Sync Studio (Video mode) with the Upload source video button. If you prefer, you can skip this clip and upload the portrait from step 1 with Upload portrait image in Portrait Image mode.

### Step 3: Turn your script into a voice-over file.

**Studio:** Audio Studio

**Buttons:** Prompt, Generate Audio, Download Audio

Open Audio Studio (#/audio) and pick a speech model (the guide suggests Minimax Speech Turbo for a first try, with a Voice from the list). In the Prompt box write the exact words to be spoken, written the way a real person talks. Numbers and acronyms should be written as you want them spoken. Click Generate Audio, play the result, then click Download Audio. Make two or three takes if the first sounds read-aloud. Keep each file short: Lip Sync Studio suggests audio under 60 seconds. For a batch, change only the hook line and keep the pitch and call to action the same.

**Result:** A speech audio file for one ad.

**Next:** No one-click hand-off to Lip Sync Studio. Download it, then upload it in Lip Sync Studio with the Upload audio file button.

### Step 4: Add the speech: make your creator say the script.

**Studio:** Lip Sync Studio

**Buttons:** Video, Portrait Image, Upload source video, Upload portrait image, Upload audio file, Generate ✨, ↓ Download

Open Lip Sync Studio (#/lipsync). Next to Input: choose Video to re-sync your clip from step 2, or Portrait Image to make the step 1 portrait talk. Upload the clip with Upload source video (up to 50 MB) or the portrait with Upload portrait image (up to 10 MB), then upload your voice with Upload audio file. Wait until each label shows a check mark with the file name. Leave the default model and resolution first, click Generate ✨, and wait for the button to return from 'Generating...'. Check the mouth against the audio, then click ↓ Download. If it looks off, use a clearer front-facing face and clean one-speaker audio, or try another model.

**Result:** A talking video of your creator saying your script, downloaded to your computer.

**Next:** No one-click hand-off to Timeline. Repeat steps 2 to 4 for each variant (same face and product, new hook line), then collect the clips in Library (step 5) and import them in Timeline (step 6).

### Step 5: Collect the batch: find every clip you made and download the ones you want to assemble.

**Studio:** Library

**Buttons:** Videos, Search by prompt or model..., Newest first, Download

Open Library (#/library). Everything you generate in any studio is saved here automatically. Click Videos to show only clips, search with 'Search by prompt or model...' and use the sort menu (Newest first or Oldest first) to find your batch. Hover a clip and click Download, or click it to preview first. Use the Audio filter for your voice files. The Uploads view has Use in studio, but its list is only Image Studio, Edit Studio, Upscale Suite, Effects Studio, Cinema Studio, Storyboard Studio, Video Tools and Audio Studio, so it does not send files to Timeline.

**Result:** The clips and voice files for your batch are downloaded in one folder, named by ad.

**Next:** Download the files, then import them in Timeline Editor using the Import media from files button in the media pool.

### Step 6: Assemble one ad: put the talking clip first and cut in your product footage.

**Studio:** Timeline Editor

**Buttons:** New project, Project name..., Add Track

Open Timeline Editor (#/timeline). Click New project, type a name in the Project name... box and open it, then open the Edit tab. In the media pool, import your downloaded files with the Import media from files button (its tooltip), then drag the talking clip onto a track. Add a second track with Add Track and place product shots or screen recordings over the pitch and proof parts; the Academy lesson says this also hides small imperfections in the face footage. Use the Blade Tool (B) to cut, and the clip Properties panel for fades and captions. Keep the hook in the first 2 seconds. The Music Tool can add a soundtrack if you want one. Make one timeline per ad variant using the plus button for a new timeline tab.

**Result:** One assembled ad on the timeline that plays from hook to call to action.

**Next:** Stay in Timeline Editor and open the Export tab (step 7).

### Step 7: Export the ad as an MP4, then repeat for the next variant.

**Studio:** Timeline Editor

**Buttons:** Export, Render, Export FCPXML

Open the Export tab (Render your timeline as an MP4 video). Choose a Preset (Draft 720p, Standard 1080p or High Quality 4K), a Frame Rate (default 30) and the Aspect ratio for your platform, for example 9:16 for Reels, TikTok and Shorts if it is offered. If the picture looks cropped or has bars, change the Contain or Cover fit. Click Render and wait for the progress to finish. Then click Open Export on the latest job: the finished MP4 opens in a new browser tab, and you save it from there with your browser's download or Save video as option. Do a test with the sound off (do the captions or visuals carry the hook?) and once with sound on before you ship it. Then go back to step 2, keep the same face, product and call to action, and change only the hook or angle for the next ad.

**Result:** You have a finished UGC-style ad video: an MP4 you can play and save: after Render finishes, Open Export opens it in a new browser tab.

**Next:** Done. Download the MP4 from the Export tab. Use Export FCPXML only if you want to finish in Final Cut Pro, Premiere or DaVinci Resolve.

## Checkpoints

- The face in your portrait is the same person across all variants (same reference photo every time).
- Each ad changes only one thing, such as the hook line, so you can tell later what worked.
- The mouth in the Lip Sync result matches the audio, with a clear single speaker and no background noise.
- Your Timeline export plays from start to end with the right aspect ratio, with sound on and with sound off.
- You downloaded your files right away; History in Lip Sync and Audio studios lives only in this browser.

## Troubleshooting

- **Character Studio says 'Upload a reference face first', or the face does not look like the reference.** Upload a sharp, front-facing, evenly lit photo under Reference Face. Describe only clothes, place and mood in Character Description, not the face. Open the Model dropdown and try Subject Reference, or click Generate Again.
- **An upgrade prompt or sign-in box appears when I click Generate Character, Generate or Generate Audio.** Sign in, finish the upgrade or credits prompt if shown, and connect your MuAPI key (Settings -> API keys), then click the button again.
- **Video Studio says 'Please upload a start frame image first.' or 'Please enter a prompt to generate a video.'** Attach your portrait as the start frame image for image-to-video, or switch the workflow to 'Text to video' and type a prompt.
- **Lip Sync says 'Please upload an audio file first.' or 'Please upload a source video first.'** Upload the missing file with Upload audio file or Upload source video (or switch Input to Portrait Image and use Upload portrait image). Wait for the check mark, then click Generate ✨ again.
- **An upload is rejected for size.** Keep images at 10 MB or smaller, videos at 50 MB or smaller and Lip Sync audio at 10 MB or smaller (the Audio Studio reference upload checks 20 MB). Trim or compress the file and retry.
- **The Lip Sync mouth does not match well.** Use a clear front-facing portrait or clip, clean audio with one speaker, a shorter audio file (under 60 seconds), and try another model with Regenerate.
- **Timeline Render is greyed out.** Add at least one clip to the timeline in the Edit tab first, then open Export again.

## Tips

- Lock the constants (same creator, same product, same proof, same call to action) and vary one thing per ad, usually the hook.
- Write the script like speech, not ad copy. Read it out loud before you make the voice.
- Test your photo and audio at the default settings and a short clip first, then raise the resolution for the final version.
- Name your downloaded files by ad number and hook so you can match results later.
- The Academy track 'AI Video Ads & UGC' has the full method: lesson 1 (How AI UGC works), lesson 2 (Character & face consistency) and lesson 3 (Building a 10-ad batch).
