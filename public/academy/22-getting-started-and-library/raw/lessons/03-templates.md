# Get a Branded Video or Image From a Template Without a Long Prompt

> Find the right template among 292, fill in your media, and use the Template Studio controls to get consistent branded results fast.

**Track:** Getting Started & Your Library  
**Time:** ~25 minutes  
**Prerequisites:** None

## The Problem

A salon owner wants a short promo and you have one photo and no time for a long cinematic prompt. A blank video studio means an hour of guessing words. A template already knows the format and style, so you just add the photo.

## The Concept

- Templates (#/templates) holds 292: 52 standard ones in eight categories and 240 industry templates across 12 industries.
- Text to Image templates use only your text; Image to Image templates transform your uploaded photo.
- The "Search templates..." box matches name, description, category, output type and niche; use chips after the divider for industries.
- AI Enhancer is on by default and expands a short description; Advanced adds Business Type, Audience, Visual Style and CTA.
- The output tabs (Enhanced Prompt, Scene Beats, Voiceover, Negative Prompt) show what the AI receives, and you need a Muapi API key saved in Settings.

## Do It

### Step 1: Search for a template and open it

Type a look into "Search templates..." and click the matching card. It opens in the Template Studio and asks for your photo and a description.

* *Example:* Search "Anime", open Anime Converter
* *You should see:* The studio shows "Upload your photo" and a description field.

### Step 2: Add your photo and description, then generate

Upload a clear, well-lit photo, describe it in a sentence or two and press Generate. With no photo you see "Please upload an image before generating."; with no Muapi API key saved in Settings, a key prompt appears.

* *Example:* a barista smiling behind the counter, warm morning light
* *You should see:* A result appears in the preview and is saved to Library.

### Step 3: Read the Enhanced Prompt and compare

The AI Enhancer is on by default and expands your short text. Open the Enhanced Prompt tab to read what was sent, then switch the enhancer off, press Regenerate and Download the version you prefer.

* *You should see:* You can read the expanded prompt, compare it with the raw-prompt result, and have one downloaded file.

### Step 4: Switch to an industry template

Use the industry chips after the "|" divider, because earlier chips can show an empty list. Open a film template made for the business you are serving.

* *Example:* Salon & Barbershop chip, then Final Cut Film
* *You should see:* Industry templates are listed and the chosen one opens in the Template Studio.

### Step 5: Steer it with Advanced controls

Click Advanced and fill the optional fields, such as Business Type, Audience, Visual Style and CTA. Generate again, then open the Voiceover tab to read the suggested script for video templates.

* *Example:* Business Type "neighborhood barbershop", CTA "Book your cut this week"
* *You should see:* Your Advanced fields are filled in and the Voiceover tab shows a script you can copy.

## Launch It

- Star three to five templates per client type and work from the Favorites chip.
- Use one client brief form with the Advanced fields so every promo starts with the same questions.
- Offer a weekly industry template video with a fresh description and CTA each time.

## Exercises

- Easy: Open a standard template, upload a photo and generate once. Success: a preview result that also appears in Library.
- Medium: Run one template with AI Enhancer on and off. Success: you can say how the Enhanced Prompt differed and which result you prefer.
- Hard: Make a mini package: one Social Media image, one industry video and a Voiceover script. Success: all downloaded, with the same CTA.

---

## Reference

## What it is

Templates (route #/templates) shows the line "Ready-to-use templates. Pick one, add your media, and generate." Under it are a "Search templates..." box, filter chips (All, Favorites, Recent, Prompts, Standard, the template categories, then a divider and the industry/niche names), a short how-to strip, and sections of template cards. Each card has a thumbnail, an icon, the template name, a one-line description and a small "Video" or "Image" tag. Clicking a card opens it in the Template Studio at #/template/<template id> (the side-menu highlight stays on Templates). The library currently holds 292 templates (counted from the code): 52 standard templates (Social Media, Style Transfer, Entertainment, Commercial, VFX & Action, Portrait & Creator, Decade & Era, Camera & Cinematic) and 240 industry templates across 12 industries. The studio has Media Sources, AI Enhancer, Advanced controls, Generate, Download and Regenerate.

**Best for:** Getting a polished look or format fast without writing a long prompt: social videos and thumbnails, style conversions, product shots, VFX moments, and promo videos for local businesses.

## When to use it

- You have a photo and want a specific effect (anime, Ghibli, explosion, 1980s style).
- You want a ready-made social format (TikTok, Reel, thumbnail, banner).
- You run a local business (restaurant, salon, dental office, real estate and so on) and want a promo or brand film.

## Key features

- Search box "Search templates..." that filters cards by name, description, category, output type and niche.
- Filter chips: All, Standard, categories, and an industry group after a "|" divider.
- Industry sections are marked "Industry" with a count and a cyan style.
- Template Studio with Model picker, Media Sources, AI Enhancer, Advanced controls, Generate, Download, Publish to Social, Regenerate.
- Four output tabs: Enhanced Prompt, Scene Beats, Voiceover, Negative Prompt.

## Modes

- **Text → Image (t2i)**: Generates an image from your text only. Use it for: Thumbnails, posters, banners.
- **Image → Image (i2i)**: Transforms your uploaded photo with a prompt and effect name. Use it for: Style transfer, decade looks, face/age effects, product shots.

## Every feature, one by one

### Template categories (standard)

Eight categories with 52 templates: Social Media (8), Style Transfer (9), Entertainment (9), Commercial (6), VFX & Action (6), Portrait & Creator (6), Decade & Era (4), Camera & Cinematic (4). Full lists are in the FAQ.

**Why use it:** Pick the look/format you want.

**You need:** Most standard templates ask for "Upload your photo" and a description; some (such as YouTube Thumbnail, Movie Poster, Billboard Ad) are text-to-image.

**Watch out:** Each template is tied to a default model (for example kling-v2.6-pro-i2v for most video templates).

### Industry (niche) templates

240 video templates across 12 industries: Restaurant & Cafe, Med Spa & Beauty, Salon & Barbershop, Gym & Fitness, Real Estate, Dental Office, Chiropractic & Wellness, Legal & Attorney, Automotive & Car, Fashion & Style, Events & Celebrations, Luxury & Premium. Each industry has two sets of 10. Examples: Restaurant & Cafe: Midnight Table Film, Signature Plate Showcase, Opening Night Trailer; Med Spa & Beauty: Velvet Glow Film; Salon & Barbershop: Final Cut Film; Gym & Fitness: Iron Frame Film; Real Estate: Open Door Film; Dental Office: Smile Frame Film; Legal: Authority Case Film; Automotive: Chrome Story Film; Luxury: House of Light Film. The second set is named per industry (for example Salon Brand Film, Salon Process Doc, Salon Transformation, Salon Testimonial) and shows under lowercase industry headings such as "salon" and "real-estate" in the All view.

**Why use it:** Ready-made business storytelling for local-service brands.

**You need:** A description of your business or scene; the Advanced controls (Niche, Business Type, Audience, Subject, Setting, Visual Style, CTA) refine it.

**Watch out:** Lowercase-named sections only show under All.

### Template Studio: Model and Media Sources

The Model picker shows "Model · <route>" where the route is Text → Video, Image → Video, Video → Video, Text → Image or Image → Image. For video templates, "Media Sources" lets you add a reference image (turns the run into image-to-video) or a source video (video-to-video); a badge shows which route Generate will take.

**Why use it:** Choose a different model or feed your own media.

**You need:** Image templates and image-to-video templates need an image: otherwise you see "Please upload an image before generating."

**Watch out:** If you pick a model that cannot take your attached media, the studio falls back to the first model for that route and says so.

### AI Enhancer

A toggle that is ON by default. It auto-detects the niche, applies cinematic prompt expansion, scene logic and cleanup in the background. Turn it OFF to send a rawer prompt.

**Why use it:** Better results from short descriptions.

**You need:** None

**Watch out:** Per the user guide, enhancer keywords are cinematic/4K style words added to your prompt.

### Advanced controls

Opened with the Advanced button. Fields: Template Type (video templates only), Niche, Business Type, Audience, Subject, Setting, Visual Style (luxury, dramatic, documentary, commercial), CTA, and Extra Instructions.

**Why use it:** Steer the story, tone and call to action.

**You need:** All optional

**Watch out:** Template Type is hidden for image templates.

### Output tabs

Right panel tabs: Enhanced Prompt (final prompt sent), Scene Beats (story structure), Voiceover (suggested script for video templates), Negative Prompt (what to avoid). A wand button next to the editable output enhances the text.

**Why use it:** See and tweak exactly what the AI receives; borrow the voiceover script.

**You need:** None

**Watch out:** Editable text; changes apply to what you generate next.

## How to use it

1. Open Templates from the left side menu.
2. Search or filter and click a template card.
3. Upload your photo or enter the description/inputs shown.
4. Check the Model picker and AI Enhancer toggle.
5. Press Generate and wait; press Cancel during generation if you need to stop.
6. Download, Regenerate or find the result in Library.

## Inputs

- **Upload your photo**: Your starting image for image-based templates.
- **Description / Describe the video**: Short text of what you want, with a placeholder example such as "dancing in the rain".

## What you get

- A generated image or video shown in the preview, plus Enhanced Prompt, Scene Beats, Voiceover and Negative Prompt text.
- Saved automatically to Library; history strip of past template results.

## Example workflows

### Anime version of a photo

1. Open Templates, search "Anime".
2. Open Anime Converter.
3. Upload your photo and add a description.
4. Press Generate, then Download.

## Limits to know about

- **Some category chips show nothing**: Chips named after industries that appear before the "|" divider (for example Industry Specific, Personal Story) filter standard templates only, and all industry templates carry an industry tag, so the list can be empty. Workaround: Use the industry chips after the "|" divider, or choose All.

## FAQ

**How many templates are there?**

292 in the code: 52 standard templates and 240 industry templates (12 industries x 10 x 2 sets).

**What template categories and templates exist?**

Standard categories and templates: Social Media (8): TikTok Video Creator, Instagram Reel Generator, YouTube Thumbnail, Reaction Thumbnail, Short-Form Ad, Story Highlight Cover, Profile Picture Generator, Banner Creator. Style Transfer (9): Anime Converter, Comic Book Style, GTA Loading Screen, Pixel Art Creator, Ghibli Style, Cyberpunk Style, VHS Retro, Film Noir, Glass Ball. Entertainment (9): Movie Poster, Magazine Cover, Bullet Time Scene, Action Figure, Disney / Pixar Style, Superhero Transform, Lego Style, Squid Game Style, 3D Figurine. Commercial (6): Product Hero Shot, Product Photography, Billboard Ad, ASMR Video, Product Placement, Unboxing Scene. VFX & Action (6): Building Explosion, Car Explosion, Disintegration, Electricity / Lightning, Tornado, Fire Breath. Portrait & Creator (6): Face Swap, Gender Swap, Age Progression, Younger Self, Fashion Stride, Glamour Portrait. Decade & Era (4): 1920s Style, 1950s Style, 1970s Style, 1980s Style. Camera & Cinematic (4): Drone FPV Shot, Dolly Zoom, Car Chase Scene, Matrix Shot. Industries: Restaurant & Cafe, Med Spa & Beauty, Salon & Barbershop, Gym & Fitness, Real Estate, Dental Office, Chiropractic & Wellness, Legal & Attorney, Automotive & Car, Fashion & Style, Events & Celebrations, Luxury & Premium.

**What does AI Enhancer do?**

It is ON by default and expands your prompt with cinematic detail, scene logic and cleanup. Turn it off for a raw prompt.

**Do I need an API key?**

Yes, a Muapi API Key saved in Settings. Without it a key prompt appears when you press Generate.

**What is the difference between Templates and Cinema Templates?**

Templates (#/templates) is this library. Cinema Templates (#/cinema-template) is a separate app in the Video group for ready-made cinematic templates.

## Tips

- Use the search box: it matches name, description, category, output type and niche.
- Describe subject, setting and mood in one or two sentences.
- Upload a clear, well-lit photo for image-based templates.

## Related studios

- **Explore**: Inspiration: trending templates, 12 sample prompts, category cards.
- **Apps**: Searchable grid of all 26 tools. Pick one to open it.
- **Image Studio**: Free-form alternative Move there when: No template fits.
- **Video Studio**: Create AI videos from text, images or existing videos with a large catalog of models.
- **Cinema Templates**: Sibling template app Move there when: You want cinematic camera-style templates.
- **Cinema Studio**: Cinematic shots with real camera, lens and movement controls.
- **Library**: Where results go Move there when: After generating.
- **Personalizer**: Build a page on a canvas and personalize it per contact with tokens.
