# Keep the Same Face Across Outfits, Scenes and Expressions

> Use one clear face photo to generate the same person in new settings, outfits and moods for thumbnails, ads and story art.

**Track:** Image Studios  
**Time:** ~30 minutes  
**Prerequisites:** None

## The Problem

You run a YouTube channel and ad series, but every new image of your character looks like a slightly different person. Reshooting each outfit and setting is expensive, and viewers notice when the face drifts.

## The Concept

- Character Studio is built on one reference face and makes one image per click, with no training step.
- Flux PuLID is the default face-preserving model; if the likeness is weak, try Subject Reference.
- Use a sharp, front-facing, evenly lit photo, and describe clothes, place and mood in Character Description, not the face.
- Expression Presets only add words and cannot be toggled off, so edit the text box by hand to remove one.
- Keep each description to one scene, one outfit and one mood, and keep your own folder of approved references.

## Do It

### Step 1: Upload the reference face

Open #/character, keep Flux PuLID selected and upload a sharp, front-facing, evenly lit photo under Reference Face. This image is the most important input, since the model copies the identity from it.

* *You should see:* The preview shows one clear face before you go on.

### Step 2: Describe the scene, not the face

Type the outfit, place and mood in Character Description and click Generate Character. Leave the face to the reference photo.

* *Example:* wearing a leather jacket, standing in a neon-lit alley, cyberpunk style
* *You should see:* A new image in which the person is recognisably the same as your reference.

### Step 3: Switch model if the face drifts

Keep the same Character Description and reference photo, open the model selector and switch to Subject Reference. Generate again and compare the two likenesses.

* *Example:* medieval knight armor, dramatic lighting
* *You should see:* Two results you can compare, so you know which model keeps this face better.

### Step 4: Add an expression

Write a simple scene, click an Expression Preset, then edit the text box by hand to swap in a different expression phrase and click Generate Again. Presets only add words and do not toggle off.

* *Example:* studio background, soft light, close-up portrait + Surprised
* *You should see:* Two portraits with different expressions, ready to test as thumbnails.

### Step 5: Shorten ignored descriptions

If the model ignored your text, cut it to one scene, one outfit and one mood and regenerate. Long or conflicting prompts and stacked presets cause drift.

* *You should see:* The shorter description is followed more closely and the face holds better.

### Step 6: Download and keep your references

Click Download on your best images from the result card. Keep the reference photo and favourite descriptions in your own folder, since the studio has no Save button for characters.

* *You should see:* The images are saved and you have a reference plus description notes for next time.

## Launch It

- Offer creators a thumbnail pack: their own face, with permission, in several outfits, backgrounds and expressions.
- Make ad stills with a licensed spokesperson photo in different settings, after confirming you hold the rights.
- Deliver story-character frames, then send portraits to Animate or Lip Sync studios for motion and voice.

## Exercises

- Easy: Generate one new-outfit image from a single face with Flux PuLID. Success: someone who knows the person recognises them.
- Medium: Run one description on Flux PuLID and Subject Reference. Success: both outputs side by side and a reason for your pick.
- Hard: Make four images in different outfits with two expressions from one reference. Success: all read as the same person, descriptions noted.

---

## Reference

## What it is

