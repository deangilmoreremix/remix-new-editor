# Shoot Catalog Photos and Short Ads from One Product Image

> Place a plain product photo into nine ready scenes and four formats, or turn it into a short UGC-style ad video with a script.

**Track:** Image Studios  
**Time:** ~30 minutes  
**Prerequisites:** None

## The Problem

You sell skincare online. Your phone photos are flat, marketplaces want white backgrounds, ads want vertical lifestyle scenes, and a studio shoot plus presenter is out of budget. You have one photo to work from.

## The Concept

- A toggle switches between Product shot for stills and Ad video for short promo clips.
- Pick Product Shot for quick catalog images or Product Photography for professional lighting, plus one of nine Scene Presets.
- The aspect ratio is sent only with Product Photography, so switch to it if your 9:16 or 16:9 is ignored.
- There is no free-text scene box, so choose the nearest preset or use Image Studio for custom backdrops.
- Ad video works from a script: @image1 is the product and @image2 an optional avatar, and the product must be an image.

## Do It

### Step 1: Upload a clean product photo

Open #/commercial in Product shot mode and upload a well-lit product image under 10MB. Check the label is readable, because the product is the star of every result.

* *You should see:* Your product image loads in the upload box and its label is easy to read.

### Step 2: Choose a scene preset

Keep the default Product Shot model, pick a Scene Preset and click Generate Product Shot. This model sends only the scene text, so the shape may not match your Output Format. Check the product is unaltered.

* *Example:* Luxury marble surface
* *You should see:* A marble scene with your product in it and its label still intact.

### Step 3: Switch to Product Photography for exact shape

Open the Model dropdown and choose Product Photography, the only model that receives your Output Format. Pick a scene and a format, generate, and compare the shape with step 2.

* *Example:* Neon tech showroom and Story (9:16)
* *You should see:* A 9:16 image that follows your chosen format.

### Step 4: Save marketplace and social versions

With Product Photography on, run Studio white background in Social Post (1:1) for a marketplace image and a lifestyle preset in Story (9:16) for social. Download both and name them by product and scene.

* *You should see:* Two downloaded files, one clean white square and one lifestyle story image.

### Step 5: Switch to Ad video and write a script

Flip the toggle to Ad video, upload the product image and write a short script using @image1 for the product. Choose a Video Format Preset and ratio, and test at 720p and 5s, since the default is 1080p.

* *Example:* @image1 shown in a hand, simple morning routine; Unboxing, 9:16, 720p, 5s
* *You should see:* A short clip that follows your script and shows the product.

### Step 6: Re-run the winning ad at full quality

Once the test follows your script, raise Resolution to 1080p and set the final duration anywhere from 4 to 15 seconds. Click Generate Ad Video again and download it.

* *Example:* 1080p, 15s
* *You should see:* A final video file at your chosen length and size.

## Launch It

- Sell listing packs: a white-background image plus two lifestyle scenes per product, with files named by SKU.
- Offer seasonal social posts using scenes like Beach sand and waves, with Product Photography for Social Post or Story shapes.
- Provide UGC-style ad tests in different Video Format Presets, and check labels in every result before delivering.

## Exercises

- Easy: Make one white-background product image from your photo. Success: the product is intact and the label readable.
- Medium: Make three scenes in two formats using both models. Success: six images and a note on which model respected the format.
- Hard: Make a 5 to 15 second 9:16 ad with an @image1 script, then a second with another format preset. Success: both follow the script.

---

## Reference

## What it is

