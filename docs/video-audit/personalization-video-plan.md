# Personalization modal launch video: plan and draft script

One narrated video, about 14 minutes finished (about 11.8 minutes of narration at the 12% sped-up pace, plus footage-led chapters and pauses). Message: personalization is free and runs in your browser, and AI is
used only when you choose it, on your own key or account. Source: code audit of
`src/features/personalization/shared/personalization/` (read from code, not run). Items marked CHECK are
unverified and stay off camera or get a soft wording until someone confirms them.

## Free vs AI (on-screen labels)

| Feature | Label | Notes |
|---|---|---|
| Find businesses by niche, location, radius | FREE | OpenStreetMap; rate limited |
| Find My Brand (read a website's logo, photos, socials) | FREE | Static page read; copy says nothing is generated or charged. CHECK: no AI path found, not run |
| Free background removal (Add all cutouts, per-image Remove BG, presenter cutout) | FREE | On-device model (BG0); nothing leaves the device. One-time model download with a consent prompt |
| Find the business's social media profiles (Facebook, Instagram, LinkedIn, YouTube, TikTok) | FREE | "Social media found" panel, from the site and contacts we read; social-only businesses get a website lookup. Finds links the business already publishes; not a search of each platform. CHECK: not run end to end |
| Discovered assets grid, drag to sort | FREE | |
| AI Demos gallery, Motion Studio templates (browse), Upload | FREE | Static library; upload stays in the browser |
| Asset roles, trace logo to SVG, sharpen 2x | FREE | On-device |
| Business details, offline wording suggestions, brand colors, layout | FREE | No offers or prices invented |
| Captions (on-device Whisper) | FREE | "Free, no credits" |
| Before/after preview, Add designs, video shapes | FREE | Runs in the browser |
| On-video editor: drag, keyframes, effects, saved styles, looks, cutout, audio, layout check | FREE | All local |
| Render branded video, extra shape exports | FREE | Local Remotion render, no account needed |
| Free stock photos and videos from Pexels and Pixabay | FREE | Exists today in the timeline editor library, the Template Generator and studio stock browsers; being added to the personalization modal in a pending PR (not in this checkout yet). Uses the site's server keys (or a user's own). CHECK: keys set in production; how a stock pick feeds the Personalize button; the stock-to-video export path in the Template Generator |
| Download, hand-off to Image/Video Studio, email merge links | FREE | Publishing needs connected accounts |
| Local business search results, CSV export, found contacts, lead insights | FREE | Saving leads and clients needs sign-in |
| Replace the person (Recast) | AI, your key | Optional; rest of flow stays free |
| Generate with AI, Remove branding | AI, your key | Confirm dialog says it uses account credits |
| Edit with AI, Analyze with GO Vision, Make video ready | AI, your key | OpenAI key |
| Personalize Prompt | AI, your key | |
| Import assets to library | CHECK | MuAPI upload; billing not verified. Keep off camera |

## Chapters

Narration runs about 13:35. Chapters 3 and 12 are footage-led, so they run a little longer on screen than the narration; with short pauses the finished video lands around 16 minutes (the original 10-12 minute target plus the two excerpt chapters you asked for). If it needs trimming, shorten chapters 8 and 9, or cut the montage to 8 studios.

| # | Chapter | Mode | Narration length |
|---|---|---|---|
| 1 | Why this is different | title and hook | 0:44 |
| 2 | Open it from any studio | Personalize button | 0:41 |
| 3 | Watch each studio in action (12 featured of 53) | Excerpts of the studio tours | 1:27 narration, about 2:00 on screen |
| 4 | Step 1: find the business and its brand | Simple | 2:00 |
| 5 | Step 2: choose a video | Simple | 0:57 |
| 6 | Free stock photos and videos (Pexels, Pixabay) | Step 2 stock tab (PENDING PR) | 0:43 |
| 7 | Step 3: personalize automatically | Simple | 1:18 |
| 8 | Step 4: preview, edit, render free | Simple | 1:34 |
| 9 | Advanced Editing: client and assets | Advanced | 0:58 |
| 10 | Advanced Editing: overlays and create without AI | Advanced | 0:30 |
| 11 | Share it: download, email links | Result view | 0:32 |
| 12 | Know who watched: Analytics and Retarget | Excerpts of the Retarget journey | 1:09 narration, about 1:30 on screen |
| 13 | When you want AI (your choice, your key) | Simple/Advanced | 0:38 |
| 14 | Recap and call to action | closing card | 0:24 |

