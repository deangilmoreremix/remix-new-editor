# Fix, Cut Out and Reshape Photos with One Clear Tool

> Remove objects, cut out backgrounds, reframe for vertical, add a logo or change an outfit using Edit Studio's focused tools and chain them together.

**Track:** Image Studios  
**Time:** ~35 minutes  
**Prerequisites:** None

## The Problem

You sell handmade candles. Your best photo has a stray cable, the background is messy, and Instagram wants vertical while your shop wants a white cut-out. A reshoot costs a day, and free prompts change parts you wanted untouched.

## The Concept

- Edit Studio is a grid of 16 tools, each with a Source image, extra inputs, Settings and an Apply Edit button.
- Pick the narrowest tool that does the job; use AI Edit only when nothing fits, and ask for one change at a time.
- Use result as new source lets you chain small edits, such as Remove Background then Product Shot, instead of one giant instruction.
- Remove Object needs a mask: paint over everything to remove, a bit beyond the edges, so the AI sees context.
- Five tools have a Model dropdown; if a result changes too much, try another model or Generate Again.

## Do It

### Step 1: Remove an unwanted object

Open the Remove Object card and upload a photo. Paint over the item with the Brush, going a little beyond its edges so the AI sees context, then click Apply Edit.

* *Example:* Paint over a stray cable in the corner of a candle photo
* *You should see:* The Compare slider shows the cable gone with no smearing around the spot.

### Step 2: Cut out the background

Click Use result as new source, then use the Switch tool dropdown to open Remove Background. Apply the edit to get a clean cut-out with a transparent background.

* *You should see:* The subject sits on a transparent background and its edges look clean when you zoom in.

### Step 3: Place the product in a scene

Use Switch tool again to open Product Shot and write a scene in the Scene description box. Apply the edit. To compare, switch the Model dropdown to AI Product Photography and run the same scene again.

* *Example:* on a marble counter with soft morning light
* *You should see:* Your product appears in the new scene with its shape and label intact.

### Step 4: Reframe for a vertical story

Open Reframe with a landscape photo. Set Aspect Ratio to 9:16 and Render Speed to Quality, then click Apply Edit so the AI fills the new space.

* *Example:* Aspect Ratio 9:16, Render Speed Quality
* *You should see:* A vertical image whose filled edges look natural and the subject is not distorted.

### Step 5: Add your logo as a watermark

Open Add Watermark, upload the photo, then upload a transparent PNG as the Watermark / logo image. Lower Opacity and Size from the defaults so it is visible but not shouting.

* *Example:* Opacity 40%, Size 12%, Position bottom-right
* *You should see:* A subtle logo sits in the chosen corner without hiding the subject.

### Step 6: Try one AI Edit instruction

Open AI Edit, upload a photo and give one short change, since the prompt is required. Then download the result you like best.

* *Example:* make it night time
* *You should see:* The photo changes as asked while the rest stays largely untouched, and the file downloads.

## Launch It

- Sell a photo cleanup package: remove clutter, cut out the background, and deliver a clean cut-out plus a lifestyle version.
- Offer a resize service: one hero image reframed into story, post and banner shapes.
- Add branded watermarks for creators who share previews, reusing the same logo, position, opacity and size.

## Exercises

- Easy: Remove one unwanted object with Remove Object and download it. Success: the Compare slider shows it gone with no smearing.
- Medium: Chain Remove Background into Product Shot with a one-line scene. Success: a downloaded image with clean edges and a new scene.
- Hard: Make a cut-out, a 9:16 reframe and a watermarked version of one photo. Success: three downloads and you can name the tool for each.

---

## Reference

## What it is

Edit Studio opens on a grid of 16 tool cards. Clicking a card opens that tool's own mini-studio. Each mini-studio has a 'Source image' upload and any extra inputs the tool needs, such as a mask, an outfit photo, a face photo or a logo. It also has an optional prompt, a Settings panel and an 'Apply Edit' button.

A Preview panel on the right shows your photo, then a Before / After comparison slider. It has Download, Generate Again and 'Use result as new source' buttons. Five of the tools have a Model dropdown, so you can choose between several AI models. These tools are AI Edit, Upscale, Product Shot, Photo Effects and Character & Reference. The screen adapts to the model, including the prompt box, the number of extra reference images and the settings. In the current code, Edit Studio works on images only. The upload picker does not accept video.

