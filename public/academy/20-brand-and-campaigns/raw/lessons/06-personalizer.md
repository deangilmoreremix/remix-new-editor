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

Personalizer opens the personalization window, where you make a video for one business at a time. Simple Mode has four steps: Find your business, Your video, Personalize, and Preview and approve. Advanced Editing adds the Client, Assets, Full Body Recast and Overlays & Create tabs. Many tools run free on your device; actions that use AI say 'uses credits' before they run. Hover any control for a short explanation, or press the ? button in the header for a searchable list of every feature.

**Best for:** Marketers, agencies and freelancers who make many versions of one video, each with a business's own name, logo, colours and offer.

## When to use it

- You want one video to show a different business's name, logo, colours and offer.
- You want to check a video for soft focus, low sound or long pauses before sending it.
- You want captions, a translation or an audio mix on the video.
- You need to approve a finished version and download it or share it by email merge link.
- You want to see every feature the window offers in plain words.

## Key features

- Find your business
- Optimize assets
- Choose and check your video
- Personalize
- Captions and audio
- Remove branding
- Video shape
- Fix and approve
- Download video
- Advanced editing and help
- Create with or without AI
- Full Body Recast
- Email merge links
- Business discovery in the personalization modal: Quick, Deep or Complete profile, a 12-category checklist, and a review panel where every fact shows its source page and nothing is used until you click it
- Prepare from the website: tick the products or services a video is about and apply their own photos, headline, call to action, offer and brand colors in one step, with undo
- Bulk business plans: one sourced plan per business for the video you picked (photos from that business's own pages, what is missing), exportable as CSV; nothing is applied or generated
- Website discovery depth in the personalization window: Quick, Deep or Complete profile, a 12-category checklist, live partial results and Cancel (Deep and Complete use the shared Scrapling worker)
- Business overview and profile panel: identity, brand, products, services, locations, marketing proof and readiness in one place, every fact with its source page and a Use button
- Prepare this video from the website: tick products or services, then apply sourced logo, photos, colors, headline, CTA, intro and outro suggestions in one click, with Undo
- Brand fonts: a discovered font is matched to the nearest bundled font and can be applied to headlines, CTA, captions and titles (preview and export use the same embedded font)
- Tone-aware wording: pick or confirm a brand tone and the suggested headlines, CTA, script lines and captions change with it; nothing is invented
- Spoken lines from the business facts, added to the audio mix as a voiceover, plus an optional lip-sync step that uses MuAPI credits and only starts after you confirm
- Bulk campaigns of 30, 100, 250 or 500 businesses with a server queue, per-business photo picks, readiness, review, retry and approvals that follow your account across devices
- Source video picker in Advanced mode, the same one as Simple mode, with a notice of which of your choices a newly chosen video cannot show
- Recommended videos for the business: ranked existing demos with the reason, from the exact niche down to general-purpose business videos
- Dub the chosen video into another language (178 languages) with the provider's translate model: speech translated, voice cloned and lips matched, only after a cost note and a confirmation, with Undo
- Text styling and arrange tools in Advanced Editing: letter and line spacing, upper/lower/title case, text opacity, outline, shadow, gradient and a rounded text background box, a manual font size with a fit-text switch, a nine-point text anchor, and align, distribute, match-size, fit-text and automatic layout tools for the layers you select
- Customer reputation panel: paste reviews or import a CSV, see an indicative sentiment summary with evidence quotes and nine written outputs
- Free AI (on this device): summaries, classification, sentiment, marketing copy, proposals, business reports, voiceover and captions in your browser, after you agree to a small model download
- Brand and visual tools in the thumbnail designer: brand colour roles from a logo and photos, image optimization with an EXIF report, nine marketing graphic templates and nine video templates

## Modes

- **Simple Mode**: Four guided steps from finding the business to approving the video. Use it for: Most videos.
- **Advanced Editing**: Adds the Client, Assets, Full Body Recast and Overlays & Create tabs. Use it for: Full control; your choices carry over when you switch.

## Every feature, one by one

### Find your business

Step 1. Search by name and city, or paste a website with Find My Brand. The window collects the logo, photos, colours and social links, and you review them before anything is used.

**Why use it:** Gets the business's own material into the video.

**You need:** A business name and city, or a website.

**Watch out:** Search uses public map data; website reading uses the public page.

### Optimize assets

Checks on your device for duplicates, blurry or small pictures and likely logos, and suggests brand colours. Nothing changes until you choose.

**Why use it:** Tidies what was found.

**You need:** Found pictures.

**Watch out:** Free; runs on your device.

### Choose and check your video

Step 2. Pick the clip, then Check my video to find scene changes, soft focus, brightness, loudness, clipping and long pauses.

**Why use it:** Finds problems before you personalize.

**You need:** A video.

**Watch out:** Free and on-device; it reports and does not edit the clip.

### Personalize

Step 3. Edit each layer's text, picture and shape and the preview updates straight away. Save this look reuses the colours and fonts on another video.

**Why use it:** Makes the video specific to the business.

**You need:** Layer text and pictures.

**Watch out:** Saved looks live in this browser.

### Captions and audio

Caption Studio adds captions on your device, translation keeps their timing, and the audio mix sets voice, music and original sound levels.

**Why use it:** Makes the video readable and balanced.

**You need:** Captions or an audio file (MP3, M4A, WAV, OGG or AAC).

**Watch out:** Free; no credits.

### Remove branding

Uses AI to erase an existing logo or watermark from a clip that carries one. It uses credits, the window asks you to confirm first, and your original is kept.

**Why use it:** Cleans a clip that already shows someone else's logo.

**You need:** A video.

**Watch out:** Uses credits. Clips with no logo do not need it.

### Video shape

Step 4. Choose 16:9, 9:16, 1:1 or 4:5 to match where it will be posted: wide for YouTube, tall for Reels, TikTok and Shorts.

**Why use it:** Fits the video to the platform.

**You need:** None.

**Watch out:** Changes the shape of the output.

### Fix and approve

Fix all safe issues applies every low-risk fix at once, with one Undo. Approve marks this version as final.

**Why use it:** Finishes the video with a clear sign-off.

**You need:** None.

**Watch out:** Changing anything after approval asks you to approve again.

### Download video

Saves the finished video file from your browser.

**Why use it:** Gets the file out of the window.

**You need:** An approved video.

**Watch out:** The file is saved from this browser.

### Advanced editing and help

Advanced Editing opens every tab. The ? button opens a searchable list of every feature, and Show me jumps to its step.

**Why use it:** Gives full control and a way to find any feature.

**You need:** None.

**Watch out:** Your choices carry over when you switch modes.

### Create with or without AI

Create without AI renders your overlays, text and assets on the chosen video in this browser for free. Generate with AI uses credits to change people or scenes.

**Why use it:** Chooses between a free render and an AI change.

**You need:** A video.

**Watch out:** AI generation uses credits.

### Full Body Recast

Replaces the person in a video with someone from your photos. The credit notice is shown before it runs and the original video stays selectable.

**Why use it:** Swaps in a different presenter.

**You need:** A video and photos of the person.

**Watch out:** Uses credits.

### Email merge links

The Email tab gives paste-ready text and an image with one merge-tag link that works in Mailchimp, Klaviyo, HubSpot and others.

**Why use it:** Shares each person's own version by email.

**You need:** An approved video.

**Watch out:** The window does not send email; you paste the link into your email tool.

### Business discovery depth

In the personalization modal, Find My Brand and the Business Finder offer Quick, Deep and Complete profile discovery. Deep and Complete use a shared cloud crawler to read more pages and return products, services, offers, testimonials, FAQs, opening hours and brand details, each with the page it came from. Facts that are expired or have no end date are flagged. The crawler is free software; hosting it still has a cost.

### Prepare from the website

After a business is found, the Personalize step can propose what to place on the video: the photo for each selected product or service, a headline, a call to action, the offer, brand colors and the end screen. Each line says why it was proposed and links its source. You choose what to apply, and you can undo it. Spokesperson photos are only listed for review and are never selected for you.

### Website discovery depth

In Find your business, Quick uses the existing lightweight discovery, Deep crawls more pages (products, services, team, locations, offers, reviews, FAQs, events) and Complete profile collects everything. Pick the categories to search; with none ticked everything is searched. Results appear while it runs and can be cancelled.

**Why use it:** Gets products, services, photos and facts for a business without typing them.

**You need:** The business website address. Deep and Complete need you to be signed in.

**Watch out:** Discovery only reads public pages and respects robots.txt. It reports what a site publishes; a site that publishes no prices or reviews returns none. Deep and Complete need the shared Scrapling worker to be deployed and reachable.

### Prepare this video from the website

A plan of sourced suggestions for the chosen video: logo, product and service photos, backgrounds, colors, headline, offer, CTA, opening and closing scenes and script lines. Tick what you want and press Apply selected; Undo restores what was there. Manual choices are never overwritten without asking.

**Why use it:** Fills the video's slots from the business in one step instead of applying facts one at a time.

**You need:** A finished website discovery and a chosen video.

**Watch out:** Suggestions only; offers past their end date are hidden, testimonials and opening hours need your confirmation, and a spokesperson is always chosen by you.

### Lip sync for a spoken line

After a spoken line is in the audio mix, 'Match lips to this speech' sends the speech and your hosted video to the premium lip-sync model on your MuAPI account and brings the result back into the preview with an undo.

**Why use it:** Makes the speaker's lips follow the personalized audio.

**You need:** A voiceover in the audio mix, a video at a public https address, and your MuAPI key.

**Watch out:** Uses credits and uploads the speech audio (a copy is kept in the Asset Library). Nothing starts until you tick the confirmation and press Start. Stop waiting cannot recall a job the provider already accepted. Dubbing into another language is a separate step (see 'Dub the video into another language').

### Bulk campaigns and approvals

Choose 30, 100, 250 or 500 businesses; the queue discovers each one, picks its own photos and shows a readiness count of the details found. Review, approve, retry failed ones, and your approvals are saved to your account so they appear on your other devices; two devices that disagree are asked which to keep.

**Why use it:** Prepares many businesses from one source video without opening each one.

**You need:** A list of businesses with websites and a signed-in account.

**Watch out:** Preparing does not generate any paid video or send any message. The sizes are limits, not measured speeds.

### Dub the video into another language

'Dub this video into another language' sends your hosted video to the premium translate model on your MuAPI account. It translates the speech, clones the voice and matches the lips in one step, and the dubbed video replaces the one in the preview with an Undo.

**Why use it:** Reach customers in their own language without re-recording the video.

**You need:** A video at a public https address (up to 120 seconds), a language from the list, and your MuAPI key.

**Watch out:** Uses credits; the note shows the provider's estimate when it has one and never an invented price. Nothing starts until you tick the confirmation and press Start. Stop waiting cannot recall a job the provider already accepted. Check names, numbers and pronunciation before you approve it. Not yet run against the real provider.

### Customer reputation and sentiment

Paste reviews (separated by a blank line, or one per line) and press 'Analyse pasted reviews', or use 'Import reviews CSV'. 'Clear imported' removes them. Reviews the business published on its own site are included when found. Tabs give nine outputs: reputation report, satisfaction assessment, complaint summary, improvement plan, retention recommendations, reputation proposal, review response templates, testimonial video script and testimonial graphic text. Each carries a label (Indicative, Suggestions or Template) and quotes the reviews it rests on.

**Why use it:** Turn a pile of reviews into a clear picture and ready drafts for a client.

**You need:** Reviews you paste or import.

**Watch out:** Sentiment is scored with a simple word-based method (VADER), so it is indicative only and can miss sarcasm or context. Pasted and imported reviews stay on your device. Reviews are only quoted in the video script and graphic text when you tick 'permission to quote' for that review. Review-response templates are drafts to edit.

### Free AI (on this device)

A section where a small AI model runs in your browser for summaries, classifying, sentiment, marketing copy, a proposal, a business report, a voiceover (.wav) and captions from an audio or video file (.srt). The first time, a card asks before downloading the model ('Download and use'), shows progress and can be cancelled; 'Release memory' frees it.

**Why use it:** Draft text and captions without a paid AI account or sending your content to a hosted service.

**You need:** A browser and device able to run the model; for captions, an audio or video file.

**Watch out:** Drafts come from a small model: always review them. If your device cannot run it, or you decline the download, the tasks fall back to built-in rules and still work. The download is kept on your device for next time.

### Brand and visual tools

In the thumbnail designer, an asset-tools section adds: Brand palette (colour roles from a logo and hero images with contrast-checked text colours), Image optimizer (EXIF metadata report, resize and compress advice, before and after export), nine marketing graphic templates (social post, ad creative, product promo, service promo, testimonial, before and after, statistic, website mock-up, sales slide) in several sizes exported as PNG, and nine video templates (such as business intro, competitor comparison, business statistics, proposal and infographic) previewed in the browser with MP4 and email GIF export.

**Why use it:** Make consistent branded graphics and short videos for a prospect or client.

**You need:** A logo or photos for the palette; text and images for templates.

**Watch out:** Statistics must be marked as fact (with a source) or estimate. The testimonial template needs you to confirm permission to quote. Video export is made in your browser and can be slow on a weak device.

## How to use it

1. Open the window with the Personalize button.
2. Step 1: search for the business or paste its website, then pick its assets.
3. Step 2: choose the video and run Check my video.
4. Step 3: personalize the layers, captions and audio.
5. Step 4: choose the video shape, apply the safe fixes and approve.
6. Download the video or copy the email merge links.
7. Optional: open the customer reputation panel, paste or import reviews and read the nine outputs.
8. Optional: use Free AI (on this device) for drafts, agreeing to the small model download first if you want it.
9. Optional: in the thumbnail designer, open the brand and visual tools for palette, image, graphic and video templates.

## Inputs

- **Business search** (optional): A business name and city, or a website to read.
- **Video** (optional): The clip you personalize.
- **Audio file** (optional): An MP3, M4A, WAV, OGG or AAC file to add.

## What you get

- A personalized, approved video you can download
- Email merge-tag links for Mailchimp, Klaviyo, HubSpot and others
- Captions, translations and audio mixes applied to the video
- Nine reputation outputs (reports, plans, response templates, testimonial script and graphic text)
- On-device AI drafts, voiceover (.wav) and captions (.srt)
- Brand colour roles, optimized images, marketing graphics (PNG) and business videos (MP4 or GIF)

## Example workflows

### A video for one business

1. Search the business by name and city.
2. Run Optimize assets and pick the logo and photos.
3. Check my video.
4. Personalize the layers and add captions.
5. Choose the video shape, apply Fix all safe issues and Approve.
6. Download video.

## Use cases

### Outreach video per prospect

One video with each prospect's name, logo and colours.

1. Find the business.
2. Personalize the layers.
3. Approve and download.

**Result:** One approved video per business.

## Limits to know about

- **On-device checks are estimates**: A check can miss a subject or mishear speech. Workaround: Watch the preview and fix anything it missed.
- **Approval resets on change**: Changing anything after you approve asks for approval again. Workaround: Make your edits first, then approve.

## Troubleshooting

- **Captions look wrong to me but not in the saved video** Why: Caption controls change only what you see in the player. Fix: Use Reset captions to return to the project design.

## FAQ

**Does it cost credits?**

Most tools run free on your device. Actions that use AI, such as Remove branding, say 'uses credits' and ask you to confirm before they run.

**Can I undo the safe fixes?**

Yes. One Undo reverses Fix all safe issues.

**Where do I see every feature?**

Press the ? button in the window header for a searchable list with a Show me button that jumps to the step.

**Are reviews sent anywhere?**

Pasted and imported reviews are analysed on your device. Nothing is sent to a hosted AI for the sentiment.

**How accurate is the sentiment?**

It is indicative only. It uses a word-based method (VADER) and can misread sarcasm, mixed reviews or slang, so check the evidence quotes.

**Why does Free AI ask to download something?**

It runs a small model in your browser. It asks first, can be cancelled, and without it the tasks use built-in rules.

**Can I quote a customer in a testimonial video?**

Only when you tick 'permission to quote' for that review. Get the customer's agreement first.

## Tips

- Hover a control for a quick explanation.
- Run Check my video before you personalize.
- Approve last: changing anything afterwards asks for approval again.
- Review what was found before using it.
- Watch the preview after applying Fix all safe issues.
- Choose the video shape for where it will be posted.

## Related studios

- **Lead Finder**: Finds the businesses to personalize for Move there when: You do not yet have prospects.
- **Find My Brand**: Pulls brand assets from a website Move there when: You only need logos and photos.
- **Website Builder**: Full site building Move there when: You need multiple pages.
- **Timeline Editor**: Multi-track timeline for editing and rendering your videos, with built-in AI tools.
- **Smart Video Viral**: Continuously refreshed feed of trending AI prompts from X - copy any prompt into your studio and create.
- **Library**: Everything you generated and uploaded, in one place.
