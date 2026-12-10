# Personalize One Page for Every Contact With Tokens

> Build a landing page or creative on a canvas, insert tokens like {{firstName}} and {{company}}, preview per contact and export standalone HTML.

**Track:** Brand & Campaigns  
**Time:** ~35 minutes  
**Prerequisites:** None

## The Problem

You are doing outreach to 30 local businesses. A generic page gets ignored, but building 30 custom pages by hand is impossible. One page with tokens for name, company and offer can show each prospect their own details.

## The Concept

- Personalizer is a canvas editor with elements: Heading, Text, Image, Button, Form, Video, Spacer and Container.
- Tokens like {{firstName}}, {{company}} and {{painPoint}} are replaced with a contact's details on preview or export.
- The Active Contact dropdown picks whose data fills the tokens; with none selected you see the base content.
- Canvas presets match the destination: Landing Page 1280x800, Email 600x800, Social Post 1080x1080, Story and Banner.
- The Personalization hub stores client profiles and an Asset Library you can reuse across studios.
- Save Canvas works only in this browser, so Export HTML doubles as your backup.

## Do It

### Step 1: Choose a canvas size and add a heading

Pick a preset such as Landing Page, then click Heading in the element palette to add it. Match the size to where the page will live.

* *Example:* Landing Page preset
* *You should see:* A 1280x800 canvas appears with a new Heading element.

### Step 2: Write tokens into the heading and text

Select the heading and click a token chip or type the token yourself, then add a Text element and use {{company}} and {{painPoint}}. Tokens are replaced with a contact's details on preview or export.

* *Example:* Hi {{firstName}}, a quick idea for {{company}}
* *You should see:* The Properties panel lists the detected tokens in each element.

### Step 3: Add your logo and a button

Add an Image element and use Upload image... for your logo, which is stored in your Asset Library. Add a Button with your offer in Link URL and style it in the Properties panel.

* *Example:* Link URL: your booking page
* *You should see:* A logo image and a styled button sit on the canvas, and the Properties panel shows their Source URL and Link URL.

### Step 4: Create sample contacts in the hub

Open the Personalization hub at the bottom of the sidebar and create two or three client profiles with different names, companies and pain points. You will flip between them while previewing.

* *Example:* Ana at Bright Dental, pain point: no-shows
* *You should see:* Your profiles appear in the Active Contact dropdown.

### Step 5: Preview with each contact

Pick a contact in Active Contact and click Preview Personalized. Switch contacts and check every token fills in; if something is blank, add the missing field to that profile.

* *Example:* Preview with two different contacts
* *You should see:* The toast says "Preview updated" and the page shows each person's details.

### Step 6: Save the canvas and export HTML

Click Save Canvas to keep your work in this browser, then Export HTML for a standalone page. If the window is blocked, allow popups for the site and click again.

* *Example:* Save Canvas, then Export HTML
* *You should see:* A new window opens with a page titled Personalized Page.

## Launch It

- Sell a personalized outreach pack: one branded template plus an exported page per prospect.
- Use Discover from website (needs sign-in) to import a client's logo and photos so pages look like their brand.
- Offer refreshes with new offers by editing the base text once and re-exporting.
- Use only contact details people would expect you to have, and keep an HTML backup.

## Exercises

- Easy: Build a Heading and Text with {{firstName}} and {{company}} and preview one contact. Success: the canvas shows their real name and company.
- Medium: Build a Landing Page and preview it with two contacts, then Export HTML for one. Success: the exported page shows correct details.
- Hard: Make three contacts with different pain points, a page using four tokens, and export all three. Success: three pages that each read as written for that person.

---

## Reference

## What it is

Personalizer is a visual canvas editor. You add elements (Heading, Text, Image, Button, Form, Video, Spacer, Container) from the left sidebar, position them freely, and type tokens like {{firstName}} or {{company}} into text and link fields. Choose an Active Contact and the canvas shows the page with that person's details filled in; Preview Personalized refreshes it and Export HTML produces a standalone page. A Personalization hub in the sidebar holds client profiles, an asset library, AI Assist and website discovery. Content sent from other studios arrives as a Source panel with a Return button. The top bar also has Personalize (the personalization window, also used by the Personalize buttons in other studios), Video Pages and Record a video. The personalization window opens in Simple Mode with four steps (Find your business, Your video, Personalize, Preview and approve), and an Advanced Editing toggle adds the tabs Client, Assets, Full Body Recast and Overlays & Create. Its result view has Prompt, Images or Videos, and (when your words contain {{tokens}}) an Email tab that builds one merge-tag link for an email campaign.

