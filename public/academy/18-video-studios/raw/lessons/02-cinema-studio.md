# Direct a Film-Look Shot with Real Camera and Lens Choices

> Choose a camera body, lens, focal length, movement and film look in Cinema Studio to get a shot that feels shot on location.

**Track:** Video Studios  
**Time:** ~35 minutes  
**Prerequisites:** None

## The Problem

Your AI clips look flat and generic. A client asks for a moody trailer shot with anamorphic lenses and a slow push-in, and you do not know how to write that into a prompt, so you burn credits on vague tries.

## The Concept

- Cinema Studio writes your camera, lens, focal length, aperture, movement and film look into one long prompt for the model you picked.
- Wide 14 to 24mm feels immersive, 85mm at f/1.4 suits portraits, and f/11 keeps everything in focus.
- Movement (Dolly In, Orbit, FPV Drone, Dolly Zoom) and Film Look (Moody Noir, Golden Hour) live in the Quick camera builder; press 'Use This Setup'.
- These are prompt words only, so models can render the same lens differently; repeat the look in your scene text if needed.
- The Video / Image switch lets you test a look as a cheap still before spending on video.
- Change one cinematography setting at a time and keep the scene to one shot.

## Do It

### Step 1: Write the scene without camera words

Type only the subject, action and place, and let the controls add the camera language. The Cinema Prompt Builder card shows the full compiled wording. Keep it to one shot.

* *Example:* A detective lights a cigarette under a flickering streetlamp in the rain
* *You should see:* The prompt box holds a short, single-shot scene description.

### Step 2: Choose camera, lens, focal length and aperture

Click the summary card to open the camera settings and pick a Camera, Lens, Focal Length and Aperture. These are turned into plain-English camera wording in the prompt.

* *Example:* Studio Digital S35, Vintage Prime, 35mm, f/1.4
* *You should see:* The summary card now shows your four choices.

### Step 3: Set movement and film look

Open the Quick camera builder, choose Movement and Film Look, then press 'Use This Setup'. Without that press the choices are not saved.

* *Example:* Movement Dolly In, Film Look Moody Noir
* *You should see:* The summary card shows your movement and look.

### Step 4: Pick model, ratio and resolution, then generate

Choose 21:9 for a cinematic frame, pick your model, and only then pick the resolution, since it resets on model change. Press generate and wait for 'SHOOTING...' to finish.

* *Example:* 21:9, 2K
* *You should see:* The clip shows a visible push-in and a dark noir grade, even if loosely followed.

### Step 5: Test the look as a still first

Switch from Video to Image to render a cinematic still of the same scene. Pick one you like, switch back to Video and attach it as the Start frame to animate that exact look.

* *Example:* Image mode, then attach the still as Start frame
* *You should see:* The video starts from the still you chose.

### Step 6: Save the recipe

Use Copy Prompt on the result and store the text with your settings so you can repeat the look for the client.

* *Example:* noir street, S35, vintage prime, dolly in
* *You should see:* You have a copied prompt and a note of the settings.

## Launch It

- Package a hero-shot service: one 21:9 cinematic shot plus a 9:16 cut, with the look recipe documented.
- Sell atmospheric b-roll sets in one film look for YouTubers and filmmakers.
- Pitch looks as stills first, then animate only the one the client picks.
- Download clips as generated; this studio has no extend or edit tools.

## Exercises

- Easy: generate one shot with Golden Hour and Orbit. Success: both appear on the summary card and the warm light is visible.
- Medium: render one scene with Classic Anamorphic and again with Warm Cinema Prime. Success: you describe one difference or note the model ignored it.
- Hard: make a still, animate it as a Start frame with Dolly Zoom, and save the recipe. Success: a clip, a copied prompt and one improvement note.

---

## Reference

## What it is

Cinema Studio is a prompt bar plus a set of cinematography controls. You describe your scene and choose a camera body, lens, focal length and aperture. You can do this from the summary card or the camera overlay. Then choose a camera movement and film look in the Quick camera builder.

When you press the generate button, the studio writes all of those choices into one long cinematic prompt. It sends the prompt to the video model you picked. You can start from text only (text-to-video), from a start-frame image (image-to-video), or from a start and end frame (first/last-frame video). A Video / Image switch lets you render a cinematic still instead of a video.

Results appear on a result screen with Regenerate, Download, Copy Prompt, Copy Link/Image, + New Shot and Publish to Social. A History rail is also shown.

**Best for:** Creators who want film-style shots with a specific camera and lens look, and who prefer picking cinematography options from lists rather than writing technical prompt wording by hand.