Below the tool cards is an Apps section with 72 apps in 7 categories. The categories are Professional, Enhance & Style, Face & Identity, Video Editing, Ads & Products, Games & Characters and Trending. The section has a search box and category filters. Each app card opens that app's own studio with its presets, sliders, an optional prompt box and the price on the Generate button.

Of the 72 apps, 27 make an image and 45 make a short video, usually from one photo. Video Face Swap and Video Background Remover take a video instead.

**Best for:** Beginners who want to fix or change a photo with a single clear tool, without writing long prompts. Typical jobs are removing something from a picture, cutting out a background, putting a product in a scene, trying an outfit, adding a logo, or giving a photo a one-click look.

## When to use it

- You have a photo and want one specific change (remove an object, remove the background, extend it, change the aspect ratio).
- You want a one-click look such as 3D figurine, cyberpunk or 1980s (Photo Effects).
- You want to describe a change in plain words and apply it to a photo (AI Edit).
- You want a product photo placed in a new scene (Product Shot).
- You want to swap a face, change an outfit, colorize an old black-and-white photo or add a watermark.
- You want to compare the original and edited photo side by side.

## Key features

- 16 tool cards: Remove Object, Remove Background, Extend Image, AI Edit, Reframe, Change Dress, Enhance Skin, Colorize, Add Watermark, Upscale, Face Swap, Product Shot, Ghibli Style, Photo Effects, Change Angle, Character & Reference.
- Each tool has a one-line how-to under its title and its own thumbnail.
- 'Switch tool' dropdown to jump between tools without going back, and '← All tools' to return to the grid.
- Deep links: opening /?tool=<slug>#/edit (for example tool=remove-object) opens that tool straight away.
- Model dropdown on five tools, grouped by maker, with a short note about the selected model.
- Built-in mask painter for Remove Object (Brush, Erase, Clear, Brush size).
- Before / After preview with Compare slider, Before and After buttons.
- Result actions: Download, Generate Again, 'Use result as new source' (chain edits).
- 'This session' strip of earlier results (appears once you have 2 or more results).
- Pexels stock photo browser as a source (button titled 'Browse stock photos from Pexels'). The stock browser also has Openverse and Wikimedia Commons tabs for photos: type a search word, each result shows its licence and 'credit needed' where the licence requires it, and only files that allow commercial use and changes are listed.
- Cancel button while an edit is running.
- 72 apps in 7 categories, each with its own presets, sliders and price on the Generate button; 27 make images and 45 make short videos.
- Source image panel: upload, Pexels stock photos, 'Remove' to clear it, and 'More reference images' for models that take several.
- 'Apply Edit' button with a progress bar and a Cancel button while an edit runs.
- Preview panel with Compare, Before and After buttons, a BEFORE/AFTER slider and a 'Result' title.
- Result buttons Download, Generate Again and 'Use result as new source', plus a 'This session' strip of earlier results.
- Studio header with '← All tools', a 'Switch tool' dropdown and tool links that stay in the address bar.
- 'Apps' section under the tools with a 'Search apps…' box, category chips and VIDEO / IMAGE badges.
- Apps have a Style/Preset picker, adjustment sliders, a 3D camera (Angles, Zooms), optional extra inputs and a price on the Generate button.
- 'Video Pages' button in the preview header that puts the latest result on a landing page.
- Open PSD, TIFF and (in browsers that can) HEIC files on your own device, using the 'Use a file from this device (not uploaded; also PSD, TIFF, HEIC)…' link under the source.

## Modes

- **Gallery view**: The grid of 16 tool cards (each shows 'Open studio ->' on hover). Use it for: Browse and choose a tool.
- **Apps section**: Below the 16 tool cards: 72 apps with a search box and category filters. Each card shows an Image or Video badge and opens that app's studio. Use it for: Get a finished look, ad shot or video effect from one photo with a preset style.
- **Tool studio view**: Inputs on the left, Preview on the right. Use it for: Do the edit.
- **Compare / Before / After**: Toggle buttons above the preview. Compare shows a draggable divider labeled BEFORE and AFTER. Use it for: Judge exactly what changed.

## Every feature, one by one

### Remove Object