**Best for:** Marketers, agencies and freelancers who need many personalized variants of one page or creative, each filled with a contact's or client's own name, company, logo and offer.

## When to use it

- You want one landing page or creative that shows a different name, company or offer per contact.
- You want to preview how a page looks for a specific contact before sending.
- You received content from another studio and want to personalize it.
- You need a quick standalone HTML export of a designed page.
- You want to store client profiles and brand assets once and reuse them.

## Key features

- Canvas with 8 element types: Heading, Text, Image, Button, Form, Video, Spacer, Container
- Canvas size presets: Blank 1280x720, Landing Page 1280x800, Email 600x800, Social Post 1080x1080, Story 1080x1920, Banner 728x90, plus custom W and H with Apply Size
- Token chips such as {{firstName}} that insert into the selected element
- Active Contact dropdown (default - None -) to preview with real contact data
- Preview Personalized and Export HTML actions
- Save Canvas and Load Canvas (stored in your browser, with an integrity check)
- Properties panel per element (position in percent, size in pixels, text, source URL, link URL, colors, fonts)
- Upload image... / Replace asset... stored in your Asset Library
- Personalization hub: client profiles, asset library, AI Assist, Discover from website
- Source panel with Return to <studio> and Dismiss Source for content sent from other studios
- Delete or Backspace removes the selected element
- Drag tiles onto the canvas, move and resize elements, double-click text to edit, × button to delete.
- Clear Canvas button with a confirmation prompt.
- Social profile tokens such as {{social.linkedin.url}} from the active profile.
- Personalize and Video Pages buttons in the top bar (Video Pages opens the landing page picker with your newest video or picture).
- Record a video button: opens the Recorder studio.
- Personalization window: Simple Mode in four steps with an optional free Captions panel in Step 3, or Advanced Editing.
- Email tab: one merge-tag link for Mailchimp, Klaviyo, HubSpot and other providers, with recipient id, UTM, a checklist, an email snippet and one link per saved lead.
- Optimize assets (Step 1): finds duplicate, blurry and small pictures, likely logos and products and a suggested brand palette, with product crop and optional text reading, all on this device.
- Check my video (Step 2): scene changes, sharpness, brightness, loudness, clipping and silent pauses, plus one-click Fix audio, Voice clarity, Improve video and background looks.
- Follow the subject: tracks the main person or object so the crop follows it and overlays move out of its way, with Undo and approval for layers you placed or locked.
- One-click fixes and Final checks (Step 4): fixes for placement, readability, cropping, audio and assets, a checklist that says what was verified, safe-zone guides for social apps, and a block on unfilled {{tokens}}.
- Captions tools: translate captions keeping their timing and the original, find words, suggested chapters, highlights and cuts, with captions that stay off the subject.

## Modes

- **Canvas editor**: Free-form page building with tokens. Use it for: Personalized landing pages and creatives.
- **Personalization modal (other studios)**: Prompt and asset personalization for generated images and videos. Use it for: Client-specific versions of demos.

## Every feature, one by one

### Element palette

Click Heading, Text, Image, Button, Form, Video, Spacer or Container in the sidebar to add that element. A toast says 'Added <name>'. New text elements start with the text 'Double-click to edit text. Use {{token}} for personalization.'

**Why use it:** Builds the page layout.

**You need:** None.

**Watch out:** Spacer and similar elements do not support tokens.

### Canvas size

Pick a preset (Blank, Landing Page, Email, Social Post, Story, Banner) or type W and H and click Apply Size. If a field is empty it falls back to 1280 by 720.

**Why use it:** Match the page to where it will be used.

**You need:** Optional width and height in pixels.

**Watch out:** None stated.

### Tokens