## When to use it

- You want a single cinematic shot with a chosen camera body and lens look (for example Grand Format 70mm Film with Classic Anamorphic).
- You want to control focal length (8, 14, 24, 35, 50, 85 mm) and aperture (f/1.4, f/4, f/11) through simple choices.
- You want a camera movement such as Dolly In, Crane Up, Orbit, FPV Drone or Handheld, and a film look such as Anamorphic, Teal & Orange or Moody Noir.
- You have a still image (a scene, a location, a character) that should become the first frame of a cinematic shot, optionally with an end frame.
- You want a cinematic still image rather than a video (switch to Image).

## Key features

- Cinema Prompt Builder: a collapsible card with a 'Base scene description...' box, Camera and Lens lists and a live prompt preview; the 'Use in Prompt' button copies the built prompt into the main prompt box.
- Camera settings overlay opened from the summary card (tooltip 'Open camera settings') with four columns: Camera, Lens, Focal Length, Aperture.
- Quick camera builder (tooltip 'Quick camera builder'): Camera, Lens, Focal, Aperture, Movement and Film Look lists with a Preview and a 'Use This Setup' button.
- Video / Image output switch (your choice is remembered in the browser).
- Model button with a split-pane catalog picker for 'Text to Video' and 'Image to Video' models and a search box ('Search models...').
- Aspect ratio choices 16:9, 21:9, 9:16, 1:1, 4:5 and resolution choices 1K, 2K, 4K.
- Attachment toolbar for Start frame, End frame, Image, Video and Audio references; a stock-photo button ('Select Reference Scene') for a reference scene.
- Character Lock toggle, GTM Boost in the three-dot menu, Personalize and Thumbnail buttons, and an Advanced panel.
- Result actions: ↻ Regenerate, ↓ Download, ⧉ Copy Prompt, ⧉ Copy Link / Copy Image, + New Shot, Add AI Captions, Publish to Social, and a History rail.
- Reload recovery: a generation that finished while you were away is restored with the toast 'Recovered a generation that finished while you were away'.
- Model button, aspect ratio and resolution menus with a searchable model catalog.
- Advanced Options card with Duration (s), Resolution and model-specific controls.
- GTM Boost in the three-dot menu rewrites the prompt box for marketing use.
- Personalize button applies contact-based assets and prompt tokens.
- Thumbnail button creates a custom cover image for the clip.
- Stock-photo button picks a Pexels reference scene as the start frame.
- History rail with Load and Delete, saved up to 50 results in this browser.
- Retarget and Create landing page buttons on the result screen; Escape closes camera panels.

## Modes

- **Text-to-video**: No images attached, Video selected. Uses the text-to-video model you picked (default is the first in the list, Seedance Lite). Use it for: Create a shot from words.
- **Image-to-video**: A start frame is attached. Uses the image-to-video model you picked (or the first one). Use it for: Turn a scene or location picture into a moving shot.
- **First/last-frame video**: Both frames attached. Uses seedance-2.5-first-last-frame. Use it for: Controlled start and end.
- **Image mode**: Still render with nano-banana-pro or nano-banana-pro-edit (when a start frame is attached). Use it for: Preview a look or make a cinematic still.

## Every feature, one by one

### Camera and lens controls

Click the summary card to open the camera overlay. Choose a Camera, a Lens, a Focal Length and an Aperture.

The Camera choices are Modular 8K Digital, Full-Frame Cine Digital, Grand Format 70mm Film, Studio Digital S35, Classic 16mm Film and Premium Large Format Digital. The Lens choices are Creative Tilt Lens, Compact Anamorphic, Extreme Macro, 70s Cinema Prime, Classic Anamorphic and Premium Modern Prime. The lens list continues with Warm Cinema Prime, Swirl Bokeh Portrait, Vintage Prime, Halation Diffusion and Clinical Sharp Prime. The Focal Length choices are 8, 14, 24, 35, 50 and 85. The Aperture choices are f/1.4, f/4 and f/11.

Defaults are the first camera, the first lens, 35mm and f/1.4.

**Why use it:** Each choice is turned into plain-English camera wording in the prompt. Examples are 'shot on a grand format 70mm film camera' and 'using a classic anamorphic lens at 35mm (natural cinematic perspective)'. Another is 'aperture f/1.4, shallow depth of field, creamy bokeh'.

**You need:** None. Defaults are filled in.

**Watch out:** These work by adding words to the prompt; they do not change the model's real optics, and results vary by model.

### Camera movement

