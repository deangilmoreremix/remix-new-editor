# Go from Website URL to On-Brand Campaigns and Product Photos

> Paste a site address, fix the brand profile it builds, then generate multi-platform campaign creatives and batches of product photos.

**Track:** Image Studios  
**Time:** ~40 minutes  
**Prerequisites:** None

## The Problem

You freelance for small businesses, and each client means hours reading their site and guessing tone and colours. Visuals come out off-brand, copy runs long, and revision rounds eat your time.

## The Concept

- Paste a URL and click Analyze to build a saved Brand DNA (tone, audience, colours, fonts, logo) that every other tool reads.
- Review Brand DNA before generating, since the analysis can be a guess; edit fields and click Save, because edits are not kept otherwise.
- Campaign Studio runs in two steps: pick a goal and Generate Concepts for four ideas, then select one and Generate Assets for chosen platforms.
- The Asset Editor places the headline, body and CTA on the picture, but it cannot export, so use it as a layout check.
- Photo Studio makes product photos from 30 presets at 1k, 2k or 4k; the logo must be PNG, JPG or WebP to be used.

## Do It

### Step 1: Analyze your website

Open #/brand, enter your homepage URL starting with https:// and click Analyze. Wait for the Extracting brand DNA overlay to finish and the Brand DNA page to open.

* *Example:* https://your-website.com
* *You should see:* The Brand DNA page shows name, tone, colours, fonts and a screenshot.

### Step 2: Correct the Brand DNA and Save

Fix wrong colours, tone or key messages, and paste a PNG or JPG address into Logo URL if the logo is missing. Click Save, because edits are not kept until you do.

* *You should see:* The button briefly reads Saved! and the brand is listed under Recent Brands on Brand Studio.

### Step 3: Generate campaign concepts

Click New campaign, choose a Campaign Goal, add an optional direction and click Generate Concepts. Read all four concepts and click Select on the best fit.

* *Example:* Product Launch, direction: spring collection
* *You should see:* Four concepts, each with title, key message, CTA and tone notes.

### Step 4: Generate platform assets

Choose platform chips and click Generate Assets. Each row shows running, done or error, and you should read every headline and body before trusting it.

* *Example:* Instagram Feed and LinkedIn
* *You should see:* Each platform shows a picture with headline, body and CTA.

### Step 5: Polish an asset in the Asset Editor

Click Edit on an asset and set the headline Position and Size where the picture has space. Add a Background colour if the text is hard to read, then click Save.

* *You should see:* The toast reads Asset saved and the text is readable on the picture.

### Step 6: Make product photos

Open Photo Studio, upload a product image, choose your brand and pick Resolution 1k for testing. Select a few presets and click Generate Product Photos, then re-run finalists at 4k.

* *Example:* Studio white, Lifestyle natural and Golden hour at 1k
* *You should see:* One image per selected preset, each with Download and Animate buttons.

## Launch It

- Sell a brand starter kit: corrected Brand DNA, one campaign for three platforms and a batch of product photos.
- Offer monthly campaign refreshes by changing the goal and delivering new concepts for the same brand.
- Package product photo batches for marketplace sellers, and note each client's edits since brand data is stored only in your browser.

## Exercises

- Easy: Analyze one site, correct three Brand DNA fields and Save. Success: Recent Brands reopens with your corrections.
- Medium: Generate a campaign for two platforms and polish one asset. Success: the headline is readable and fits the recorded tone.
- Hard: Generate five Photo Studio presets at 1k, then re-run your best two at 4k. Success: two finals and a reason for each preset.

---

## Reference

## What it is

