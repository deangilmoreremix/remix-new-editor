# Build a Talking Spokesperson from One Photo and a Voice Track

> Upload a face image and a voice recording in Avatar Studio, choose a model, and produce a captioned talking-presenter video.

**Track:** Video Studios  
**Time:** ~30 minutes  
**Prerequisites:** None

## The Problem

You need a presenter for explainers, product intros or lessons, but you do not want to film yourself every time and each retake costs an afternoon. You have a good portrait and a script and want it delivered without a camera.

## The Concept

- One form: choose a model, upload 'Source Video/Image' and 'Audio (for lip sync)', then 'Generate Avatar Video'.
- Image models (Kling Avatar, Infinite Talk) animate a photo; video models (VEED, Creatify, LatentSync) re-sync a clip.
- You bring the audio; text cannot be typed to be spoken, so make the voice in Audio Studio first.
- The form shows only what the model needs, so a missing prompt or Native Audio control means a different model.
- Generate is not blocked without audio, so check the upload to avoid a wasted run.
- To change the look, edit the face in Character Studio or Image Studio first.

## Do It

### Step 1: Prepare the voice track

Avatar Studio needs your own audio, so generate the narration in Audio Studio first and download it. Keep it short and without background music.

* *Example:* Hi, I am Sam, and here are three tips for healthier gums
* *You should see:* You have a clean audio file of about 20 seconds.

### Step 2: Choose a model

Click the model button at the top and pick a model; the form updates to match. Try Kling Avatar v2 Standard, or keep the default LTX LipSync for a first test.

* *Example:* Kling Avatar v2 Standard
* *You should see:* The form shows the upload fields that model needs.

### Step 3: Upload the portrait

Under 'Source Video/Image' upload a clear, front-facing, well-lit portrait under 10 MB. You can also browse Pexels stock.

* *Example:* A front-facing headshot
* *You should see:* The source shows as uploaded.

### Step 4: Upload the audio and generate

Under 'Audio (for lip sync)' upload the narration (under 10 MB) and check it shows as added. Then click 'Generate Avatar Video'; the form does not block you if audio is missing.

* *Example:* narration.mp3
* *You should see:* 'Avatar generated successfully!' appears and the video plays.

### Step 5: Caption and download

Click '💬 Add AI Captions', wait for the preview to update, then Download Video or Publish to Social.

* *Example:* Add AI Captions, then Download Video
* *You should see:* The preview shows captions and you have the downloaded file.

### Step 6: Compare a second model

Rerun with the same photo and audio in another model and keep the cleaner result.

* *Example:* Same photo and audio, second model
* *You should see:* You can name the model that matched the lips better.

## Launch It

- Offer a recurring presenter: a client headshot and script become a weekly captioned update.
- Create course or tutorial intros with one consistent presenter.
- Re-voice existing clips with a video lip sync model when a script changes.
- Get permission to use any face or voice, and disclose AI presenters where needed.

## Exercises

- Easy: make a 10 second talking portrait with the default model. Success: the lips follow the audio.
- Medium: run the same photo and audio in two models and caption the better. Success: you name the better match and captions update.
- Hard: produce a 30 second voiced, captioned spokesperson clip. Success: a download with clean audio and a stable face.

---

## Reference

## What it is

Avatar Studio is a single-form studio for talking-avatar and lip sync models. You choose a model from the model button at the top and upload a 'Source Video/Image'. Then upload 'Audio (for lip sync)', open Advanced for any model-specific options, and click 'Generate Avatar Video'.

The result plays on the page with Download Video, Publish to Social and Add AI Captions buttons. The form adapts to the model. The audio uploader, prompt box and Native Audio toggle only show when the selected model supports them.

This studio does not design avatars, so there are no hair, clothes or expression controls. It also has no saved avatar library. It animates the image or video that you supply.

**Best for:** Beginners who want a quick talking avatar or lip sync video from an image or video plus a voice recording, using one simple form.

## When to use it

- You have a face image or a video and an audio track and want a talking avatar video.
- You want to try the Kling Avatar, Infinite Talk, Wan 2.2 Speech to Video, LTX, VEED, Creatify or LatentSync models from one place.
- You want a talking spokesperson clip you can caption and publish to social.

## Key features

- Model selector button at the top with a searchable list of avatar and lip sync models.
- 'Source Video/Image' upload (also browse stock media from Pexels).
- 'Audio (for lip sync)' upload (shown only for models that use audio).
- 'Prompt (optional)' box with placeholder 'Describe the animation you want...' (shown only for models that accept a prompt).
- 'Native Audio' toggle (shown only for models that support it).
- Advanced panel for model-specific options, and a Thumbnail button for a custom thumbnail.
- Result card with video player, 'Download Video', 'Publish to Social' and '💬 Add AI Captions'.
- More-tools menu: GTM Boost, Recipes, Prompts; Personalize trigger.
- Example gallery of sample avatar assets at the bottom of the page.
- Source picker: Upload new, From URL, drop, paste, and past uploads.
- Generate Avatar Video button with source and prompt checks.
- Thumbnail button for a custom video thumbnail.
- More tools menu (GTM Boost, Recipes, Prompts) and Personalize.
- Example gallery of sample avatar videos.