Upload a photo, then paint over what you want gone using the mask painter (hint: 'Paint over everything you want removed.'). Tools: Brush, Erase, Clear and a Brush size slider (default 48). You can instead upload a ready-made mask under 'Mask image (optional)': white means remove, black means keep. Free: an on-device AI model fills the gap (first use downloads about 200 MB); no credits.

**Why use it:** Clean up photobombers, wires, text or clutter.

**You need:** Source image plus either a painted mask or an uploaded mask.

**Watch out:** Without a mask you see 'Paint over the object you want removed (or upload a mask).' Paint a bit beyond the object so the AI has context.

### Remove Background

Upload a photo and get a clean cut-out with a transparent background. Free: it runs on your own device with an on-device AI model, so it needs no credits and no API key.

**Why use it:** Product shots, profile pictures, stickers.

**You need:** Source image only.

**Watch out:** No settings. The first use downloads the model (about 190 MB) and is slower; after that it takes a few seconds. Works best when the subject is clearly separated from the background.

### Extend Image

AI paints in more scene around the edges of your photo (outpainting).

**Why use it:** Widen a crop or add space around a subject.

**You need:** Source image only.

**Watch out:** No prompt or settings are shown for this tool.

### AI Edit

Instruction-based editing: upload a photo and describe the change, for example 'make it night time'. Prompt placeholder: 'Describe the edit...'. Has Aspect Ratio (1:1, 16:9, 9:16, 4:3, 3:4, 2:3, 3:2, 21:9; default 1:1) and Quality (basic or high; default basic) for the default model, and a Model dropdown with 30 editors.

**Why use it:** The most flexible tool: change colors, add or remove things, change the time of day or style.

**You need:** Source image and a prompt.

**Watch out:** Prompt is required: 'Describe the edit you want.' Some models accept extra reference images (up to 14 for Nano Banana 2 Edit).

### Reframe

Pick a new aspect ratio and the photo is reframed. Free: it runs on your own device and uses no credits. Settings: Aspect Ratio (16:9, 9:16, 1:1, 4:3, 3:4, 21:9; default 1:1) and New space (Blurred background, Black bars, or Crop to fit; default Blurred background).

**Why use it:** Turn a landscape photo into a vertical one or the reverse.

**You need:** Source image.

**Watch out:** It does not invent new picture content: the new space is a blurred copy of the photo, black bars, or the photo is cropped. It does not make several variations.

### Change Dress

Upload a photo of a person and a photo of the outfit to put on them.

**Why use it:** Virtual try-on.

**You need:** Source image and 'Outfit image' (a clear photo of the clothing item).

**Watch out:** If the outfit is missing: 'Upload the outfit image.'

### Enhance Skin

Natural, professional skin retouching for a portrait.

**Why use it:** Portrait cleanup.

**You need:** Source image of a portrait.

**Watch out:** No settings.

### Colorize

Adds color to a black-and-white photo.

**Why use it:** Bring old photos to life.

**You need:** Source image.

**Watch out:** No settings.

### Add Watermark

Overlay your logo on a photo. Free: it runs on your own device and uses no credits. Settings: Position (top-left, top-right, bottom-left, bottom-right, center; default bottom-right), Opacity (0-100%, default 70%), Size (5-100%, default 20%).

**Why use it:** Brand or protect photos.

**You need:** Source image and 'Watermark / logo image' (a PNG with a transparent background works best).

**Watch out:** If the logo is missing: 'Upload the watermark / logo image.'

### Upscale (inside Edit Studio)

Increases resolution, free and on your own device (no credits, no API key). The settings are Scale (2x or 4x) and Method. Fast (sharp resize, instant) works on photos of any normal size. AI detail (slower, small photos) runs an on-device AI model that restores extra detail. It downloads a small model the first time. It is limited to small photos, about 0.5 megapixels at 2x and about 0.12 megapixels at 4x.

**Why use it:** Quick resolution boost without leaving Edit Studio.

**You need:** Source image.

