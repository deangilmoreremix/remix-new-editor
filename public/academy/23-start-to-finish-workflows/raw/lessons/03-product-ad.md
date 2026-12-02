# Turn One Product Photo Into a Finished Video Ad

> Go from a single product photo to an exported MP4 ad with motion, music or voice-over, using four studios in the right order.

**Track:** Start-to-Finish Workflows  
**Time:** ~45 minutes  
**Prerequisites:** None

## The Problem

A seller has one photo of a candle on a messy desk and wants a short moving ad. Filming means lights and a day of work. Here you clean the shot, animate it, add sound, then assemble and export, because a bad product shot is cheapest to fix at the start.

## The Concept

- The order is Product Shot Studio, Animate Studio, Audio Studio, Timeline Editor: picture, motion, sound, assembly.
- No studio hands off to the next, so download each file and import it in the next one.
- Fix the shot first: show the whole product on a plain background, and try the 'Studio white background' scene.
- Test cheap: animate at 5 seconds and 480p, export a Draft, and spend on quality only for the final.
- Keep music and voice on separate audio tracks so you can fix each one alone.
- Every generation uses your own MuAPI credits, so save a MuAPI key in Settings -> API keys first.

## Do It

### Step 1: Make a clean product shot

Open Product Shot Studio at #/commercial with the toggle on Product shot, upload your photo under Product Media and keep the scene 'Studio white background'. Click Generate Product Shot, then Download.

* *Example:* One sharp photo with the whole product visible on a plain background
* *You should see:* The whole product is visible, not cropped or distorted.

### Step 2: Animate the product shot

Choose Upload image, add the shot and describe what moves in Motion Prompt. Use Duration 5 and Resolution 480p for the test, click Animate, then Download; make 2 or 3 clips from different shots for a longer ad.

* *Example:* camera slowly pushes in, soft light sweeps across the product
* *You should see:* The motion looks right at 5 seconds and 480p before you spend more.

### Step 3: Create music or a voice-over

For music choose Suno Create Music, describe it, pick a Style and a Duration (15s to 120s) and click Generate Audio. For speech keep Minimax Speech Turbo, type your sentence, choose a Voice and generate. Click Download Audio.

* *Example:* Upbeat acoustic track, 30s
* *You should see:* You can play the music or voice and it is downloaded.

### Step 4: Build the ad on the timeline

Click New project, name it and open the Edit tab. Import your clips and audio with the import button, drag clips in order onto a video track, and use Add Track so music and voice sit on separate audio tracks.

* *Example:* Press Space to play and B to cut
* *You should see:* The clips play in order and the audio is on its own track.

### Step 5: Export the ad as an MP4

Open the Export tab, pick a Preset (Draft 720p, Standard 1080p, High Quality 4K), a Frame Rate and an Aspect ratio such as 9:16, then click Render. Do a Draft first and Standard for the final. Render stays grey until a clip is on the timeline.

* *Example:* Standard, 30 fps, 9:16
* *You should see:* Open Export on the latest job opens the finished MP4 in a new browser tab, with picture and sound.

## Launch It

- Sell a product ad service: the client sends one sharp photo and a motion idea, you deliver an MP4 in their platform's ratio.
- Offer variants such as another scene or music-only versus voice-over so clients can test.
- For your own shop, keep a folder per product with the shot, clips and audio so you can re-export later.

## Exercises

- Easy: Make a clean shot in Product Shot Studio. Success: the whole product is visible, not cropped or distorted, and it is downloaded.
- Medium: Animate the shot for 5 seconds and add a Suno track on its own audio track. Success: the clip plays with music audible.
- Hard: Build a 15 to 20 second vertical ad from two or three shots with music, exported at 9:16 Standard. Success: the MP4 plays vertically with picture and sound.

---

## Reference

**Best for:** Shop owners, sellers and marketers who have one product photo and want a short moving ad without filming anything.

## What you need

- A MuAPI key saved in Settings -> API keys (all image, video and audio generation uses your own MuAPI credits; cost per model is not documented in the app)
- One sharp photo of your product with the whole product visible on a plain background (images up to 10MB)
- A short idea for the motion (for example 'slow camera push in, steam rises') and for the music or voice-over words
- An OpenAI key only if you want the Timeline AI chat (not needed for this journey)

## Steps

### Step 1: Turn your product photo into a clean studio product shot.

**Studio:** Product Shot Studio

**Buttons:** Product shot, Studio white background, Generate Product Shot, Download

Open Product Shot Studio at #/commercial. Make sure the toggle is on Product shot. Upload your product image under Product Media. Keep the default scene 'Studio white background' for your first try, then click Generate Product Shot. If the product looks cropped or distorted, try the other Model or a simpler scene and generate again. Click Download to save the picture.

**Result:** A clean product image saved on your computer (it is also kept in your generation history).

**Next:** There is no one-click button from Product Shot Studio to Animate Studio. Download the picture, then upload it in Animate Studio with Upload image. (If you made your photos in Photo Studio inside Brand Studio, you can instead click Animate on a result to send it to Animate Studio.)

### Step 2: Animate the product shot into a short video clip.

