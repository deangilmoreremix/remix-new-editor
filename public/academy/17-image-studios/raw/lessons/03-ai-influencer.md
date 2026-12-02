# Design a Stylised Virtual Influencer Look from Picture Options

> Build a recognisable character portrait by choosing attributes, a style preset and an output format, without writing a long prompt.

**Track:** Image Studios  
**Time:** ~30 minutes  
**Prerequisites:** None

## The Problem

You want a fashion page fronted by a virtual character, but long prompts give a different face each time and you cannot tell which words changed what. You also get features you never asked for.

## The Concept

- AI Influencer is an image-to-image builder: upload a reference photo, click picture cards on the Face, Body and Style tabs, then Generate Content.
- Every sub-category starts with its first option selected and is sent to the model, so click Reset before choosing your own.
- Style Preset sets the overall look, with 20 chips such as Quiet luxury or Y2K Posters; Rendering Style is a separate choice.
- Output Format matches the platform: Instagram Post 1:1, Story / Reel 9:16, YouTube Thumb 16:9 or Pinterest Pin 2:3.
- For a consistent series, reuse the same photo, preset and attributes; Seed lock helps but does not guarantee identical results.

## Do It

### Step 1: Upload a reference and Reset

Open the studio at #/influencer and upload a reference photo, which is required. Then click Reset so none of the default first-option attributes are sent to the model.

* *You should see:* The tag bar below the attributes is empty and your photo shows in Your Photo.

### Step 2: Choose your attributes

On the Face, Body and Style tabs click picture cards for only what you want. Keep the choices consistent with each other, for example do not mix an anime rendering with hyper-real skin.

* *Example:* Gender, Eye Color, Body Type, Hair and Rendering Style: Hyper-Realistic
* *You should see:* The tag bar lists just the options you picked.

### Step 3: Pick a preset and a format, then generate

Choose a Style Preset and an Output Format, add optional instructions, then click Generate Content and Save the result you like.

* *Example:* Quiet luxury, Instagram Post (1:1), seated in a sunlit cafe, cream blazer
* *You should see:* A portrait appears in the 3:4 preview and your saved file uses the 1:1 ratio.

### Step 4: Compare Style Intensity

Open Advanced and run the same setup with Style Intensity at 40% and then 90%. The slider is 0-100% and starts at 70%, and some models may ignore it.

* *Example:* Style Intensity 40% vs 90%
* *You should see:* Two results in the History strip you can compare for how strongly the preset shows.

### Step 5: Make a vertical story version

Switch the Output Format to Story / Reel (9:16) and add a setting in Additional instructions. Generate and Save, then check the downloaded file keeps your ratio.

* *Example:* standing on a sunset beach
* *You should see:* A 9:16 file, even if the preview box looks cropped.

### Step 6: Shuffle for ideas, then rebuild

Click Shuffle a few times and generate to find directions you would not have chosen. Then click Reset and rebuild the best one by hand so you control every attribute.

* *You should see:* The History strip shows your experiments and you have a hand-built final character.

## Launch It

- Pitch a virtual brand ambassador: a character sheet in one preset with feed, story and thumbnail versions.
- Start your own character page with a consistent series, picking the strongest set from the History strip.
- Sell character concepts to game or comic creators, and use only photos you have the right to use.

## Exercises

- Easy: Reset, choose three attributes and one preset, then generate one portrait. Success: the tag bar shows only your three choices.
- Medium: Generate one character in two presets and two formats. Success: four saved images and a note on which preset suits which brand.
- Hard: Make five portraits that read as one character from one photo and preset. Success: a stranger groups them and your attribute list repeats it.

---

## Reference

## What it is

