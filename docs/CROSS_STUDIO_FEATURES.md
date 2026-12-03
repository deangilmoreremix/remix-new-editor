# Cross-studio features

This page describes the features that appear in many studios, in plain language, with the labels exactly as they are on screen. It was written from the code after the Video Pages, Retarget, Social, captions and media-browser changes (PRs #299 to #404). Which studios have each feature was checked in the code of each studio, not copied from the per-studio guides. Studio names are the side-menu labels.

If a feature is missing from a studio, that studio does not have it today.

## At a glance

| Feature | Where you find it | Needs |
|---|---|---|
| Video Pages | A "Video Pages" button in the studio's action row; "My Video Pages" in Library | Sign-in to save and publish |
| Create landing page | A button on a finished result | A finished picture or video with an https link |
| Retarget | A "Retarget" button on a finished video; the Retarget view in the Timeline Editor's analytics | Sign-in; videos only |
| Publish to Social | A "Publish to Social" button on a result | A MuAPI key and a connected account |
| Free Captions | "Add AI Captions" or "Free Captions" on a finished video | Nothing (free, on your device) |
| Personalize | A "Personalize" button in the prompt row | Depends on the mode you pick |
| GTM Boost, Recipes, Prompts | The three-dot "More tools" menu beside the prompt box | An OpenAI key gives AI-written GTM results |
| Stock media | A round compass button next to upload boxes; "Add media to timeline" in the Timeline Editor | Optional Pexels or Pixabay key |
| Add to timeline | "+ Add" in the Timeline Editor's Overlays lane | None |
| Thumbnail | "Thumbnail" button in the prompt row | An OpenAI key or the server key |
| Examples gallery, MiniMax H3 rail | Below the prompt area of some studios | None |
| Library, History | Library in the side menu; History strips in studios | Sign-in keeps it across devices |
| Choose your path, guest mode | Timeline Editor overlay; publishing without an account | See below |

---

## Video Pages (landing pages for a video or picture)

**What it does.** Turns a finished video or picture into a branded public page with a call to action, a lead form and analytics. The page is public at `/p/<slug>` and needs no sign-in or app shell to view. You can copy the link or an embed code.

**Where you find it now.** There is no Video Pages button in the app header or in a studio banner or page corner (removed after #354). The button is inline in each studio's action row, with the label **Video Pages** and the tooltip "Put this video or picture on a landing page". Where a studio has Personalize, Video Pages sits right after it.

What the button opens (after #401, #402 and #404): the "Choose a landing page" window. The design grid always loads, with a search box ("Search designs") and category chips (All, SaaS & outreach, Local business, Property & travel, Home services, Health, beauty & kids, Other). Your latest finished video or picture, from this session or else your newest in the history, is loaded into it automatically. Pictures stay pictures and are listed in the picker. Only someone who has never made anything sees the upload chooser first ("Choose a video": upload a video or picture, pick one you already made, or paste a link). Click a design to see the full page with your media in it and edit it, then press **Save as my page**. Later screens offer **Publish and copy link**, **Copy link**, **Open in Video Pages** and **Done**. The header of the grid has a **My pages** button that opens My Video Pages.

**My Video Pages.** A window listing your saved pages (Live or Draft badge, view count). Open it from **Library** (the "My Video Pages" button next to the filters) or from **My pages** or **Open in Video Pages** in the picker. It has **+ New page**, and for each page **Edit** and, once published, **Copy link**. The page editor has the tabs **Design**, **Contacts**, **Leads** and **Analytics**, plus **Save**, publish or unpublish, **Copy link** and **Copy embed**. There is no Video Pages page of its own: the old `#/video-pages` address now opens Library. Pages made for a Video Outreach campaign are not listed here.

**Other ways in.** "Create landing page" on a result (see the next section), and the "Add to timeline" window's Landing pages tab in the Timeline Editor.

**Studios with the inline Video Pages button**

- With Personalize in the same row: Image, Video, Cinema, Cinema Templates, Templates (inside a template), Storyboard, Effects, Lip Sync, Video Tools, Audio, Avatar, Character, AI Influencer, Personalizer.
- On its own: Edit (in the preview header, beside Compare, Before and After), Upscale, Product Shot, Animate, and Photo Studio (under Generate Product Photos).
- Smart Video Studio: the same button, placed in a slot in its header.
- Studios not listed (for example Director, Timeline, Workbench, Zack D, Animation Agent, Motion Director, Website, Viral) have no Video Pages button; use Library or "Create landing page" there.

**Lead capture, List Builder and lead delivery (#366).** Pages carry the same forms as the Timeline Editor: Lead Generator and List Builder (and a Personalizer form). Answers are saved as leads in the same format the Timeline uses, so they appear in the same lead lists, filters and CSV. The page editor's **Leads** tab shows "Leads from this page" and a "Where leads go" section with **E-mail me each lead** (up to three addresses), **Send each lead to a webhook** (https only, with **Test webhook**) and **Add leads to an email list**, plus **Test lead**. Guests are not offered webhooks, email alerts, thank-you emails or email lists.

**Heat maps (#366).** Once a page is published, **Heat maps** shows where visitors click (drawn over the page), **Scroll depth**, **Video watched** and **Personal links** (one row per personal link with its leads), by device (All devices, Desktop, Tablet, Mobile) and range (Last 7, 30 or 90 days). Only coordinates, a depth percentage and a second index are collected, no text or form values; groups under 3 sessions are never shown.

**Personal links.** The Contacts tab and the customer panel attach customers so tokens such as first name and company fill in; `/p/<slug>?c=<contact>` is a personal link.

**Requirements and limits.**
- Sign-in is needed to open My Video Pages and to save or publish (the window says "Connecting your SmartVid account…" until the account loads). Viewing a published page needs nothing.
- Free for everything you create; no credits are used.
- Uploaded video limit: 100 MB. Sample content that is still on the page triggers a confirm before publishing.
- Video Pages needs the Supabase connection to be configured.

---

## Create landing page (on a result)

A button on a finished picture or video that opens the same design picker with that result loaded. Only https results qualify; the button says "This result has no shareable link yet." otherwise.

Where it appears:
- **Create landing page** next to Download: Cinema, Lip Sync, Cinema Templates, Image (pictures), Video (in the result bar with Download MP4, Get link and Publish to Social), Animation Agent.
- **▤ Landing page** in Effects; **Landing page** on each card in Zack D.
- Added automatically beside the **Download** link of studios that show a plain download link: Avatar, Video Tools, Character, Product Shot, Upscale, AI Influencer, Animate, Photo Studio, Templates, AI VFX, Director, Edit.
- The ▤ button on a generation in Smart Video Studio's generations list; **Create landing page** in the results gallery cards and in the media preview window (the preview opened from Library); and in the generation toast of studios that send one.

---

## Retarget (#317, #322, #337, #350, #353)

**What it does.** Turns a finished video into a tracked video with a link, switches Retarget on for it, and opens its Retarget view. Retarget maps sections of the video to products or services, scores what viewers watched, raises alerts and recommends follow-ups. Nothing is sent to anyone automatically.

**Where you find it.**
- **Retarget** button on a finished video, next to Create landing page. Studios: Cinema, Cinema Templates, Lip Sync, Animation Agent, Effects (shown as "↻ Retarget"), Zack D (per card, where available), the generations list of Smart Video Studio (the ↻ button, tooltip "Retarget: track viewers of this video and get follow-up suggestions"), the results gallery, the media preview window, and the studios that get the automatic Download-link buttons (Avatar, Video Tools, Character, Product Shot, Upscale, AI Influencer, Animate, Photo Studio, Templates, AI VFX, Director, Edit) for video results. Video Studio shows Create landing page but no Retarget button in its result bar.
- Pressing it shows "Setting up Retarget…", publishes the video to a link, and opens the **Retarget** view inside the Timeline Editor's Projects area (Analytics, Audience, **Retarget**, Alerts). The Timeline Editor also has an "Open Retarget" button in its top bar and on the Publish card.
- In that area, **Add a video from elsewhere** ("Publish with Retarget") publishes an uploaded file (up to 200 MB) or a direct video link and turns Retarget on; videos you published earlier appear under "Videos without Retarget" with **Turn on Retarget**.

**Link every publish.** Publishing from the Timeline Editor's Share panel, and older publishes, now link to a Retarget project; republishing keeps the saved mapping. Videos with fewer than two scenes get sections typed by time (for example `0:45 Pricing`).

**Track landing page plays.** Creating a Video Page publishes its video as a hidden, unlisted record linked to Retarget; publishing the page publishes it; plays on `/p/<slug>` are recorded against it. In a page's editor, "↻ Retarget is on for this page's video" means it is linked; pages made earlier show **↻ Turn on Retarget**. Video Outreach pages and picture-only pages are skipped.

**Requirements and limits.** Sign-in is required ("Sign in to use Retarget. It keeps your viewers' data in your account."). Videos only; pictures and audio get no button. The video needs an https link ("Retarget needs a finished video with a link."). Guests can see Analytics but not Audience, Retarget or Alerts. Links to YouTube, Vimeo and similar video pages are rejected; use a direct file link.

---

## Social: Publish to Social

**What it does.** A four-step window to post a picture or video to your connected accounts: **Write**, **Thumbnail**, **Destinations**, **Review & Publish**. Networks: YouTube, Instagram, TikTok, Facebook, LinkedIn, Pinterest, Threads and X. Pictures cannot go to YouTube or TikTok.

**Where you find it.** A **Publish to Social** button on results in Image, Video (result bar), Cinema, Cinema Templates, Lip Sync, Effects, Avatar, Character, Product Shot, Upscale, Video Tools and Templates (Storyboard calls it **Publish** on a frame card). In the Timeline Editor it is Publish, then Social. On the Smart Video Scheduler page it is the button on the Publish tab (Calendar and Analytics there are placeholders). Audio results have no Publish to Social button.

**Beside the preview, tabs:** Preview, Platforms, Optimize, Media, Batch, Plan.
- **Optimize** has Pre-publish checks, hashtag suggestions (from your text and fixed niche lists, not live trends) and rewrite, translate and summarize using your browser's built-in AI where available.
- **Media** (#327, #331): **Captions: generate & burn in** (the speech model downloads once, only after you agree; **Generate captions**, **Burn captions into video**), **Background removal** (**Remove background**, then **Put on colour** or **Put on picture…**; pictures only, not video), **Audio** (volume, fades, three-band equalizer, compressor, high-pass filter; **Download audio (WAV)** or **Apply to video**), **Animated text** (**Add to video**, **Burn text into video**), Reframe, Trim and thumbnail frame, Compress, Subtitles import and export. All of it runs on your device. Video editing needs WebCodecs; without it the page says so.
- **Batch** (#333): **Prepare several files at once**, each in the shapes you choose (use **Match my destinations**), with progress, **Cancel all** and a failure report. Images are prepared in background workers.
- **Plan** (#299, #359): a **Date & time** field, **Drafts** (kept in this browser only), a content calendar you can drag posts across, a publishing queue, **Automatic publishing**, and **Notifications**.
- **Custom YouTube thumbnails** (#359): on automatic posts the YouTube thumbnail is set by the server after the video is live. Only a permanent public link can be used; a thumbnail that exists only on your device is left out with a note ("Set it in YouTube Studio"). Instagram video covers work the same way.
- **Offline and push review** (#359): **Enable notifications** shows alerts when a post is published or fails, but only while the app is open; background push needs server-side delivery. Drafts and autosave use this browser's storage and do not sync across devices.

**Requirements and limits.** A MuAPI key in the API keys settings and a connected account per network ("Connect <platform> account" on the Destinations step). Automatic publishing needs you to be signed in, sends your key to the server (encrypted) only if you turn it on, and the server must have it set up. Automatic jobs use links that stay valid (public, unsigned); device-only media is refused. Engagement numbers are not shown. Saving a draft only reminds you; it does not publish.

---

## Caption Studio ("Free Captions")

**What it does** (#364, #386). A free window that transcribes a finished video in your browser (Whisper), lets you edit the lines, pick one of 32 caption looks and recolour it, set weight motion, step frame by frame, compare the original and the captioned view, and then export SRT, VTT, TXT or ASS or render the captions into the video. No credits, nothing uploaded. Steps: 1 Captions, 2 Style, 3 Edit, 4 Export. There is a light colour scheme. "Record live" uses the browser's speech recognition with your microphone.

**Where you find it, and the label:**
- **💬 Add AI Captions**: Video, Cinema, Cinema Templates, Templates, Lip Sync, Avatar, Video Tools, Effects (video results only).
- **💬 Free Captions**: Animate, Product Shot (ad videos only), the media preview window; Zack D has **Free Captions** under the final cut ("Edit captions" afterwards).
- Timeline Editor: Subtitles / Subtitle Editor, which adds a captions clip.
- Inside the Social window's Media tab ("Captions: generate & burn in").

The captioned video lives on your device (a temporary link) until you publish it; Publish to Social uploads it first.

**Requirements.** None. The speech model is downloaded once after you agree; without WebGPU it runs on the CPU and is slower, and without WebCodecs rendering falls back to real-time recording. Video Tools also has a separate paid tool, "AI Captions (Vadoo)", which is a different feature.

---

## Personalize (and email merge tags, #372)

**What it does.** Opens the Personalization window to personalize a prompt, image or video for a contact: pick or find a business or client, fill tokens such as first name and company, and create a personalized prompt, image or video. In the window you choose **Create without AI** (free, no credits; your overlays and text are rendered in the browser) or **Generate with AI** (uses credits).

**Where.** A **Personalize** button in the prompt row (it shows the chosen contact's first name once you pick one) in Image, Video, Cinema, Cinema Templates, Templates, Storyboard, Effects, Lip Sync, Video Tools, Audio, Avatar, Character, AI Influencer and Personalizer. Photo Studio result cards and the Brand DNA page have their own Personalize button.

**Results tabs** after a run: **Prompt**, **Images** or **Videos**, and **Email**. The **Email** tab appears when your text contains personalization tokens. It builds ONE link for a whole campaign where your email provider fills in each recipient's values when it sends (for example `?firstName=*|FNAME|*` for Mailchimp). Pick your provider (a group "Checked against vendor docs" and a group "More providers (not checked)", or set your own start and end characters), then **Copy link**. It lists tokens the provider has no standard field for, offers a **Recipient id tag** to see views per recipient, a campaign name for analytics, a **Copy snippet** with a poster image, and **Load saved leads** (needs sign-in). Email and phone are left out of the link unless you include them.

---

## GTM Boost, Recipes and Prompts (the "More tools" menu)

A three-dot button beside the prompt box (tooltip "More tools") opens a menu:
- **🎯 GTM Boost**: a go-to-market prompt helper. You write an idea, pick an angle, audience and goal, and it returns a conversion-focused prompt that goes into the prompt box. With no OpenAI key it says "Add your OpenAI key for AI-written results. Until then GTM Boost uses a built-in template."
- **📋 Recipes**: the recipe picker for that studio.
- **📚 Prompts**: the prompt gallery; picking one fills the prompt box (a star marks favourites).

Studios with all three: Image, Video, Cinema Templates, Templates, Lip Sync, Video Tools, Audio, Avatar, Character, AI Influencer; Storyboard has them in a "⋮ Tools" menu with **⚖ Compare frames**. Cinema has **GTM Boost only**. Upscale, Effects and Product Shot have **Recipes and Prompts only**. The Text to Image, Image to Image, Text to Video, Image to Video and Video to Video pages have a **🎯 GTM Boost** button that sends the result on to Image Studio or Video Studio.

---

## Stock photos and videos (Media browser, #326)

**In the studios.** A round compass-style button beside an upload box, with tooltips such as "Browse stock photos from Pexels" or "Browse stock videos from Pexels". These are Pexels only. A photographer credit chip appears after you pick. Studios: Image, Edit, Upscale, Product Shot, Effects, Character, AI Influencer, Avatar, Lip Sync (photos and videos), Video Tools (videos), Video (photos for i2v, videos for video-to-video), Cinema ("Browse reference scene from Pexels"), Storyboard ("Browse a reference frame from Pexels"), Director ("Browse B-Roll"), and **Browse Stock Media** on the Content page. Smart Video Studio's fields have a **Stock** tab with **Browse Stock Media** (Pexels, Pixabay and Giphy images) or **Browse Stock Videos** (Pexels and Pixabay).

**In the Timeline Editor.** The **AI & stock media** button (tooltip "AI & stock media (Pexels, Pixabay)") in the tool sidebar and in the media pool toolbar opens **Add media to timeline** with header tabs Pexels videos, Pexels images, Pixabay videos and Pixabay images, plus AI videos and AI images pills. AI is the default source. There are 16 categories with topic refinements and a search box; **Load more** appears under results. Clicking a card places it at the playhead. For AI you describe it, choose aspect ratio and quality (and resolution and length for video) and press **✦ Generate image / video**, or reuse AI media already in the project.

**Requirements and limits.** Pexels and Pixabay keys are optional (Settings); otherwise shared access is used. Pixabay forbids hotlinking, so its files are copied into your storage; when signed out the copy lasts only for this session. AI generation uses your MuAPI key and credits. Keep the photographer attribution when you publish.

---

## Add to timeline (#371)

In the Timeline Editor the Overlays lane has a **+ Add** button (tooltip "Add to timeline: animations, motion graphics, overlays, forms and end screens"). It opens the **Add to timeline** window, also opened from the Library panel. Tabs: All, Animations (hidden when that library is switched off), Motion graphics, Overlays & forms, End screens & connect forms, Template videos, Landing pages, Personalized layouts and My presets. It has a search box. Hover a card to preview, click to place it at the playhead, then edit it in the panel.

---

## Thumbnail window

A **🖼 Thumbnail** button in the prompt row (plain "Thumbnail" in Audio) opens **Thumbnail Studio** to generate or edit a custom thumbnail for that studio's output. Studios: Image, Cinema, Storyboard, Effects, Lip Sync, Video Tools, Video, Audio, Avatar, Character, AI Influencer, Upscale. Template Studio and Cinema Templates open it from a Thumbnail button or the small 🖼 on a card. It uses an OpenAI key if you saved one, otherwise the server key. A thumbnail made by GTM Boost's "Make Thumbnail" is saved for the same studio. Inside Publish to Social, the Thumbnail step has its own AI, designer and per-platform shapes.

---

## AI assistants

- **Ask SmartVideo**: the floating help button at the bottom right of the app. You must be signed in, and it uses your own OpenAI key for full answers (without it, answers come from the studio guides). It knows which studio you are in.
- **Timeline Editor assistant**: a chat button (aria-label "Open AI assistant", tooltip "Assistant") in the Timeline Editor's top bar. I could not find a star-shaped "AI Assistant" button in the code, so no star button is documented here.

---

## Examples gallery and MiniMax H3 rail

- **Example gallery** below the prompt area of Image, Video, Cinema, Avatar, Character and AI Influencer (shown only when examples exist for that studio): sorting, tag chips, and on each card **View Prompt**, **Create This Style** (opens the studio pre-filled with that prompt and model) and **Personalize This Demo**.
- **MiniMax H3 Example Styles** rail, with "Click any clip for details, or create in this style": in Video and Audio only.

---

## My generations, History and Library

- **Library** (side menu, My Work): everything you generated or uploaded, with filters All, Images, Videos, Audio and Uploads, a sort (Newest first, Oldest first) and a search ("Search by prompt or model..."). Items offer Download, Copy prompt, Save (to Content), Delete, "Use in studio" for uploads, and "Create landing page". When signed in, history is kept per account and merged with this browser's copy; a result that failed to upload is retried later. With a MuAPI key, MuAPI's own history is added.
- **Content** (side menu, My Work): the shelf of what you chose to keep (saved items, uploads, PDFs and Pexels stock); it is stored in your browser.
- **History strips** in Image, Influencer, Cinema, Lip Sync and Video, and a History sidebar in Zack D, let you reopen earlier results.
- In Smart Video Studio the generations list (All, Images and other filters, "Search generations...") has buttons for landing page, Retarget and delete.

---

## Choose your path and guest mode (#328)

**Choose your path.** An overlay of the Timeline Editor, listed under "Overlays & forms" in the Add to timeline window. On the published link the video pauses at a card and the viewer picks one of 2 to 4 routes; each choice jumps to its start time and can hop on to a continue point. Each choice needs a label; choices 1 and 2 are always offered, choice 3 is optional, and choice 4 appears once choice 3 has a label. Clicks are tracked as "Path: <label>". It works on the published link only and is left out of MP4 exports.

**Guest mode.** Someone who is not signed in can still publish a video from the Timeline Editor, create personal links and read their leads; the browser keeps a guest identity, and after signing in you are offered to move what you published as a guest into your account. A guest identity lives in one browser: clearing site data loses it until the content is claimed. Limits: up to 10 published videos and 200 personal links. Guests do not get webhooks, email alerts, thank-you emails or email lists, and Analytics works for them but **Audience, Retarget and Alerts** need an account. Video Pages, Retarget, Ask SmartVideo, automatic social publishing and history sync need an account.

---

## Not shipped

- **OpenGrab media downloader (#358).** The backend adapter and the `/media-hub` UI exist but are switched off by default; the page keeps showing the SmartVidDownloader (VidBee) screen. It is not documented here and no guide should promise it.
- **Smart Video Scheduler calendar and analytics.** The Calendar and Analytics tabs of the scheduler page are placeholder messages. Scheduling happens in the Publish to Social window's Plan tab.
- **Star-shaped AI Assistant button.** Could not be located in the code, so it is not described.
