# Turn a Sentence or a Photo into On-Brief Images

> Write a prompt, pick the right model and aspect ratio, and produce a post, banner or restyled photo you can actually publish.

**Track:** Image Studios  
**Time:** ~30 minutes  
**Prerequisites:** None

## The Problem

You run a coffee shop account and need a fresh image every day. Stock photos look generic, and vague AI prompts give random results in the wrong shape. You lose an hour per post cropping and retrying.

## The Concept

- One prompt bar does two jobs: with no reference it is text-to-image, and adding a photo switches it to image-to-image.
- The default model, Nano Banana, is fast; try Flux 2 Pro, Seedream 5.0 or Imagen 4 for finals, and draft on a fast model first.
- Pick the aspect ratio before you generate (9:16 stories, 16:9 banners, 4:5 posts), and re-check it after every model change.
- A strong prompt names subject, setting, lighting, style and camera angle; Advanced adds Style Preset, Batch Count 1-4 and Reference Strength.
- The trap is the silent model swap: adding or clearing a reference changes your model, so glance at the model button each time.

## Do It

### Step 1: Write a prompt and pick the shape

Open Image Studio and keep the default model. Type a prompt that names subject, setting, lighting and style, then open the Aspect Ratio button and choose 4:5 before you click Generate.

* *Example:* flat-lay of a coffee cup and notebook on a wooden desk, soft window light, minimal
* *You should see:* The canvas shows a 4:5 image with the cup, notebook and soft light you described.

### Step 2: Regenerate and compare variations

Click Regenerate twice to get new variations with the same settings. Every result lands in the History strip on the right, so you can compare thumbnails and choose a winner.

* *You should see:* The History strip holds three thumbnails and you can name the strongest composition.

### Step 3: Change only the model

Open the model button and pick another model, for example Flux 2 Pro or Seedream 5.0. Picking a model resets the aspect ratio, so choose 4:5 again, then rerun the same prompt.

* *Example:* Same prompt, model set to Flux 2 Pro, ratio 4:5
* *You should see:* A second 4:5 image of the same scene, so you can judge what the model alone changed.

### Step 4: Restyle your own photo

Click the picker button at the left of the prompt bar and upload a photo under 10MB. The studio switches to an editing model, so check the model button, then describe the change and generate.

* *Example:* turn this into a watercolor painting, soft pastel colors
* *You should see:* The placeholder reads Describe how to transform this image (optional), and your photo comes back restyled.

### Step 5: Tune how closely it follows your photo

Open Advanced and find Reference Strength, a 0-100 slider that starts at 50. Run the same photo and prompt at 30, then at 70, and compare both against the original.

* *Example:* Reference Strength 30, then 70
* *You should see:* Two restyled versions of your photo that differ in how much of the original they keep.

### Step 6: Sketch a layout and follow it

Click Draw and sketch rough shapes, then finish so the sketch is added as a reference. Describe the scene in the prompt and generate, so the model follows your composition.

* *Example:* Sketch a horizon, a tree and a house, then prompt: a cottage by an oak at sunset
* *You should see:* You see Sketch added as reference, and the final image keeps your layout.

### Step 7: Download the winner

Click Download on your best result to save the file, which is named like muapi-<id>.jpg. History lives in your browser, so downloading is how you keep it.

* *You should see:* The image file is saved to your device and the result also appears in your Library.

## Launch It

- Sell a weekly content pack: images for a local business in the right ratio per platform, delivered in one folder named by day.
- Offer fast concept boards: three or four directions from different models before a client pays for a shoot.
- Use your own images for thumbnails and ads, and send finals through Upscale Suite when they need to be larger.

## Exercises

- Easy: Generate and download one 1:1 image whose prompt names subject, setting, lighting and style. Success: the downloaded image shows the subject, setting, lighting and style you named.
- Medium: Run one prompt on three models, resetting the same ratio each time. Success: three images in History and one sentence on what each did best.
- Hard: Restyle your own photo at Reference Strength 30 and 70, then make a sketch version. Success: you can show all three and justify your pick.

---

## Reference

## What it is

Image Studio is a single prompt bar. It has a model button, an aspect-ratio button, an optional resolution (quality) button and a Generate button. With no reference image it works as text-to-image. You type a description and the chosen model draws it.

When you add a reference image (an upload, stock photo, sketch or attachment), the studio switches into image-to-image mode and lists the editing models instead. You can then restyle, edit or combine photos.