Set in the Quick camera builder under 'Movement'. Options as shown on screen: Static, Dolly In, Dolly Out, Crane Up, Orbit, FPV Drone, Handheld, Pan, Tilt, Dolly Zoom. Dolly Zoom adds the wording 'Hitchcock dolly zoom (vertigo effect)'. Default is Static.

**Why use it:** Adds a movement phrase such as 'slow dolly in toward the subject' or 'smooth 360 orbit around the subject' to the prompt.

**You need:** Open the Quick camera builder and press 'Use This Setup'.

**Watch out:** Movement is only a prompt hint; the video model may follow it loosely.

### Film look

Set in the Quick camera builder under 'Film Look'. Options: Natural, Anamorphic, Teal & Orange, Moody Noir, Vintage, Neon Nights, Documentary, Golden Hour. Default is Natural.

**Why use it:** One choice sets the colour and mood wording, for example 'teal and orange blockbuster grade' or 'warm golden-hour glow'.

**You need:** Open the Quick camera builder and press 'Use This Setup'.

**Watch out:** Prompt wording only.

### Cinema Prompt Builder

A collapsed card titled 'Cinema Prompt Builder' ('Build cinematic prompts with camera & lens metadata'). Type a base scene, choose a Camera and Lens and read the compiled prompt, then press 'Use in Prompt' to place it into the main prompt box.

**Why use it:** Lets you see and edit the full cinematic wording before generating.

**You need:** A base scene description. Until you type one it shows 'Cinematic prompt will appear here...'.

**Watch out:** This builder uses a fixed 35mm and f/1.4 and does not include Movement or Film Look; those are added on generate from your saved settings.

### Video / Image switch

A two-button switch at the start of the toolbar. 'Video' renders a clip with the model you picked. 'Image' renders a cinematic still using the nano-banana-pro model (or nano-banana-pro-edit when you attached a start frame), at 1K, 2K or 4K.

**Why use it:** Test a look cheaply as a still before spending on video.

**You need:** Optional start frame.

**Watch out:** In Image mode your selected video model is not used.

### Start frame and End frame

Attach a Start frame to make the studio switch to an image-to-video model. Attach both Start frame and End frame and the studio uses the 'seedance-2.5-first-last-frame' model to pin both ends of the clip.

**Why use it:** Control exactly how the shot begins and ends.

**You need:** One or two images.

**Watch out:** If you drop a non-image file on the start-frame area you see 'Drop an image to use as the start frame.'

### Reference attachments (Image, Video, Audio)

The attachment toolbar also lets you add extra reference images, videos and audio, which are sent to the model when the model accepts them.

**Why use it:** Guide the look, motion or sound.

**You need:** Files.

**Watch out:** Whether a given model uses references is model dependent. Upload errors appear as a toast with the reason.

### Character Lock

A toggle labeled 'Character Lock'. When on, the studio reuses a stored character reference and after a successful result saves the new result as the stored reference.

**Why use it:** Keep the same character across shots.

**You need:** A first successful generation to store the reference.

**Watch out:** Effect depends on the model.

### Result screen

The result screen has these actions. ↻ Regenerate runs again. ↓ Download saves the file. ⧉ Copy Prompt copies your prompt text. ⧉ Copy Link (videos) or ⧉ Copy Image (stills) copies the media link or image. + New Shot returns to the prompt bar. Add AI Captions captions a video. Publish to Social opens publishing.

**Why use it:** Finish and share your shot.

**You need:** A finished result.

**Watch out:** Copy buttons can fail with 'Could not copy the prompt' or 'Could not copy' if the browser blocks the clipboard.

### Model, aspect ratio and resolution pickers

The model button opens a split-pane catalog picker with a search box ('Search models...'); it lists 'Text to Video' models, or 'Image to Video' models once a start frame is attached. Next to it are an aspect ratio menu (16:9, 21:9, 9:16, 1:1, 4:5) and a resolution menu (1K, 2K, 4K). If you attach or clear a start frame while the chosen model does not fit, the studio switches to the first model of the matching kind.

**Why use it:** Choose the engine, shape and quality of the shot.

**You need:** None. A model, aspect ratio and resolution are preselected.

**Watch out:** Which models appear depends on the catalog. When both a start and end frame are attached the studio always uses 'seedance-2.5-first-last-frame'. In Image mode the resolution is mapped onto what the still model offers.

### Advanced options panel

The Advanced button (tooltip 'Show advanced options'; it reads 'Less' while open) shows an 'Advanced Options' card under the prompt bar with a close (X) button. It always offers Duration (s), 1 to 60, and Resolution (1K, 2K, 4K), and adds the selected model's own extra controls such as negative prompt and seed when the model has them.

