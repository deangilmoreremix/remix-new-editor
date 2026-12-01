# Photo Studio

> Turn one product photo into styled shots with 30 brand-aware presets.

## What it is

Photo Studio (#/photo-studio, also #/brand-photo-studio, under Brand in the app menu; Brand DNA's 'Photo Studio' button opens it for that brand) is 'AI product photography with brand-aware styling.' You add a product image with the reference button, optionally pick a brand (its logo and colours are used), write an optional Direction, choose a Resolution (1k, 2k default, or 4k) and select one or more of 30 presets in six categories: General (Studio white, Lifestyle natural, Dark dramatic, Gradient modern, Paper set); Beauty (Marble clean, Water splash, Ingredient flat lay, Soft pastel, Magazine editorial); Fashion (Editorial studio, Urban street, Minimalist void, Golden hour, Monochrome); Food & Beverage (Top-down marble, Rustic wood, Ingredient scatter, Restaurant plated, Bright studio); Home & Living (Scandi living, Warm kitchen, Plant-filled, Gallery white, Cozy evening); Tech & Hardware (White studio iso, Dark techy, In-use lifestyle, Minimalist desk, Blueprint). Each preset shows its aspect ratio (1:1, 4:5 or 16:9) and its style description on hover; 'Select all' selects a whole category ('Clear' undoes it). 'Generate Product Photos' makes one photo per selected preset, two at a time, with Nano Banana 2 Edit using your product (and brand logo) as references, and a prompt that keeps the product's shape, colour and materials and adds the brand palette and imagery style. A Generation Mode toggle switches from 'Brand API' to 'Direct MuAPI', where you choose a 'MuAPI Model (I2I)' and can fill Negative Prompt, Seed, Steps, Guidance Scale, Denoise Strength, CFG Scale, Style, Strength and Prompt Extend. Each result card shows the photo, the style, category, aspect and resolution, with Download, Personalize and 'Animate →' (opens Animate Studio with the photo). Results are saved to your generation history and, when a brand is selected, to that brand's photoshoots.

**Best for:** Shop owners, marketers and agencies who need many on-brand product photos (white background, lifestyle, editorial and more) from a single product shot.

## When to use it

- You have one product photo and want it staged in many settings.
- You want photos that follow a brand's colours and logo.
- You want product photos you can then animate into a video.

## Key features

- Product image from upload, URL or Library
- Brand selector (logo and colours) or 'No brand logo'
- Optional Direction text
- Resolution 1k, 2k or 4k
- 30 presets in 6 categories with aspect ratio, and 'Select all' per category
- Generation Mode: Brand API or Direct MuAPI with a model picker and advanced settings
- One photo per preset, two at a time
- Results with Download, Personalize and Animate →

## Modes

- **Brand API**: Nano Banana 2 Edit with the product (and brand logo) as references and a prompt built from the preset, brand palette, imagery style and your Direction; output PNG at the preset's aspect. Use it for: Normal use: on-brand product photos.
- **Direct MuAPI**: The image editing model you pick, sent the product image, your Direction as the prompt and any advanced settings. Use it for: Trying a different model or fine-tuning settings.

## Every feature, one by one

### Product image

Click the reference button at the top to add the product photo: 'Upload new', 'From URL' or 'Library'.

**Why use it:** The product in this photo is what every preset stages.

**You need:** One image.

**Watch out:** Images only (no video). Uploads are limited to 10MB. Without one, Generate shows 'Please upload a product image first'.

### Brand selector

A dropdown next to the product button listing your brands, plus 'No brand logo'. It opens on the brand you came from (?brandId=) or the last brand you used.

**Why use it:** Adds the brand's logo as a second reference and its colours and imagery style to the prompt, and saves the results to that brand's photoshoots.

**You need:** At least one saved brand; the dropdown is hidden if you have none.

**Watch out:** An SVG, ICO, GIF, AVIF, BMP or TIFF logo is left out, since the edit model would reject it; use PNG, JPG or WebP.

### Direction

'Direction (optional)': describe the look, mood or details ('Describe the look, mood, or specific details...').

**Why use it:** Adds your own instructions on top of the preset.

**You need:** None.

**Watch out:** In Direct MuAPI mode the Direction is the whole prompt.

### Resolution

Choose 1k, 2k (default) or 4k.

**Why use it:** Higher for print or large banners, lower for quick drafts.

**You need:** None.

**Watch out:** Applies to every photo in the batch.

### Photo style presets

30 presets in 6 categories (General, Beauty, Fashion, Food & Beverage, Home & Living, Tech & Hardware). Each button shows the name and aspect ratio, e.g. 'Studio white · 1:1'; hover shows its style description. Click to select (it turns highlighted), click again to deselect.

**Why use it:** Each selected preset becomes one finished photo.

**You need:** At least one preset, otherwise 'Please select at least one photo style'.

**Watch out:** Aspect ratio is fixed by the preset (1:1, 4:5 or 16:9).

### Select all

Each category has 'Select all', which selects its 5 presets; it then reads 'Clear'.

**Why use it:** Shoot a whole category at once.

**You need:** None.

**Watch out:** More presets means more photos and more cost.

### Generation Mode

The 'Brand API' button switches to 'Direct MuAPI' and back. Direct MuAPI shows 'MuAPI Model (I2I)' with 'Select a model...' and the image editing models that take a prompt.

**Why use it:** Use a different editing model than the default Nano Banana 2 Edit.

**You need:** A model choice in Direct MuAPI mode.

**Watch out:** If you switch to Direct MuAPI but pick no model, the normal Brand API path is used. In Direct MuAPI the preset only labels the result; the brand logo and preset prompt are not sent.

### Advanced MuAPI settings

In Direct MuAPI mode a card shows Negative Prompt, Seed ('-1 for random'), Steps, Guidance Scale, Denoise Strength, CFG Scale, Style ('e.g. photorealistic'), Strength and a Prompt Extend checkbox.

**Why use it:** Fine control for advanced users.

**You need:** None; empty fields are not sent.

**Watch out:** Whether a model uses each setting depends on the model.

### Generate Product Photos

Makes one photo per selected preset, two at a time, under a 'Generating product photos...' overlay. The button reads 'Generating…' meanwhile.

**Why use it:** Creates the photoshoot.

**You need:** A product image and at least one preset, plus an API key.

**Watch out:** Ends with 'Generated N photos' and, if some failed, 'N photo(s) failed' with a red 'Error generating photo N' card each.

### Result cards and Download

Each result shows the photo, '<style> · <category>' and '<aspect> · <resolution>', with a Download link.

**Why use it:** Review and save each photo.

**You need:** A finished generation.

**Watch out:** Results on the page are cleared when you generate again or leave; they stay in your generation history (and the brand's photoshoots if a brand is selected).

### Personalize

On a result card, 'Personalize' opens the Personalize window for that photo (shown at 1:1).

**Why use it:** Make a personalized version of the photo.

**You need:** A result photo.

**Watch out:** See the Personalizer guide for what the window offers.

### Animate

On a result card, 'Animate →' opens Animate Studio with the photo loaded.

**Why use it:** Turn the product photo into a short video.

**You need:** A result photo.

**Watch out:** Leaves Photo Studio; the page's results are not kept on the page.

## How to use it

1. Open #/photo-studio.
2. Add the product image.
3. Choose the brand.
4. Select presets.
5. Click Generate Product Photos.
6. Download or animate the results.

## Inputs

- **Product image**: The photo of your product.
- **Brand** (optional): Which saved brand's logo and colours to use.
- **Direction** (optional): Extra instructions.
- **Presets**: The styles to shoot, each with a fixed aspect ratio.

## What you get

- One PNG photo per preset
- Entries in your generation history (Library)
- Photoshoots saved to the selected brand

## Example workflows

### E-commerce set

1. Add the product photo.
2. Select 'Studio white · 1:1', 'Lifestyle natural · 4:5' and 'Gradient modern · 1:1'.
3. Generate Product Photos.
4. Download each.

### Photo to video

1. Generate a 'Golden hour · 16:9' photo.
2. Click 'Animate →'.
3. Make the video in Animate Studio.

## Use cases

### Online store photos

Clean, consistent product shots.

1. Add product
2. Pick General presets
3. Generate

**Result:** Several styled PNG photos of the same product.

## Limits to know about

- **Page results are temporary**: Leaving the page clears the cards. Workaround: Download them, or find them in Library / the brand's photoshoots.
- **Fixed aspect per preset**: You cannot make 'Studio white' at 16:9. Workaround: Pick a preset with the ratio you need.

## Troubleshooting

- **The product looks changed** Why: AI editing can alter details. Fix: Use a sharper product photo, add Direction such as 'keep the label exactly', and try again.

## FAQ

**How many photos do I get?**

One per selected preset.

**Where are my photos saved?**

In your generation history, and in the selected brand's photoshoots. Use Download to keep a file.

**Can I change the aspect ratio?**

Not directly; each preset has its own (shown on the button).

**What does Direct MuAPI do?**

Lets you pick another image editing model and set advanced options. Your Direction becomes the prompt; the preset prompt and logo are not used.

## Tips

- Hover a preset to read exactly what it stages.
- Use 'Select all' on one category to compare looks.
- Write Direction for details the preset does not cover.
- Use a sharp, evenly lit product photo.
- Set up the brand with a PNG/JPG logo and colours first.
- Start small, then scale to more presets.

## Related studios

- **Brand Studio**: Brand setup Move there when: Before shooting, to save logo and colours.
- **Product Shot Studio**: Product shots and ad videos Move there when: When you want its product-shot or ad-video flow.
- **Image Studio**: Free-form edits Move there when: When no preset fits.
- **Animate Studio**: Photo to video Move there when: After you have a photo you like.
- **Personalizer**: Personalized versions Move there when: After clicking Personalize.
- **Library**: Find past results Move there when: After leaving the page.