Product Shot Studio (route #/commercial, Image group of the side menu) has two modes switched by a toggle at the top of the form. The internal studio id is 'commercial'. The modes are 'Product shot' and 'Ad video'.

In Product shot mode, you upload a product image or video and pick a Model (Product Shot or Product Photography). You then choose one of nine Scene Presets and one of four Output Formats, and click Generate Product Shot.

In Ad video mode, you upload a product image and write an ad script. You can optionally add an avatar and reference images. Then pick a video format preset, aspect ratio, resolution and duration, and click Generate Ad Video.

Results show Download, Generate Again and Publish to Social. The studio is deliberately focused. It has no template rails or example galleries.

**Best for:** Online sellers, small brands, agencies and marketers who have a plain product photo and want catalog, social or ad-ready imagery or a short UGC-style ad video without a photo shoot.

## When to use it

- You have a clean photo of a product and want it placed in a studio, marble, outdoor, kitchen, neon, wooden, gradient, beach or office scene.
- You need the same product in different output shapes (banner 16:9, square 1:1, story 9:16, billboard 21:9).
- You want a short UGC, tutorial, unboxing, product review or TV-spot style ad video from a product image and a script.
- You want quick variations for A/B testing.

## Key features

- Two modes: 'Product shot' and 'Ad video'.
- Two product models: Product Shot (default) and Product Photography, both from MuAPI.
- Nine Scene Presets and four Output Formats with aspect ratios.
- Upload an image or video, or browse Pexels stock photos for a test image.
- Ad video: script with @image1 / @image2 references, avatar presets, extra reference images, six video format presets, five aspect ratios, 720p/1080p, durations 4-15 seconds.
- Result card with Download, Generate Again and Publish to Social.
- Saved to generation history under the commercial studio.
- Three-dot tools menu with Recipes and Prompts.
- Result card actions: Download, Generate Again, Publish to Social, and (ad videos) 💬 Free Captions.
- Ad video checks: script and product image are required, and the product must be an image.
- 'Video Pages' button that puts the latest result on a landing page.
- Step cards and a collapsible 'Quick Tips' list under the form.

## Modes

- **Product shot**: Image-to-image generation of your product in a preset scene using Product Shot or Product Photography. Use it for: Catalog, listing and social images.
- **Ad video**: Sends the product image, optional avatar and references, a format preset and your script to a Seedance 2 omni-reference video route. Use it for: UGC-style, tutorial, unboxing, review or TV-spot ads (4-15 seconds).

## Every feature, one by one

### Mode toggle: Product shot / Ad video

A two-button toggle at the top of the form. Product shot hides the ad controls; Ad video hides Model, Scene Preset and Output Format and shows the script box and ad controls. The main button changes between 'Generate Product Shot' and 'Generate Ad Video'.

**Why use it:** Pick Product shot for still images and Ad video for a short promo clip.

**You need:** None.

**Watch out:** Ad video needs an image, not a video, as the product.

### Model (Product Shot / Product Photography)

A dropdown labeled Model with two MuAPI models. 'Product Shot' (id ai-product-shot) is described as 'Quick AI product shot generation for e-commerce catalogs.' 'Product Photography' (id ai-product-photography) is described as 'AI product photography generation with professional lighting.'

**Why use it:** Product Shot for fast catalog images; Product Photography when you want the format/aspect ratio applied and a lighting-focused result.

**You need:** Defaults to Product Shot.

**Watch out:** Only these two models.

### Product Media upload

Upload button plus hint 'Upload product image or video' (changes to 'Upload a product image' in Ad video mode). A Pexels button (tooltip 'Browse stock photos from Pexels') lets you pick a stock photo.

**Why use it:** The product is the star of every result.

**You need:** Required. Toast 'Upload a product image or video first' in Product shot mode.

**Watch out:** Shared upload limits: images 10MB, videos 50MB.

### Scene Preset

Nine chips: Studio white background, Luxury marble surface, Outdoor natural light, Lifestyle kitchen counter, Neon tech showroom, Wooden table cozy, Minimalist gradient, Beach sand and waves, Office desk setup. The chosen text becomes: '<scene>, professional product photography, commercial quality'.

**Why use it:** One click to set the backdrop and mood.

**You need:** Defaults to 'Studio white background'.

**Watch out:** Preset-only: there is no free-text scene box in this studio (a prompt chosen from the Prompts gallery is appended as extra text).

### Output Format

Four buttons: Ad Banner (16:9), Social Post (1:1), Story (9:16), Billboard (21:9).

**Why use it:** Match the shape to where the image will be used.

**You need:** Defaults to Ad Banner (16:9).

**Watch out:** In the code the aspect ratio is only sent when the Product Photography model is selected; with Product Shot only the scene text is sent.

### Advanced panel

Reveals any extra model options (image, prompt and aspect ratio fields are hidden).

**Why use it:** Fine-tuning when the model exposes extras.

**You need:** Optional.

**Watch out:** May be empty for these models.

### Ad video: script and @image references

A text box with placeholder 'Describe your ad script... Use @image1 for product, @image2 for avatar.' The product image is @image1; an optional avatar is @image2.

**Why use it:** Tells the video model what to say and show.

**You need:** Script required.

**Watch out:** Validation: 'Please enter an ad script.'

### Ad video: avatar and references

Two small upload slots: 'Avatar (optional) - shows up as @image2' and 'References (optional)' (multiple images). A 'Select Avatar' button opens Avatar Presets (Priya, Elena, Kai, Sora, Minji, Margot, Niko, Jin) with a preview carousel and a 'Select Avatar' confirm button.

**Why use it:** Add a presenter or style references to the ad.

**You need:** Optional.

**Watch out:** Upload failures show 'Upload failed: <reason>'.

### Ad video: format, ratio, resolution, duration

Pills cover four settings. Video Format Presets are UGC (default), Tutorial, Unboxing, Hyper Motion, Product Review and TV Spot. Aspect Ratio offers 9:16 (default), 3:4, 4:3, 16:9 and 1:1. Resolution offers 720p and 1080p, with a default of 1080p. Duration runs from 4s to 15s in 1-second steps, with a default of 5s.

**Why use it:** Choose the ad style and delivery size.

**You need:** All have defaults.

**Watch out:** Requests go to a Seedance 2 omni-reference route (a 1080p variant when 1080p is chosen).

### Three-dot tools menu

Recipes and Prompts. Choosing a prompt from the gallery silently stores it and adds it to the end of your scene text on the next product shot.

**Why use it:** Extra prompt ideas and business ideas.

**You need:** None.

**Watch out:** The chosen prompt is not shown anywhere on screen after you pick it.

### Result card actions

After a product shot, the result card shows the image with Download, Generate Again and Publish to Social. After an ad video it shows a video player with Download, Generate Again, '💬 Free Captions' and Publish to Social. Generate Again runs the same request again with your current settings. Free Captions opens a caption window; when it finishes, the preview and the Download link switch to the captioned video.

**Why use it:** Save, redo, caption or share the result straight from the page.

**You need:** A finished result.

**Watch out:** Free Captions is only on ad videos. The captioned video exists only on your device until you publish it: Publish to Social then uploads it first, and if that upload fails you get 'Couldn't upload the captioned video (...). Download it instead.' (the uncaptioned ad is never published instead). Only the latest result is shown.

### Ad video checks and messages

Before an ad video is made, the studio checks the form and shows a red toast if something is missing. The toasts are 'Please enter an ad script.' (empty script) and 'Please upload a product image.' (no product). A third toast says 'Ad video needs a product image, not a video.'

While it works, the button reads 'Making your ad...'. On success, a toast says 'Ad video generated successfully!'. Product shots show 'Generating...' and 'Product shot generated successfully!'.

**Why use it:** Know why a click did nothing and what to fix.

**You need:** None.

**Watch out:** Checks run before sign-in and plan checks. If you are not signed in or have no API key, the sign-in window opens instead.

### Video Pages

The 'Video Pages' button in the action row (tooltip 'Put this video or picture on a landing page') opens the landing page picker and editor. It loads the product shot or ad video you just made; if there is none it uses the newest picture or video from this session, else from your generation history.

**Why use it:** Turn a finished product shot or ad into a shareable page.

**You need:** None (a finished result or earlier creation to load).

**Watch out:** Only finished results with a secure https link are carried over; your uploaded product photo is never sent as the output.

### Step guide and Quick Tips

Below the form the studio shows four numbered step cards and a 'Quick Tips' toggle that expands or collapses a short list of tips (for example clean cutouts on white backgrounds work best).

**Why use it:** A reminder of the workflow without leaving the page.

**You need:** None.

**Watch out:** Information only. The cards mention describing a custom scene, lighting and several variations, but this studio has no free-text scene or lighting box; use the Scene Preset chips and the Prompts gallery instead.

## How to use it

1. Open #/commercial.
2. Choose Product shot or Ad video with the toggle.
3. Upload the product image (or video in Product shot mode).
4. Pick Model, Scene Preset and Output Format (Product shot mode) or write a script and pick ad settings (Ad video mode).
5. Click Generate Product Shot or Generate Ad Video.
6. Download, regenerate or publish the result.

## Inputs

- **Product Media**: Photo (or video in Product shot mode) of the product.
- **Scene Preset** (optional): One of nine backdrop chips.
- **Output Format** (optional): Four shapes with aspect ratios.
- **Ad script**: What the ad should say/show.
- **Avatar** (optional): Optional presenter image (custom upload or one of eight presets).
- **References** (optional): Optional extra images for style or context.

## What you get

- One product image per click (Product shot)
- One short video (Ad video)
- Download link
- Generation history entry (studio: commercial)
- Optional social publish

## Example workflows

### Marble catalog shot

1. Upload a clean product photo.
2. Keep Product Shot.
3. Click Luxury marble surface and Social Post (1:1).
4. Click Generate Product Shot and Download.

### Vertical banner with Product Photography

1. Choose Product Photography under Model.
2. Upload the photo.
3. Pick Neon tech showroom and Story (9:16).
4. Generate and compare with a Studio white version.

### 15-second unboxing ad

1. Switch the toggle to Ad video.
2. Upload the product image.
3. Write a script using @image1.
4. Choose Unboxing, 9:16, 1080p and 15s.
5. Click Generate Ad Video, then Download.

## Use cases

### E-commerce listing images

Create clean, consistent listing photos.

1. Upload each product.
2. Use Studio white background.
3. Download.

**Result:** White-background product images.

### Seasonal social posts

Place products in lifestyle scenes.

1. Choose Lifestyle kitchen counter or Beach sand and waves.
2. Pick Social Post or Story.
3. Publish to Social.

**Result:** Lifestyle product posts.

### Quick UGC-style ad

Make a presenter-led promo.

1. Ad video mode.
2. Add avatar and script.
3. Generate.

**Result:** A 4-15 second ad video.

## Limits to know about

- **Output Format may not change a Product Shot result**: Your chosen 16:9 or 9:16 may be ignored with the Product Shot model. Workaround: Switch the Model to Product Photography when you need a specific aspect ratio, or crop afterwards.
- **Preset scenes only**: Cannot describe a custom backdrop directly. Workaround: Pick the nearest preset, or use Prompts in the three-dot menu to add extra wording, or use Image Studio/Edit Studio for custom scenes.
- **Ad video cannot use a video as the product**: Error 'Ad video needs a product image, not a video.' Workaround: Upload a still image of the product.

## Troubleshooting

- **Scene looks generic** Why: Only preset wording is sent. Fix: Use a more specific preset or add a prompt from the Prompts gallery.
- **Wrong image shape** Why: Aspect ratio is sent only for Product Photography. Fix: Select Product Photography.
- **Ad does not follow the script** Why: Script is vague or does not use @image1/@image2. Fix: Write short, concrete sentences and reference @image1 for the product.

## FAQ

**What is the difference between Product Shot and Product Photography?**

Both are MuAPI models. Product Shot is described as quick e-commerce shot generation; Product Photography as product photography with professional lighting. In the code only Product Photography receives your Output Format aspect ratio.

**Can I upload a video?**

In Product shot mode the upload accepts image or video (hint text says so). In Ad video mode only an image works.

**How long can the ad be?**

Between 4 and 15 seconds; default 5s.

**What resolutions are available for ads?**

720p and 1080p, default 1080p.

**Can I type my own scene?**

Not directly. Scenes are nine presets; the Prompts gallery can append extra wording.

**Where do my results go?**

They appear under the form and are saved to your generation history.

**Is there a Product Shot Studio vs Commercial Studio difference?**

No. The side menu calls it Product Shot Studio; the route and internal id are 'commercial'.

## Tips

- Use a plain, well-lit product photo.
- Try several scenes and compare.
- For ads, keep the script short and name @image1.
- Use 720p while testing, 1080p for the final.
- Keep product photos consistent in angle and lighting.
- Check the product's label and logo in every result before publishing.
- Upscale finals in Upscale Suite if needed.

## Related studios

- **Brand Studio**: Bigger branded workflow Move there when: You want many category-and-style product photos or campaign creatives with copy.
- **Image Studio**: Generate images from text or reference photos with 80+ AI models.
- **Edit Studio**: Touch-up Move there when: You need to remove or change parts of an image.
- **Upscale Suite**: Enlarge and sharpen images with AI (AI Upscaler, Topaz, Seed Upscale).
- **Video Studio**: Create AI videos from text, images or existing videos with a large catalog of models.
- **Animate Studio**: Motion Move there when: You want to animate a finished shot.
- **Avatar Studio**: Create talking avatars and lip sync videos.