## Modes

- **Image-driven talking avatar**: Models such as Kling Avatar, Infinite Talk Image to Video and WAN 2.2 Speech to Video animate a still image from audio. Use it for: Talking spokesperson from a single photo.
- **Video lip sync**: Models such as VEED LipSync, Creatify LipSync, LatentSync and InfiniteTalk Video to Video re-sync an existing video to audio. Use it for: Dubbing or replacing speech in a clip.

## Every feature, one by one

### Model selector

The button at the top shows the current model name and provider. Click it to open the list and choose another model. The form updates to match the model.

**Why use it:** Different models offer different quality tiers (for example Kling Avatar Standard vs Pro).

**You need:** None.

**Watch out:** The default model is the first in the list, LTX LipSync.

### Source Video/Image upload

The media that will be animated or re-synced. You can upload a file or browse stock videos and images from Pexels.

**Why use it:** Every listed model needs source media.

**You need:** One image or video.

**Watch out:** If you click Generate without it the studio shows 'Upload a source video or image first'. Shared MuAPI upload limits: images 10MB, video 50MB.

### Audio (for lip sync)

Upload the voice or audio that the avatar should speak. It is shown when the selected model uses audio (all current models in the list do).

**Why use it:** The audio drives the mouth movement.

**You need:** An audio file (audio/*).

**Watch out:** Audio uploads fail with 'Audio upload failed: ...' if rejected. The shared upload limit for audio is 10MB. The studio does not stop you from clicking Generate without audio, so upload it before generating.

### Prompt (optional)

A text box to describe the animation. It only appears for models that accept a prompt.

**Why use it:** To steer the performance on models that support it.

**You need:** Nothing: the box is optional. Leave it empty and the model animates from the image and audio alone.

**Watch out:** It appears only for models that accept a prompt. Today that is FLUX 3 Avatar; the lip sync models (LTX, VEED, Creatify, LatentSync, Kling, WAN, InfiniteTalk) hide it.

### Native Audio toggle

Appears only for models whose inputs include native audio. It is off by default.

**Why use it:** Lets a supporting model generate its own audio.

**You need:** None.

**Watch out:** Hidden on models that do not support it.

### Advanced options

Model-specific extra controls are built automatically from the model's options (video_url, audio_url and prompt are excluded because they have their own fields).

**Why use it:** Fine-tune options a particular model exposes.

**You need:** None.

**Watch out:** Most listed models expose few or no extra options, so the panel may be empty.

### Result actions

After generation the video plays in a card with 'Download Video', 'Publish to Social' and '💬 Add AI Captions'.

**Why use it:** Save, share or caption the result.

**You need:** A completed generation.

**Watch out:** Success toast: 'Avatar generated successfully!'.

### Source picker (upload, URL, paste)

The 'Source Video/Image' button opens a panel with three ways to add the source. 'Upload new' lets you pick a file. 'From URL' lets you paste a link and press 'Load'. You can also drag and drop, or paste (Ctrl+V / Cmd+V), into the panel.

Earlier uploads are listed in the panel so you can pick one again. Each can be removed with its 'Remove from history' button. The Pexels compass button beside it browses stock videos and images.

**Why use it:** Reuse a face or clip without uploading it again.

**You need:** An image or a video.

**Watch out:** The studio remembers whether the source is an image or a video. Models that need a portrait photo reject a video with 'This model needs a still portrait image, not a video.' Models that need a video reject a photo. The message is 'This model needs a source video, not an image.'

### Generate Avatar Video button

'Generate Avatar Video' starts the job after a few checks. It checks your plan and that a source is set ('Upload a source video or image first'). For a model that requires a prompt, it also checks that the prompt is filled ('Please enter a prompt for this avatar model.').

While it runs, the button shows 'Generating...'. Success shows 'Avatar generated successfully!' and the result is saved to your generation history.

**Why use it:** Runs the chosen model with the source, audio, prompt and options you set.

**You need:** Source image or video; audio for the models that use it.

**Watch out:** You must be signed in with credits. If not, the sign-in window opens. Errors appear as 'Error: ...' toasts. No current model requires a prompt, so that message does not normally appear.

### Thumbnail (custom thumbnail)

The '🖼 Thumbnail' button opens the thumbnail maker (16:9). Applying an image stores it in your browser and it is sent with the next generation as the video's thumbnail; Clear removes it.

**Why use it:** Give the finished video a preview picture of your choice.

**You need:** None.

**Watch out:** Stored in this browser only.

### More tools menu and Personalize

When a model shows the prompt box, a three-dot 'More tools' menu next to it offers 'GTM Boost' (a prompt helper that fills the box), 'Recipes' (recipe picker) and 'Prompts' (prompt gallery). The 'Personalize' button opens the contact finder; with a contact selected, placeholders such as {{firstName}} in the prompt are filled in at generation time.

**Why use it:** Write or personalize the prompt faster.

**You need:** None.

**Watch out:** Only available for models that accept a prompt, because the menu sits in the prompt area.

### Example gallery

At the bottom of the page a gallery of sample avatar results is shown (up to 28 cards).

**Why use it:** See what the avatar models can produce.

**You need:** None.

**Watch out:** Only shown when sample assets exist for this studio.

### Finished video viewer

The avatar video plays in the shared viewer with Improve Picture, captions, zoom, frame stepping, mini-player and frame capture.

**Why use it:** To check the result closely before you download or publish it.

**You need:** A finished avatar video.

**Watch out:** Viewing-only: the downloaded file is not changed.

## How to use it

1. Choose a model with the model button.
2. Upload the source video or image.
3. Upload the audio file.
4. Optionally describe the animation if the prompt box is shown (FLUX 3 Avatar).
5. Click Generate Avatar Video.
6. Download, publish or caption the result.

## Inputs

- **Source Video/Image**: The face image or video that will be animated or lip-synced. Upload a file or choose from Pexels.
- **Audio (for lip sync)**: Voice or sound file that drives the mouth movement.
- **Prompt (optional)** (optional): Text describing the animation. Placeholder: 'Describe the animation you want...'.
- **Native Audio** (optional): Toggle, off by default.

## What you get

- A talking avatar / lip-synced video shown on the page
- Downloadable video via 'Download Video'
- Optional AI-captioned preview
- Entry saved to your generation history (studio 'avatar')

## Example workflows

### Talking avatar from a photo

1. Open Avatar Studio.
2. Choose Kling Avatar v2 Standard or keep the default model.
3. Upload a clear portrait under 'Source Video/Image'.
4. Upload your voice recording.
5. Click 'Generate Avatar Video' and then 'Download Video'.

### Captioned spokesperson clip

1. Generate the avatar video.
2. Click '💬 Add AI Captions'.
3. Wait for the preview to update with captions.
4. Click 'Publish to Social' or download.

## Use cases

### Spokesperson intro

A recurring on-screen presenter built from one image.

1. Pick an image-based model.
2. Upload the presenter image and the script audio.
3. Generate.

**Result:** A short talking-presenter video.

### Re-voice an existing clip

Replace the speech in a video.

1. Pick a video model such as VEED LipSync or InfiniteTalk Video to Video.
2. Upload the video and new audio.
3. Generate.

**Result:** The clip with lips matched to the new audio.

## Limits to know about

- **You must bring your own audio**: Text cannot be typed to be spoken here. Workaround: Generate speech in Audio Studio (#/audio) and upload it.
- **No avatar customization**: You cannot change how the avatar looks inside this studio. Workaround: Create or edit the face image in Character Studio (#/character) or Image Studio (#/image) first.
- **Generate is not blocked when audio is missing**: You may spend a generation without audio and get an unsuitable result. Workaround: Always upload audio before clicking Generate Avatar Video.

## Troubleshooting

- **I cannot see the audio upload or prompt box** Why: The form shows only what the selected model needs. Fix: Choose a different model from the model button. The prompt box shows with FLUX 3 Avatar.
- **Where do I choose resolution?** Why: Avatar Studio has no dedicated resolution button. Fix: Open Advanced to see any options the model exposes, or use Lip Sync Studio (#/lipsync) which has a resolution picker.
- **Generation seems stuck** Why: Video models can take a while. Fix: Wait for 'Generating...' to finish. If it errors, retry with a shorter audio clip.

## FAQ

**What is the difference between Avatar Studio and Lip Sync Studio?**

Both use talking-avatar and lip sync models. Lip Sync Studio has a Portrait Image / Video mode toggle, a resolution picker and a history panel; Avatar Studio is a simpler single form with a model button, Advanced options and a result card.

**Can I design my own avatar here?**

No. Avatar Studio animates the image or video you upload. It has no hair, clothing or expression controls.

**Do I need audio?**

Yes, for lip sync. Upload it under 'Audio (for lip sync)'. The form does not stop you if it is missing, but the result will not be useful.

**Which model should I start with?**

The default model (LTX LipSync) is a fine first test. Kling Avatar models are described as Standard and Pro tiers for talking avatars.

**Can I add subtitles?**

Yes. After the video appears click '💬 Add AI Captions'.

## Tips

- Use concise, clear scripts for best avatar performance.
- Photo avatars work best with well-lit, front-facing photos.
- Preview the result before publishing.
- Keep the audio clean and free of background music for better lip matching.
- Test with a short audio clip first.
- Download the video immediately after it is generated.
- Create voice tracks in Audio Studio for consistent results.

## Related studios

- **Lip Sync Studio**: Sibling studio with a mode toggle and resolution picker. Move there when: When you need 480p/720p/1080p control or a history panel.
- **Audio Studio**: Creates the voice audio. Move there when: When you have only text and need speech.
- **Character Studio**: Designs consistent characters. Move there when: When you need a character image to animate.
- **AI Influencer**: Builds virtual influencer content. Move there when: When you want a persona-driven series rather than one clip.
- **Video Studio**: Create AI videos from text, images or existing videos with a large catalog of models.