The model list is large. The code bundles 84 text-to-image models and 92 image-to-image models from makers such as Google (Nano Banana), Black Forest Labs (Flux), ByteDance (Seedream), OpenAI (GPT Image), Midjourney, Ideogram, Alibaba (Qwen, Wan), Hunyuan, Kling, Leonardo, Grok and more.

Results appear on a canvas with Regenerate, Download, New and Publish to Social buttons. Every result is also added to a History strip on the right side. The studio header reads 'Generate images with 20+ AI models'. That is older marketing text, and the real list is much longer.

**Best for:** Beginners and creators who want a fast way to make social posts, product visuals, concept art, thumbnails or illustrations from a sentence, and anyone who wants to try many different image models in one place.

## When to use it

- You want a brand-new image from a written description (text-to-image).
- You want to restyle, transform or combine photos you already have using a prompt (image-to-image).
- You want to compare how different AI models draw the same prompt.
- You want a quick sketch-to-image: draw a rough reference with the Draw button and let a model follow it.
- You want an image to use later as a start frame in Video Studio.

## Key features

- One prompt bar for text-to-image and image-to-image (the studio switches mode when you add a reference image).
- Model button with a searchable, provider-grouped picker; the studio remembers your last text-to-image model and aspect ratio between visits.
- Aspect Ratio button with the ratios each model supports (for the default Nano Banana model: 1:1, 3:4, 4:3, 9:16, 16:9, 3:2, 2:3, 5:4, 4:5, 21:9).
- Resolution (quality) button that appears only for models that have resolution or quality options (for example 1k/2k/4k, low/medium/high, or basic/high).
- Advanced panel with a Style Preset list (None, Photorealistic, Anime, Cinematic, Oil Painting, Watercolor, Digital Art, Concept Art, Cyberpunk), Batch Count 1-4, Reference Strength 0-100 (image-to-image only) and model-specific controls.
- Tools panel with Quick Starters and a Prompt Enhancer (enhancement tags, Copy, Use in Generator).
- Reference images: upload, paste, browse Pexels stock photos, attach via the attachment toolbar, or sketch with the Draw button.
- Multi-image image-to-image for models that accept several reference images.
- Special model extras: an Effect menu for models that take a named effect, and a 'Swap face image' slot for face-swap models.
- Prompt helpers: Prompts (prompt gallery), Recipes, GTM Boost and Personalize ({{token}} replacement from a selected contact).
- Thumbnail button to generate a custom thumbnail for the studio.
- Result canvas with Regenerate, Download, New and Publish to Social, plus a History strip with per-image download and delete.
- Pending-job recovery: if you reload while an image is generating, a finished result is recovered with the message 'Recovered a generation that finished while you were away'.
- An examples gallery below the prompt bar, with a 'Show all ... image prompts' button.
- Three-dot menu next to the prompt box with '🎯 GTM Boost', '📋 Recipes' and '📚 Prompts'.
- 'Personalize' button that fills {{token}} placeholders in the prompt from a selected contact.
- '🖼 Thumbnail' button to generate a custom thumbnail for the studio.
- Pexels button and attachment toolbar as extra ways to add reference images.
- Clear messages when something is missing: prompt, reference image or swap face image.
- 'Create landing page' button on the result that puts the image on a landing page.
- History strip: click a thumbnail to show it again, hover for download and delete buttons (delete asks for confirmation).
- Examples gallery under the prompt bar and automatic recovery of an image that finished while the page was closed.
- Opens prefilled from other pages: a model or prompt chosen on Text to Image / Image to Image, or a link with a template, prompt, style or aspect ratio.

## Modes

- **Text-to-image**: Default mode with no reference image. Uses the text-to-image model list. Use it for: Create from scratch: posters, concept art, product mockups, thumbnails.
- **Image-to-image**: Starts automatically when you add a reference image. Uses the image-to-image model list (editors, restylers, effects, tools such as background remover or face swap). Use it for: Restyle a photo, change the setting, apply an effect or keep a subject while changing the scene. Removing the reference image (clear it in the picker) returns you to text-to-image with the first model.
- **Sketch-to-image**: Use Draw to make a rough sketch; it is added as a reference image. Use it for: Control layout and composition by drawing.

## Every feature, one by one

### Text-to-image

Type what you want in the prompt box and click Generate. The default model is Nano Banana (or the last text-to-image model you used).

**Why use it:** Fastest way to create something from nothing.

