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
| Download, hand-off to Image/Video Studio, email merge links | FREE | Publishing needs connected accounts |
| Local business search results, CSV export, found contacts, lead insights | FREE | Saving leads and clients needs sign-in |
| Replace the person (Recast) | AI, your key | Optional; rest of flow stays free |
| Generate with AI, Remove branding | AI, your key | Confirm dialog says it uses account credits |
| Edit with AI, Analyze with GO Vision, Make video ready | AI, your key | OpenAI key |
| Personalize Prompt | AI, your key | |
| Import assets to library | CHECK | MuAPI upload; billing not verified. Keep off camera |

## Chapters

| # | Chapter | Mode | Target |
|---|---|---|---|
| 1 | Why this is different | title and hook | 0:45 |
| 2 | Open it from any studio | Personalize button | 0:45 |
| 3 | Step 1: find the business and its brand | Simple | 1:45 |
| 4 | Step 2: choose a video | Simple | 1:15 |
| 5 | Step 3: personalize automatically | Simple | 2:00 |
| 6 | Step 4: preview, edit, render free | Simple | 2:30 |
| 7 | Advanced Editing: client and assets | Advanced | 1:30 |
| 8 | Advanced Editing: overlays and create without AI | Advanced | 1:00 |
| 9 | Share it: download, email links | Result view | 0:45 |
| 10 | When you want AI (your choice, your key) | Simple/Advanced | 1:00 |
| 11 | Recap and call to action | closing card | 0:30 |

## Draft narration (about 710 words, reads in about 5 minutes)

This draft is about half the length of the 10-12 minute target (the chapter targets above add up to 13:30 and
assume roughly 1,500-1,800 words at 150 words per minute). Decide before approving: expand each chapter to hit
10-12 minutes, or ship this as a tight 5 minute cut.

Narration is written for the ear: no symbols or URLs. Spend nothing on audio until this is approved.

**1. Why this is different**
Most video tools charge you for every change. Smart Video works the other way around. The personalization modal lets you take a video, make it about a specific business, and render the finished result, all without spending a single AI credit. AI is there when you want it. This video shows everything you can do first, for free.

**2. Open it from any studio**
You can open personalization from almost any studio. Look for the Personalize button. It opens a guided four step flow, with an Advanced Editing mode for people who want every control. Nothing here needs an AI key to get started.

**3. Step 1: find the business and its brand**
Step one is finding the business. Pick a niche, a location and a search radius, and we look up real local businesses using open map data. Already have a website? Enter it and choose Find my brand. We read the public page and pull out the logo, photos, products and social links. Nothing is generated and nothing is charged.
The results appear as a grid of assets. Drag any image into the section it belongs in, like logo, person or products. Background removal runs right on your device. The first time, your browser asks permission to download a small model, and after that it costs nothing.

**4. Step 2: choose a video**
Step two is choosing the video to personalize. Use your own, pick from the AI Demos gallery, browse the Motion Studio templates, or upload a file. Uploaded videos stay in your browser. Browsing is free, and so is every one of these choices.

**5. Step 3: personalize automatically**
Now the personalization. Tell it which image is the product, which is the logo, and which to leave out. Turn a logo into a clean vector, or sharpen a small image, on your own device. Type the business name, headline, offer and call to action. Not sure what to say? Suggest wording gives you offline suggestions that never invent discounts or prices.
Pick brand colors, with automatic contrast so text stays readable. Add captions, which are created on your device and are free.

**6. Step 4: preview, edit, render free**
Step four is where it comes together. Preview before and after, as many times as you like. Previews are free and run in your browser.
Add designs like animated headlines, lower thirds and end cards. Choose a video shape for wide, vertical, square or portrait. Then use the on video editor. Drag, resize and rotate anything. Add keyframes and effects, save your styles, apply a film look, cut out a presenter, mix in music or a voiceover, and run a layout check that finds and fixes problems.
When it looks right, approve it and choose Render branded video. It renders in your browser. No server, no account, and no AI credits. You can also export the other video shapes the same way.

**7. Advanced Editing: client and assets**
Advanced Editing gives you the same free tools with more control. On the client tab you search local businesses, open the ones that are open right now, export the list as a spreadsheet, see contacts we found on their sites, and get look alike and competitor insights. Sign in if you want to save leads and clients.
On the assets tab, six cards hold your person, logo, products, brand references, and first and last frames. Drag images between cards and set a primary for each.

**8. Advanced Editing: overlays and create without AI**
On the create tab you get the same overlay editor with a live preview. Under Output, the choice is clear. Create without AI is free. Your overlays, text and assets are rendered on the video you chose, in this browser.

**9. Share it**
When it's done, download the video, send it to Image Studio or Video Studio for more work, or copy email merge links so each recipient gets their own personalized video.

**10. When you want AI**
Sometimes you do want AI. You can replace the person in a video, generate a new version, remove branding, edit an image, or personalize a prompt. Each one is a separate choice, labeled before you click, and runs on your own account. Skip them, and everything you just saw still works.

**11. Recap and call to action**
That's personalization. Find the business, choose a video, personalize, and render, free. Use AI only when it adds something. Try it from any studio today.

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