**Why use it:** Fine-tune a shot beyond the toolbar.

**You need:** None.

**Watch out:** Style, batch count and prompt are not shown here. When the selected model lists its own durations, the first listed duration is used for the clip, so the Duration (s) value only applies to models that list none.

### GTM Boost

The three-dot menu at the left of the attachment toolbar (tooltip 'More tools') has one item, 'GTM Boost'. It opens the go-to-market prompt window with your current prompt as the base; the prompt it returns replaces the text in the prompt box.

**Why use it:** Turn a rough idea into a marketing-minded prompt.

**You need:** A prompt is optional but is used as the base.

**Watch out:** It only rewrites the prompt text; it does not generate anything by itself.

### Personalize

The 'Personalize' button opens the Personalization and Lead Finder window. When you apply it, the studio shows 'Personalization assets ready for Cinema Studio' (or a warning message). The personalization's first frame, last frame, reference images and reference audio are used at generation time when the selected model accepts them. Prompt tokens are also replaced from your active contact profile on generate.

**Why use it:** Make shots for a specific person or lead.

**You need:** A contact or personalization set from the window.

**Watch out:** Assets the selected model cannot use are skipped and reported in the toast.

### Thumbnail

The 'Thumbnail' button next to Generate opens the thumbnail creator (16:9, video output). Applying an image stores it as the custom thumbnail for Cinema Studio and sends it with the next generation; clearing removes it.

**Why use it:** Give the clip a custom cover picture.

**You need:** Optional.

**Watch out:** The thumbnail is kept for this studio until you clear it.

### Reference scene from Pexels

A stock-photo button (tooltip 'Browse reference scene from Pexels') opens a Pexels image browser titled 'Select Reference Scene'. The picked photo becomes the start frame and the studio shows 'Reference scene loaded - used as the seed for your cinematic shot.'

**Why use it:** Start from a stock photo without uploading anything.

**You need:** Pick one photo.

**Watch out:** Images only. Like any start frame it switches the studio to an image-to-video model.

### History rail and reload recovery

After your first result, a History rail appears at the right edge with a thumbnail per result. Up to 50 are kept in the browser. Click one to reload its prompt, camera settings, aspect ratio and resolution and show it again. Hover shows 'Load' and a red Delete button (title 'Delete') that asks for confirmation.

Results are also added to the shared library. A generation still running when you reload the page is picked up again. It is added to History with the toast 'Recovered a generation that finished while you were away'.

**Why use it:** Go back to an earlier shot or get a finished result back after a reload.

**You need:** A previous generation.

**Watch out:** History is stored in this browser only.

### Retarget and Create landing page

On the result screen, videos also show a 'Retarget' button, and every result shows a 'Create landing page' button. Retarget turns the finished video into a tracked video with a shareable link. It switches Retarget on for it and opens its Retarget view in Analytics. You must be signed in. Create landing page builds a landing page from the shot.

A video also gets '💬 Add AI Captions', which replaces the preview with the captioned version.

**Why use it:** Repurpose or publish the shot elsewhere.

**You need:** A finished result.

**Watch out:** Retarget is hidden for still images.

### Closing overlays with Escape

Pressing Escape closes the Quick camera builder and the camera settings overlay. Clicking the dark area outside the builder also closes it.

**Why use it:** Dismiss the camera panels quickly.

**You need:** None.

**Watch out:** Only these two panels react to Escape.

## How to use it