## Draft narration (about 2,040 words, reads in about 13.6 minutes)

Written for the ear: no symbols or URLs. Facts come from the code audit; CHECK items are kept off camera or worded softly. Spend nothing on audio until this is approved.

**1. Why this is different**
Most video tools charge you every time you click. Smart Video works the other way around. The personalization modal takes a video and makes it about one specific business, with its name, its logo, its photos, its offer and its call to action. And you can do all of that, start to finish, without spending a single AI credit.
AI is still here, and we will show you exactly where it lives at the end. But first, let's go through everything you get for free, including background removal and finding a business's social media. There is a lot of it, and it is what makes this platform different from the others.

**2. Open it from any studio**
You can open personalization from almost any studio. Look for the Personalize button. Image Studio, Video Studio, Cinema Studio, Avatar Studio and more all have one. If the studio already has a video on screen, the modal opens with that video ready to go. If not, it simply starts by helping you find your business.
There are two ways to work. Simple Mode is a guided four step flow, and it is the default. Advanced Editing gives you every control on four tabs. A button in the header switches between them at any time. Neither one needs an API key to get started.

**3. Watch each studio in action**
Personalization opens from almost every studio, and every studio has its own captioned walkthrough. There are fifty three of them, recorded in the real app, control by control. Here are twelve of the featured ones.
Video Studio makes AI videos from a text prompt, an image, or a video you already have. Image Studio creates images from a description, or transforms photos you upload. Cinema Studio turns a scene into cinematic shots, with real camera, lens and film look controls. Director is a chat and agents workspace for videos you already have. Character Studio keeps one face consistent. Avatar Studio makes talking avatar videos from a single form. Lip Sync Studio makes a still portrait talk, or re-syncs the mouth in an existing video. AI VFX Studio turns one still image into a short video with a preset effect. Edit Studio is a gallery of sixteen focused AI photo tools. Storyboard Studio plans your shots and draws each one. Brand Studio turns a website into a saved Brand DNA. And the Timeline Editor is a multi track editor right in your browser.
Browse all fifty three walkthroughs on the studios page. Generating with AI inside these studios is where credits come in, and it is always your choice. The personalization tools you are about to see stay free.

**4. Step 1: find the business and its brand**
Step one is finding the business. You have two ways in.
The first is search. Pick a niche, type a location, and choose a radius of five, fifteen or fifty miles. We look up real local businesses using open map data. Each result shows whether it looks like a business with its own website, and if a business only has a social media page, we say so and look for its real website when you use it.
The second way is to enter the business name and website, then choose Find my brand. We read the public page and pull out the logo, the photos, the products, the phone number and the social links. Nothing is generated, and nothing is charged.
Everything we find lands in a grid of assets. Select the ones you want, remove the ones you do not, and drag any image into the section where it belongs, such as person, logo, products or brand.
Here is the first big free feature. Free background removal. Choose Add all cutouts, or Remove BG on a single image, and the background disappears. It runs on your own device, so nothing leaves your computer. The first time, your browser asks permission to download a small model. After that, it costs nothing, no matter how many images you cut out.
And here is the second. Finding social media, for free. When we read the website, we also look for the business's profile links. A panel called Social media found shows icons for Facebook, Instagram, LinkedIn, YouTube and TikTok, with a link to each one we found.
When you are happy, choose Use assets, and move on.