**You need:** A prompt. Without one you see 'Please enter a prompt to generate an image.'

**Watch out:** Each model has its own aspect ratios, resolutions and extra options. Your plan and API key must be active.

### Image-to-image (reference images)

Add a reference image with the picker button at the left of the prompt bar, the Pexels button, the attachment toolbar or the Draw button. The studio switches to image-to-image mode, the placeholder changes to 'Describe how to transform this image (optional)', and the model list switches to image-to-image models.

**Why use it:** Restyle a photo, change a scene, apply an effect, combine several photos, or follow a sketch.

**You need:** At least one reference image. The prompt is optional in this mode. Without an image you see 'Please upload a reference image first.'

**Watch out:** Images can be up to 10MB each (the shared upload limit). The number of images depends on the model. The picker shows 'Add up to N images' when a model takes several.

When you add an image, the studio keeps your model if it already accepts images. Otherwise it switches to the matching editing version (for example, Nano Banana becomes Nano Banana Edit) or to a general editing model such as Seedream 5.0 Edit. You can always change the model with the model button.

### Model picker

The model button (shows the current model name and provider logo) opens a split-pane picker with a provider sidebar, search and category tabs. Choosing a model resets the aspect ratio to that model's first option and shows or hides the Resolution button and advanced controls to match.

**Why use it:** Different models are better at different things: speed, photorealism, text inside images, anime, editing accuracy.

**You need:** None.

**Watch out:** If you pick from the All tab while a reference image is loaded, the studio keeps image-to-image mode when that model family has an image-to-image variant.

### Aspect Ratio and Resolution

The Aspect Ratio button lists the ratios the current model supports. The Resolution button (labeled with a value such as 1k, 2k, 4k, low, medium, high, basic or high) only appears for models that expose a resolution or quality field.

**Why use it:** Match the picture to where it will be used (9:16 for stories, 16:9 for banners, 1:1 for posts) and trade quality for speed.

**You need:** None.

**Watch out:** Available values differ by model. For example GPT Image 1.5 offers 1:1, 2:3, 3:2 and quality low/medium/high; Nano Banana Pro offers resolution 1k/2k/4k.

### Advanced panel

Click Advanced (the label changes to Less) to open a panel built from the selected model's own inputs plus Style Preset, Batch Count and, in image-to-image mode, Reference Strength. Depending on the model it can also include controls such as negative prompt, seed, steps, guidance scale, width and height, or LoRA fields.

**Why use it:** Fine control, repeatable results (seed), or excluding unwanted elements.

**You need:** None; everything is optional.

**Watch out:** Only the controls the selected model supports are shown. Style Preset is sent as a style field if the model has one, otherwise it is appended to your prompt as ', <style> style'. Batch Count only applies when set above 1.

### Tools panel (Quick Starters and Prompt Enhancer)

The Tools button opens Quick Tools. Quick Starters are one-click prompt starters. The Prompt Enhancer lets you type a base prompt under 'Enter base prompt...', click Enhancement Tags to add them, then Copy or 'Use in Generator'.

**Why use it:** Helps beginners write richer prompts.

**You need:** None.

**Watch out:** Opening Tools also opens the Advanced panel.

### Draw (sketch a reference)

The Draw button opens a sketch pad ('Sketch a reference for the model to follow'). When you finish you can add the sketch as a reference ('Sketch added as reference') or send it to Video Studio as a start frame.

**Why use it:** Control composition by drawing rough shapes.

**You need:** A drawing (optionally on top of the first reference image).

**Watch out:** If the upload fails you see 'Sketch upload failed: ...'.

### Effect menu and Swap face image

Some models take a named effect preset; for those an Effect button appears and lists the options. Face-swap models (for example AI Image Face Swap) show a 'Swap face image' slot where you upload the face to put into your reference photo.

**Why use it:** One-click looks and face replacement.

**You need:** For face swap: both the reference image and the swap face image. Otherwise: 'Please upload a swap face image first.'

**Watch out:** These controls are hidden for models that do not support them.

### Result canvas, History and Publish

After generation the image fills the canvas. Regenerate runs the same settings again, Download saves the file, + New clears the prompt and returns to text-to-image with the first model, and Publish to Social opens the social publishing dialog. The History strip on the right keeps thumbnails you can click to restore, download or delete.

**Why use it:** Iterate quickly and share.

**You need:** A finished generation.