Character Studio (#/character, in the Audio & Avatars group of the side menu) is a single-image generator built around a reference face. You upload one clear face photo or short video clip, or pick a stock photo from Pexels. You choose either Flux PuLID or Subject Reference as the model, describe the new look in the Character Description box, and click Generate Character.

The result appears below the form with Download, Generate Again and Publish to Social buttons. Five Expression Presets (Happy, Sad, Angry, Surprised, Neutral) append expression wording to your description. A Saved Characters list and an Example Gallery sit lower on the page.

The studio works on one image at a time. It has no training step, no multi-photo reference and no seed lock.

**Best for:** Creators, marketers and storytellers who already have a face photo and want the same face in new outfits, settings and expressions. The photo can be of themselves (with permission), a model, or a generated portrait. The results suit thumbnails, social posts, ads and concept art.

## When to use it

- You have one clear, front-facing face photo and want new images of that same person in different outfits, scenes or styles.
- You want a quick portrait variation (for example the same face as a cyberpunk hacker or in a 1920s style).
- You want to try an expression (Happy, Sad, Angry, Surprised, Neutral) on an existing face.
- You need a still image reference to feed into a video studio later.

## Key features

- Two face-preserving models: Flux PuLID (Black Forest Labs) and Subject Reference (MiniMax).
- Reference Face upload for a photo or video, plus a Pexels stock-photo browser button.
- Character Description text box with an example placeholder.
- Five Expression Presets that add wording to your description: Happy, Sad, Angry, Surprised, Neutral.
- Model-specific Advanced controls (shown when the chosen model defines extra options such as aspect ratio).
- Action row with Thumbnail, Advanced and Personalize buttons, plus a three-dot tools menu (GTM Boost, Recipes, Prompts).
- Saved Characters list that can reload a stored character's image and description into the form.
- Result card with Download, Generate Again and Publish to Social.
- Every successful image is saved to your generation history under the character studio.
- Example Gallery of sample characters at the bottom of the page.
- Reference picker: Upload new, From URL, drop/paste and earlier uploads.
- Generate Character button: face check, default prompt and success toast.

## Modes

- **Image-to-image with face reference**: Both models take your reference image plus text and return one new image that keeps the face. Use it for: Putting the same person in new scenes and outfits.

## Every feature, one by one

### Model selector (Flux PuLID / Subject Reference)

A button at the top of the form opens a dropdown with the two models. Flux PuLID is described as 'Face ID preservation with text prompt'. Subject Reference is described as 'Maintain subject consistency across images'.

**Why use it:** Try Flux PuLID first for keeping a face recognisable. Try Subject Reference if you want a different look or more aspect ratio options.

**You need:** Pick one model (Flux PuLID is the default).

**Watch out:** Only these two models are offered in this studio.

### Reference Face

Upload a face photo or video with the upload button, or click the compass-style Pexels button (tooltip 'Browse stock photos from Pexels') to pick a stock photo. The hint text reads 'Upload a clear face photo or video'.

**Why use it:** The model copies the identity from this image, so it is the most important input.

**You need:** Required. Without it you get the toast 'Upload a reference face first'.

**Watch out:** Uploads use the shared upload picker: images up to 10MB and videos up to 50MB. Only one reference is used.

### Character Description

A text box labeled Character Description. Placeholder: 'e.g. wearing a leather jacket, standing in a neon-lit alley, cyberpunk style'. Describe the scene, clothes and mood, not the face.

**Why use it:** This is what changes between images while the face stays the same.

**You need:** Optional. If left empty the studio sends 'professional portrait photo'.

**Watch out:** The model definitions list a prompt limit of 1500 characters.

### Expression Presets

Five buttons under the form: Happy, Sad, Angry, Surprised, Neutral. Clicking one appends wording such as 'smiling, happy expression, cheerful' (or the matching phrase) to the description box, separated by a comma. Clicking several keeps adding phrases.

**Why use it:** A fast way to get an expression without writing it yourself.

**You need:** None. Click before generating.

**Watch out:** They only edit the text box. They have no intensity slider and clicking again does not remove the phrase; edit the text manually to remove it.

### Advanced panel

The Advanced button in the action row reveals extra options defined for the selected model (prompt and image fields are hidden). The options differ per model.

**Why use it:** Fine-tune things like aspect ratio when the model offers it.

**You need:** Optional.

**Watch out:** If the model defines no extra options, the panel stays empty/hidden.

### Thumbnail

The Thumbnail button opens a thumbnail panel for this studio (1:1) where you can generate or clear a custom thumbnail. The chosen thumbnail is sent with your next generation.

**Why use it:** To give the generation a cover image in your history and gallery.

**You need:** Optional.

**Watch out:** Does not change the generated image itself.

### Personalize

Personalize lets you use contact tokens in the description. When a contact profile is selected, tokens in your text are replaced with that contact's details before generating.

**Why use it:** To make personalized batches of images for specific people or leads.

**You need:** Optional; needs a contact profile.

**Watch out:** Exact token names are managed by the Personalizer feature and are not listed in this studio's code.

### Three-dot tools menu

A small menu with GTM Boost (opens a prompt-builder modal and puts the result in the description), Recipes and Prompts (a prompt gallery that inserts a prompt).

**Why use it:** Help writing prompts or ideas for selling character content.

**You need:** None.

**Watch out:** Prompts inserts into the first text area on the page.

### Saved Characters

A section listing characters kept in your browser storage (key character_library), showing a count such as '0 saved'. Clicking one loads its image as the reference and its description into the text box and shows the toast 'Loaded character: <name>'.

**Why use it:** Quickly reuse a character you saved before.

**You need:** None.

**Watch out:** In the current code nothing in the app writes new entries, so the list is normally empty ('No saved characters yet. Generate a character and save it!'). There is no Save button in this studio.

### Result card

After a successful run the image appears with Download, Generate Again and Publish to Social.

**Why use it:** Save the picture, re-run with the same settings for a new variation, or share it.

**You need:** None.

**Watch out:** Generate Again re-clicks the main button with whatever is currently in the form.

### Reference picker (Upload new, From URL, paste)

The Reference Face button opens a panel with 'Upload new' (pick a file), 'From URL' (paste a link and press 'Load'), and drag-and-drop or paste (Ctrl+V / Cmd+V). Earlier uploads are listed so you can pick one again and each can be removed with 'Remove from history'. When you pick a stock photo with the Pexels button, an attribution chip for the photographer is shown next to the buttons.

**Why use it:** Reuse a face you already uploaded without uploading it again.

**You need:** One face photo or video.

**Watch out:** Only one reference is used at a time; choosing another replaces it.

### Generate Character button

'Generate Character' creates the image. It first checks your plan, then that a reference face is set ('Upload a reference face first') and that you are signed in. While it runs the button shows 'Generating...'. If the description box is empty the studio sends the default text 'professional portrait photo'. Success shows 'Character generated successfully!'.

**Why use it:** Runs the chosen model on your reference face and description.

**You need:** A reference face. The description is optional.

**Watch out:** Needs sign-in and credits. Errors appear as 'Error: ...' toasts. Each click makes one image.

## How to use it

1. Open Character Studio (#/character).
2. Choose the model: Flux PuLID (default) or Subject Reference.
3. Upload a clear face photo or video under Reference Face.
4. Write the scene and outfit in Character Description.
5. Optionally add an Expression Preset.
6. Click Generate Character and wait for the image.
7. Download, regenerate or publish the result.

## Inputs

- **Reference Face**: A photo or video of the face to keep. Upload from your device, a URL via the picker, or pick a Pexels stock photo.
- **Character Description** (optional): Text describing the new look, scene, clothing and style.
- **Model** (optional): Flux PuLID or Subject Reference.
- **Expression Presets** (optional): Five buttons that append expression wording to the description.
- **Advanced options** (optional): Per-model extras such as aspect ratio.

## What you get

- One generated image per click (shown in the result card)
- Downloadable image file
- Entry in your generation history (studio: character)
- Optional social publish

## Example workflows

### Cyberpunk portrait of the same person

1. Upload a front-facing photo under Reference Face.
2. Keep Flux PuLID selected.
3. Type 'wearing a leather jacket, standing in a neon-lit alley, cyberpunk style'.
4. Click Generate Character.
5. Click Download.

### Expression set for a thumbnail

1. Upload the reference photo.
2. Write 'studio background, soft light, close-up portrait'.
3. Click Surprised, then Generate Character.
4. Click Generate Again after swapping the expression phrase for Happy by editing the text.
5. Compare results and download your favourite.

### Character to video

1. Generate a portrait here and click Download.
2. Open Animate Studio or Video Studio.
3. Upload the portrait as the starting image and describe the motion.

## Use cases

### Social media avatar variations

Create several themed images of one face for a profile series.

1. Upload the reference.
2. Generate with different outfit descriptions.
3. Download the best ones.

**Result:** A set of same-face portraits in different looks.

### Concept art for a story character

Visualise a character in different scenes.

1. Use a portrait of the actor or model as reference.
2. Describe scenes such as 'medieval knight armor, dramatic lighting'.
3. Use Subject Reference if Flux PuLID alters the face too much.

**Result:** Consistent-looking character frames for a pitch or storyboard.

### Ad creative with a spokesperson face

Place a (licensed) face in different ad settings.

1. Upload the licensed photo.
2. Describe the setting and wardrobe.
3. Publish to Social or download.

**Result:** Ready-to-use still images.

## Limits to know about

- **Only one reference face**: Likeness can drift for unusual angles or expressions. Workaround: Pick the clearest front-facing photo; try the other model.
- **No built-in way to save a character**: You must re-upload the reference each session unless a character was added to the library elsewhere. Workaround: Keep your reference photo and favourite description in your own files; reuse them.
- **Expression Presets cannot be toggled off**: Clicking several adds conflicting phrases (for example happy and angry). Workaround: Edit the description text box manually to remove a phrase.
- **Output is a still image**: No motion or voice. Workaround: Send the result to Animate, Video, Avatar or Lip Sync studios.

## Troubleshooting

- **Face drifts between generations** Why: Only one reference is used and there is no seed lock. Fix: Use the same strong reference every time and keep descriptions short and consistent.
- **Description ignored** Why: Very long or conflicting prompts, or stacked Expression Presets. Fix: Shorten to one scene, one outfit, one mood.
- **Generate button stays disabled** Why: A generation is still running ('Generating...'). Fix: Wait for it to finish; the button returns to 'Generate Character'.

## FAQ

**How many photos do I need?**

One. The studio accepts a single Reference Face photo or video. The in-app help text elsewhere mentions several photos and a training step, but the Character Studio form itself has only one upload and no training step.

**Which model should I pick?**

Start with Flux PuLID (the default, 'Face ID preservation with text prompt'). If the likeness is weak, try Subject Reference ('Maintain subject consistency across images').

**What happens if I leave the description empty?**

The studio sends 'professional portrait photo'.

**Do Expression Presets change the face?**

They only add words to the description (for example 'smiling, happy expression, cheerful'). The model decides how strongly to apply them.

**Can I save my character?**

There is a Saved Characters list read from your browser storage, but this studio has no Save button, so it is normally empty.

**Where are my images stored?**

Each successful image is added to your generation history, and you can download it from the result card.

**Can I use any face photo?**

Only use faces you have the right to use. The studio does not check permissions for you.

**Can I make the character talk or move?**

Not here. Download the image and use Avatar, Lip Sync, Animate or Video studios.

## Tips

- Use a sharp, front-facing, evenly lit reference with no sunglasses or heavy filters.
- Describe clothes, place, lighting and mood; leave the face to the reference.
- Change one thing per run so you can see what worked.
- Generate Again is the fastest way to get more variations.
- Use Download straight away; keep originals of your references.
- Keep a folder of approved reference photos.
- Reuse the same reference and a similar description pattern for a consistent series.
- Use only faces you have permission to use.
- Upscale final images in Upscale Suite if you need print or large-screen size.

## Related studios

- **AI Influencer**: Alternative for designing a character from attributes with style presets Move there when: You do not have a reference photo or want to build a stylized character from options.
- **Image Studio**: Text-to-image generation Move there when: You do not need a specific face.
- **Edit Studio**: 16 AI photo tools plus 72 one-click apps: remove objects and backgrounds, reframe, ad shots, video effects and more.
- **Upscale Suite**: Post-processing Move there when: The portrait needs higher resolution.
- **Avatar Studio**: Next step for talking characters Move there when: You want your character image to speak.
- **Lip Sync Studio**: Make a portrait talk or re-sync any video to new audio.
- **Video Studio**: Create AI videos from text, images or existing videos with a large catalog of models.
- **Cinema Studio**: Cinematic shots with real camera, lens and movement controls.