**5. Step 2: choose a video**
Step two is choosing the video to personalize. There are four tabs.
Your video is the clip you came in with, plus your saved videos from earlier studio work. AI Demos is a gallery of ready made demo videos. Search it, filter by style, aspect ratio or whether a logo is visible, and hover over a card to preview it. Browsing the library is free.
Motion Studio is a template browser with well over a hundred recipes across ten categories. Browsing and choosing a template costs nothing. And Upload lets you pick a file from your computer. Uploaded videos stay in your browser. Nothing is sent to a server.
There is also an optional step to replace the person in the video. That one is AI, and it is clearly labeled. You can skip it, and the rest of the flow stays free.

**6. Free stock photos and videos**
**PENDING: this chapter describes the stock tab being added to the modal's Step 2. Re-check the tab name, the filters and the wording against the merged PR before recording or generating audio.**
You do not need to shoot or generate footage to get started. Step two also searches Pexels and Pixabay, two libraries of free photos and videos. Type what you need, switch between photos and videos, and pick one. Pixabay also has illustrations and vectors, and Pexels has curated collections.
Searching and picking stock costs nothing, and it does not use AI credits. Build your video from real stock footage and photos, then personalize it with your own logo, words and colors, and render the finished video on your own computer. Both libraries publish their own license terms, so check them for how you plan to use each clip.

**7. Step 3: personalize automatically**
Now the personalization. The first panel shows what will be placed on your video. Assign each asset a role, product, service, main logo, or remove it. If a logo is a small raster image, trace it to a clean vector right in the browser. If an image is too soft, sharpen it two times larger. Both run on your device. Sharpening is labeled free, on this device.
Next, your details. Type the business name, a headline, an offer, and a call to action. The rating shows up as a chip when we found one. If you are stuck for words, choose Suggest wording. The suggestions are written from offline templates, and we never invent discounts, prices or claims.
Then brand colors. Pick a primary, an accent and a text color, and the contrast adjusts so text stays readable. A slider controls the shade behind your text. Layouts are chosen for you automatically, and you can switch any time.
Captions are optional. They are created on your device by a speech model, and they are labeled free, no credits. Finally, a layer list shows everything that will be placed, with a toggle on each one.

**8. Step 4: preview, edit, render free**
Step four is where it all comes together. The preview shows before and after, side by side. Previews are free and run in your browser, so look as many times as you like.
Add designs from a gallery of animated headlines, logo reveals, lower thirds, call to action cards, transitions, and intro and end scenes. Choose a video shape, wide, vertical, square or portrait.
Then there is the on video editor, and this is where the free features really stack up. Drag, resize and rotate anything, with snap guides to keep things aligned. Undo and redo, lock a layer, bring it forward, or hide it. Add keyframes and effects to control when things appear and how they move.
Save a style and reuse it, or save a whole layout as your own template, stored in your browser. Apply your brand kit in one click. Pick a film look from the presets. Cut out a presenter with the same free, on device background removal, so the person sits on top of your design. Mix audio with your own music or a voiceover, up to twenty five megabytes per file. All free.
A layout quality check finds problems, and Fix all repairs them.
When it looks right, choose Approve this personalization, then Render branded video. It renders right in your browser. No server, no account, and no AI credits. Export the other video shapes the same way.

**9. Advanced Editing: client and assets**
Advanced Editing gives you the same free tools with more control, on four tabs. The first is Client. At the top, Find my brand again, and below it a toggle for who this is for, you, your business, or a client.
For a client, search local businesses and show the ones that are open right now first. We show contacts we found on their websites, such as an email address or phone number, and where each was found. Export the list as a spreadsheet. A panel shows look alike businesses and nearby competitors. A drafted outreach message is built only from facts we actually found, with no AI. Saving leads and client profiles needs you to sign in.
The Assets tab has six cards, person, logo, products, brand references, and first and last frames. Drag images between cards and set a primary for each.

**10. Advanced Editing: overlays and create without AI**
The last tab, Create, includes the same overlay editor with a live preview.
Further down, Output and engine asks how the video should be made. The first choice is Create without AI. The label says it plainly, free, no credits. Your overlays, text and assets are rendered on the video you chose, in this browser. The second choice is Generate with AI, which says it uses credits. You decide, every time, and nothing is hidden.