**Studio:** Animate Studio

**Buttons:** Upload image, Motion Prompt, Duration, Resolution, Animate, Download

Open Animate Studio at #/animate. Choose Upload image and add your product shot (JPEG, PNG or WebP under 10 MB). In Motion Prompt say what moves and how, for example 'camera slowly pushes in, soft light sweeps across the product', or tap a suggestion chip. For a fast first test use Duration 5 seconds and Resolution 480p, then rerun at 720p or 1080p once you like the motion. Press Animate and then Download. Make 2 or 3 clips from different shots if you want a longer ad. Animate Studio takes one image at a time and Duration choices are 3, 5, 10 or 12 seconds.

**Result:** One short product video clip (3 to 12 seconds) saved on your computer.

**Next:** Download it (or find it in Library), then import it in the Timeline Editor in step 4. If you want more control (start and end frames, references), use Video Studio with the 'Animate image' workflow instead of Animate Studio and press Download there.

### Step 3: Create background music or a voice-over for the ad.

**Studio:** Audio Studio

**Buttons:** Suno Create Music, Minimax Speech Turbo, Style, Voice, Generate Audio, Download Audio

Open Audio Studio at #/audio. For music, choose the model Suno Create Music, describe the song, pick a Style and a Duration (15s, 30s, 60s or 120s) and click Generate Audio. For a spoken voice-over, keep Minimax Speech Turbo, type your sentence, choose a Voice (Female 1 is the default) and click Generate Audio. Play the result, then click Download Audio. You can make both a music track and a voice-over.

**Result:** One or two audio files (music and/or voice-over) saved on your computer.

**Next:** Download Audio, then import the file in the Timeline Editor in step 4. Timeline Editor also has its own Music Tool and a voice-over recorder if you prefer to make audio there.

### Step 4: Put your clips and audio together on the timeline.

**Studio:** Timeline Editor

**Buttons:** New project, Project name, Edit, Add Track, Music Tool

Open Timeline Editor at #/timeline and click New project. Type a name in the Project name box and open it, then go to the Edit tab. In the media pool, click the import button at the bottom (its tooltip is 'Import media files') or double-click empty space in the pool, and pick your downloaded clips and audio files. Drag the clips onto a video track in order. Drag the music or voice-over onto an audio track; use Add Track if you want music and voice on separate tracks. Press Space to play and B (Blade) to cut off parts you do not want.

**Result:** A project with your ad clips in order and your music or voice on the audio track.

**Next:** Stay in Timeline Editor and open the Export tab for the next step.

### Step 5: Export the finished ad as an MP4.

**Studio:** Timeline Editor

**Buttons:** Export, Preset, Frame Rate, Aspect ratio, Render

Open the Export tab. Choose a Preset (Draft is 720p, Standard is 1080p, High Quality is 4K; the default is Standard) and a Frame Rate (24, 30 or 60; the default is 30). Set Aspect ratio to match where the ad will run, for example 9:16 for vertical. Use Draft for a quick test and Standard for the final. Click Render and wait for the progress to finish. Render is greyed out until at least one clip is on the timeline.

**Result:** You have a finished product ad video, an MP4 you can play and download. The finished job appears in the Export tab progress area, where you click Open Export on the latest job: the finished video opens in a new browser tab, and you save it from there with your browser's download or Save video as option.

**Next:** This is the end of the journey. To resize or re-export the finished file later, open it in Render Studio (#/render) from the library.

## Checkpoints

- After step 1: the product is fully visible and not cropped or distorted.
- After step 2: the motion looks right at 5 seconds and 480p before you spend more on higher resolution.
- After step 3: you can play the music or voice and it is downloaded.
- After step 4: the clips play in order and the audio is on its own track.
- After step 5: the exported MP4 plays with picture and sound.

## Troubleshooting

- **Toast 'Upload a product image or video first' in Product Shot Studio** Add your photo under Product Media before clicking Generate Product Shot. For Ad video mode the product must be a still image, not a video.
- **My product looks distorted or cropped** Use a photo where the whole product is visible on a simple background, try the other Model, pick a simpler scene such as Studio white background and click Generate again.
- **Toast 'Please upload an image first' in Animate Studio** Add an image on the Upload image tab, then press Animate.
- **Animate fails right away or the model choice seems ignored** Check your MuAPI key is saved, switch the Model button back to Seedance Lite, and use 5 seconds and 480p. If you open Choose a model you must actually select an entry, otherwise Seedance Lite is used.
- **Toast 'Please enter a prompt for this model.' in Audio Studio** Type a description (music) or the words to speak (voice) in the Prompt box before clicking Generate Audio.
- **The Render button in Timeline Editor is greyed out** Add at least one clip to the timeline in the Edit tab first.
- **The exported video looks cropped or has black bars** Change the Contain / Cover fit and the Aspect ratio in the Export tab before you click Render again.

## Tips

- Start with one product and one 5 second clip before making more.
- Describe the motion in your Motion Prompt: say what moves and how.
- Use the Draft preset for test exports and the Standard or High Quality preset only for the final.
- Keep music and voice on separate audio tracks so you can fix each one.