**Watch out:** History is kept in your browser; it is also saved so the Library (#/library) can show it.

### Prompt helpers: Prompts, Recipes and GTM Boost

The three-dot button beside the prompt box (tooltip 'More tools') opens a menu with three items. '📚 Prompts' opens the prompt gallery. Picking a prompt replaces the text in the prompt box.

'📋 Recipes' opens the Recipe Engine, seeded with whatever is in the prompt box. If it cannot open, you get the toast 'Could not open Recipes: ...'. '🎯 GTM Boost' opens a marketing prompt helper that starts from your current text. The prompt it returns replaces the text in the prompt box.

**Why use it:** Start from a ready prompt or turn a rough idea into a stronger one before you generate.

**You need:** None (a draft in the prompt box is used as the starting text for Recipes and GTM Boost).

**Watch out:** These only fill the prompt box; they do not change the model, ratio or other settings. Check and edit the text before clicking Generate.

### Personalize

The 'Personalize' button (tooltip 'Personalize with a discovered contact') opens a small panel for working with a contact. Placeholders such as {{firstName}} that you put in the prompt are replaced with the selected contact's details when you click Generate. The panel can use the prompt, model, aspect ratio and negative prompt as personalizable fields and the current result as its asset.

**Why use it:** Make the same image prompt for many people or companies without retyping it.

**You need:** A selected contact; a prompt that contains {{token}} placeholders.

**Watch out:** If no contact is selected the placeholders are left as they are.

### Thumbnail

The '🖼 Thumbnail' button (tooltip 'Generate a custom thumbnail') opens a thumbnail generator panel for Image Studio, set to the aspect ratio you have selected. Applying a thumbnail saves it; from then on it is sent with each generation as the thumbnail image. Clearing it in the panel removes it.

**Why use it:** Give your generations a custom cover image.

**You need:** None.

**Watch out:** It is a separate window; it does not change the prompt or the image that is generated.

### Reference sources: Pexels and attachment toolbar

Next to the picker button at the left of the prompt box, a compass-style button (tooltip 'Browse stock photos from Pexels') lets you choose a free stock photo as the reference. The attachment toolbar beside the prompt box has an IMAGE button, where you click to browse or drop files. It also has start frame and end frame buttons for models that offer them.

Any image added this way is added to the reference list and switches the studio into image-to-image mode. With several images, the prompt box says 'N images selected — describe the transformation (optional)'.

**Why use it:** Get a reference image without leaving the studio.

**You need:** A picture.

**Watch out:** A failed attachment upload shows 'Attachment upload failed: ...'. Only images are accepted here (no video or audio). Pexels photos show an attribution chip.

### Input checks and messages

Clicking Generate checks the form first and shows a message if something is missing. 'Please enter a prompt to generate an image.' appears for text-to-image with an empty prompt. 'Please upload a reference image first.' appears for image-to-image with no image. 'Please upload a swap face image first.' appears when a face-swap model has no face image.

While the studio works, the button reads 'Generating...' and a 'Generating image...' overlay with a progress bar appears. If the request fails, the button briefly shows 'Error: ...' with the start of the message. It then returns to 'Generate ✨'.

**Why use it:** Know what to fix when nothing happens.

**You need:** None.

**Watch out:** In image-to-image mode the prompt is optional. If you are not signed in or have no API key, the sign-in window opens instead.

### Create landing page

Next to Publish to Social the result canvas has a 'Create landing page' button (tooltip 'Put this on a landing page') that opens the landing page editor with the image you are looking at.

**Why use it:** Turn a finished image into a shareable page.

**You need:** A finished image on the canvas.

**Watch out:** Works on the image currently shown, including one you restored from the History strip.

### History: restore, download, delete

The History strip down the right side shows a thumbnail for each result, newest first, and also loads earlier images saved in your browser. Click one to show it on the canvas. Hover a thumbnail to get a download button and a delete button; delete asks 'Delete this generation? This cannot be undone.'

**Why use it:** Go back to an earlier result, save it or remove it.

**You need:** None.

**Watch out:** Deleting also removes the generation from your saved history, not only from the strip.

### Examples gallery and recovery of running jobs

Under the prompt bar a gallery of example images with their prompts is shown; the 'Show all N image prompts' button expands it and 'Show Less' collapses it. It is hidden while a result is on the canvas. If you reload the page while an image is generating, the finished image is added to History and the toast 'Recovered a generation that finished while you were away' appears.

**Why use it:** Find ideas, and never lose a picture because of a reload.

**You need:** None.

**Watch out:** Recovery only covers jobs the studio had already started; it waits a limited time for them to finish.

### Prefilled prompt and deep links

Image Studio can open with the prompt box, model, style or ratio already set. Cards and examples on the Text to Image and Image to Image pages, GTM Boost on those pages, and links such as ?prompt=..., ?style=..., ?aspect_ratio=... or a template link all fill the studio when it opens. A hand-off from another studio can also load a reference image, which puts you straight into image-to-image mode.

**Why use it:** Start from a ready-made idea instead of an empty box.

**You need:** None.

**Watch out:** The values are only used when the studio opens; a model that the studio does not have is ignored and your last-used model is kept. You still click Generate yourself.

## How to use it

1. Open Image Studio (#/image).
2. Pick a model with the model button.
3. Write a prompt (or add a reference image for image-to-image).
4. Choose Aspect Ratio and, if shown, Resolution.
5. Open Advanced for extra options if you want them.
6. Click Generate and wait for the canvas to show your image.
7. Download, Regenerate, start a + New image, or Publish to Social.

## Inputs

- **Prompt**: Plain-language description of the image. Placeholder: 'Describe the image you want to create'. In image-to-image mode: 'Describe how to transform this image (optional)'. With several reference images: 'N images selected - describe the transformation (optional)'.
- **Model**: The AI model that draws the image. Default is the first text-to-image model, Nano Banana, unless you used another one last time.
- **Aspect Ratio** (optional): Shape of the output, such as 1:1, 16:9 or 9:16.
- **Resolution / quality** (optional): Appears as a button next to Aspect Ratio for models with a resolution or quality field.
- **Reference image(s)** (optional): Photos that the model should transform or follow. Added through the picker (upload, history, paste, URL), the Pexels stock browser, the attachment toolbar or the Draw sketch pad.
- **Swap face image**: The face photo to put into the reference image, shown only for face-swap models.
- **Style Preset** (optional): None, Photorealistic, Anime, Cinematic, Oil Painting, Watercolor, Digital Art, Concept Art or Cyberpunk, found in the Advanced panel.
- **Batch Count** (optional): Number from 1 to 4 in the Advanced panel (text-to-image mode only).
- **Reference Strength** (optional): Slider 0-100 in steps of 5, default 50, shown only in image-to-image mode.

## What you get

- A generated image shown on the result canvas.
- Download of the image file (named like muapi-<id>.jpg)
- Entries in the History strip and in the Library.
- An optional Publish to Social hand-off.

## Example workflows

### Make a social post image from text

1. Open #/image and keep the default model.
2. Type: 'flat-lay of a coffee cup and notebook on a wooden desk, soft window light, minimal'.
3. Click the Aspect Ratio button and choose 4:5 (or 1:1).
4. Click Generate.
5. If you like it, click Download; otherwise click Regenerate.
6. Optionally click Publish to Social.

### Restyle your own photo

1. Click the picker button at the left of the prompt bar and upload a photo (10MB max).
2. Check the model button: the studio picks an editing model for you; change it if you want a different one.
3. Type 'turn this into a watercolor painting, soft pastel colors'.
4. Open Advanced and adjust Reference Strength if needed.
5. Click Generate, then Download.

### Sketch to finished image

1. Click Draw and sketch the layout (for example a horizon, a tree and a house).
2. Finish the sketch so it is added as a reference ('Sketch added as reference').
3. Pick an image-to-image model, describe the scene in the prompt, and click Generate.

### Build an image prompt with the Prompt Enhancer

1. Click Tools.
2. In 'Enter base prompt...' type a basic idea.
3. Click a few Enhancement Tags.
4. Click 'Use in Generator', then Generate.

## Use cases

### Marketing and social visuals

Create eye-catching posts, banners and story images from a sentence.

1. Write the prompt
2. Choose the ratio for the platform.
3. Generate
4. Download the image or use Publish to Social.

**Result:** A ready-to-post image in your chosen shape.

### Concept art and illustration

Explore characters, scenes and moods quickly across different models.

1. Pick an art-focused model
2. Set Style Preset in Advanced.
3. Generate several times with Regenerate.

**Result:** A set of concept images in History to compare.

### Photo transformation

Change the style or setting of an existing photo.

1. Upload the photo
2. Choose an image-to-image model
3. Describe the change
4. Generate

**Result:** A transformed version of your photo.

## Limits to know about

- **Reference image too large**: The upload is refused or fails. Workaround: Resize or compress the image to under 10MB and upload again.
- **The model changes when you add a reference image.**: Text-to-image models cannot use a reference, so the studio switches to an image-to-image editing model. The result can look different from what your original model would make. Workaround: Open the model button after adding the image and pick the image-to-image model you prefer.
- **Model-specific options**: A setting you used with one model (for example Resolution) is not available on another. Workaround: Check the Advanced panel and the Resolution button after every model change.
- **Result actions are minimal**: You cannot upscale or inpaint directly from the canvas. Workaround: Download the image and use Upscale Suite (#/upscale) or Edit Studio (#/edit); you can also use the Library (#/library) 'use in studio' flow.

## Troubleshooting

- **The image does not match the prompt.** Why: The prompt is vague or the chosen model interprets it differently. Fix: Add subject, setting, lighting, style and camera angle; try another model; use Quick Starters or the Prompt Enhancer.
- **The model button shows a different model than I picked earlier.** Why: Adding a reference image switches to an image-to-image model (your model's editing version where one exists), and clearing it switches back to the first text-to-image model (Nano Banana). Fix: Re-select your model after adding or clearing a reference image.
- **Text inside the image is garbled.** Why: Not every model renders text well. Fix: Try models described as strong with text such as Ideogram or GPT Image models, and keep the text short and in quotes.
- **I cannot find the Resolution option.** Why: Only some models have it. Fix: Switch to a model with 1k/2k/4k or quality levels.

## FAQ

**Which model should I start with?**

Start with the default, Nano Banana, which the catalog describes as fast and playful. For production-style quality try models like Flux 2 Pro, Seedream 5.0 or Google Imagen 4; for very quick drafts try Flux Schnell.

**How do I turn a photo into something else?**

Add it with the picker button, then check the model button: the studio switches to an image-to-image model for you (your model's editing version, or a general editing model). Describe the change in the prompt.

**Does Image Studio remember my settings?**

It remembers your last text-to-image model and aspect ratio in your browser. Reference images and prompts are not remembered; + New clears them.

**Where are my images saved?**

Each result is added to the History strip on the right and saved for the Library. Use Download to save a file to your device.

**What file size can I upload as a reference?**

Up to 10MB per image.

**Can I use several reference images?**

Yes, with models that accept more than one. The picker then says 'Add up to N images', and the prompt placeholder shows how many are selected.

**Do I have to type a prompt in image-to-image mode?**

No, it is optional there, but a short instruction usually gives better control. In text-to-image mode a prompt is required.

**What are the Text to Image and Image to Image pages?**

#/text-to-image and #/image-to-image are information pages that list example models and prompts. Their buttons ('Start Creating Free', 'Get Started Free', 'Try this') send you to Image Studio and can pre-fill a prompt. They do not pre-select a model.

**How do I make my image bigger or sharper?**

Use Upscale Suite (#/upscale), or Edit Studio's Upscale tool (#/edit).

## Tips

- Be specific: subject, setting, lighting, style, camera angle.
- Pick the aspect ratio before you generate; it is part of the request.
- Change one thing at a time (model, prompt, ratio) when comparing results.
- Use Regenerate for another variation with the same settings.
- Use Quick Starters and the Prompt Enhancer if you get stuck.
- For editing photos, also try Edit Studio's focused tools.
- Draft with a fast model, then switch to a higher-quality model for the final image.
- Keep reference images under 10MB and clearly lit.
- Re-check the model button after adding or clearing a reference image.
- Download results you want to keep; History lives in your browser.

## Related studios

- **Edit Studio**: Focused photo-editing tools Move there when: When you want Remove Object, Remove Background, Extend Image, Reframe, Face Swap, Change Dress or similar.
- **Upscale Suite**: Increase resolution Move there when: When the image content is right but it needs more pixels.
- **Video Studio**: Animate the image Move there when: When you want motion. The Draw button can send a sketch to Video Studio as a start frame.
- **Character Studio**: Consistent characters Move there when: When you need the same person across many images.
- **Product Shot Studio**: Studio-quality product photos from a single image
- **Brand Studio**: Paste any website URL - get your Brand DNA, on-brand campaigns, product photos and videos.
- **Library**: Saved results Move there when: When you want to find past generations.
- **Templates**: Ready-made templates: pick one, add your media, generate.