Tokens are placeholders in double curly braces. The chips in the sidebar cover names (firstName, lastName, fullName), company (company, companyName), title, email, location, industry, companySummary, painPoint, product, service, interest, buyingSignal, tone, brandColor, logoUrl, avatarUrl, image tokens (productImageUrl, brandImageUrl, ctaImageUrl, firstFrameUrl, lastFrameUrl), social links (github, linkedin, twitter, website) and business fields (businessName, businessPhone, productService, offer, ctaHeadline, callToAction, brandDescription). Select an element and click a chip, or type the token yourself. Older labels like {{First Name}} also still work.

**Why use it:** One design, many personalized results.

**You need:** A selected element and a contact with data.

**Watch out:** If no element is selected you get 'Select an element first'; some element types give 'This element type does not support tokens'. Without a contact you see 'No contact selected - showing base content'.

### Active Contact and preview

The Active Contact dropdown lists your saved profiles. Choosing one fills tokens with that contact's data. Preview Personalized refreshes the view and shows 'Preview updated'.

**Why use it:** Check the result for each recipient.

**You need:** At least one saved contact profile.

**Watch out:** Empty token values may stay blank or show the base text.

### Export HTML

Export HTML opens the personalized page in a new window as a standalone page titled Personalized Page.

**Why use it:** Share or host the page elsewhere.

**You need:** A built canvas.

**Watch out:** If the browser blocks the window you see 'Popup blocked - please allow popups for this site'.

### Save Canvas / Load Canvas

Save Canvas stores your elements and size in this browser and says 'Canvas saved'. Load Canvas restores it ('Canvas loaded'). The saved data has a checksum so damaged data is rejected.

**Why use it:** Continue later on the same browser.

**You need:** None.

**Watch out:** Saved only in this browser (local storage); not shared across devices. Messages: 'Save failed - storage may be full', 'No saved canvas found', 'Saved canvas appears corrupted', 'Saved canvas integrity check failed', 'Failed to load canvas'.

### Properties panel

Selecting an element shows '<type> Properties' with X (%), Y (%), Width (px), Height (px), plus Text, Source URL, Link URL, Background, Color, Font Size, Font Family and Font Weight where they apply, and 'Tokens in this element' listing detected tokens. X and Y are limited to 0-95 percent and width and height to at least 40.

**Why use it:** Fine tune each element.

**You need:** A selected element.

**Watch out:** If nothing is selected: 'Select an element to edit its properties.'

### Image upload

On an Image element, Upload image... stores the file in your Asset Library so it can be reused across studios without re-uploading (hint: 'Stored in your Asset Library - reused across studios without re-uploading.'). The button then reads Replace asset...

**Why use it:** Use your own logos and photos.

**You need:** An image file.

**Watch out:** If the upload fails the button shows an error message or 'Upload failed'.

### Personalization hub

At the bottom of the sidebar. It holds client profiles ('No client profile yet. Create one to personalize every studio render.'), an asset library with categories such as Person, Logo, Product, Brand, First frame and Last frame, an AI Assist box (placeholder: describe the edit, e.g. 'remove the background and brighten the logo') and 'Discover from website', where you paste a website URL to import its images.

**Why use it:** Reuse client data and brand assets everywhere.

**You need:** Optional: client details, website URL.

**Watch out:** Website discovery needs sign-in ('Sign in to run website discovery'). Messages include 'Enter a website URL to discover its images.', 'The discovery service is busy - try again in a moment.', 'Discovery timed out. The site may be too slow - try again.', 'No assets found on that page.'

### Source handoff from other studios

When another studio sends content here, a Source section lists the fields. Return to <studio> goes back, and Dismiss Source clears it ('Source content dismissed').

**Why use it:** Move generated content into personalization and back.

**You need:** Content sent from another studio.

**Watch out:** Handoff lives only in the current tab (session storage). A bad route shows 'Invalid return route'.

### Personalization modal in other studios

Personalize buttons in other studios open a full-screen modal. It opens in Simple Mode with four steps: Find your business, Your video, Personalize and Preview and approve. The Advanced Editing button switches to the tabs Client (Find business, Profile), Assets (Your assets, Found on website, Business content), Full Body Recast, and Overlays & Create (Overlays, Prompt, Output & engine); the same button then reads Simple Mode. You can pick Me, My Business or Client, save a client ('Save Client' or 'Update Client'), write a prompt and click Personalize Prompt, then generate. Output choices include Prompt, Video or Image, and Everything (prompt plus media plus assets plus CTA). Modes include Face Only, Full Presenter, Recreate For Client and Complete Personalization for video, and Keep This Design, Replace Face, Replace Person, Recreate For Client and Complete Personalization for images. The Engine section offers SmartVideo Recommended plus aspect ratio, resolution, quality and duration selectors.

