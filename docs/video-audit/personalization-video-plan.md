# Personalization modal launch video: plan and draft script

One narrated video, about 10-12 minutes. Message: personalization is free and runs in your browser, and AI is
used only when you choose it, on your own key or account. Source: code audit of
`src/features/personalization/shared/personalization/` (read from code, not run). Items marked CHECK are
unverified and stay off camera or get a soft wording until someone confirms them.

## Free vs AI (on-screen labels)

| Feature | Label | Notes |
|---|---|---|
| Find businesses by niche, location, radius | FREE | OpenStreetMap; rate limited |
| Find My Brand (read a website's logo, photos, socials) | FREE | Static page read; copy says nothing is generated or charged. CHECK: no AI path found, not run |
| Discovered assets grid, drag to sort, on-device cutouts | FREE | Cutout model downloads once, with a consent prompt |
| AI Demos gallery, Motion Studio templates (browse), Upload | FREE | Static library; upload stays in the browser |
| Asset roles, trace logo to SVG, sharpen 2x | FREE | On-device |
| Business details, offline wording suggestions, brand colors, layout | FREE | No offers or prices invented |
| Captions (on-device Whisper) | FREE | "Free, no credits" |
| Before/after preview, Add designs, video shapes | FREE | Runs in the browser |
| On-video editor: drag, keyframes, effects, saved styles, looks, cutout, audio, layout check | FREE | All local |
| Render branded video, extra shape exports | FREE | Local Remotion render, no account needed |
| Free stock photos and videos from Pexels and Pixabay | FREE | In the timeline editor library, the Template Generator and studio stock browsers, not inside the personalization modal itself. Uses the site's server keys (or a user's own). CHECK: keys set in production; how a stock pick feeds the Personalize button; the stock-to-video export path in the Template Generator |
| Download, hand-off to Image/Video Studio, email merge links | FREE | Publishing needs connected accounts |
| Local business search results, CSV export, found contacts, lead insights | FREE | Saving leads and clients needs sign-in |
| Replace the person (Recast) | AI, your key | Optional; rest of flow stays free |
| Generate with AI, Remove branding | AI, your key | Confirm dialog says it uses account credits |
| Edit with AI, Analyze with GO Vision, Make video ready | AI, your key | OpenAI key |
| Personalize Prompt | AI, your key | |
| Import assets to library | CHECK | MuAPI upload; billing not verified. Keep off camera |

## Chapters

Narration runs about 11:10; with short pauses between chapters the finished video lands around 12 minutes, the top of the 10-12 minute target. If it needs trimming, shorten chapters 7 and 8 first.

| # | Chapter | Mode | Narration length |
|---|---|---|---|
| 1 | Why this is different | title and hook | 0:41 |
| 2 | Open it from any studio | Personalize button | 0:41 |
| 3 | Step 1: find the business and its brand | Simple | 1:22 |
| 4 | Step 2: choose a video | Simple | 0:57 |
| 5 | Free stock photos and videos (Pexels, Pixabay) | Timeline editor, Template Generator | 0:57 |
| 6 | Step 3: personalize automatically | Simple | 1:18 |
| 7 | Step 4: preview, edit, render free | Simple | 1:56 |
| 8 | Advanced Editing: client and assets | Advanced | 1:16 |
| 9 | Advanced Editing: overlays and create without AI | Advanced | 0:33 |
| 10 | Share it: download, email links | Result view | 0:32 |
| 11 | When you want AI (your choice, your key) | Simple/Advanced | 0:38 |
| 12 | Recap and call to action | closing card | 0:22 |

## Draft narration (about 1,680 words, reads in about 11.2 minutes)

Written for the ear: no symbols or URLs. Facts come from the code audit; CHECK items are kept off camera or worded softly. Spend nothing on audio until this is approved.

**1. Why this is different**
Most video tools charge you every time you click. Smart Video works the other way around. The personalization modal takes a video and makes it about one specific business, with its name, its logo, its photos, its offer and its call to action. And you can do all of that, start to finish, without spending a single AI credit.
AI is still here, and we will show you exactly where it lives at the end. But first, let's go through everything you get for free. There is a lot of it, and it is what makes this platform different from the others.

**2. Open it from any studio**
You can open personalization from almost any studio. Look for the Personalize button. Image Studio, Video Studio, Cinema Studio, Avatar Studio and more all have one. If the studio already has a video on screen, the modal opens with that video ready to go. If not, it simply starts by helping you find your business.
There are two ways to work. Simple Mode is a guided four step flow, and it is the default. Advanced Editing gives you every control on four tabs. A button in the header switches between them at any time. Neither one needs an API key to get started.

**3. Step 1: find the business and its brand**
Step one is finding the business. You have two ways in.
The first is search. Pick a niche, type a location, and choose a radius of five, fifteen or fifty miles. We look up real local businesses using open map data. Each result shows whether it looks like a business with its own website, and if a business only has a social media page, we say so and look for its real website when you use it.
The second way is to enter the business name and website, then choose Find my brand. We read the public page and pull out the logo, the photos, the products, the phone number and the social links. Nothing is generated, and nothing is charged.
Everything we find lands in a grid of assets. Select the ones you want, remove the ones you do not, and drag any image into the section where it belongs, such as person, logo, products or brand. A single click on Add all cutouts removes the background from every image. That happens on your own device, and the first time, your browser asks permission to download a small model. After that, it costs nothing.
When you are happy, choose Use assets, and move on.