1. Open Cinema Studio (#/cinema).
2. Write the scene in the prompt box.
3. Open camera settings and choose camera, lens, focal length and aperture.
4. Open the Quick camera builder, choose Movement and Film Look, press 'Use This Setup'.
5. Pick a model, aspect ratio and resolution.
6. Press the generate button and wait for 'SHOOTING...' to finish.
7. Download, copy, regenerate or publish the result.

## Inputs

- **Prompt**: Your scene description. The studio appends the cinematography wording.
- **Camera** (optional): Six camera bodies, first one is the default.
- **Lens** (optional): Eleven lens looks, first one (Creative Tilt Lens) is the default.
- **Focal Length** (optional): 8, 14, 24, 35, 50 or 85 mm. Default 35.
- **Aperture** (optional): The options are f/1.4 (shallow depth of field), f/4 (balanced) and f/11 (deep focus). The default is f/1.4.
- **Aspect ratio** (optional): 16:9, 21:9, 9:16, 1:1 or 4:5. Default 16:9.
- **Resolution** (optional): 1K, 2K, 4K in the picker; default label 2K. For video, if the model lists its own resolutions the first one is used unless you changed the resolution yourself.
- **Start / End frame** (optional): Images used as first and last frame.

## What you get

- A cinematic video clip or a cinematic still image
- Downloadable file
- History rail entries
- Copyable prompt and link

## Example workflows

### Moody noir street shot

1. Prompt: 'A detective lights a cigarette under a flickering streetlamp in the rain'.
2. Camera settings: Studio Digital S35, Vintage Prime, 35mm, f/1.4.
3. Quick camera builder: Movement Dolly In, Film Look Moody Noir, press 'Use This Setup'.
4. Aspect ratio 21:9, generate.

### Image first, then video

1. Switch to Image and generate a still with your look.
2. Switch to Video, attach the still as Start frame.
3. Generate to animate the same look.

### Controlled start and end

1. Attach a Start frame and an End frame.
2. Describe the transition in the prompt.
3. Generate (uses first/last-frame model).

## Use cases

### Film-look b-roll

Quick atmospheric shots for a project.

1. Pick a film look and movement.
2. Generate several takes with Regenerate.

**Result:** Short cinematic clips.

### Product hero shot

A product with macro lens and shallow depth of field.

1. Attach product photo as Start frame.
2. Lens Extreme Macro, aperture f/1.4, Movement Orbit.

**Result:** An orbiting close-up clip.

## Limits to know about

- **Prompt-based camera controls**: Two models can render the same camera wording differently. Workaround: Try another model or add detail to your scene description.
- **Fixed clip length**: You cannot pick a duration on the toolbar. Workaround: Open Advanced to see whether the model offers a duration control, or use Video Studio where Duration is a button.
- **No extend or edit tools**: You cannot continue or edit a finished clip here. Workaround: Download the clip and use Video Studio.

## Troubleshooting

- **Result does not look like the chosen lens** Why: The lens is a text hint only. Fix: Repeat the look in your scene description and try another model.
- **Model switched after attaching a frame** Why: Attaching a start frame switches to the first image-to-video model. Fix: Re-pick the model afterwards.
- **Resolution changed by itself** Why: On model change the resolution takes the model's first listed value unless you set it yourself. Fix: Pick the resolution after choosing the model.

## FAQ

**Does Cinema Studio make video or images?**

Both. The Video / Image switch decides. Video uses the model you pick; Image uses nano-banana-pro.

**What is the Dolly Zoom movement?**

It is the Hitchcock dolly zoom (vertigo effect) option in the movement list: the camera moves while the framing zoom changes the opposite way, so the background seems to stretch.

**Where do I set movement and film look?**

In the Quick camera builder (camera icon button). Choose Movement and Film Look, then press 'Use This Setup'. The summary card then shows your movement and look.

**Can I set the video length?**

There is no duration button on the main toolbar. The studio uses the model's first listed duration; check the Advanced panel for extra controls.

**Can I use my own picture?**

Yes. Attach a Start frame (and optionally an End frame), or use the stock-photo button for a reference scene.

**How do I keep the same character?**

Switch on Character Lock. After a successful result the studio stores it as the character reference.

**What is the difference from Video Studio?**

Cinema Studio adds camera, lens, movement and film-look controls. Video Studio has more video workflows (edit, extend, motion transfer, watermark removal) and a per-model duration button.

**Does it remember my work?**

A History rail lists results from this session, and a job that finished while you were away is recovered on return.

## Tips

- Change one cinematography setting at a time so you can see what it does.
- Pair a wide focal length (14-24mm) with FPV Drone or Dolly In for immersive shots; use 85mm with f/1.4 for portraits.
- Anamorphic lenses and the Anamorphic film look give the classic widescreen movie feel (built-in help tip).
- Use the Image switch to test a look cheaply before making a video.
- Use @ in the prompt box to refer to characters and props where supported.
- Describe the subject, action and place first; let the controls handle camera language.
- Use 21:9 or 16:9 for a cinematic frame and 9:16 for social.
- Keep the prompt focused on one shot.

## Related studios

- **Video Studio**: Video Studio is the general video generator. Move there when: When you need edit, extend, motion transfer or a duration button.
- **Cinema Templates**: Guided cinematic formats. Move there when: When you want a ready structure like trailer or brand film.
- **Storyboard Studio**: Plan shots as frames. Move there when: For multi-shot stories.
- **Image Studio**: Generate images from text or reference photos with 80+ AI models.
- **Animate Studio**: Turn any image or product shot into a 3-12s video with AI motion.
- **Video Render**: Export and finish a generated video with presets and format options.