**Watch out:** The paid upscalers (AI Image Upscaler, Topaz, SeedVR2) are not in this tool. For those use the Upscale Suite (#/upscale), which is still the dedicated studio for paid upscaling.

### Face Swap

Upload the photo to change, then a clear photo of the new face. Setting: Target Face Index (0 to 10, default 0) chooses which face in a group photo is replaced.

**Why use it:** Replace one person's face with another.

**You need:** Source image and 'New face photo' (front-facing, well-lit works best).

**Watch out:** If missing: 'Upload the new face photo.' Use only photos you have the right to use.

### Product Shot

Upload a product photo and describe the scene to place it in (field label 'Scene description', placeholder 'Describe the product scene...'). Models: AI Product Shot (places your product in a scene you describe) and AI Product Photography (turns a product photo into a polished studio or lifestyle shot).

**Why use it:** E-commerce and ad visuals.

**You need:** Source image and a scene description.

**Watch out:** If empty: 'Describe the product scene.'

### Ghibli Style

Redraws any photo in a hand-painted anime style.

**Why use it:** Fun stylization.

**You need:** Source image.

**Watch out:** No settings.

### Photo Effects

One-click looks chosen from a grid of presets. There are three models.

Image Effects has 18 looks, with Angel Figurine as the default. It includes Acrylic Ornaments, American Comic Style, Cyberpunk, Felt 3D Polaroid, Glass Ball, Plastic Bubble Figure and more.

Nano Banana Effects has 17 looks, with 3D Figurine as the default. It includes 16bit Game Character, decade looks from the 1920s to the 1980s, Action Figure, and landmark and famous-art looks. It also has an Aspect Ratio setting, which defaults to Auto.

Flux Kontext Effects has 13 edits, with Age Progression as the default. It includes Background Change, Cartoonify, Hair Change, Expression Change, Time of Day and Weather Effect. It also has a prompt box.

**Why use it:** Quick creative looks without writing prompts.

**You need:** Source image and a preset (a default is preselected).

**Watch out:** The list of presets depends on the model.

### Change Angle

Re-shoot a photo from a new camera angle using the Qwen Camera Angle model. The controls are rotate left/right (-90 to 90), move forward (0 to 10) and vertical angle (-1 to 1). There is also a wide-angle lens switch. Output width and height range from 256 to 1536, with a default of 1024.

**Why use it:** See the subject from another side or closer.

**You need:** Source image (the model can take up to 3 images).

**Watch out:** Large rotations may look less natural.

### Character & Reference

Upload a person, product or style as the 'Reference image', then describe a new scene (placeholder: 'Describe the new scene, e.g. "standing on a beach at sunset"...'). Models: Ideogram Character, Minimax Image 01 Subject Reference, Midjourney v7 Omni Reference (weight sets strength), Midjourney v7 Style Reference, Vidu Q2 Reference To Image (combines up to 7 reference images).

**Why use it:** Keep the same person, product or style in new scenes.

**You need:** Reference image and a scene prompt.

**Watch out:** If empty: 'Describe the scene you want the reference placed in.'

### Source image, Pexels and Remove

The 'Source image' panel (called 'Reference image' in Character & Reference) has the upload picker button, the Pexels button (tooltip 'Browse stock photos from Pexels') and a status line. The status line reads 'Upload the image to edit', then 'Uploading <file name>…', then 'Image ready'. A red 'Remove' link clears the image.

Some models take more than one image, for example Nano Banana 2 Edit. For these, an extra 'More reference images (up to N)' panel appears. It has its own upload button, an 'Optional' / 'N added' note and a small remove button on each thumbnail.

**Why use it:** Get the photo you want to change into the tool, and add extra references when the model supports them.

**You need:** One image (extra reference images are optional).

**Watch out:** Only images are accepted in the built-in tools (no video or documents), up to 10MB each. If you click Apply Edit with no image, you get 'Upload a source image first.' Extra reference images are cleared whenever you open another tool. The list is cut down if you switch to a model that takes fewer.

### Apply Edit, progress and Cancel

'Apply Edit' starts the edit. The button shows 'Processing...', a spinner covers the preview and a progress bar with 'Processing... N%' appears under it. A red 'Cancel' button appears under the bar. Missing inputs show a red message above the button instead of starting.

**Why use it:** Run the tool, and stop waiting if you picked the wrong settings.

**You need:** The inputs the open tool asks for.

**Watch out:** The percentage is an estimate that stops at about 90% until the result arrives. Cancel stops waiting for the result and frees the button; it does not promise that the server job is stopped. If no account key is present the sign-in dialog opens. A failed edit shows the error text on the preview.

### Before / After preview

The Preview panel shows your photo as soon as it is uploaded. After an edit the title becomes 'Result' and three buttons appear: 'Compare' (drag across the picture, the line splits BEFORE from AFTER), 'Before' and 'After'. Video results show a video player tagged 'RESULT' instead (a video you upload shows 'SOURCE VIDEO').

**Why use it:** Check exactly what the edit changed.

**You need:** A finished edit.

**Watch out:** Compare, Before and After only exist for image results. Before the first image the panel says 'Upload an image to start. Your before/after preview appears here.'

### Result actions and This session

Under the preview there are three buttons. 'Download' opens the file so you can save it. 'Generate Again' runs the same tool again with your current settings. 'Use result as new source' makes the result the new source image, with the toast 'Result is now the source image', so you can chain another edit. From the second result on, a 'This session' strip of small thumbnails appears. Click one to show it again.

**Why use it:** Save, retry, chain edits, or go back to an earlier result.

**You need:** A finished edit.

**Watch out:** 'Use result as new source' is hidden for video results. The strip is only kept until you refresh the page; each result is also added to your generation history.

### Switch tool, All tools and deep links

Inside a tool, '← All tools' returns to the gallery. The 'Switch tool' dropdown lists the 16 tools and, in groups named 'Apps · <category>', every app. The tool you open is written to the address bar as ?tool=<name>, so the browser Back button returns to the gallery and a copied link opens the same tool.

**Why use it:** Move between tools quickly and share a link to one tool.

**You need:** None.

**Watch out:** Opening an app from a tool keeps your source image only if it is the right kind of file (image or video); otherwise it is cleared. Extra reference images and the second image are cleared on every switch.

### Apps gallery

Below the 16 tools the gallery has an 'Apps' section ('72 one-click effects and video apps, each with its own styles and advanced controls'). A 'Search apps…' box filters by name and description ('No apps match your search.' when nothing fits). Chips filter by category: All apps, Professional, Enhance & Style, Face & Identity, Video Editing, Ads & Products, Games & Characters and Trending. Each card carries a green IMAGE or blue VIDEO badge (27 apps make images, 45 make short videos).

**Why use it:** Find a ready-made look or ad/video template without writing a prompt.

**You need:** None to browse; click a card to open the app.

**Watch out:** Apps open in the same studio screen as the tools, so everything below about uploads, preview and results applies to them too.

### App studio: presets, sliders, 3D camera and price

An opened app shows its own upload slot ('Upload your photo' or 'Upload the video'). Sometimes it also has a second input marked '(optional)', such as a face, a last frame or a video. Below that is a settings panel. The panel is called 'Adjustments & controls' when the app has sliders, and otherwise 'Settings'.

The panel can hold a 'Style' picker. When sliders exist, it is a 'Preset' picker with 'Custom' first. Choosing a preset moves the sliders, and moving a slider by hand switches back to 'Custom'. The panel can also hold sliders and drop-downs such as duration. For Angles and Zooms it holds a '3D camera' widget. You drag to rotate and tilt, scroll to zoom, use the arrow keys, or click 'Reset all'.

'Prompt refinement (optional)' lets you add your own words. The main button reads 'Generate ($x.xx)'. It first shows a default price (marked ≈) and is then updated for your settings.

**Why use it:** Steer an app without writing a full prompt and see what it costs before you click.

**You need:** The app's main photo or video (it says which); a second input only where it is not marked optional.

**Watch out:** Missing inputs show a red message in the form 'Upload <the app's input name> first.' The price shown is an estimate; if it cannot be looked up the default price stays. Video apps take longer and the bar moves more slowly. Results are added to your generation history as edit studio items.

### Video Pages

The 'Video Pages' button next to the Compare buttons (tooltip 'Put this video or picture on a landing page') opens the landing page picker and editor. It loads your current result; if there is none it uses the newest picture or video from this session, else your generation history.

**Why use it:** Turn an edited picture or app video into a shareable page.

**You need:** None (a result or earlier creation to load).

**Watch out:** Only finished results with a secure https link are carried over; your source photo is never sent as the output.

### Finished video viewer

An edited video result plays in the shared viewer with Improve Picture, captions, zoom, frame stepping, mini-player and frame capture.

**Why use it:** To check an edited video closely before you download it.

**You need:** A finished video result.

**Watch out:** Viewing-only: the downloaded file is not changed. The source-video preview stays a plain player.

## How to use it

1. Choose a tool card or an app card (or use 'Switch tool' later).
2. Upload the Source image.
3. Add any extra image or mask the tool needs.
4. Choose a Model if the dropdown is shown.
5. Fill the Prompt or Settings if shown.
6. Click Apply Edit and wait for the preview.
7. Compare Before and After, then Download.

## Inputs

- **Source image**: The photo to edit. Labeled 'Reference image' in Character & Reference. Hint: 'Upload the image to edit'.
- **Mask**: Remove Object only. Paint with Brush; use Erase to undo parts, Clear to reset, Brush size to change the stroke width.
- **Second image**: Outfit image (Change Dress), New face photo (Face Swap) or Watermark / logo image (Add Watermark).
- **More reference images** (optional): Appears as 'More reference images (up to N)' for models that accept several images.
- **Model** (optional): Dropdown grouped by maker, with a one-line note.
- **Prompt** (optional): Text instruction. Shown only when the chosen model takes one.
- **Settings** (optional): Controls built from the tool and model (selects, sliders, numbers, switches, preset grids).

## What you get

- An edited image shown in the Preview with a before/after comparison.
- A Download link for the result.
- A 'This session' thumbnail strip of your results (after the second result)
- The result is also registered in your generation history (Library)

## Example workflows

### Clean product cut-out then place it in a scene

1. Open Remove Background and upload the product photo; click Apply Edit.
2. Click 'Use result as new source'.
3. Use 'Switch tool' to open Product Shot.
4. Type a scene such as 'on a marble counter with soft morning light' and click Apply Edit.
5. Click Download.

### Remove a person from a travel photo

1. Open Remove Object and upload the photo.
2. Paint over the person with Brush (use a larger Brush size).
3. Click Apply Edit and use Compare to check the result.
4. Click Download.

### Turn a landscape photo into a vertical story

1. Open Reframe and upload the photo.
2. Set Aspect Ratio to 9:16 and New space to Blurred background.
3. Click Apply Edit, then Download.

### Add your logo to photos

1. Open Add Watermark and upload the photo.
2. Upload a transparent PNG as the 'Watermark / logo image'.
3. Set Position, Opacity and Size, then click Apply Edit.

## Use cases

### E-commerce product images

Remove backgrounds and place products in lifestyle scenes.

1. Remove Background
2. Product Shot with a scene description.
3. Download

**Result:** A polished product image.

### Photo restoration and fun

Colorize old photos, retouch skin or apply a Ghibli or figurine look.

1. Open Colorize, Enhance Skin, Ghibli Style or Photo Effects.
2. Upload the photo
3. Apply Edit

**Result:** A transformed copy of your photo.

### Virtual try-on

Show a person in a different outfit.

1. Open Change Dress
2. Upload the person and the outfit image.
3. Apply Edit

**Result:** The person wearing the new outfit.

## Limits to know about

- **No video editing**: Uploading an MP4 is not possible in this studio. Workaround: Use Video Tools (#/videotools), Video Studio (#/video) or the Timeline editor for video.
- **Remove Object needs a mask.**: Clicking Apply Edit without painting or uploading a mask shows an error. Workaround: Paint over the object with the Brush, or upload a white-on-black mask.
- **Result quality depends on the model.**: Different models change different amounts of the photo. Workaround: Try another model in the Model dropdown or use Generate Again.

## Troubleshooting

- **Apply Edit shows a validation message in red.** Why: A required input is missing. Fix: Read the message: it names the missing item (source image, mask, outfit, face, logo or prompt).
- **Face Swap changes the wrong face.** Why: The photo has several faces. Fix: Change Target Face Index (0 to 10) in Settings and try again.
- **Watermark is too strong or too big.** Why: Defaults are Opacity 70% and Size 20%. Fix: Lower Opacity or Size and apply again.
- **Background removal edges look rough.** Why: Subject and background are too similar. Fix: Use a photo with clearer separation or clean up with Remove Object.

## FAQ

**Can Edit Studio edit videos?**

The 16 tools take images only. The Apps section has two video-editing apps that take a video, Video Face Swap and Video Background Remover. 45 of the 72 apps make a short video, usually from one photo. For general video editing use Video Tools or Video Studio.

**How many tools are there?**

16: Remove Object, Remove Background, Extend Image, AI Edit, Reframe, Change Dress, Enhance Skin, Colorize, Add Watermark, Upscale, Face Swap, Product Shot, Ghibli Style, Photo Effects, Change Angle and Character & Reference. There are also 72 apps in the Apps section below the tool cards.

**How do I switch tools without losing my photo?**

Use the 'Switch tool' dropdown at the top of the tool screen; your uploaded source image stays loaded.

**How do I apply a second edit to the result?**

Click 'Use result as new source', then open another tool.

**What is the difference between Upscale here and Upscale Suite?**

Upscale here is free and runs on your own device (Scale 2x or 4x, Method Fast or AI detail), with no credits or API key. Upscale Suite is the dedicated page with the paid upscalers (AI Image Upscaler, Topaz, SeedVR2) and its own method picker.

**Which model should I use for AI Edit?**

The default Seedream 5.0 Edit is described as a good default. Nano Banana Edit is a fast everyday editor, GPT Image 1.5 Edit is best at text and logos, and Flux Kontext Dev is good at leaving the rest of the photo untouched.

**How do I link directly to one tool?**

Open the studio with ?tool=<slug> before the #/edit part, for example tool=remove-background, remove-object, extend-image, ai-edit, reframe, change-dress, enhance-skin, colorize, add-watermark, upscale, face-swap, product-shot, ghibli-style, photo-effects, change-angle or character-reference.

**Why is there a Cancel button?**

It appears while an edit runs so you can stop waiting and start again.

**What are the apps in Edit Studio?**

One-click looks, ad shots and effects built on a preset style. Open the Apps section below the tool cards, search or filter by category, and click an app to open its studio. Each app shows its price on the Generate button. 27 apps make an image and 45 make a short video.

**Which Edit Studio tools are free?**

Remove Background, Upscale, Reframe and Add Watermark run on your own device, so they cost no credits and need no API key (a badge says 'Free · runs on your device'). The other tools (for example AI Edit, Colorize, Face Swap) use AI models in the cloud and spend credits.

**How does the free Remove Object work?**

Paint over what you want gone, then Apply Edit. An on-device AI model fills the gap. The first use downloads a model of about 200 MB (kept for later), and one pass takes roughly 25 to 40 seconds. Paint slightly beyond the object's edge for the best result; quality varies with the scene.

**What does Apply LUT / Look do?**

It gives a photo a color look. Pick one of 8 built-in looks: Teal & orange, Bleach bypass, Warm film, Cool matte, Faded black, High-contrast B&W, Cross-process or Sepia. Or choose 'My own LUT (.cube file)' and pick a .cube file from your computer. Then set Strength (0-100%) to mix the look with the original.

1D and 3D .cube LUTs work, including DOMAIN_MIN/DOMAIN_MAX. Other kinds of LUT are refused with a message saying what is not supported. It runs on your device.

**Which LUT files can I load?**

Text .cube files with a LUT_1D_SIZE or a LUT_3D_SIZE line work, with up to 129 points per side for 3D. Some files show an error that says what is wrong. These are a file with both a 1D and a 3D table, a LUT_2D_SIZE file, a file whose number of entries does not match its size, and a non-.cube file.

## Tips

- Use a larger brush for Remove Object so the AI sees surrounding context.
- Remove Background works best when the subject clearly stands out from the background.
- Use a clear, front-facing, well-lit face for Face Swap.
- Use a transparent PNG for the watermark.
- Write short, specific instructions in AI Edit, one change at a time.
- Use the Compare slider before you download.
- Start from the highest-quality source image you have.
- Chain small edits with 'Use result as new source' rather than one huge instruction.
- Keep each upload under 10MB.
- Download results you want to keep.

## Related studios

- **Image Studio**: Create or transform images with a prompt. Move there when: When you want a brand-new image or free-form image-to-image with many models.
- **Upscale Suite**: Dedicated upscaling Move there when: When the only goal is more resolution.
- **Character Studio**: Consistent characters Move there when: When the same person must appear across many images.
- **Product Shot Studio**: Studio-quality product photos from a single image
- **Brand Studio**: Paste any website URL - get your Brand DNA, on-brand campaigns, product photos and videos.
- **Video Tools**: Video editing tools Move there when: When your media is a video.
- **Library**: Everything you generated and uploaded, in one place.