**Why use it:** Turn a demo or creative into a version for a specific business.

**You need:** Business or client details and assets.

**Watch out:** Results show Original and Personalized side by side; failures say 'We Could Not Complete This Personalization' while keeping your inputs.

### Place, move, resize and delete elements

Besides clicking an element in the sidebar, you can drag its tile from the sidebar onto the canvas (a dashed outline shows the drop area) and it lands where you let go. Click an element to select it (it gets a highlighted outline and its Properties panel opens). Heading and Text elements are edited right on the canvas: double-click and type. Selected or hovered elements show a small red × button at the top-right corner to delete them, and pressing Delete or Backspace removes the selected element (toast "Element deleted") unless you are typing in a field. Where the drag library loads, elements can be dragged to move them and pulled by their right or bottom edge to resize them (never smaller than 40 px).

**Why use it:** Lay out the page by hand instead of typing numbers.

**You need:** None

**Watch out:** Dragging and edge-resizing depend on a helper script loading; if it is missing you can still place elements and set X, Y, Width and Height in the Properties panel. Dragged positions are limited to 0-95 percent of the canvas.

### Clear Canvas

The "Clear Canvas" button in the Actions group removes every element after you confirm "Clear all elements from the canvas?".

**Why use it:** Start a fresh layout quickly.

**You need:** Confirm the prompt

**Watch out:** It clears the canvas on screen. A canvas you saved earlier with Save Canvas stays in your browser until you save over it.

### Social profile tokens

When the active profile has social profiles (for example LinkedIn or GitHub), extra token chips appear below a divider in the Tokens list, one for each platform and field: {{social.<platform>.username}} and {{social.<platform>.url}}. The chip tooltip reads for example "Linkedin url". Click one with an element selected to add it, like any other token.

**Why use it:** Insert a contact's own social handle or link into a page or button.

**You need:** A profile with social profiles saved

**Watch out:** The chips only appear for profiles that have social profiles. If no element is selected the toast says "Select an element first"; elements without text, link or image fields say "This element type does not support tokens".

### Personalize and Video Pages buttons

In the top bar, Personalize (its label becomes the first name of your active contact) opens the personalization window. Next to it, Video Pages (tooltip 'Put this video or picture on a landing page') opens the landing page picker with your newest video or picture already loaded: the latest one made in this session, otherwise the newest in your generation history. The Personalizer has no finished video of its own to pass, so it never sends the canvas.

**Why use it:** Turn something you already made into a landing page without leaving the Personalizer.

**You need:** A video or picture made earlier (in any studio) for Video Pages; a contact for Personalize.

**Watch out:** Video Pages uses your newest creation, not what is on the canvas. If you have never made anything, the picker starts from its upload chooser.

### Record a video