**11. Share it**
Once it is rendered, the result view gives you options. Download the video. Send it to Image Studio or Video Studio to keep working. If your text includes merge tags like first name, an Email tab gives you a link for each recipient, ready for your email tool, plus a spreadsheet of personal links, one for every lead. All free.
You can also publish to your connected social accounts. That uses the accounts you have connected, not AI credits.

**12. Know who watched: Analytics and Retarget**
Once your video is published, Retarget shows who watched and what they cared about. Publish with Retarget on, list the video's sections, and map each one to a product, a service or pricing, so Retarget knows what every part is about. Then choose when you are alerted. A lower number tells you sooner, and a higher one waits for stronger signals. The default is sixty.
Anyone with the link can watch, with no account. The page says what it records, and it records nothing when the browser asks not to be tracked.
Analytics shows plays, unique viewers, completion rate and average watch time. The Retarget tab turns the sections viewers watched into recommended follow ups. An alert names the strongest interest and its score, and the audience view groups anonymous sessions into segments and topics.
You stay in control. Nothing is sent to viewers automatically. Every recommendation is a suggestion, with the evidence behind it. No video to publish yet? The timeline editor, your library or a video page each get you one.

**13. When you want AI**
Now, AI. Sometimes the job calls for it. You can replace the person in a video. You can generate a new version with AI. You can remove branding from a video, edit an image with AI, analyze your assets with vision, or have AI rewrite your prompt.
Every one of these is a separate button, labeled before you click. Where it matters, a confirmation tells you it uses your account credits. They run on your own account and your own key, never by surprise. Skip every one of them, and everything you just saw still works.

**14. Recap and call to action**
That is the personalization modal. Find the business and its social media. Remove backgrounds. Choose a video. Personalize it. Preview it, edit it, and render it, all free, all in your browser. Use AI only when it adds something. Start with free stock from Pexels and Pixabay, or your own footage. Open any studio, press Personalize, and try it today.

## Capture plan

- Excerpts: the 12 featured studio tours (Video 2:29, Image 2:07, Cinema 1:52, Director 1:52, Character 1:53, Avatar 1:51, Lip Sync 1:54, AI VFX 1:43, Edit 3:10, Storyboard 2:09, Brand 2:11, Timeline 2:02) are silent captioned screen recordings hosted in the Supabase `tour-videos` bucket (URLs in `src/data/guideVideos.json`), not in the repo; trim about 9-10 seconds of each with ffmpeg and keep the on-screen captions. Retarget excerpts come from `public/landing-videos/retarget-journey.mp4` (6:21) and its five step clips (publish 0:52, alert level 0:20, viewer 1:16, analytics 0:37, alerts and audience 0:29); the footage is screen recording with sample media, so do not describe it as a customer's real data. CHECK: that this environment can download the tours.
- Stock chapter: record only after the stock PR is merged and deployed; until then keep chapter 6 as a placeholder and keep chapter 5 for choosing a video (the rest of the video does not depend on it). The closing line of chapter 14 also mentions free stock from Pexels and Pixabay and its audio is already generated: if the stock tab is not live when the video ships, regenerate chapter 14 without that sentence (about 350 credits).
- Record in a signed-out session through any studio Personalize button (`#v-contact-btn`) so the free claims are shown honestly; no API keys saved.
- Stub the network for business search and discovery, as `tests/e2e/guide-targets/lead-finder.json` does, so the recording is repeatable.
- New Playwright script needed for Simple Mode steps 1-4 and the branded render; the existing spec for the modal is probably stale because Simple Mode is now the default.
- Never click a generate, recast or remove-branding button on camera.
- Pre-accept the first-use on-device model prompts, or show them once and say they are one-time.
- Pipeline: OpenMontage `screen-demo` real_capture, 1080p, ElevenLabs voice Alex Wright, captions, chapter tags.

## Approval gates

1. Script and claims (this document), including every CHECK item.
2. One pilot chapter of narration, then the full voiceover.
3. Capture review, then final render.
