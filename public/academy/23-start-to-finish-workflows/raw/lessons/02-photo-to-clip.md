# Turn a photo into an animated video clip

> You end up with a finished short video clip that starts from your own photo and moves, which you can play and download.

**Best for:** Anyone with a photo, product shot, portrait or illustration who wants it to move, and who wants more predictable results than text-only video.

## What you need

- A MuAPI key saved in Settings -> API keys (the "Muapi API Key" form). Generation uses your own MuAPI credits. You must also be signed in.
- A clear photo with an obvious subject, in JPEG, PNG or WebP, under 10MB. Or an idea to create one in Image Studio.
- A short idea of how it should move, for example 'Slow orbit around the product, soft studio light'.

## Steps

### Step 1: Optional: create the photo in Image Studio (skip if you already have one).

**Studio:** Image Studio

**Buttons:** Describe the image you want to create, Generate, Download

If you do not have a photo, open Image Studio, type a simple, specific sentence in 'Describe the image you want to create' such as 'a red fox in a snowy forest, soft morning light', and click Generate. Use the Aspect Ratio button to match where you will post the video. Click Download to save the image. If you already have a photo, skip to step 2 or step 3.

**Result:** An image file on your device (also in Image Studio History and the Library).

**Next:** Download it (or find it in Library). Upload it in the next studio with that studio's upload button.

### Step 2: Optional: fix the photo in Edit Studio.

**Studio:** Edit Studio

**Buttons:** Remove Background, Source image, Apply Edit, Download

Skip this if the photo is already good. In Edit Studio, click the card of the tool you want, for example Remove Background. Under 'Source image' click the upload button and add your photo (10MB max per upload). Click Apply Edit, check the result with the Compare slider, then click Download. In Library, an uploaded file has a 'Use in studio' button that can send it to Edit Studio.

**Result:** A cleaned-up image file on your device.

**Next:** Download it (or find it in Library), then upload it in Animate Studio with its Upload image tab, or attach it as the start frame in Video Studio.

### Step 3: Option A (simplest): animate the photo in Animate Studio.

**Studio:** Animate Studio

**Buttons:** Upload image, Motion Prompt, Animate

Open Animate Studio (#/animate) and choose the 'Upload image' tab. Upload your photo (JPEG, PNG or WebP under 10MB). In Motion Prompt type how it should move, or click one of the five suggestion chips. Choose a Duration of 3, 5, 10 or 12 seconds and a Resolution of 480p, 720p or 1080p. For a fast first test use 5 seconds and 480p. Leave the Model button on Seedance Lite (default), or switch it to Choose a model. Click Animate. If you leave the prompt empty in the default mode, a slow pan is used.

**Result:** A video from 3 to 12 seconds in the result card, starting from your photo.

**Next:** Click Download in the result card to save the clip. If you want Video Studio features instead, go to step 4.

### Step 4: Option B (more control): animate the photo in Video Studio.

**Studio:** Video Studio

**Buttons:** Animate image, Select AI video model, Generate

Open Video Studio (#/video). Attach your photo as the start frame with the start-frame attachment button next to the prompt box. The workflow switches to 'Animate image' and the prompt box says 'Describe the motion or effect (optional)'. Type the motion if you want. Click the model button (tooltip 'Select AI video model') to change the model, set aspect ratio, duration and resolution, then click Generate. Choose Video Studio when you want a start and end frame ('Keyframes (start + end)'), another model, a specific aspect ratio or Extend.

**Result:** A generated clip on the Video Studio result screen, starting from your photo.

**Next:** Stay on the result screen. Review it in the next step.

### Step 5: Check the clip and try another take if needed.

**Studio:** Video Studio

**Buttons:** Regenerate, Extend

Play the clip and check that the subject still looks like your photo. If the motion is wrong, click Regenerate, or shorten the motion description to one simple move. If you used Animate Studio, run Animate again with a different Motion Prompt or model. The Extend button only shows when the model you used has a continuation model.

**Result:** A clip whose motion and look you are happy with.

**Next:** Stay on the result screen and download it in the next step.

### Step 6: Download your finished clip.

**Studio:** Video Studio

**Buttons:** Download

Click Download on the result screen. In Animate Studio the same Download button is in the result card. You can also click 'Add AI Captions' or 'Open in Render' in Video Studio.

**Result:** You have a finished video: a clip you can play, which you downloaded with the Download button on the Video Studio result screen (or the Download button in the Animate Studio result card). Earlier results are also kept in History and the Library.

**Next:** Done. Play the downloaded file to check it.

## Checkpoints

- The photo is clear, with an obvious subject, before you animate it.
- The clip plays and the subject still looks like your photo before you download it.
- The motion matches what you asked for, or you tried Regenerate or a different Motion Prompt.
- The downloaded file plays on your device.

## Troubleshooting

- **I see 'Please upload an image first.' in Animate Studio.** Add an image on the Upload image tab, or pick a photoshoot, before pressing Animate.
- **I see 'Please upload a start frame image first.' in Video Studio.** An image workflow is selected. Attach a start frame image, or switch the workflow to 'Text to video'.
- **My upload is rejected.** Use a JPEG, PNG or WebP under 10MB. In Video Studio the toast begins with 'Attachment upload failed:' and gives the reason.
- **Animation returned no video.** The service finished without output. Retry, shorten the duration, or try another model. Retry with 5s and 480p.
- **My model choice seems ignored in Animate Studio.** Press the Model button so it reads Choose a model, then select an entry in MuAPI Model (I2V). If it stays on 'Select a model...' the default Seedance Lite is used.
- **Generation will not start or I get a sign-in box.** Sign in, make sure your MuAPI key is saved in Settings -> API keys, and that your account has credits.

## Tips

- Start with a clean image with an obvious subject.
- In Animate Studio, tap the first suggestion chip and press Animate at 5s and 480p for a fast first test. If you like it, rerun at 720p or 1080p, or try another model.
- Describe the motion in one short sentence, for example camera move plus one subject move.
- Pick Animate Studio when you only want to animate one photo and keep it simple. Pick Video Studio when you want start and end frames, a choice of aspect ratio, many models or Extend.
- Animate Studio takes images only. It cannot animate a video.