The 'Record a video' button in the top bar (tooltip 'Open the Recorder to record your screen and camera') opens the Recorder studio (#/recorder) as an ordinary page. There you record, edit and export a video.

**Why use it:** Make a video for your page or email without leaving the app.

**You need:** Camera, microphone or screen permission in the Recorder.

**Watch out:** It only opens the Recorder: the exported video is not sent back to the canvas. 'Use this video' appears only when the Recorder is opened from Video Outreach, so download the export and add it yourself (for example as a Video element's Source URL).

### Simple Mode steps in the personalization window

Step 1 'Find your business' takes a business name, website, type or city and finds its assets (logo, social links); 'Find business assets' reads the website. Step 2 'Your video' picks a demo video or your own ('Use this video'; an uploaded video stays in this browser preview). Step 3 'Personalize' sets the Headline, Call to action and Business name, 'Shade behind text' and 'Personalize automatically', and has the optional Captions panel. Step 4 'Preview and approve' shows the preview; after 'Approve this personalization' you can 'Render branded video', set 'Opening and closing scenes', 'Remove branding' and 'Also export other shapes'.

**Why use it:** Get a branded, personalized video in four guided steps.

**You need:** A business (name or website) and a video.

**Watch out:** Step 1 says 'Pick or enter your business to continue.' until a business is chosen. Step 2 says 'Choose a video to brand.' until a video is chosen.

### Captions (optional) in Step 3

Step 3 has a 'Captions (optional)' panel marked 'Free · no credits'. 'Open Caption Studio' opens the on-device Caption Studio on your video; apply it with 'Use these captions in the video'. Once captions exist the button reads 'Edit in the Caption Studio' and you can 'Download .srt', 'Download .vtt', 'Download .txt' or 'Download .ass', 'Copy text', 'Remove captions', and 'Move them clear' when the captions cover other text. You can keep editing them in Step 4.

**Why use it:** Add animated captions now, without leaving the window or paying credits.

**You need:** A video with speech (or your own subtitles).

**Watch out:** Captions are made on your device from the video's speech; without a video it says 'Add a video first. The Caption Studio writes captions from its speech.' A project keeps at most 200 caption lines; extra lines are left out and it tells you.

### Email tab and merge-tag links

When the personalized result contains {{tokens}}, the result window has an Email tab. Paste your published video's link under 'Video link' (remembered in this browser), pick the 'Email provider' and 'Copy link': you get one link with your provider's merge tags (for example firstName and company) that the provider fills in for each recipient when it sends. The list has Mailchimp, ActiveCampaign, Klaviyo, HubSpot, Constant Contact, Brevo, MailerLite, Kit, GetResponse, Campaign Monitor, Salesforce Marketing Cloud, AWeber, Drip, Zoho Campaigns and 'Custom (your own format)' (set 'Starts with', 'Ends with' and optional field names such as firstName=FirstName), plus 'More providers (not checked)'. 'Preload video' can be switched off. 'Campaign options' has a 'Recipient id tag (to see views per recipient)', a 'Campaign name for analytics (UTM, optional)' and 'Put email and phone in the link (they will be visible in the URL)'. A 'Before you send' list checks the recipient id, that every token has a field in your provider, that every token has a fallback (write {{d firstName "there"}}) and offers 'Preview as a recipient ↗'. 'Email snippet' gives HTML with a picture or button that opens the video (optional poster image URL) with 'Copy snippet'. 'One link per saved lead' loads your saved leads ('Load saved leads') and 'Download CSV (N)' saves personal-links.csv with a link per lead.

**Why use it:** Send one personalized video to a whole email list from your own email tool.

**You need:** A published video link (https), a personalized result with {{tokens}}, and an email provider.

**Watch out:** Without tokens it says to use {{tokens}} such as {{firstName}}. Image tokens cannot be merge tags and are left out. Providers under 'More providers (not checked)' are not checked against their own docs: send yourself a test. Email and phone are left out of the link unless you tick the box. The link must point to a page that reads token values from the link. Saved leads need sign-in ('Sign in to use your saved leads.'). When the sender has stored a recipient's details, the watch page looks them up from the recipient id instead of the address.

### Optimize assets, duplicates and brand colours

In Step 1, 'Optimize discovered assets' checks the found pictures on your device and lists near-duplicates, blurry or small ones, likely logos and products, and a suggested brand palette. Nothing changes until you choose: 'Hide duplicates' only hides them (Restore all brings them back), 'Use these brand colours' asks before replacing your colours, and 'Assign best pictures to the video' only fills empty slots. 'Detect product' and 'Crop to product' add a cropped copy and keep the original; Advanced adds 'Crop by hand'. 'Read text' reads words in a picture after you agree to a one-time download; prices and offers must be ticked as accurate before they can be copied.

**Why use it:** Pick the best pictures quickly without losing any original.

### Check my video, audio and pauses

In Step 2, 'Analyze video' samples frames and the sound on your device and reports scenes, sharpness, brightness, loudness, clipping and long pauses. 'Fix audio' only lowers a clipping sound, 'Voice clarity' makes a cleaner voice track (low-cut, presence and even levels, not AI noise removal) and 'Undo' restores the original, 'Improve video' applies a gentle look over a neutral one, and 'Blur / Brand colour / Brand gradient' use the in-browser background removal. Pauses are suggestions only: nothing is cut, and you can copy or download the list. 'Time overlays to scenes' times only overlays you have not timed yourself.

**Why use it:** Catch distorted sound, soft footage and dead air before you approve.

### Follow the subject

'Track the subject' finds the main person or object in sampled frames with a free on-device detector (it asks before downloading it) and shows how many frames it was found in. 'Make the crop follow the subject' moves the crop of narrow video shapes, and 'Keep overlays clear of the subject' adds keyframes that move overlays away. Locked, hand-placed or already keyframed layers are only changed if you tick them in Advanced, and Undo restores everything. The crop is re-planned for each shape when you change shape or export other formats.

**Why use it:** Keep faces and products visible in 9:16, 1:1 and 4:5 versions.

### One-click fixes, final checks and safe zones

Step 4 has 'One-click fixes' for placement, readability, cropping, audio and assets with 'Fix all safe issues', 'Review all' and one Undo; a fix whose check was not run says 'not checked'. 'Final checks' lists what was verified, flags overlays that cover the subject or text inside a picture, and blocks Approve and export while a raw placeholder such as {{firstname}} remains; you choose the replacement text. 'Show guides for' draws a social app's covered area on the preview, as an estimate, and Advanced lets you adjust the margins.

**Why use it:** Publish with nothing hidden under app buttons and no raw placeholders.

## How to use it

1. Pick a canvas size.
2. Add elements from the palette.
3. Insert tokens into text or link fields.
4. Choose an Active Contact.
5. Click Preview Personalized.
6. Click Save Canvas and then Export HTML.

## Inputs

- **Active Contact** (optional): Which saved profile fills the tokens.
- **Canvas size** (optional): Width and height in pixels.
- **Tokens** (optional): Placeholders like {{company}} in text or URL fields.
- **Image file** (optional): Uploaded to your Asset Library from an Image element.
- **Website URL** (optional): Used by Discover from website to import images.

## What you get

- Standalone HTML page (Export HTML)
- Saved canvas in the browser
- Personalized prompts, images or videos (from the personalization modal in generative studios)

## Example workflows

### Personalized landing page

1. Choose the Landing Page preset.
2. Add a Heading with 'Hi {{firstName}}'.
3. Add Text mentioning {{company}}.
4. Add a Button linking to your offer.
5. Pick an Active Contact and click Preview Personalized.
6. Click Export HTML.

### Brand-based personalization

1. Open the Personalization hub.
2. Use Discover from website with the client's URL.
3. Import the logo and photos.
4. Drop the logo into an Image element and export.

## Use cases

### Cold outreach page

A page per prospect with their company and pain point.

1. Create tokens for company and painPoint.
2. Preview each contact.
3. Export HTML.

**Result:** One HTML page per contact.

## Limits to know about

- **Local-only save**: Clearing browser data loses the canvas. Workaround: Export HTML when finished.
- **Popup blocked**: Export HTML window does not open. Workaround: Allow popups for this site and click again.

## Troubleshooting

- **Preview shows no personal details** Why: No contact is selected or the profile lacks that field. Fix: Pick a contact and fill in the missing field.
- **Element cannot be moved off the edge** Why: X and Y are limited to 0-95 percent. Fix: Use width and height to resize instead.

## FAQ

**What are tokens?**

Placeholders written like {{firstName}} that are replaced with a contact's real details when you preview or export.

**Where is my canvas saved?**

Save Canvas stores it in your browser. It is not synced to other devices.

**How do I delete an element?**

Select it and press Delete or Backspace; you will see 'Element deleted'.

**What canvas sizes are available?**

Blank 1280x720, Landing Page 1280x800, Email 600x800, Social Post 1080x1080, Story 1080x1920 and Banner 728x90, or any custom size.

## Tips

- Keep a few sample contacts so you can flip between them while previewing.
- Use short, clear tokens like {{company}} in headings.
- Save before you leave the page.
- Preview with at least two different contacts.
- Export HTML as your backup copy.
- Reuse uploaded images through the Asset Library.

## Related studios

- **Lead Finder**: Finds the businesses to personalize for Move there when: You do not yet have prospects.
- **Find My Brand**: Pulls brand assets from a website Move there when: You only need logos and photos.
- **Website Builder**: Full site building Move there when: You need multiple pages.
- **Timeline Editor**: Multi-track timeline for editing and rendering your videos, with built-in AI tools.
- **Smart Video Viral**: Continuously refreshed feed of trending AI prompts from X - copy any prompt into your studio and create.
- **Library**: Everything you generated and uploaded, in one place.