**4. Step 2: choose a video**
Step two is choosing the video to personalize. There are four tabs.
Your video is the clip you came in with, plus your saved videos from earlier studio work. AI Demos is a gallery of ready made demo videos. Search it, filter by style, aspect ratio or whether a logo is visible, and hover over a card to preview it. Browsing the library is free.
Motion Studio is a template browser with well over a hundred recipes across ten categories. Browsing and choosing a template costs nothing. And Upload lets you pick a file from your computer. Uploaded videos stay in your browser. Nothing is sent to a server.
There is also an optional step to replace the person in the video. That one is AI, and it is clearly labeled. You can skip it, and the rest of the flow stays free.

**5. Free stock photos and videos**
You do not need to shoot or generate footage to get started. Smart Video connects to Pexels and Pixabay, two libraries of free photos and videos. In the timeline editor and the template generator, open the stock library, search for what you need, and add it straight to your project. Pixabay also has illustrations and vectors, and Pexels has curated collections. In Image Studio and Video Studio, a stock button next to the prompt lets you grab a photo as a reference image.
Searching and picking stock costs nothing, and it does not use AI credits. Build your video from real stock footage and photos, then personalize it with your own logo, words and colors, and render the finished video on your own computer. Both libraries publish their own license terms, so check them for how you plan to use each clip.

**6. Step 3: personalize automatically**
Now the personalization. The first panel shows what will be placed on your video. Assign each asset a role, product, service, main logo, or remove it. If a logo is a small raster image, trace it to a clean vector right in the browser. If an image is too soft, sharpen it two times larger. Both run on your device. Sharpening is labeled free, on this device.
Next, your details. Type the business name, a headline, an offer, and a call to action. The rating shows up as a chip when we found one. If you are stuck for words, choose Suggest wording. The suggestions are written from offline templates, and we never invent discounts, prices or claims.
Then brand colors. Pick a primary, an accent and a text color, and the contrast adjusts so text stays readable. A slider controls the shade behind your text. Layouts are chosen for you automatically, and you can switch any time.
Captions are optional. They are created on your device by a speech model, and they are labeled free, no credits. Finally, a layer list shows everything that will be placed, with a toggle on each one.

**7. Step 4: preview, edit, render free**
Step four is where it all comes together. The preview shows before and after, side by side. Previews are free and run in your browser, so look as many times as you like.
Add designs from a gallery of animated headlines, logo reveals, lower thirds, call to action cards, transitions, and intro and end scenes. Choose a video shape, wide, vertical, square or portrait.
Then there is the on video editor, and this is where the free features really stack up. Drag, resize and rotate anything on the video, with snap guides to keep things aligned. Undo and redo, lock a layer, bring it forward, send it back, or hide it. Add keyframes and timeline bars to control when things appear and how they move. Add effects to any layer.
Save a style and reuse it. Save a whole layout as your own template, stored in your browser, free and offline. Apply your brand kit in one click. Pick a film look from the presets. Cut out a presenter so the person sits on top of your design. Mix audio with your own music or a voiceover, in MP3, M4A, WAV, OGG or AAC, up to twenty five megabytes each. All free.
There is also a layout quality check. It checks your layout for problems, and Fix all repairs them. Find it for me uses object detection on your own device to locate things in the frame.
When it looks right, choose Approve this personalization. Some videos ask you to confirm you have the rights to use them. Then choose Render branded video. It renders right in your browser. No server, no account, and no AI credits. You can export the same video in the other shapes the same way.

**8. Advanced Editing: client and assets**
Advanced Editing gives you the same free tools with more control, grouped on four tabs. The first is Client. At the top, Find my brand again, and below it a toggle for who this is for, you, your business, or a client.
For a client, search local businesses. Show the ones that are open right now first, in their own time zone. We show contacts we found on their websites, such as an email address or phone number, and where each was found. Export the whole list as a spreadsheet. A panel shows look alike businesses, nearby competitors, and how fresh their web presence is. A drafted outreach message is built only from facts we actually found, with no AI. Move each lead through stages from New to Converted. Saving leads, searches and client profiles needs you to sign in.
The Assets tab has six cards, person or presenter, logo, products, brand references, a first frame and a last frame. Drag images between cards, set a primary for each, and see notes on logo quality. The content section holds your product or service, offer, call to action headline and button text.

**9. Advanced Editing: overlays and create without AI**
The last tab, Create, includes the same overlay editor with a live preview next to it, so every change shows instantly.
Further down, Output and engine asks how the video should be made. The first choice is Create without AI. The label says it plainly, free, no credits. Your overlays, text and assets are rendered on the video you chose, in this browser. The second choice is Generate with AI, which says it uses credits. You decide, every time, and nothing is hidden.

**10. Share it**
Once it is rendered, the result view gives you options. Download the video. Send it to Image Studio or Video Studio to keep working. If your text includes merge tags like first name, an Email tab gives you a link for each recipient, ready for your email tool, plus a spreadsheet of personal links, one for every lead. All free.
You can also publish to your connected social accounts. That uses the accounts you have connected, not AI credits.

**11. When you want AI**
Now, AI. Sometimes the job calls for it. You can replace the person in a video. You can generate a new version with AI. You can remove branding from a video, edit an image with AI, analyze your assets with vision, or have AI rewrite your prompt.
Every one of these is a separate button, labeled before you click. Where it matters, a confirmation tells you it uses your account credits. They run on your own account and your own key, never by surprise. Skip every one of them, and everything you just saw still works.

**12. Recap and call to action**
That is the personalization modal. Find the business. Choose a video. Personalize it. Preview it, edit it, and render it, all free, all in your browser. Use AI only when it adds something. Start with free stock from Pexels and Pixabay, or your own footage. Open any studio, press Personalize, and try it today.

## Capture plan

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