Brand Studio (#/brand, 'Brand' in the Image group of the side menu) is a home page for five connected brand tools. You paste your website address and click Analyze. The app reads the site and builds a Brand DNA record saved in your browser.

From the Brand DNA editor (#/brand-dna) you can review and edit the identity. From there you can open four other tools. Campaign Studio (#/campaign) generates concepts and platform-specific creatives. The Asset Editor (#/asset-edit) places and styles the headline, body and CTA on a campaign asset. Photo Studio (#/photo-studio, also reachable as #/brand-photo-studio) generates product photos from 30 presets. Animate (#/animate) brings branded assets to life.

Only Brand Studio appears in the side menu. The sub-tools are reached from its Brand tools cards, from buttons on the Brand DNA page and from the asset cards in Campaign Studio. Brand data is stored locally in your browser.

**Best for:** Marketers, founders, agencies and e-commerce sellers who want on-brand social, ad and product visuals generated from their own website without designing from scratch.

## When to use it

- You want the app to learn your brand from your website URL.
- You want campaign concepts (4 ideas) and creatives sized for Instagram, LinkedIn, Facebook, X, web banners, email headers and YouTube thumbnails.
- You want batches of product photos in several settings and styles from one product image.
- You want to place, restyle or reword the headline, body and CTA on a campaign creative.
- You want to keep your brand name, tone, colors and key messages in one place.

## Key features

- Analyze: paste a website URL, get Brand DNA (name, industry, tagline, value proposition, tone, personality, audience, key messages, colors, fonts, logo, screenshot, imagery and layout style).
- Recent Brands list (up to 6 cards).
- Brand DNA editor with editable fields, chip lists, a full color palette editor and Past campaigns, saved locally.
- Campaign Studio: 6 goals, 4 AI concepts, 8 platforms, up to three platforms generated at once with per-platform status.
- Asset Editor: Headline/Body/CTA blocks on the asset's picture with Text, Position, Size, Align, Color, Background and Font, plus Swap image, Clean background and Upload image.
- Photo Studio: 30 presets in 6 categories, multi-select, 1k/2k/4k, optional Direct MuAPI mode with advanced controls.
- Animate shortcut for branded creative.
- Personalize button on the Brand DNA page (when a screenshot exists) and on photo results.

## Modes

- **Brand API**: Photo Studio uses a preset brand-photo recipe on the Nano Banana 2 edit model with your product and logo. Use it for: Fast on-brand product photos.
- **Direct MuAPI**: You choose an image-edit model and tune its settings. Use it for: Experimentation.
- **Campaign generation**: AI writes 4 concepts, then per-platform copy and an image. Use it for: Social/ad campaigns.

## Every feature, one by one

### Analyze (website to Brand DNA)

A URL box (placeholder 'https://your-website.com') and an Analyze button (enabled once you type). While running the button reads 'Extracting...' and a loading overlay says 'Extracting brand DNA...'. On success the Brand DNA is saved and the Brand DNA page opens. The app asks a backend to read the page (title, text, colors, fonts, logo candidates, screenshot), then uses AI to describe the brand from the text and, if a screenshot exists, the visuals.

**Why use it:** Starts everything; the other tools use this record.

**You need:** A website URL starting with http:// or https://.

**Watch out:** Invalid input shows 'Please enter a valid website URL (e.g. https://example.com)'. An API key/sign-in dialog appears if no key is connected. If the page cannot be read, the AI guesses from the domain name (see limitations).

### Brand tools grid

Five cards under 'Brand tools': Brand DNA ('Review and edit your brand identity'), Campaigns ('Create on-brand campaigns'), Asset Editor ('Edit campaign assets'), Photo Studio ('Create branded photos') and Animate ('Animate branded creative assets').

**Why use it:** Jump into any tool.

**You need:** None.

**Watch out:** Brand DNA and Campaigns open the brand you used last, otherwise your first saved brand. 'Brand not found' only appears when you have no saved brands. Asset Editor opens the most recent asset of that brand's campaigns.

If the brand has no assets yet, it shows 'Create a campaign first to edit its assets' and opens Campaign Studio. With no saved brand, it shows 'Analyze a brand first, then create a campaign to edit its assets' and stays on Brand Studio.

### Recent Brands

Up to six cards titled 'Recent Brands' showing brand name (or 'Untitled Brand') and industry (or 'No industry'). Clicking one opens its Brand DNA page.

**Why use it:** Return to an analysed brand.

**You need:** At least one analysed brand.

**Watch out:** Stored in your browser (up to 50 brands).

### Brand DNA editor

The page shows the brand name and industry, a website screenshot and the logo. Below them are editable fields: Brand Name, Industry, Tagline, Value Proposition, Target Audience, Imagery Style, Layout Style and Logo URL.

Chip editors cover Tone of Voice, Brand Personality, Key Messages and Detected Fonts. Type, then Add or press Enter. Click × to remove a chip. A Colors section has Primary and Secondary palettes.

The header buttons are New campaign, Photo Studio, Animate and Save. Save shows 'Saved!' for a moment. When the brand has campaigns, 'Past campaigns' lists them by goal (for example 'Product Launch').

**Why use it:** Correct anything the AI got wrong before generating assets.

**You need:** None.

**Watch out:** Edits are not saved until you click Save. Every color swatch can be changed with its picker, removed with × or added with +. The website screenshot is shown but cannot be changed. A Personalize button appears only when the brand has a screenshot.

### Campaign Studio

Pick a Campaign Goal (Product Launch, Lead Generation, Brand Awareness, Engagement, Thought Leadership, Direct Sales). Optionally type 'Optional direction or theme...'. Then click Generate Concepts to get 4 on-brand concepts. Each has a title, key message, CTA and Tone Notes. The goal cards stay visible, so you can switch goals before generating again.

Click Select on one concept. Choose platform chips (Instagram Feed, Instagram Story, LinkedIn, Facebook Ad, X / Twitter, Web Banner, Email Header, YouTube Thumbnail) and click Generate Assets. Up to three platforms run at once, and each row shows running, done or error. Each asset card shows the picture, platform, format, headline, body and CTA, with Edit and Animate buttons.

**Why use it:** Fast multi-platform campaign creatives with matching copy.

**You need:** A goal; a selected concept; at least one platform.

**Watch out:** Copy is trimmed to per-platform word limits. For example, Instagram Feed allows a headline of 8 words, a body of 30 and a CTA of 3.

Pictures follow the platform's aspect ratio (1:1, 9:16 or 16:9). They contain no text, because the copy is laid over them in the Asset Editor. They use your brand logo as a reference when it is a PNG, JPG or WebP image.

Generating concepts again for the same goal updates one campaign. A different goal starts a new one. 'Back to Brand' returns to the Brand DNA page.

### Asset Editor

This opens one campaign asset, from an asset's Edit button or the Asset Editor card for your brand's latest asset. The canvas shows the picture in the asset's platform shape with the Headline, Body and CTA on top.

Pick a block with the Headline / Body / CTA tabs or by clicking it. Then change its Text, Position (3 x 3 grid), Size (small, medium, large, huge), Align, Color, Background and Font. Fonts are your brand fonts plus system fonts.

The top bar has '← Back to campaign', Swap image and Clean background. These give a new AI picture, with or without the headline drawn in. The bar also has Upload image, 'Animate →', a status message and Save (toast 'Asset saved').

**Why use it:** Finish a campaign creative: place the copy where the picture has space and keep it on-brand.

**You need:** A saved campaign asset.

**Watch out:** Changes are kept only when you click Save; there is no undo and no download/export. Swap image and Clean background need the asset's campaign concept. Opening #/asset-edit without an asset shows 'Asset not found'.

### Photo Studio

Upload a product image (images only). Optionally choose a brand from a dropdown (first option: No brand logo). Type an optional Direction ('Describe the look, mood, or specific details...') and pick Resolution (1k, 2k default, 4k).

Then select presets in six categories: General, Beauty, Fashion, Food & Beverage, Home & Living and Tech & Hardware. Each category has five styles, for example Studio white, Marble clean, Urban street, Restaurant plated, Scandi living and Dark techy. Each preset button shows its aspect ratio (1:1, 4:5 or 16:9). 'Select all' picks a whole category, and 'Clear' undoes it.

Generate Product Photos makes one image per selected preset, two at a time. Each result shows Download, Personalize and 'Animate →'.

**Why use it:** Many product visuals from one photo.

**You need:** A product image plus at least one preset.

**Watch out:** Toasts: 'Please upload a product image first', 'Please select at least one photo style', 'Generated N photos', 'N photo(s) failed'. The brand dropdown controls which logo and colors are used and which brand the photo is saved under; choosing 'No brand logo' uses no logo. Each result's 'Animate →' button sends that photo to Animate Studio.

### Photo Studio: Generation Mode (Brand API / Direct MuAPI)

A toggle button labeled Brand API (default) or Direct MuAPI. Brand API uses the brand photo recipe with the Nano Banana 2 edit model, your product image and your brand logo. Direct MuAPI shows 'MuAPI Model (I2I)' (a list of image-edit models) and advanced fields: Negative Prompt, Seed, Steps, Guidance Scale, Denoise Strength, CFG Scale, Style, Strength and Prompt Extend.

**Why use it:** Power users who want a specific model or tuning.

**You need:** Choose a model in Direct mode.

**Watch out:** If Direct MuAPI is on but no model is selected the studio falls back to the Brand API route. In Direct mode the text sent is your Direction only (the preset wording is not added), so every selected preset makes an image from the same text.

## How to use it

1. Open #/brand and paste your website URL.
2. Click Analyze and wait for the Brand DNA page.
3. Edit fields and click Save.
4. Use New campaign for concepts and platform assets.
5. Use an asset's Edit button (or the Asset Editor card) to style its text.
6. Use Photo Studio for product photos.
7. Use Animate for motion.

## Inputs

- **Website URL**: Address of the site to analyse.
- **Campaign Goal**: One of six goals.
- **Platforms**: Toggle chips for the 8 platforms.
- **Product image**: Photo of the product (images only).
- **Upload image (Asset Editor)** (optional): Your own picture behind an asset's text.

## What you get

- Saved Brand DNA record
- 4 campaign concepts
- Per-platform campaign assets (picture + headline + body + CTA)
- Asset layout edits saved with the asset
- Product photos (1:1, 4:5 or 16:9 PNG)
- Entries in generation history

## Example workflows

### From website to campaign

1. Analyze your URL.
2. Save the Brand DNA.
3. Campaigns > Product Launch > Generate Concepts.
4. Select a concept, choose Instagram Feed and LinkedIn.
5. Generate Assets.

### Product photo batch

1. Open Photo Studio.
2. Upload a product image.
3. Under General select Studio white and Lifestyle natural; under Fashion select Golden hour (3 images).
4. Pick 2k and click Generate Product Photos.
5. Download the best, or click Animate →.

### Polish a campaign asset

1. Click Edit on a campaign asset (or the Asset Editor card in Brand Studio).
2. Edit the headline, body and CTA text.
3. Set Position, Size, Color and Background for each block.
4. Click Save.

## Use cases

### Agency onboarding

Capture a client's brand in minutes.

1. Analyze client URL.
2. Edit and Save.
3. Generate campaigns.

**Result:** Saved brand and sample creatives.

### Marketplace product visuals

Many looks per product.

1. Photo Studio batches.

**Result:** Multiple styled photos (1:1, 4:5 or 16:9).

### Email and social header set

Same concept across platforms.

1. Select Email Header, Web Banner, Instagram Story.

**Result:** Matching creatives with copy.

## Limits to know about

- **Browser-only storage**: Clearing site data or switching browser/device loses your brands. Workaround: Re-run Analyze on your site; keep a note of edits.
- **Analysis may be a guess when the site cannot be scraped**: Colors, logo and text may be generic. Workaround: Edit the Brand DNA fields and Save.
- **Asset Editor cannot export**: You cannot download the finished creative with its text from this tool. Workaround: Screenshot the canvas. The picture alone can be sent to Animate, and campaign pictures are also saved to generation history (without text).

## Troubleshooting

- **Colors are wrong** Why: Colors are extracted from the site and screenshot. Fix: On the Brand DNA page change any Primary or Secondary swatch, remove extras with × or add one with +, then click Save.
- **Logo missing in results** Why: No logo was found on the site, or it is an SVG, ICO or GIF file, which the image models cannot use. Fix: Put a PNG or JPG address in Logo URL on the Brand DNA page and click Save.
- **Text is hard to read on an asset** Why: The copy is laid over the picture. Fix: In the Asset Editor give the block a Background color, change its Color, or click Clean background, then Save.

## FAQ

**Does Brand Studio need my website?**

Yes, to create a Brand DNA you paste a website URL. Photo Studio can be used with only a product image.

**Where is my brand saved?**

In your browser's local storage on this device.

**What goals can I choose for campaigns?**

Product Launch, Lead Generation, Brand Awareness, Engagement, Thought Leadership and Direct Sales.

**Which platforms are supported?**

Instagram Feed, Instagram Story, LinkedIn, Facebook Ad, X / Twitter, Web Banner, Email Header, YouTube Thumbnail.

**What sizes are photos?**

Each Photo Studio preset has its own shape (1:1, 4:5 or 16:9), at 1k, 2k (default) or 4k.

**What is the difference between Photo Studio and brand-photo-studio?**

They open the same Photo Studio page.

**Can I edit the AI-written brand info?**

Yes, on the Brand DNA page, then click Save.

**What does the Asset Editor card open?**

The most recent asset of your current brand's campaigns. If the brand has no assets yet it opens Campaign Studio so you can make some.

## Tips

- Analyze your homepage URL.
- Fix the Brand DNA before generating campaigns.
- Start Photo Studio with one or two presets to save time.
- Use 1k while testing, 4k for finals.
- Click Save after editing the Brand DNA.
- Keep Key Messages short and specific.
- Review every generated headline before publishing.

## Related studios

- **Product Shot Studio**: Simpler product images and ads Move there when: You just want one product shot or a UGC ad.
- **Image Studio**: Generate images from text or reference photos with 80+ AI models.
- **Edit Studio**: Retouching Move there when: A generated photo needs fixes.
- **Animate Studio**: Motion for brand assets Move there when: You want to animate a photo or creative.
- **Video Studio**: Create AI videos from text, images or existing videos with a large catalog of models.
- **Find My Brand**: Free: paste a website, pull its logo, colors and images, then make a video.
- **Website Builder**: Build and publish a full website from a prompt using your own AI key.
- **Upscale Suite**: Enlarge and sharpen images with AI (AI Upscaler, Topaz, Seed Upscale).