AI Influencer Studio (route #/influencer; the page title is 'AI Influencer Studio' and the app's route list calls it 'AI Influencer' in the Image category) is an image-to-image character builder. You upload a reference photo (or video, or a Pexels stock photo), then build the character with a 'Visual Attributes' panel split into Face, Body and Style tabs, each with picture-card options (character type, gender, ethnicity/origin, eye color and type, mouth, ears, horns, skin conditions, skin material and pattern, body type, arms and legs, hair, accessories and rendering style). Shuffle randomises all attributes and Reset clears them. You also choose one of 20 Style Presets and one of four Output Formats, optionally add instructions, and click Generate Content. Results appear in a 3:4 preview with a Save button and a History strip of your last 50 images. It makes still images only: there is no voice, script or video in this studio.

**Best for:** Creators and brands who want to invent a stylised virtual influencer or character look (realistic, anime, cartoon or 2D) and produce social-ready portraits, and who like building a character from picture options rather than writing long prompts.

## When to use it

- You want to design a character by choosing options (gender, eye color, hair, body type, rendering style) instead of writing a prompt.
- You want a style preset such as Quiet luxury, Y2K Posters or Tokyo Streetstyle on your portrait.
- You want output sized for Instagram Post, Story / Reel, YouTube Thumb or Pinterest Pin.
- You want to randomise ideas quickly with Shuffle.
- You want a running history of the characters you generated.

## Key features

- Reference upload for a photo or video, plus a Pexels stock-photo button.
- Visual Attributes with Face, Body and Style tabs and about 20 sub-categories of picture options.
- Shuffle (randomise) and Reset (clear) buttons.
- 20 Style Presets, default Realistic.
- 4 Output Formats: Instagram Post (1:1), Story / Reel (9:16), YouTube Thumb (16:9), Pinterest Pin (2:3), plus quick ratio buttons 3:4, 1:1, 9:16, 16:9 above the preview.
- Style Intensity slider (0-100%, default 70%) and Seed lock toggle in the Advanced panel.
- Optional 'Additional instructions' text box.
- Model selector listing the app's image-to-image models.
- History strip of up to 50 generated characters with download and delete.
- Thumbnail, Personalize, GTM Boost, Recipes and Prompts helpers.
- Example Gallery at the bottom.

## Modes

- **Image-to-image**: Your photo plus a prompt built from attributes, style preset and instructions goes to the selected model. Use it for: Creating a stylised influencer or character portrait.

## Every feature, one by one

### Your Photo (reference upload)

An upload button with hint 'Upload reference photo or video' and a Pexels button (tooltip 'Browse stock photos from Pexels'; after picking, the hint reads 'Media from Pexels').

**Why use it:** The generated character is built from this image.

**You need:** Required. Without it: toast 'Upload a photo first'.

**Watch out:** Shared upload limits: images 10MB, videos 50MB.

### Visual Attributes (Face / Body / Style tabs)

Picture cards you click to choose one option per sub-category. Face: Character Type (Human, Elf, Alien, Amphibian, Reptile, Mantis, Bee, Octopus, Crocodile, Iguana, Lizard, Beetle, Ant), Gender, Ethnicity / Origin, Eye Color, Eye Type, Eye Features, Mouth & Teeth, Ears, Horns, Skin Conditions. Body: Face Skin Material, Skin Pattern, Body Type, Left/Right Arm, Left/Right Leg. Style: Hair / Head Growth, Accessories & Markings, Rendering Style (Hyper-Realistic, Anime, Cartoon, 2D Illustration). A tag bar below shows the chosen options ('show more' / 'hide').

**Why use it:** Build a detailed character without writing a prompt.

**You need:** Optional, but every sub-category starts with its first option selected (for example Human, Female, African, Blue eyes, Normal arms and legs, Bald), and those are sent to the model unless you change or Reset them.

**Watch out:** One option per sub-category. Some options (for example 'no left arm', 'no ears') are literal descriptions.

### Shuffle and Reset

Shuffle picks a random option in every sub-category. Reset clears every choice so no attribute wording is sent.

**Why use it:** Shuffle for ideas; Reset to rely on your photo and text only.

**You need:** None.

**Watch out:** Shuffle changes all sub-categories at once.

### Style Preset

Twenty chips: Realistic, DigitalCam, Quiet luxury, FashionShow, 90s Grain, Sunset beach, Amalfi Summer, Bimbocore, Vintage PhotoBooth, Gorpcore, Indie sleaze, Fairycore, Avant-garde, Y2K Posters, Grunge, Coquette core, Tokyo Streetstyle, 2049, Night rider, Glazed doll skin makeup. The preset name is added to the prompt as 'Style preset: <name>'.

**Why use it:** One-click overall look.

**You need:** Defaults to Realistic.

**Watch out:** Choose one.

### Output Format

Instagram Post (1:1), Story / Reel (9:16), YouTube Thumb (16:9), Pinterest Pin (2:3). Quick ratio buttons 3:4, 1:1, 9:16 and 16:9 above the preview change the aspect ratio sent.

**Why use it:** Match the platform.

**You need:** Defaults to Instagram Post (1:1).

**Watch out:** The 3:4 button is the only way to choose 3:4; 2:3 comes from the Pinterest Pin preset.

### Style Intensity and Seed lock (Advanced)

Style Intensity is a 0-100% slider in steps of 5, default 70%, sent as 0.0-1.0. Seed lock is a switch ('Toggle seed lock'); when on, a fixed random number shown as '#<number>' is sent as the seed.

**Why use it:** Intensity to strengthen or soften the style; seed lock to repeat a look.

**You need:** Optional.

**Watch out:** Whether the chosen model honours these settings depends on the model; see notConfirmed.

### Additional instructions

Text box with placeholder 'Additional instructions (optional)'. If empty, 'Fashion editorial photo, professional quality' is used.

**Why use it:** Add pose, outfit, setting or mood.

**You need:** Optional.

**Watch out:** Contact tokens are replaced if a contact profile is selected (Personalize).

### History strip

A side strip labelled 'Generated - N characters' showing up to 50 thumbnails. Hover for Download and Delete; clicking a thumbnail shows it with Download and Generate Again.

**Why use it:** Compare and re-download earlier results.

**You need:** None.

**Watch out:** Stored in your browser only (key influencer_history).

### Result preview and Save

A 3:4 preview area shows the newest image with a Save button that downloads it. Generate and Generate Content buttons both start a run.

**Why use it:** See and keep results.

**You need:** None.

**Watch out:** The preview shows a placeholder until the first result.

## How to use it

1. Open #/influencer.
2. Upload a reference photo.
3. Pick attributes in Face, Body and Style tabs (or Shuffle/Reset).
4. Choose a Style Preset and Output Format.
5. Optionally adjust Style Intensity and Seed lock under Advanced.
6. Add optional instructions.
7. Click Generate Content and Save the result.

## Inputs

- **Your Photo**: Reference photo or video.
- **Visual Attributes** (optional): Picture-card choices across Face, Body and Style tabs.
- **Style Preset** (optional): One of 20 look presets.
- **Output Format** (optional): Four social formats.
- **Style Intensity** (optional): Slider 0-100% (steps of 5).
- **Seed lock** (optional): Switch that reuses one fixed seed number.

## What you get

- One still image per run
- Preview with Save
- History entry (up to 50 in the browser)
- Generation-history entry (studio: influencer)

## Example workflows

### Quiet luxury fashion portrait

1. Upload a reference photo.
2. Click Reset.
3. Choose Gender, Hair and Body Type you want.
4. Pick Style Preset 'Quiet luxury' and Instagram Post (1:1).
5. Click Generate Content, then Save.

### Random character ideas

1. Upload any photo.
2. Click Shuffle several times.
3. Click Generate each time and review the History strip.

### Vertical story image

1. Pick Story / Reel (9:16).
2. Add instructions like 'standing on a sunset beach'.
3. Generate and Save.

## Use cases

### Virtual influencer profile images

Create a recognisable character look.

1. Define attributes.
2. Generate with the same preset repeatedly.
3. Pick favourites from History.

**Result:** A set of stylised portraits.

### Fantasy or sci-fi character art

Use Character Type, Horns, Ears and Eye Features.

1. Choose Elf or Alien and extras.
2. Pick Anime or Cartoon.

**Result:** Character concept images.

### Thumbnail faces

Generate faces in YouTube Thumb 16:9.

1. Choose YouTube Thumb.
2. Generate.

**Result:** 16:9 character images.

## Limits to know about

- **Default attributes are always sent**: Your result may include features you did not choose (for example 'female', 'african heritage', 'striking blue eyes'). Workaround: Click Reset, then choose only the attributes you want.
- **No voice or video**: Cannot make a talking influencer here. Workaround: Download and use Avatar, Lip Sync, Audio or Video studios.
- **Browser-only history**: History disappears if you clear site data. Workaround: Click Save on images you want to keep.

## Troubleshooting

- **Unexpected eyes, hair or skin** Why: Default first options are sent. Fix: Use Reset.
- **Rendering style not what I wanted** Why: Rendering Style default is Hyper-Realistic. Fix: Select Anime, Cartoon or 2D Illustration on the Style tab.
- **Image cropped** Why: Chosen ratio differs from the preview 3:4 box. Fix: Download the image; the file uses your chosen ratio.

## FAQ

**Is AI Influencer Studio the same as Character Studio?**

No. Character Studio focuses on keeping a real face with two face-preserving models and expression presets. AI Influencer Studio focuses on building a stylised character from attribute options and style presets.

**Why is it not in the side menu?**

It is reachable at #/influencer; the menu does not list it.

**Can it clone a voice or make videos?**

No. This studio only generates images.

**How many images does History keep?**

Up to 50, stored in your browser.

**What does Shuffle do?**

Randomly selects an option in every attribute group.

**What does Reset do?**

Clears all attribute choices.

**What are the default settings?**

Style Preset Realistic, Instagram Post (1:1), Style Intensity 70%, Seed lock off.

**Does the seed lock guarantee identical results?**

No. It sends a fixed seed, but whether a model repeats results depends on the model.

## Tips

- Click Reset first if you want full control.
- Keep choices consistent with each other.
- Use Shuffle for inspiration, then fine-tune.
- Use the same reference photo and preset for a consistent series.
- Save images you like; history is browser-only.
- Use only photos you have the right to use.
- Check generated images before publishing as a real person's likeness.

## Related studios

- **Character Studio**: Face-preserving alternative Move there when: You need a specific real face kept recognisable.
- **Image Studio**: Generate images from text or reference photos with 80+ AI models.
- **Avatar Studio**: Next step for speaking characters Move there when: You want the character to speak.
- **Lip Sync Studio**: Make a portrait talk or re-sync any video to new audio.
- **Audio Studio**: Generate music, speech and sound effects.
- **Video Studio**: Motion Move there when: You want movement.
- **Animate Studio**: Turn any image or product shot into a 3-12s video with AI motion.
