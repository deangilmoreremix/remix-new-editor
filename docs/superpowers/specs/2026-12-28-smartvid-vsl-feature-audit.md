# SmartVideo AI videos: feature audit

Every documented feature per offer, from `src/data/askKb/` (and the live feature pages where a studio has no guide file).
Each must appear in its offer video, narrated or on screen. **[reword]** marks wording that mentions keys, providers or credits and cannot be shown as written.

| Offer | Studios or tools | Features | Tour footage | Reels |
|---|---|---|---|---|
| Front end | 11 | 147 | 12.1 min | 4.1 min |
| OTO 1 | 21 | 319 | 42.8 min | 17.3 min |
| OTO 2 | 9 | 302 | 13.5 min | 4.2 min |
| OTO 3 | 3 | 53 | 5.7 min | 2.6 min |
| OTO 4 | 3 | 93 | 6.2 min | 2.7 min |

## Front end

### Personalizer (52) — tour 69 s
- [ ] Find your business
- [ ] Optimize assets
- [ ] Choose and check your video
- [ ] Personalize
- [ ] Captions and audio
- [ ] Remove branding
- [ ] Video shape
- [ ] Fix and approve
- [ ] Download video
- [ ] Advanced editing and help
- [ ] Create with or without AI
- [ ] Full Body Recast
- [ ] Email merge links
- [ ] Business discovery in the personalization modal: Quick, Deep or Complete profile, a 12-category checklist, and a review panel where every fact shows its source page and nothing is used until you click it
- [ ] Prepare from the website: tick the products or services a video is about and apply their own photos, headline, call to action, offer and brand colors in one step, with undo
- [ ] Bulk business plans: one sourced plan per business for the video you picked (photos from that business's own pages, what is missing), exportable as CSV; nothing is applied or generated
- [ ] Website discovery depth in the personalization window: Quick, Deep or Complete profile, a 12-category checklist, live partial results and Cancel (Deep and Complete use the shared Scrapling worker)
- [ ] Business overview and profile panel: identity, brand, products, services, locations, marketing proof and readiness in one place, every fact with its source page and a Use button
- [ ] Prepare this video from the website: tick products or services, then apply sourced logo, photos, colors, headline, CTA, intro and outro suggestions in one click, with Undo
- [ ] Brand fonts: a discovered font is matched to the nearest bundled font and can be applied to headlines, CTA, captions and titles (preview and export use the same embedded font)
- [ ] Tone-aware wording: pick or confirm a brand tone and the suggested headlines, CTA, script lines and captions change with it; nothing is invented
- [ ] **[reword]** Spoken lines from the business facts, added to the audio mix as a voiceover, plus an optional lip-sync step that uses MuAPI credits and only starts after you confirm
- [ ] Bulk campaigns of 30, 100, 250 or 500 businesses with a server queue, per-business photo picks, readiness, review, retry and approvals that follow your account across devices
- [ ] Source video picker in Advanced mode, the same one as Simple mode, with a notice of which of your choices a newly chosen video cannot show
- [ ] Recommended videos for the business: ranked existing demos with the reason, from the exact niche down to general-purpose business videos
- [ ] Dub the chosen video into another language (178 languages) with the provider's translate model: speech translated, voice cloned and lips matched, only after a cost note and a confirmation, with Undo
- [ ] Analyze video: scenes with pictures and lengths, optional on-screen text and speech, per-scene narration lines for Smart Speech, remembered per video
- [ ] Quality check: after you generate speech, after sync, before render and after render, the modal lists what is wrong with the spoken line, with a Listen and check button that asks before downloading the 80 MB Whisper model and says Uncertain instead of passed when it is not sure
- [ ] Batch quality check: each finished video in a batch shows its own check (names, prices, unresolved tokens, audio, timing) and the same result is saved in the results CSV and manifest
- [ ] Smart Speech From the website can draw the approved website facts on the video: the product or service picture, the logo, a screenshot of the website, the offer text and the call to action appear on their own layers at the moment the narration says them, each with the page it was read from; only ticked facts with a page address are used, and website text is shown as plain text
- [ ] Smart Speech Script tools: a Hear a name control plays just the first name or the business name as it will be spoken (with your pronunciation rules applied), next to the resolved Spoken and On screen previews; a missing detail says there is no value instead of playing anything
- [ ] Smart Speech Align to script gives word times with a confidence for every word (English and Spanish), labelled forced; word times can be edited by hand and the edit is kept with the clip
- [ ] Free local dubbing fits each translated line into the original timing: shorten wording first (protected names, prices and web addresses are never cut), trim silence, faster natural speech up to a limit you set, a small run-on, then a clear warning telling you what to change
- [ ] Preview and approve: Video size (720p, 1080p or 4K, each greyed out with the reason when this browser's encoder cannot make it), shape and frame rate (24, 25, 30, 50, 60), Try again after a failed render, and extra files that need no render: Narration (.wav), Captions (.srt, .vtt, .json) and Timing (.json) written from the same placement the preview plays
- [ ] Smart Speech translation memory and glossary: a line already translated is reused, your own wording wins, and glossary lines (term = wording) are kept in every translation
- [ ] Smart Speech language detection (the browser's detector when ready, otherwise a local check of the words), right-to-left text direction, and dates and prices written the local way
- [ ] Smart Speech token check: old spellings such as {{first_name}} are listed and can be updated to the current names in one click; unknown details are flagged and never spoken
- [ ] Captions: timing .json download, bilingual .srt, .vtt and .ass, editable words and times for each line, and a label that says where the timing came from (native, forced, transcribed or estimated)
- [ ] Translate captions to another language on this device (names, numbers and links kept): a visible progress, a download question first, Cancel, and a plain Try again after a failure; the original is kept and both languages can be drawn in the video, including Arabic (right to left) and Chinese
- [ ] Batch videos: a Language column in the CSV plus Translate each recipient's line gives each recipient their own translated spoken line, on-screen headline, offer and call to action, voice and captions; words you list under Words to keep as written stay unchanged
- [ ] Smart Speech Write a script: eight kinds of script (marketing, product demonstration, service promotion, personalized outreach, video sales letter, educational, testimonial introduction, call to action) written only from the details you type; a sentence whose detail is missing is left out, one sentence can be written again, and Shorten / Expand to the scene fit a line to its scene length without touching names, the offer, the call to action, the website or the phone number
- [ ] Smart Speech modes Translate and dub and Personalized in several languages open the Dub and Batch panels for you; if the line is longer than the picture, Flexible length can hold the last frame or play the video again instead of only making the video longer
- [ ] Audio mix Sound shaping per track: high-pass and low-pass filters, a three-band equaliser, compressor, de-esser, pan, silence removal, noise reduction (Enhance speech) and voice-or-backing isolation with a quality report; the shaped sound is rendered once and used by both the preview and the export. Split, duplicate and crossfade clips, see the video's own sound as a waveform, and download the final soundtrack as WAV, MP3, M4A or FLAC at the sample rate you choose
- [ ] Smart Speech Model manager (in the voice window): shows what this browser can run (WebGPU, WebAssembly, SIMD, CPU cores, memory, video encoders, storage), lists every stored voice model with its size and a Delete button, keeps to a storage limit you set, and downloads the Supertonic voice only after you agree, with progress, Cancel, Try again and resume from where an interrupted download stopped; each file is checked against its pinned size and SHA-256. Run mode (Low memory, Performance, Quality) decides how long a model stays loaded and whether Kokoro uses its 8-bit or full-precision file; only one heavy voice engine runs at a time. A voice file that is refused, cut short or cannot be stored is not kept, and the message says what to do.
- [ ] Website findings (Find your business > What we found): on the Brand tab the colors, headline and slogan the site states can each be used with one click ("Use these colors", "Use" on the headline), and on Contact & hours "Use as description" fills the tagline. Nothing is applied until you click; the values arrive in the Personalize step exactly as the site wrote them. Videos the site publishes are listed on the Brand tab; "Use as my video" downloads one into this browser only when you press it (the site must allow it, otherwise you are asked to upload the file). A spoken line that says a business detail you later changed is flagged in the quality check, with "Update the spoken line" opening Smart Speech with the changed sentences already rewritten.
- [ ] Smart Speech controls: Voice sentence by sentence (free voices): each sentence of the line is listed, "Hear this sentence" voices just that one before anything else, "Voice again" redoes one sentence, an edit voices only the sentence that changed, and "Pause between sentences" adds real silence between them (0 to 1.5 s). Volume sets how loud the line is when it is added. A pronunciation kept for one recipient (Applies to: One recipient) is heard in that recipient's video only.
- [ ] Smart Speech About this engine: every voice engine lists its model and version, languages, locales, voices, accents, where it runs, hardware needed, download size and state, and what it can or cannot do (word, phoneme and mouth-shape times, speed, pitch, expression, pronunciation, streaming, batch, progress, cancel). Nothing is claimed beyond what the engine does.
- [ ] Smart Speech Last line: after each voice line the window shows the engine, voice, language, how long the audio really is, its sample rate and format (read from the finished audio), how long it took and the download percentage while a voice model downloads. Cancel stops the engine, and a failed download shows the reason and changes nothing.
- [ ] Smart Speech Pick an engine for me: choose by language, by a voice you want to keep, by needed mouth shapes, phoneme or word times, by speed or pronunciation control, by voices already downloaded, and by what the browser and the device memory can run. A need no free engine meets is refused in words and no paid engine is tried.
- [ ] Text styling and arrange tools in Advanced Editing: letter and line spacing, upper/lower/title case, text opacity, outline, shadow, gradient and a rounded text background box, a manual font size with a fit-text switch, a nine-point text anchor, and align, distribute, match-size, fit-text and automatic layout tools for the layers you select
- [ ] Customer reputation panel: paste reviews or import a CSV, see an indicative sentiment summary with evidence quotes and nine written outputs
- [ ] Brand and visual tools in the thumbnail designer: brand color roles from a logo and photos, image optimization with an EXIF report, nine marketing graphic templates and nine video templates

### Templates (17) — tour 106 s, reel 49 s
- [ ] Search box "Search templates..." that filters cards by name, description, category, output type and niche.
- [ ] Filter chips: All, Standard, categories, and an industry group after a "|" divider.
- [ ] Industry sections are marked "Industry" with a count and a cyan style.
- [ ] Template Studio with Model picker, Media Sources, AI Enhancer, Advanced controls, Generate, Download, Publish to Social, Regenerate.
- [ ] Four output tabs: Enhanced Prompt, Scene Beats, Voiceover, Negative Prompt.
- [ ] Search templates... box and filter chips (All, Favorites, Recent, Prompts, Standard, categories, industries).
- [ ] Favorites and Recent: star templates, and reopen the ones you used lately.
- [ ] Prompts chip: 12 curated prompts with "Try this prompt" into Image Studio.
- [ ] Custom thumbnail: 🖼 button on cards and in the studio to create your own cover.
- [ ] Try an example and "Copy link with these inputs" for quick starts and sharing.
- [ ] Presets: save, load and delete named sets of field values per template.
- [ ] Duration, Resolution, Effect and Native audio settings, cost estimate and Ctrl/Cmd+Enter.
- [ ] Enhance buttons (add style words to a field) and the ⋯ menu (GTM Boost, Recipes, Prompts).
- [ ] Creative Intelligence: five editable tiles (niche, scene, cinematic, style, keywords).
- [ ] Generate with validation messages, Cancel button and recovery of finished runs.
- [ ] Result actions: Download, Publish to Social, Regenerate, Use these inputs, Extend, History strip, Add AI Captions.
- [ ] Personalize: send the prompt to Personalizer for personalized variants.

### Lead Finder (24) — tour 105 s, reel 48 s
- [ ] Find businesses button that opens the search modal
- [ ] Business Type / Niche dropdown with 18 niches
- [ ] Location field and Search Radius buttons of 5, 10, 15, 25 or 50 mi
- [ ] Scored search results, with a note when a business is Not listed in OpenStreetMap
- [ ] Find My Brand button for website discovery
- [ ] Saved leads list with a Refresh button and a count
- [ ] Eight pipeline stages: New, Qualified, Shortlisted, Demo Created, Contacted, Responded, Converted, Not Interested
- [ ] Lead stage selector and a Notes field in the modal
- [ ] Saved Clients and client profile (Save Client / Update Client)
- [ ] Simple Mode guided window: Find your business, Your video, Personalize, Preview and approve
- [ ] Search by business type, location and radius (5, 15 or 50 mi in Simple Mode), or enter a website, or reuse a saved business profile
- [ ] What we found panel and Discovered assets grid with Use N assets and Save this business
- [ ] Advanced Editing toggle and fullscreen button
- [ ] Match score and status chips on results, with Show N more paging
- [ ] Open now first, Export CSV and New Search
- [ ] Save Lead, Saved Leads panel with star, stage, notes, Open in Personalization and Delete
- [ ] Looks wrong flags with hidden bar and Undo flags
- [ ] Saved searches (Save this search, Run, delete)
- [ ] Website check, outreach message draft, similar businesses and nearest competitors
- [ ] Show competitor map and market stats (Lead Finder results): Leaflet map, competitors in radius, density, mean nearest-neighbor distance, coverage at a service radius and a 0 to 100 saturation score, each tagged Found or Estimate
- [ ] Service-area reports: prospect list, competitor comparison, saturation assessment and opportunity report as Markdown or CSV, plus the map as SVG or PNG
- [ ] Business intelligence profile (.md): website content (products, prices, offers, testimonials, FAQs, calls to action, blog) plus registry records (Wikidata, GLEIF, SEC EDGAR) for covered companies
- [ ] Article and feed reader for a business's public pages and feeds
- [ ] Audit a prospect's site: SEO checklist, links, speed plan, keywords and topics, accessibility, conversion ideas and annotated desktop and mobile screenshots, exported as Markdown, CSV or Print / PDF

### Find My Brand (10) — tour 72 s, reel 46 s
- [ ] Free and signed-out
- [ ] Opens automatically when you arrive.
- [ ] Paste a website URL with Find brand / Find again.
- [ ] Shows logo, brand colors, description and images found on the page.
- [ ] Edit business name, offer and call to action.
- [ ] Click images to keep or drop them.
- [ ] Scan more pages for fonts, tone, offers and customer quotes.
- [ ] Save Brand Kit
- [ ] Make a video, Cinema, Storyboard or Animation Agent project from the kit with a length and shape.
- [ ] Nothing is generated or charged.

### SmartVidDownloader (21) — tour 151 s
- [ ] Download by link: one or many URLs, video or audio
- [ ] Format and quality choice, frame rate, time range, subtitles and save folder
- [ ] One-Click Download with preset quality (Best ≤4K to Worst ≤360p) and container
- [ ] Download Playlist with preview and a selected range
- [ ] Download queue with pause, resume, retry, logs and Troubleshoot
- [ ] Download history with filters, Select, Remove Selected and Open File
- [ ] Cookies file for videos that need a signed-in account
- [ ] Subscriptions to channels and RSS feeds with auto download and keyword filters
- [ ] Transcripts made by speech models on the server, also for uploaded audio or video files
- [ ] Speaker labels with Adjust speakers
- [ ] Search, edit and translate a transcript; bilingual view; built-in player
- [ ] Export as .txt, .md or .srt, or a video with soft or burned-in subtitles
- [ ] AI skills: Overview, Bullet Points, Generate FAQ, Create a mindmap, Translate, Rewrite as an article and more; custom skills
- [ ] **[reword]** Built-in AI powered by OpenAI, with no API key or setup
- [ ] Chat with an agent that can download, convert, clip and transcribe, with your approval
- [ ] Settings for theme, language, downloads, metadata, transcription models, proxy and MCP
- [ ] Supported Sites list
- [ ] Transcript sidebar tabs: Transcript, skill tabs, All skills menu, New chat and a History panel with Rename and Delete.
- [ ] Speakers and Info tabs show who spoke and the details of the video, file and transcript.
- [ ] Built-in player playlist with drag to reorder, Move up, Move down and Remove.
- [ ] Troubleshoot button on a download row starts an AI diagnosis of that task.

### Library (10) — tour 87 s, reel 45 s
- [ ] Filters: All, Images, Videos, Audio, Uploads (with counts).
- [ ] Sort: Newest first / Oldest first.
- [ ] Search by prompt or model (also matches template name).
- [ ] Hover quick actions: Download, Copy prompt, Save, Delete.
- [ ] Click a video to open the video viewer: full player tools, its prompt and details, Download, Get link, Publish to Social, Add AI Captions, Create landing page, Regenerate (opens Video Studio with the prompt filled in), Personalize, Edit video (opens the video in Timeline, Workbench, Video Studio, Lip Sync or Video Tools), and your other videos to switch between. Images open a detail view with a Download button. The viewer also has Delete, which asks first.
- [ ] Uploads view with "Use in studio" and Delete.
- [ ] Audio clips play inline with a player.
- [ ] My Video Pages: open and manage your saved landing pages (edit, publish, share, analytics).
- [ ] Create landing page: from the preview of an image or video, build a landing page with it.
- [ ] Thumbnail: add a thumbnail to a result that is already saved. It opens the same Thumbnail drawer the studios use, and the thumbnail then shows on that result.

### Academy (10) — tour 137 s, reel 57 s
- [ ] 24 tracks, 134 lessons and 138 templates (counts come from the catalog).
- [ ] Overall Progress bar on the hub and a per-track "completed/total" counter.
- [ ] "Mark as completed" / "Mark as incomplete" round check button on each lesson row and on the lesson page.
- [ ] Bookmarks: "Bookmark for later" (star), "Bookmarked", "Remove bookmark"; bookmarked lessons are listed on the hub under "Bookmarks (N)".
- [ ] "Copy link" button on a lesson page that copies a share URL (button text changes to "Copied!").
- [ ] Lesson tabs: Learn, See, Create.
- [ ] Template editor tabs: Create, See, Learn.
- [ ] "Create With Smart Video" and "Use Template" buttons on templates; "Try this in <Studio>" on example media.
- [ ] "Reset progress" button on the hub.
- [ ] Template editor fields: each Track 01 worksheet has its own fields, checklists and buttons.

### Free Smart Captions (3) — no tour or reel; match clips at scripting
- [ ] Automatic captions from your video, with word-by-word highlighting.
- [ ] Styles for brand and trending looks, with brand colours and fonts.
- [ ] Edit timing and text, then export a captioned MP4.

### Free Smart Speech (0) — no tour or reel; match clips at scripting
- [ ] No feature list extracted; take from the page at scripting

### Animated Design Library (0) — no tour or reel; match clips at scripting
- [ ] No feature list extracted; take from the page at scripting

### Free Webinar Recordings (0) — no tour or reel; match clips at scripting
- [ ] No feature list extracted; take from the page at scripting

## OTO 1

### Image Studio (23) — tour 127 s, reel 46 s
- [ ] One prompt bar for text-to-image and image-to-image (the studio switches mode when you add a reference image).
- [ ] Model button with a searchable, provider-grouped picker; the studio remembers your last text-to-image model and aspect ratio between visits.
- [ ] Aspect Ratio button with the ratios each model supports (for the default Nano Banana model: 1:1, 3:4, 4:3, 9:16, 16:9, 3:2, 2:3, 5:4, 4:5, 21:9).
- [ ] Resolution (quality) button that appears only for models that have resolution or quality options (for example 1k/2k/4k, low/medium/high, or basic/high).
- [ ] Advanced panel with a Style Preset list (None, Photorealistic, Anime, Cinematic, Oil Painting, Watercolor, Digital Art, Concept Art, Cyberpunk), Batch Count 1-4, Reference Strength 0-100 (image-to-image only) and model-specific controls.
- [ ] Tools panel with Quick Starters and a Prompt Enhancer (enhancement tags, Copy, Use in Generator).
- [ ] Reference images: upload, paste, browse Pexels stock photos, attach via the attachment toolbar, or sketch with the Draw button.
- [ ] Multi-image image-to-image for models that accept several reference images.
- [ ] Special model extras: an Effect menu for models that take a named effect, and a 'Swap face image' slot for face-swap models.
- [ ] Prompt helpers: Prompts (prompt gallery), Recipes, GTM Boost and Personalize ({{token}} replacement from a selected contact).
- [ ] Thumbnail button to generate a custom thumbnail for the studio.
- [ ] Result canvas with Regenerate, Download, New and Publish to Social, plus a History strip with per-image download and delete.
- [ ] Pending-job recovery: if you reload while an image is generating, a finished result is recovered with the message 'Recovered a generation that finished while you were away'.
- [ ] An examples gallery below the prompt bar, with a 'Show all ... image prompts' button.
- [ ] Three-dot menu next to the prompt box with '🎯 GTM Boost', '📋 Recipes' and '📚 Prompts'.
- [ ] 'Personalize' button that fills {{token}} placeholders in the prompt from a selected contact.
- [ ] '🖼 Thumbnail' button to generate a custom thumbnail for the studio.
- [ ] Pexels button and attachment toolbar as extra ways to add reference images.
- [ ] Clear messages when something is missing: prompt, reference image or swap face image.
- [ ] 'Create landing page' button on the result that puts the image on a landing page.
- [ ] History strip: click a thumbnail to show it again, hover for download and delete buttons (delete asks for confirmation).
- [ ] Examples gallery under the prompt bar and automatic recovery of an image that finished while the page was closed.
- [ ] Opens prefilled from other pages: a model or prompt chosen on Text to Image / Image to Image, or a link with a template, prompt, style or aspect ratio.

### Video Studio (16) — tour 149 s, reel 47 s
- [ ] Three automatic modes: text-to-video (prompt only), image-to-video (an image is attached) and video-to-video (a video is attached). The studio switches model lists for you when you attach or clear media.
- [ ] A workflow menu with these exact options: 'Text to video', 'Animate image', 'Keyframes (start + end)', 'References', 'Edit video', 'Extend uploaded video', 'Motion transfer'.
- [ ] A catalog model picker (button labeled with the current model name, tooltip 'Select AI video model') with a large list of text-to-video, image-to-video and video-to-video models.
- [ ] Per-model controls: aspect ratio, duration (shown like '5s'), resolution (default label '720p' if the model gives none) and quality (default label 'basic'). Only the values the selected model supports are offered.
- [ ] Attachment buttons for start frame, end frame, image and video. A button to browse stock photos for the reference image, one to browse stock videos for video-to-video, and a button that pulls the last frame out of a video file for image-to-video.
- [ ] Advanced panel with 'Native Audio' and 'Character Lock' toggles plus the chosen model's own settings (negative prompt, seed, mode and others). Effect models show an effect menu, models that take audio show an Audio upload button, and models that take several reference images let you pick more than one.
- [ ] Motion & Style panel with a 'Camera Speed' slider and a Style Preset row (None, Cinematic, Anime, Realistic, Watercolor, Noir).
- [ ] Prompt helpers in a three-dot menu: GTM Boost, Recipes, Prompts. Also a Personalize button and a Thumbnail button.
- [ ] Result screen: Regenerate, Download, Extend (or Upscale to 4K), Open in Render, + New, Publish to Social, Add AI Captions, a scrubber and a History strip.
- [ ] Interrupted jobs are recovered: if a generation finished while you were away, a toast says 'Recovered a generation that finished while you were away'.
- [ ] Source button (tooltip 'Video source / workflow') whose menu holds the seven workflows; a model picker with category tabs, provider filter and 'Search models...'.
- [ ] **[reword]** Generate button with cost estimate ('≈ N credits' for video-to-video), progress overlay and Cancel; on failure it turns into '↻ Retry' with an inline error.
- [ ] Start-frame helpers: stock photo button ('Browse stock photos for i2v reference'), 'Use last frame of a video as I2V source' and the end-frame button.
- [ ] Result screen extras: 'Get link' (file link + watch page), 'Create landing page', frame scrubber and a right-hand History strip with Download and Delete on each thumbnail.
- [ ] Example Gallery with 'View Prompt' and 'Create This Style', and a 'MiniMax H3 Example Styles' rail at the bottom of the page.
- [ ] Prefill from other places: a prompt from the studio landing pages or GTM Boost, a sketch from Image Studio, template / academy links, and 'Edit in Video Studio' hand-offs (optionally starting Generate automatically).

### Cinema Studio (18) — tour 112 s, reel 47 s
- [ ] Cinema Prompt Builder: a collapsible card with a 'Base scene description...' box, Camera and Lens lists and a live prompt preview; the 'Use in Prompt' button copies the built prompt into the main prompt box.
- [ ] Camera settings overlay opened from the summary card (tooltip 'Open camera settings') with four columns: Camera, Lens, Focal Length, Aperture.
- [ ] Quick camera builder (tooltip 'Quick camera builder'): Camera, Lens, Focal, Aperture, Movement and Film Look lists with a Preview and a 'Use This Setup' button.
- [ ] Video / Image output switch (your choice is remembered in the browser).
- [ ] Model button with a split-pane catalog picker for 'Text to Video' and 'Image to Video' models and a search box ('Search models...').
- [ ] Aspect ratio choices 16:9, 21:9, 9:16, 1:1, 4:5 and resolution choices 1K, 2K, 4K.
- [ ] Attachment toolbar for Start frame, End frame, Image, Video and Audio references; a stock-photo button ('Select Reference Scene') for a reference scene.
- [ ] Character Lock toggle, GTM Boost in the three-dot menu, Personalize and Thumbnail buttons, and an Advanced panel.
- [ ] Result actions: ↻ Regenerate, ↓ Download, ⧉ Copy Prompt, ⧉ Copy Link / Copy Image, + New Shot, Add AI Captions, Publish to Social, and a History rail.
- [ ] Reload recovery: a generation that finished while you were away is restored with the toast 'Recovered a generation that finished while you were away'.
- [ ] Model button, aspect ratio and resolution menus with a searchable model catalog.
- [ ] Advanced Options card with Duration (s), Resolution and model-specific controls.
- [ ] GTM Boost in the three-dot menu rewrites the prompt box for marketing use.
- [ ] Personalize button applies contact-based assets and prompt tokens.
- [ ] Thumbnail button creates a custom cover image for the clip.
- [ ] Stock-photo button picks a Pexels reference scene as the start frame.
- [ ] History rail with Load and Delete, saved up to 50 results in this browser.
- [ ] Retarget and Create landing page buttons on the result screen; Escape closes camera panels.

### Product Shot Studio (12) — tour 123 s, reel 47 s
- [ ] Two modes: 'Product shot' and 'Ad video'.
- [ ] **[reword]** Two product models: Product Shot (default) and Product Photography, both from MuAPI.
- [ ] Nine Scene Presets and four Output Formats with aspect ratios.
- [ ] Upload an image or video, or browse Pexels stock photos for a test image.
- [ ] Ad video: script with @image1 / @image2 references, avatar presets, extra reference images, six video format presets, five aspect ratios, 720p/1080p, durations 4-15 seconds.
- [ ] Result card with Download, Generate Again and Publish to Social.
- [ ] Saved to generation history under the commercial studio.
- [ ] Three-dot tools menu with Recipes and Prompts.
- [ ] Result card actions: Download, Generate Again, Publish to Social, and (ad videos) 💬 Free Captions.
- [ ] Ad video checks: script and product image are required, and the product must be an image.
- [ ] 'Video Pages' button that puts the latest result on a landing page.
- [ ] Step cards and a collapsible 'Quick Tips' list under the form.

### Character Studio (12) — tour 113 s, reel 51 s
- [ ] Two face-preserving models: Flux PuLID (Black Forest Labs) and Subject Reference (MiniMax).
- [ ] Reference Face upload for a photo or video, plus a Pexels stock-photo browser button.
- [ ] Character Description text box with an example placeholder.
- [ ] Five Expression Presets that add wording to your description: Happy, Sad, Angry, Surprised, Neutral.
- [ ] Model-specific Advanced controls (shown when the chosen model defines extra options such as aspect ratio).
- [ ] Action row with Thumbnail, Advanced and Personalize buttons, plus a three-dot tools menu (GTM Boost, Recipes, Prompts).
- [ ] Saved Characters list that can reload a stored character's image and description into the form.
- [ ] Result card with Download, Generate Again and Publish to Social.
- [ ] Every successful image is saved to your generation history under the character studio.
- [ ] Example Gallery of sample characters at the bottom of the page.
- [ ] Reference picker: Upload new, From URL, drop/paste and earlier uploads.
- [ ] Generate Character button: face check, default prompt and success toast.

### AI Influencer (17) — tour 127 s, reel 51 s
- [ ] Reference upload for a photo or video, plus a Pexels stock-photo button.
- [ ] Visual Attributes with Face, Body and Style tabs and about 20 sub-categories of picture options.
- [ ] Shuffle (randomise) and Reset (clear) buttons.
- [ ] 20 Style Presets, default Realistic.
- [ ] 4 Output Formats: Instagram Post (1:1), Story / Reel (9:16), YouTube Thumb (16:9), Pinterest Pin (2:3), plus quick ratio buttons 3:4, 1:1, 9:16, 16:9 above the preview.
- [ ] Seed lock toggle in the Advanced panel.
- [ ] Optional 'Additional instructions' text box.
- [ ] Model picker: pill that opens a searchable split-pane list of photo-plus-prompt models.
- [ ] History strip of up to 50 generated characters with download and delete.
- [ ] Thumbnail, Personalize, GTM Boost, Recipes and Prompts helpers.
- [ ] Example Gallery at the bottom.
- [ ] Model pill: opens a split-pane picker (provider list, 'Search models...', All / Text to Image / Image to Image tabs) limited to models that take one photo plus a prompt.
- [ ] Reference picker: Upload new, From URL, drop/paste and earlier uploads.
- [ ] Generate Content button with photo and sign-in checks.
- [ ] Thumbnail button for a custom cover image.
- [ ] More tools menu (GTM Boost, Recipes, Prompts) and Personalize.
- [ ] Example gallery and pre-filled start from 'Create This Style'.

### Avatar Studio (14) — tour 111 s, reel 47 s
- [ ] Model selector button at the top with a searchable list of avatar and lip sync models.
- [ ] 'Source Video/Image' upload (also browse stock media from Pexels).
- [ ] 'Audio (for lip sync)' upload (shown only for models that use audio).
- [ ] 'Prompt (optional)' box with placeholder 'Describe the animation you want...' (shown only for models that accept a prompt).
- [ ] 'Native Audio' toggle (shown only for models that support it).
- [ ] Advanced panel for model-specific options, and a Thumbnail button for a custom thumbnail.
- [ ] Result card with video player, 'Download Video', 'Publish to Social' and '💬 Add AI Captions'.
- [ ] More-tools menu: GTM Boost, Recipes, Prompts; Personalize trigger.
- [ ] Example gallery of sample avatar assets at the bottom of the page.
- [ ] Source picker: Upload new, From URL, drop, paste, and past uploads.
- [ ] Generate Avatar Video button with source and prompt checks.
- [ ] Thumbnail button for a custom video thumbnail.
- [ ] More tools menu (GTM Boost, Recipes, Prompts) and Personalize.
- [ ] Example gallery of sample avatar videos.

### Audio Studio (25) — tour 113 s, reel 50 s
- [ ] Model picker with search and provider filter covering music, speech, voice cloning and sound-effect models.
- [ ] Prompt box: 'Describe the music or speech you want to generate...'.
- [ ] Style box for Suno models: type any style, or pick a suggestion (Pop, Rock, Electronic, Classical, Jazz, Hip Hop, Ambient).
- [ ] Duration buttons: 15s, 30s, 60s, 120s. MM Audio V2 shows its own 1-30 second Duration slider instead.
- [ ] Voice list for MiniMax speech models (MiniMax system voices such as Friendly Person or Wise Woman), plus a box for the ID of a voice you cloned.
- [ ] Tone list (Neutral, Cheerful, Serious, Excited, Calm, Empathetic, Warm, Authoritative): shown only for a model whose settings include a tone field. No current model has one.
- [ ] Emotion list (None, Happy, Sad, Angry, Surprised, Fearful, Disgusted, Neutral): shown only for a model whose settings include an emotion field. No current model has one.
- [ ] Speed slider (0.5x to 2.0x) for speech models. A Pitch slider appears only for a model whose settings include a pitch field; for speech models without one, the studio shows a hint to describe the delivery in the prompt.
- [ ] Model-specific controls built from each model's options: toggles, dropdowns, sliders, audio uploaders, and rows for speakers and dialogue lines (click '+ Add to …').
- [ ] Reference attachments: upload an audio track (or drop an audio file on the page).
- [ ] Waveform player with Play, Mute, Volume, time display and 'Download Audio'.
- [ ] Audio Editor with Trim and End sliders, Fade In, Fade Out, Apply Edits and Reset.
- [ ] History grid of your last 30 results and recovery of jobs still running after a page reload.
- [ ] Thumbnail button (square cover art), more-tools menu (GTM Boost, Recipes, Prompts) and Personalize.
- [ ] Generate Audio button with sign-in, prompt check and a 'Generating...' overlay.
- [ ] More tools menu: GTM Boost, Recipes and Prompts to fill the prompt box.
- [ ] Personalize: fill {{placeholders}} in the prompt from a chosen contact.
- [ ] Thumbnail button: make square cover art for your tracks.
- [ ] Attachment toolbar: IMAGE, VIDEO and AUDIO references, with Clear on uploaded tracks.
- [ ] Click a history card to reopen that track; results are also saved to the library.
- [ ] MiniMax H3 Example Styles rail with Create This Style.
- [ ] Suno Create, Extend and Remix sing the Lyrics box word for word; leave it empty for an instrumental. They need a Style, and Extend and Remix also need an uploaded track.
- [ ] Minimax Voice Clone: upload a voice sample, choose a Custom Voice ID (at least 8 characters, starting with a letter, with letters and numbers), a preview model and preview text.
- [ ] Suno Voice Cloning has two steps: upload a voice sample, then record the phrase the studio shows and upload it to get a voice ID. Finish within a few minutes, without reloading the page.
- [ ] Generate Audio stays blocked with a message naming any required field that is still empty.

### Lip Sync Studio (17) — tour 114 s, reel 51 s
- [ ] Two input modes: Portrait Image (photo + audio -> talking video) and Video (existing video + audio -> re-synced video).
- [ ] A model picker that lists image-mode models and video-mode models in separate groups.
- [ ] Resolution picker (for models that offer one): 480p, 720p, and on some models 1080p.
- [ ] Optional prompt box: 'Optional: describe the talking style or motion...' (only shown for models that accept a prompt).
- [ ] Upload buttons for portrait image, source video and audio, with progress and a READY state; drag and drop is supported.
- [ ] Pexels stock photo and stock video browsers for portrait or video sources.
- [ ] Result canvas with Download, Regenerate, New, Publish to Social, and Add AI Captions buttons.
- [ ] History panel of recent generations (stored in your browser, up to 30 entries).
- [ ] Resumes generations that were still running if you refresh the page (banner: 'Resuming N pending generation(s)...').
- [ ] Extra tools menu with GTM Boost, Recipes, Prompts; a Thumbnail button; and a Personalize trigger.
- [ ] Upload slots with percentage progress, READY state, drag and drop, and click-to-clear.
- [ ] Play/pause preview of the uploaded audio.
- [ ] Advanced Options panel with the selected model's extra settings.
- [ ] Native Audio switch for models that support it.
- [ ] Create landing page and Retarget buttons on the result.
- [ ] History strip: click to reopen, hover to download or delete.
- [ ] Generate button checks and error messages, plus Pexels attribution chip.

### AI VFX Studio (7) — tour 103 s, reel 47 s
- [ ] Three category tabs with counts: AI Effects (64), Motion Controls (47), VFX (9).
- [ ] Thumbnail grid of effect cards; click a card to select it.
- [ ] Image input by upload or by pasting an https image URL.
- [ ] Optional prompt: describe the subject, for example a red sports car.
- [ ] Four dropdowns: Aspect, Duration, Size, Quality.
- [ ] Generate button with live Rendering message and a results grid with Download links.
- [ ] Results saved to your generation history.

### Video Tools (14) — tour 184 s, reel 50 s
- [ ] Three tabs: Tools, Recast, Motion control (top toggle; ?mode=recast or ?mode=control).
- [ ] 13 tools in the Tools tab chosen with a model selector dropdown.
- [ ] Source Video upload with a stock clip button (Browse stock videos from Pexels).
- [ ] Prompt (optional) box that appears only for tools that take a prompt.
- [ ] Native Audio switch that appears only for tools that support it.
- [ ] Advanced panel, Thumbnail button and Personalize button on the Tools tab.
- [ ] Result actions: Download Video, Publish to Social, Add AI Captions.
- [ ] Recast: three models with orientation control and optional prompt.
- [ ] Motion control: two modes (Motion transfer, Objects swap), four Seedance models, duration, quality, bitrate and audio options.
- [ ] Recast and Motion control keep the last 30 results in this browser.
- [ ] Free AI Captions window: 'Your videos' picker, 32 looks on a real picture, Script & Words editor, History, and video / SRT / VTT / TXT / ASS downloads.
- [ ] Prompt box "More tools" menu: 🎯 GTM Boost, 📋 Recipes and 📚 Prompts, plus IMAGE / VIDEO reference attachments.
- [ ] Action row with 🖼 Thumbnail, Advanced and Personalize, and the "Process Video" button with its checks.
- [ ] Motion video, Character image(s) and the Generate button on the Recast and Motion control tabs, with error messages and a result gallery.

### Brand Studio (8) — tour 131 s, reel 50 s
- [ ] Analyze: paste a website URL, get Brand DNA (name, industry, tagline, value proposition, tone, personality, audience, key messages, colors, fonts, logo, screenshot, imagery and layout style).
- [ ] Recent Brands list (up to 6 cards).
- [ ] Brand DNA editor with editable fields, chip lists, a full color palette editor and Past campaigns, saved locally.
- [ ] Campaign Studio: 6 goals, 4 AI concepts, 8 platforms, up to three platforms generated at once with per-platform status.
- [ ] Asset Editor: Headline/Body/CTA blocks on the asset's picture with Text, Position, Size, Align, Color, Background and Font, plus Swap image, Clean background and Upload image.
- [ ] **[reword]** Photo Studio: 30 presets in 6 categories, multi-select, 1k/2k/4k, optional Direct MuAPI mode with advanced controls.
- [ ] Animate shortcut for branded creative.
- [ ] Personalize button on the Brand DNA page (when a screenshot exists) and on photo results.

### Zack D Studio (18) — tour 82 s, reel 55 s
- [ ] Pipeline button that changes with the step: Write script, Approve script, Generate character sheets, Generate keyframes, Animate clips, Render final cut.
- [ ] Editable script beats with an approval step before anything paid is generated.
- [ ] Look picker, voice picker and extras such as a consistency boost, voice-over and music.
- [ ] Templates: one tap loads an upstream template; loading one never calls a paid API.
- [ ] Redo on any character sheet, keyframe or clip, and a message when part of a batch fails.
- [ ] Final cut assembled in the browser; Download MP4 and Download captions (.srt).
- [ ] **[reword]** Free Captions: transcribe the final cut on your device with Whisper, fix any words, pick a look and render the captions into the video (no credits; transcribed and rendered in your browser).
- [ ] History sidebar and a New project button.
- [ ] Topic box (200 characters) with starter idea chips.
- [ ] Look picker: Plasticine clay, Translucent glass, Bright toy studio.
- [ ] Narration voice picker with 13 voices.
- [ ] Advanced panel: keep clip sound, mix narration and music, trim to planned length, consistency boost.
- [ ] Edit narration and scene text per beat; Rewrite script.
- [ ] Per-card actions: Download, Landing page, Retarget, Copy prompt, Redo, full-screen view.
- [ ] Voice and music cards: generate narration and a music track.
- [ ] Final cut actions: Download MP4, Download .srt, Save to library, New project and Render again.
- [ ] Project autosaved in the browser and unfinished generations resume after reload.
- [ ] History sidebar of saved shorts: replay or remove.

### Smart Video Scheduler (12) — tour 54 s, reel 54 s
- [ ] Month, Week, Day and Queue views with Today and date navigation.
- [ ] Filters by platform, account and status, plus search by title, caption or file name.
- [ ] Drag a post to a new day or hour; the change is saved on the server.
- [ ] Edit, reschedule, publish now, copy to draft and cancel, depending on the post's status.
- [ ] Per-destination status: Draft, Scheduled, Publishing, Submitted, Published, Retry scheduled, Failed, Canceled, Authorization required, Outcome unknown.
- [ ] Plain-language reasons for failures and a safe retry only when the platform clearly refused.
- [ ] Time zone picker; times are stored in UTC and shown in the zone you choose.
- [ ] Preview of the video and thumbnail in the details.
- [ ] Bulk schedule: many videos, many accounts, a caption template, a start time, an interval, a daily limit and a daily time window, with a review before anything is sent.
- [ ] Already-scheduled videos are skipped and repeats never create duplicates; one failing post does not stop the rest.
- [ ] History tab with filters, totals by platform, account and campaign, and a CSV download.
- [ ] Analytics tab: counts of scheduled, published and failed posts.

### Edit Studio (21) — tour 190 s, reel 49 s
- [ ] 16 tool cards: Remove Object, Remove Background, Extend Image, AI Edit, Reframe, Change Dress, Enhance Skin, Colorize, Add Watermark, Upscale, Face Swap, Product Shot, Ghibli Style, Photo Effects, Change Angle, Character & Reference.
- [ ] Each tool has a one-line how-to under its title and its own thumbnail.
- [ ] 'Switch tool' dropdown to jump between tools without going back, and '← All tools' to return to the grid.
- [ ] Deep links: opening /?tool=<slug>#/edit (for example tool=remove-object) opens that tool straight away.
- [ ] Model dropdown on five tools, grouped by maker, with a short note about the selected model.
- [ ] Built-in mask painter for Remove Object (Brush, Erase, Clear, Brush size).
- [ ] Before / After preview with Compare slider, Before and After buttons.
- [ ] Result actions: Download, Generate Again, 'Use result as new source' (chain edits).
- [ ] 'This session' strip of earlier results (appears once you have 2 or more results).
- [ ] **[reword]** Pexels stock photo browser as a source (button titled 'Browse stock photos from Pexels'). The stock browser also has Openverse and Wikimedia Commons tabs for photos: type a search word, each result shows its license and 'credit needed' where the license requires it, and only files that allow commercial use and changes are listed.
- [ ] Cancel button while an edit is running.
- [ ] 72 apps in 7 categories, each with its own presets, sliders and price on the Generate button; 27 make images and 45 make short videos.
- [ ] Source image panel: upload, Pexels stock photos, 'Remove' to clear it, and 'More reference images' for models that take several.
- [ ] 'Apply Edit' button with a progress bar and a Cancel button while an edit runs.
- [ ] Preview panel with Compare, Before and After buttons, a BEFORE/AFTER slider and a 'Result' title.
- [ ] Result buttons Download, Generate Again and 'Use result as new source', plus a 'This session' strip of earlier results.
- [ ] Studio header with '← All tools', a 'Switch tool' dropdown and tool links that stay in the address bar.
- [ ] 'Apps' section under the tools with a 'Search apps…' box, category chips and VIDEO / IMAGE badges.
- [ ] Apps have a Style/Preset picker, adjustment sliders, a 3D camera (Angles, Zooms), optional extra inputs and a price on the Generate button.
- [ ] 'Video Pages' button in the preview header that puts the latest result on a landing page.
- [ ] Open PSD, TIFF and (in browsers that can) HEIC files on your own device, using the 'Use a file from this device (not uploaded; also PSD, TIFF, HEIC)…' link under the source.

### Upscale Suite (10) — tour 100 s, reel 52 s
- [ ] **[reword]** Three upscale methods in a provider-style picker: AI Upscaler (MuAPI), Topaz Upscale (Topaz) and Seed Upscale (ByteDance).
- [ ] Scale Factor choice of 2x, 4x or 8x for Topaz Upscale (default 2x), found in the Advanced panel.
- [ ] Upload an image with the picker button, or browse stock photos with the Pexels button.
- [ ] 'Upscale Image' button that shows 'Upscaling...' while it works.
- [ ] Result card with the enlarged image, a Download link and a Publish to Social button.
- [ ] Thumbnail button to generate a custom studio thumbnail.
- [ ] Tools menu (three dots) with Recipes and Prompts.
- [ ] Every upscale is added to your generation history so you can find it in the Library.
- [ ] 'Video Pages' button that puts your finished upscale (or your newest creation) on a landing page.
- [ ] Step cards and a collapsible 'Quick Tips' list under the form.

### Storyboard Studio (19) — tour 129 s, reel 49 s
- [ ] Story brief: description box plus 'Customize (type, tone, length, frames, characters, style)'.
- [ ] Automatic plan of 3 to 12 frames with shot type, camera movement, duration, visual description, narration and notes.
- [ ] **[reword]** Fallback template storyboard that follows a story arc (Hook, Setup, Problem, Turn, Detail, Action, Experience, Scale, Payoff) when no OpenAI key is available.
- [ ] Per-frame editing: Shot, Camera, Seconds, 'What we see', 'Narration / dialogue', 'Director notes', reference image, '✨ Start from shot preset', GTM enhance.
- [ ] Frame image generation for one frame, all frames ('Generate all frames' / 'Stop'), and 'Retry failed'.
- [ ] Toolbar: project name box, Save, Load, Export menu, '+ Add frame', Undo, Redo, Layout, model button, aspect ratio button, 'Send to video studio', Thumbnail, Personalize, and a tools menu.
- [ ] Generation settings panel: Negative prompt, Guidance scale, Steps, Seed and 'Use the previous frame as a reference'.
- [ ] Timeline strip showing the total length and each frame's shot, camera and seconds; drag a frame's right edge to change its length (1 to 60 seconds).
- [ ] Compare frames overlay (choose two frames side by side).
- [ ] Autosave after you have saved or loaded a project, and keyboard shortcuts Ctrl+S, Ctrl+Z, Ctrl+Shift+Z.
- [ ] Model button and aspect ratio button (text-to-image models) with settings that follow the model.
- [ ] Reference image per frame by upload, library or Pexels ('Browse a reference frame from Pexels').
- [ ] Drag frame cards to reorder; click a generated image for a full-screen preview.
- [ ] GTM Boost (whole board) and '🎯 Enhance' (single frame).
- [ ] Tools menu also holds Recipes and Prompts.
- [ ] Clickable Timeline strip that jumps to the frame.
- [ ] 'Publish' button on each frame card.
- [ ] Brief helpers: 'or build the frames by hand', 'Edit brief', 'New storyboard', folded 'How it works'.
- [ ] Signed-in projects sync to your account (Save, Load, Delete, cloud marker and sync status), with a prompt before overwriting a copy changed on another device.

### Effects Studio (15) — tour 140 s, reel 47 s
- [ ] Six effect tabs: Image Effects (18), Nano Banana (17), Kontext Effects (13), Video Effects (64), Motion Controls (47), Video FX v2 (41). The counts are shown on each tab button and come from the model lists in the code.
- [ ] Thumbnail grid of effect cards and a Search effects... box that filters by name.
- [ ] Upload an image or a video, browse stock photos from Pexels, or attach extra reference files from the toolbar next to the prompt box.
- [ ] Optional prompt box. For Kontext Effects, Video Effects and Motion Controls the studio fills in the effect name if you leave it empty.
- [ ] Advanced panel with Guidance, Steps, Seed, Negative Prompt, Effect Strength and Denoise Strength, saved in your browser, with Reset to defaults.
- [ ] Compare button for a side-by-side Input and Output view.
- [ ] Result actions: Download, Add to Library, Insert into Timeline, Add AI Captions (video results only), Publish to Social.
- [ ] Effect Layers with blend modes and opacity (experimental, see limitations).
- [ ] Motion graphics (Vibe Motion) mode with Generate and Edit (Remix) and a saved gallery of your last 30 results in this browser.
- [ ] Extras menu (three dots) with Recipes and Prompts, plus Thumbnail and Personalize buttons.
- [ ] Input panel with upload, Pexels photo browser and reference attachments.
- [ ] Three-dot menu with Recipes and Prompts; 'Optional prompt...' box.
- [ ] Effect search and selected-effect badge.
- [ ] Landing page and Retarget buttons on the output actions.
- [ ] Effect Layers rows with blend mode and opacity; 🎬 animate toggles beside the Advanced sliders.

### Animate Studio (13) — tour 120 s, reel 49 s
- [ ] Three source types: Upload image, From Photo Studio, or From campaign asset.
- [ ] Motion Prompt box with five one-click suggestion chips.
- [ ] Duration choices 3, 5, 10 and 12 seconds; Resolution choices 480p, 720p and 1080p.
- [ ] Default model Seedance Lite, or Choose a model with a large list of image-to-video models.
- [ ] Optional advanced fields for the chosen model (only those it supports, such as Negative Prompt or Seed), plus Thumbnail URL.
- [ ] Use My Brand / Connect Personalization row for brand details.
- [ ] Result card with video player, details line and Download button.
- [ ] Animation History grid of the latest 8 animations for your brand.
- [ ] Hand-off from Storyboard Studio of frame image, motion prompt and duration.
- [ ] Source tab From campaign asset: pick an image from your brand's campaign assets.
- [ ] Result card buttons: 💬 Free Captions and Download.
- [ ] Video Pages button to put the finished video on a landing page.
- [ ] Clear checks and errors: "Please upload an image first" toast and an "Animation failed" banner.

### Cinema Templates (19) — tour 123 s, reel 52 s
- [ ] 46 cinematic templates: 45 video templates and 1 image template (Movie Poster).
- [ ] Browse filters: Favorites (heart on a card), Recent, My Templates; '← Show All' returns to the full grid.
- [ ] Quick Mode and Advanced mode buttons on the create screen; a Save button stores your project ('Project saved!').
- [ ] Video Intent panel (Video Type, Aspect Ratio, Tone, Style Preset, Lighting Preset, Color Grade, Target Audience, CTA, Subject, Premise) that is saved automatically and has a Reset button.
- [ ] AI Enhancer switch (on by default) with an Advanced Controls area: Template Type, Niche, Business Type, Audience, Subject, Setting, Visual Style, CTA.
- [ ] Creative Intelligence cards: Auto-Detected Niche, Scene Structure, Cinematic Enrichment, Visual Style, Enhancer Keywords.
- [ ] Editable output tabs: Enhanced Prompt, Scene Beats, Voiceover, Negative Prompt, with a prompt length counter.
- [ ] Scene Timeline (with a Refresh button) and Scene Builder (+ Add Scene, Storyboard).
- [ ] Media Sources: a start/reference image and a source video; a route badge shows Text -> Video, Image -> Video, Video -> Video, Text -> Image or Image -> Image.
- [ ] Model picker (same catalog family as Video Studio), Thumbnail, Advanced, Personalize and GTM Boost.
- [ ] Result preview with Regenerate, Extend (Seedance 2.0 results only), Open in new tab, Download and Publish to Social.
- [ ] Heart and 🖼 buttons on every template card.
- [ ] '✨ Try an example', Presets ('Save as…'), remembered answers, '🔗 Copy link with these inputs' and Ctrl+Enter to generate.
- [ ] Per-field 'Enhance' button and a Tools menu with GTM Boost, Recipes and Prompts.
- [ ] Ratio, Advanced (Character Lock) and Motion & Style (Camera Speed, Guidance Scale, Style Preset) for video templates.
- [ ] Cost estimate under Generate, Cancel and Retry, and clear messages for missing fields or media.
- [ ] Result actions also include '✎ Use these inputs', Retarget, Create landing page and Add AI Captions.
- [ ] Scene editor with Scene Number, Duration (s), Beat / Description and Shots.
- [ ] **[reword]** Save button, 'API key set' indicator and recovery of generations finished while you were away.

### Photo Studio (9) — tour 124 s, reel 46 s
- [ ] Product image from upload, URL or Library.
- [ ] Brand selector (logo and colors) or 'No brand logo'
- [ ] Optional Direction text
- [ ] Resolution 1k, 2k or 4k.
- [ ] 30 presets in 6 categories with aspect ratio, and 'Select all' per category.
- [ ] **[reword]** Generation Mode: Brand API or Direct MuAPI with a model picker and advanced settings.
- [ ] One photo per preset, two at a time.
- [ ] Results with Download, Personalize and Animate →
- [ ] Video Pages button to put the newest result on a landing page.

## OTO 2

### Personalizer (52) — tour 69 s
- [ ] Find your business
- [ ] Optimize assets
- [ ] Choose and check your video
- [ ] Personalize
- [ ] Captions and audio
- [ ] Remove branding
- [ ] Video shape
- [ ] Fix and approve
- [ ] Download video
- [ ] Advanced editing and help
- [ ] Create with or without AI
- [ ] Full Body Recast
- [ ] Email merge links
- [ ] Business discovery in the personalization modal: Quick, Deep or Complete profile, a 12-category checklist, and a review panel where every fact shows its source page and nothing is used until you click it
- [ ] Prepare from the website: tick the products or services a video is about and apply their own photos, headline, call to action, offer and brand colors in one step, with undo
- [ ] Bulk business plans: one sourced plan per business for the video you picked (photos from that business's own pages, what is missing), exportable as CSV; nothing is applied or generated
- [ ] Website discovery depth in the personalization window: Quick, Deep or Complete profile, a 12-category checklist, live partial results and Cancel (Deep and Complete use the shared Scrapling worker)
- [ ] Business overview and profile panel: identity, brand, products, services, locations, marketing proof and readiness in one place, every fact with its source page and a Use button
- [ ] Prepare this video from the website: tick products or services, then apply sourced logo, photos, colors, headline, CTA, intro and outro suggestions in one click, with Undo
- [ ] Brand fonts: a discovered font is matched to the nearest bundled font and can be applied to headlines, CTA, captions and titles (preview and export use the same embedded font)
- [ ] Tone-aware wording: pick or confirm a brand tone and the suggested headlines, CTA, script lines and captions change with it; nothing is invented
- [ ] **[reword]** Spoken lines from the business facts, added to the audio mix as a voiceover, plus an optional lip-sync step that uses MuAPI credits and only starts after you confirm
- [ ] Bulk campaigns of 30, 100, 250 or 500 businesses with a server queue, per-business photo picks, readiness, review, retry and approvals that follow your account across devices
- [ ] Source video picker in Advanced mode, the same one as Simple mode, with a notice of which of your choices a newly chosen video cannot show
- [ ] Recommended videos for the business: ranked existing demos with the reason, from the exact niche down to general-purpose business videos
- [ ] Dub the chosen video into another language (178 languages) with the provider's translate model: speech translated, voice cloned and lips matched, only after a cost note and a confirmation, with Undo
- [ ] Analyze video: scenes with pictures and lengths, optional on-screen text and speech, per-scene narration lines for Smart Speech, remembered per video
- [ ] Quality check: after you generate speech, after sync, before render and after render, the modal lists what is wrong with the spoken line, with a Listen and check button that asks before downloading the 80 MB Whisper model and says Uncertain instead of passed when it is not sure
- [ ] Batch quality check: each finished video in a batch shows its own check (names, prices, unresolved tokens, audio, timing) and the same result is saved in the results CSV and manifest
- [ ] Smart Speech From the website can draw the approved website facts on the video: the product or service picture, the logo, a screenshot of the website, the offer text and the call to action appear on their own layers at the moment the narration says them, each with the page it was read from; only ticked facts with a page address are used, and website text is shown as plain text
- [ ] Smart Speech Script tools: a Hear a name control plays just the first name or the business name as it will be spoken (with your pronunciation rules applied), next to the resolved Spoken and On screen previews; a missing detail says there is no value instead of playing anything
- [ ] Smart Speech Align to script gives word times with a confidence for every word (English and Spanish), labelled forced; word times can be edited by hand and the edit is kept with the clip
- [ ] Free local dubbing fits each translated line into the original timing: shorten wording first (protected names, prices and web addresses are never cut), trim silence, faster natural speech up to a limit you set, a small run-on, then a clear warning telling you what to change
- [ ] Preview and approve: Video size (720p, 1080p or 4K, each greyed out with the reason when this browser's encoder cannot make it), shape and frame rate (24, 25, 30, 50, 60), Try again after a failed render, and extra files that need no render: Narration (.wav), Captions (.srt, .vtt, .json) and Timing (.json) written from the same placement the preview plays
- [ ] Smart Speech translation memory and glossary: a line already translated is reused, your own wording wins, and glossary lines (term = wording) are kept in every translation
- [ ] Smart Speech language detection (the browser's detector when ready, otherwise a local check of the words), right-to-left text direction, and dates and prices written the local way
- [ ] Smart Speech token check: old spellings such as {{first_name}} are listed and can be updated to the current names in one click; unknown details are flagged and never spoken
- [ ] Captions: timing .json download, bilingual .srt, .vtt and .ass, editable words and times for each line, and a label that says where the timing came from (native, forced, transcribed or estimated)
- [ ] Translate captions to another language on this device (names, numbers and links kept): a visible progress, a download question first, Cancel, and a plain Try again after a failure; the original is kept and both languages can be drawn in the video, including Arabic (right to left) and Chinese
- [ ] Batch videos: a Language column in the CSV plus Translate each recipient's line gives each recipient their own translated spoken line, on-screen headline, offer and call to action, voice and captions; words you list under Words to keep as written stay unchanged
- [ ] Smart Speech Write a script: eight kinds of script (marketing, product demonstration, service promotion, personalized outreach, video sales letter, educational, testimonial introduction, call to action) written only from the details you type; a sentence whose detail is missing is left out, one sentence can be written again, and Shorten / Expand to the scene fit a line to its scene length without touching names, the offer, the call to action, the website or the phone number
- [ ] Smart Speech modes Translate and dub and Personalized in several languages open the Dub and Batch panels for you; if the line is longer than the picture, Flexible length can hold the last frame or play the video again instead of only making the video longer
- [ ] Audio mix Sound shaping per track: high-pass and low-pass filters, a three-band equaliser, compressor, de-esser, pan, silence removal, noise reduction (Enhance speech) and voice-or-backing isolation with a quality report; the shaped sound is rendered once and used by both the preview and the export. Split, duplicate and crossfade clips, see the video's own sound as a waveform, and download the final soundtrack as WAV, MP3, M4A or FLAC at the sample rate you choose
- [ ] Smart Speech Model manager (in the voice window): shows what this browser can run (WebGPU, WebAssembly, SIMD, CPU cores, memory, video encoders, storage), lists every stored voice model with its size and a Delete button, keeps to a storage limit you set, and downloads the Supertonic voice only after you agree, with progress, Cancel, Try again and resume from where an interrupted download stopped; each file is checked against its pinned size and SHA-256. Run mode (Low memory, Performance, Quality) decides how long a model stays loaded and whether Kokoro uses its 8-bit or full-precision file; only one heavy voice engine runs at a time. A voice file that is refused, cut short or cannot be stored is not kept, and the message says what to do.
- [ ] Website findings (Find your business > What we found): on the Brand tab the colors, headline and slogan the site states can each be used with one click ("Use these colors", "Use" on the headline), and on Contact & hours "Use as description" fills the tagline. Nothing is applied until you click; the values arrive in the Personalize step exactly as the site wrote them. Videos the site publishes are listed on the Brand tab; "Use as my video" downloads one into this browser only when you press it (the site must allow it, otherwise you are asked to upload the file). A spoken line that says a business detail you later changed is flagged in the quality check, with "Update the spoken line" opening Smart Speech with the changed sentences already rewritten.
- [ ] Smart Speech controls: Voice sentence by sentence (free voices): each sentence of the line is listed, "Hear this sentence" voices just that one before anything else, "Voice again" redoes one sentence, an edit voices only the sentence that changed, and "Pause between sentences" adds real silence between them (0 to 1.5 s). Volume sets how loud the line is when it is added. A pronunciation kept for one recipient (Applies to: One recipient) is heard in that recipient's video only.
- [ ] Smart Speech About this engine: every voice engine lists its model and version, languages, locales, voices, accents, where it runs, hardware needed, download size and state, and what it can or cannot do (word, phoneme and mouth-shape times, speed, pitch, expression, pronunciation, streaming, batch, progress, cancel). Nothing is claimed beyond what the engine does.
- [ ] Smart Speech Last line: after each voice line the window shows the engine, voice, language, how long the audio really is, its sample rate and format (read from the finished audio), how long it took and the download percentage while a voice model downloads. Cancel stops the engine, and a failed download shows the reason and changes nothing.
- [ ] Smart Speech Pick an engine for me: choose by language, by a voice you want to keep, by needed mouth shapes, phoneme or word times, by speed or pronunciation control, by voices already downloaded, and by what the browser and the device memory can run. A need no free engine meets is refused in words and no paid engine is tried.
- [ ] Text styling and arrange tools in Advanced Editing: letter and line spacing, upper/lower/title case, text opacity, outline, shadow, gradient and a rounded text background box, a manual font size with a fit-text switch, a nine-point text anchor, and align, distribute, match-size, fit-text and automatic layout tools for the layers you select
- [ ] Customer reputation panel: paste reviews or import a CSV, see an indicative sentiment summary with evidence quotes and nine written outputs
- [ ] Brand and visual tools in the thumbnail designer: brand color roles from a logo and photos, image optimization with an EXIF report, nine marketing graphic templates and nine video templates

### Video Outreach (102) — tour 127 s, reel 50 s
- [ ] Record step with Screen, Camera, Both (face bubble over the screen) and Audio modes, or Upload a video
- [ ] Full Recorder button: the browser Remotion Recorder (multiple cameras, captions, scenes, B-roll, end card); Use this video makes its export the campaign video
- [ ] Voice cloning from your recording or a separate 10 to 60 second voice sample, only after ticking 'This is my own voice'
- [ ] Stock voice option instead of cloning
- [ ] Greeting with {{firstname}} or {{company}}, up to 70 characters, with a first-name fallback (there or friend)
- [ ] Landing page header, message, company fallback and https booking button with live preview
- [ ] Contacts from a CSV (column matching, template download, repeated emails skipped) or added one at a time, up to 500
- [ ] Generate campaign: one voiced greeting per contact, a published video page and a personal link per contact, with Stop
- [ ] Copy link, Download .csv of links and Open landing page
- [ ] Campaigns table with videos, watched and button clicks, and per-contact views, plays and clicks
- [ ] Show the calendar: Calendly, Cal.com, Google Calendar appointment, HubSpot, SavvyCal or TidyCal booking pages embedded under the video
- [ ] Add from Lead Finder: pick saved leads with an email as contacts
- [ ] Email card: thumbnail text, subject and message with {{firstname}}, {{company}} and {{link}}; Make thumbnails; Copy email (with the thumbnail) and Email per contact; mail-merge .csv
- [ ] MP4 per contact: download that contact's finished video as a file
- [ ] Lip-sync the greeting (optional, paid): your mouth says each contact's name
- [ ] Thumbnails: animated GIF (3 seconds, choose where it starts) or still image; play button show/hide, style, color and opacity; each prospect's company logo; text with {{firstname}}, {{company}}, {{jobtitle}}; Copy GIF and Embed per contact; Opened/Watched/Clicked per contact
- [ ] Thumbnail looks: in the thumbnail designer, Look picks the classic picture or one of 30 free templates (website spotlight, personal greeting, before and after, real estate, restaurant, QR card and more) drawn in your browser from your caption, each prospect's website picture and logo, and a frame of your video. Nothing is invented when a prospect lacks a logo or website.
- [ ] Compare two looks: choose a second look and each prospect gets one of the two by a fixed rule; the Generated videos step then shows how many of each opened their page, with the sample size and no predicted results
- [ ] Bulk thumbnails: one failed prospect no longer stops the rest; Retry failed, Make the missing, Stop, and Download all thumbnails (.zip) with each GIF and its Outlook still
- [ ] **[reword]** Camera effects in the recorder: background blur with an amount slider, virtual backgrounds (Office, Studio, Gradient, your own image or your own looping video), touch-up and mirror, recorded into the video. Fine controls: background brightness, zoom and slide, a shadow behind you, edge softness, steadier edges (less flicker) and a Compare switch with the original on the left. All of it runs in your browser and uses no credits
- [ ] Screen + Camera: choose the camera window's shape (Circle, Rounded or Square), put it in a corner or the center from the Position list, drag it in the preview and resize it with the corner handle or the size slider. Settings has a Frame rate choice (15, 24, 30 or 60 fps) next to the resolution choice
- [ ] Script card with an AI writer (Script, Email and Page tabs, language picker) and a teleprompter in the recorder
- [ ] Edit in the Record step: trim the start and end, cut sections out, add a clip before or after
- [ ] Captions and transcript made in your browser, with translations into other languages
- [ ] Recorder tools: draw on the screen (pen, arrow, box), camera Spotlight, Restart and Delete
- [ ] Landing page: publish the campaign onto any of your Video Pages designs; each contact's link opens their personalized page with their personal video
- [ ] Backgrounds behind your camera bubble: each contact's website (with a moving pointer), an image (theirs or yours), or a map of their address
- [ ] Output language: the greeting spoken in another language, and one-click translation of greeting, page and email
- [ ] Greeting variables: {{firstname}}, {{company}}, {{jobtitle}}
- [ ] Videos library: Create Dynamic Video, Open, New prospects same video
- [ ] Variable chips for {{firstname}}, {{company}}, {{jobtitle}} and {{lastname}}
- [ ] Per-prospect Waiting / Generating / Ready while generating
- [ ] Gmail and LinkedIn share buttons per prospect
- [ ] Sendspark-style landing page on any Video Pages design, with Your details
- [ ] Editor tools (scissors icon on the Record step): Cut, Look, Background, Audio, Captions, Text & graphics, B-roll, Chapters and Export, previewed live and rendered in your browser with Apply edits
- [ ] **[reword]** Lip-sync the greeting: your mouth says each prospect's name (one paid MuAPI lip-sync request per different greeting, about $0.05 each; ones already made are reused for free)
- [ ] Live alerts: the bell and the campaign's Alerts card update the moment a prospect watches or clicks
- [ ] Talk live: prospects can video-call you from their page while you're available
- [ ] Add from my contacts: pick prospects from your phone's contacts (Android Chrome)
- [ ] One tab edits a campaign at a time; another tab follows along read-only
- [ ] Full-screen recorder: camera and microphone pickers, live mic level meter, 3-2-1 countdown, review with trim, Retake / Download / Use this take
- [ ] Recorder audio settings: noise suppression, echo cancellation, automatic volume, computer sound in screen recordings, and Test my microphone
- [ ] Prospect table: All/Generated/Sent/Watched filters, watched %, Share window (Link, GIF, Embed) and a ⋯ send menu.
- [ ] Email and Slack alerts: choose watch and click triggers, save an email or Slack webhook, see Recent activity.
- [ ] Welcome questions, Find My Brand step and "Your first video" sample.
- [ ] Create dynamic video: Multiple variables, AI greeting or Same audio, with recording guidelines and a sample video.
- [ ] Check websites and Error handling (fallback website or stop and fix) for website backgrounds.
- [ ] Social pages as backgrounds, Capture with my browser and Upload screenshot.
- [ ] Thumbnail designer: text overlay, logo, GIF or still, play button and styles with a live preview.
- [ ] Videos home with Search your videos, a sort menu, an In progress card and totals; How far prospects watched (reached 25, 50, 75% and finished).
- [ ] Contact checks on your device: Check your list (with Remove duplicates and Undo) and Check the personal fields before generating.
- [ ] Free suggestions for header, message and button, and a second button text test.
- [ ] Who to follow up first: prospects ranked from what the pages recorded, with Mark followed up.
- [ ] QR code and Share in the Share window; Download share pack (.zip) with links.csv, emails.txt and QR codes.
- [ ] Get notified: browser push notifications for watches and clicks.
- [ ] Needs attention with Try the failed ones again, upload retries and a draft backup you can Restore.
- [ ] Browser check: Before you record, Sound check of your recording, Eye contact in your recording and What this browser can do.
- [ ] Transcript search (studio and prospect page), Speech model on this device (choose or Remove), Saved presets, Device presets, Portrait 4:5, Suggest best moments, Profile card looks.
- [ ] Recorder: Even out my voice, Camera quality, Float controls and Float over other windows; take length written into WebM files.
- [ ] Research card on the Prospects step: read each prospect's website (one, selected or all), see every detail with the page it came from, and approve what is used. Choose the product or service a prospect's video is about to use its description, price and buy or booking link as it was published. Look again at only the kinds of content you tick.
- [ ] Brand details on the research card: colors, fonts seen, slogan, headline, description, social pages, a suggested tone and testimonials (a quote is unusable until you record permission). Refresh selected re-reads the site and lists what changed.

A chosen color and picture apply to that prospect's thumbnail only, and approved facts show as notes in the recorder setup panel. A customer quote can go in your text once you tick permission and choose it (Use in my text). Withdrawing permission removes it. Each logo says what its file type can do.

Fonts every computer has (Arial, Georgia and similar) can be used on the thumbnail text. A custom font is shown by name but not used. Product picture and Service picture buttons put a picture the scan labeled that way behind the thumbnail bubble.

A note under each prospect says which background they will get, including a failed capture.
- [ ] Pictures card (under the research card). For each prospect, choose an opening frame, closing frame, product, service or location picture, and their logo, from what the scan found.

They become clips in the video (a whole-screen scene or a corner picture for the seconds you set) and a logo overlay, filled per prospect from their own link. A prospect with no picture simply gets no clip.

The card also has page settings (brand color and logo, galleries, a background, an introduction, proposal and offer in your own words) and saved setups you can reuse. Other tools are Prepare pictures for the selected prospects and Preview all messages with what was left out.

There are also an introduction email and saved brand profiles. Find website helps for a prospect with none, and a branch picker serves multi-location businesses.
- [ ] Contact details found on a prospect's site can fill empty fields (never overwriting), with undo
- [ ] Pitch ideas with their evidence, marked "not checked" where the scan cannot tell
- [ ] Scripts, subject lines, closings and call-to-action ideas built only from approved details
- [ ] A product, service, offer or location page (or image) from their site as the video background. Or a brand card (their logo and colors, drawn in your browser and uploaded with your other files), and their logo on the thumbnail once you choose it. In the Brand Kit window, Look deeper runs the same scan and fills only empty fields. It also lists the other logos it found.
- [ ] City and industry on the landing-page link; group prospects by approved industry, city or service; talking points beside the follow-up list
- [ ] Keep my face in the frame (Look tool) and Eye contact in your recording (Browser check): both run a face model in your browser, nothing is uploaded.
- [ ] Presenter check (Browser check tool): looks at your recording in your browser and reports your face (how long it was in view, head tilt and direction, smile, blinks, more than one person), your hands (a timeline of when they are in view or cut off, how much they move, with Relaxed, Normal and Strict limits, and moments you pointed with an Add an arrow here button) and your posture (shoulder level and position). It also ranks the best thumbnail moments and offers Follow my face.
- [ ] Follow my face: the crop glides to keep you in a tall or square picture as you move, optionally keeping your hands in and zooming in when you sit back. Thumbnails can be cropped around your face from a moment the check liked.
- [ ] Eye-contact coaching while recording (optional, off until you turn it on, then remembered): in the recorder's Presenter help, 'Coach my eye contact (estimated)' shows a small live indicator (looking at the camera, away, down or reading) with a marker for where your eyes point relative to the lens, warns after a few seconds away (never during a blink, with a cool-down between warnings), and offers one-click teleprompter changes (script to the top, narrower, smaller font). Sensitivity: Relaxed, Standard or Strict. 'Calibrate' asks you to look at the lens for 3 seconds and fits the limits to you; 'Reset calibration' clears it. It runs on your computer, never appears in the recording, and the coaching only measures and advises: it does not change your video.
- [ ] **[reword]** Eye contact correction (experimental, off by default): in the recorder's Effects panel, a separate switch makes a small adjustment to how your eyes look in the recording. It only nudges each iris a little toward the middle of the eye when you are looking just off the lens, fades out on blinks, head turns and large look-aways (it does not work as an automatic correction for those), and leaves everything outside the eyes untouched. Turning it on asks first, every time, and it is never remembered as on. There is a Strength slider, a Hold to see original button (preview only) and a status line. The change is recorded into the video, so viewers may not be told unless you tell them. It uses the same on-device face model as the coaching, downloaded only after you agree, and uses no credits. Not verified on real faces, so check the result before you send.
- [ ] Presenter help while recording (optional, off until you turn it on): live coaching hints when your face leaves the picture or the camera is badly placed, and hand-gesture controls with a hold bar. Open palm pauses or resumes, Thumbs up marks a good moment, Thumbs down marks a moment to cut, Closed fist stops, Victory starts a countdown, a finger pointing up moves the teleprompter on, and I love you is yours to set. A gesture only counts after you hold it for about a second (a bit over two for Stop). Marks appear in the Cut tool.
- [ ] Thumbnail fonts: a font every computer has, or one of 46 listed Google Fonts, can be used on the thumbnail text. A business's own custom font is shown by name only.
- [ ] A Video Page for one prospect: from the Research card, make a draft page from what was found about them and the pictures you chose, with their own video. Publish it in Video Pages, press Check, and their personal link replaces the campaign link for them.
- [ ] Video Pages button in the step bar: opens the full Video Pages window (all designs, the visual editor, My pages) with this campaign's own recording on the page and the campaign's contacts listed first under Personalize for. Closing the window returns you to the campaign as you left it. It no longer opens with your newest creation from the history.
- [ ] Research saved to your account: business profiles and each prospect’s approvals are kept in your account as well as this browser, with a status line on the Research card. If another device saved a prospect first, that version is kept and you are told.
- [ ] Long lists and a campaign review: a quick read can take up to 50 new websites in one run (a longer list runs in several rounds, because the browser keeps 60 research profiles) (deep and complete-profile reads stay at 30), and Campaign review shows who is ready, who is missing something and who failed, with a CSV of the exceptions to work through.
- [ ] Speech coach: after captions are made, open Speech coach to see your pace, how much of the recording is speech, and every "um", repeated word and long pause marked on a timeline. Tick the ones to cut, press Cut, and they go into the same cut list as Cut and tidy, with Undo.
- [ ] Browser storage readout: the speech-model panel shows how much of your browser's storage the site is using, so you know before downloading a model.
- [ ] Sound check goes further: it also says how steady your voice is and marks any stretch that is much quieter than the rest, and you can download your original recording or just the sound as a .wav, all made in your browser.
- [ ] Captions timing: if the words show a little early or late, press 0.5 s earlier or 0.5 s later (up to 5 seconds) and every caption line and the speech coach's word times move together.
- [ ] Finishing touches for sound (Edit, Audio): mild steady-noise reduction, a clearer-voice curve, an even-out for loud and quiet words, fade in and fade out, turning the sound off for chosen seconds, and Bass and Treble sliders (about 8 dB either way). They run in your browser with FFmpeg when you press Apply, and loudness (if you chose it) is set last.
- [ ] **[reword]** Step, split, reorder and freeze (Edit, Cut): the Previous frame and Next frame buttons under the preview (or the , and . keys) move one frame at a time, at the clip's own frame rate when the browser can tell it, else 30 fps, with a frame number and time shown.

Split at playhead cuts the video in two at that moment (up to 12 parts); Earlier and Later change the order and Delete part removes one; Join all parts puts it back. Freeze frame at playhead holds that picture for 0.5 to 5 seconds, with silence meanwhile.

FFmpeg builds the new video when you press Apply edits; the finished length, fades, muted seconds and captions follow the new order. The preview itself keeps the original order.
- [ ] Finishing touches for the picture (Edit, Look): sharpen, shadows and highlights, even out the exposure, reduce grain and a mild steady for shaky shots, and a Playback speed from half to double (sound and picture stay together; a fade out and the muted seconds count from the finished, faster or slower, video). These are ordinary filters, not AI, and skin smoothing is not offered.
- [ ] Campaign size (Prospects step): shows which tier the list is in (30, 100, 250 or 500) and a plain safety plan from the limits in the code and what your browser reports. A list over 500 is never cut, the extra contacts are held aside and offered as a CSV for the next batch.
- [ ] Campaign review (Generate & share, once a campaign exists): every prospect with a mark for approved profile, script, thumbnail, video fields, page link and message. Filter by ready, missing something (or one missing thing), failed, approved, needs an asset. Approve one prospect or all that are ready. Per-prospect overrides and needs-an-asset exceptions. Download only the approved prospects as a CSV or a ZIP.
- [ ] **[reword]** Free local voice (Voice step): greetings are spoken on your own computer with the Kokoro voice model (Apache-2.0), no credits and no upload; English only. Choose a voice and a speed, add ready-made lines (name, business, place, product, service, offer, call to action), say how a name should sound, and stop, retry or reuse a batch.
- [ ] Write with a model on this device (Script tool): an optional small language model that runs in your browser and drafts an outreach script, teleprompter script, video intro, headline, description, call to action, email intro, outreach message, thumbnail headline, landing-page headline, video summary or chapters from the prospect's approved research and your own words. It lists every number, price, name, place or claim it added that is not in your facts, and nothing is used until you press Use this draft.
- [ ] Engagement report (Campaigns step): pick a campaign and a date range, filter by prospect or business, see plays, pauses, replays, unique viewers, thumbnail clicks and a rule-based score with its reasons, and export the rows on screen as CSV
- [ ] Thumbnail click tracking: the picture in each email links to the prospect's page with a short design tag; the page records one click per viewing session (nothing when the viewer opts out), and the report compares thumbnail designs
- [ ] Campaign comparison: campaigns side by side with rates that need a real denominator; a winner is named only when each side has at least 10 prospects
- [ ] Browser check: a banner and the Checks list say what this browser lacks (WebGPU, WebCodecs, SIMD, shared memory, OffscreenCanvas, recording formats, camera, storage) and what happens instead
- [ ] Calendar booking tracking: a time booked in the embedded Calendly calendar counts as a button click labeled "Booked a time" (the invitee's details are never read); other calendars cannot be detected
- [ ] Recovery: pieces of a recording are kept in this browser while you record, so after a refresh or crash the Videos page and Record step offer "Recover unfinished recording" (with its length and size) or Discard. A recording stops safely, keeping what was recorded, when the browser runs low on storage.

A speech-model download that did not finish is shown under "Speech model on this device" with Start over. A failed or canceled edit export keeps its settings and offers Retry (as WebM when the browser cannot make MP4). Stop always lets you start the export again.

Download edited video only offers the video of the campaign and recording that is open.
- [ ] Recorder microphone gain (-12 to +12 dB) with a limiter, and a Test my microphone that plays your original sound next to the cleaned-up one
- [ ] Teleprompter script position (top, middle, bottom) and {{firstname}} / {{company}} filled in from a chosen prospect while you read; the presenter's shape, place, zoom and brightness are remembered
- [ ] Only one recording at a time across tabs; an interrupted take is saved at once when the page is hidden, frozen or closed; Download uses the Save dialog where the browser has one
- [ ] **[reword]** Editor: Undo and Redo, voiceovers (from a file or typed text spoken by the free local voice), a free sound library for background music and sound effects (Openverse and Wikimedia Commons search with licence filtering and credits, plus sounds generated in your browser), video details (MediaInfo) and an Export tab with format, size and frame rate, a size estimate, storage warnings and a Download edited video button
- [ ] Name card and greeting cover (Voice step, no lip-sync, off by default): show each prospect's first name on a lower-third strap while the AI greeting plays, and optionally cover the presenter for those seconds with a held still of the recording (the best frame of the first 2.5 seconds when you agree to the face model) or the prospect's own picture on a plain dark card (the picture cover shows a picture, not the name: the name appears only if the Name card is also on), plus an optional 'AI-personalized greeting' caption. With a website background the picture cover also covers the camera bubble for those seconds. A prospect without a first name gets no card.
- [ ] Record the name yourself (Voice step): a short 'Hi Jane,' clip per prospect in your own voice and on camera, up to 8 seconds, using the studio's recorder. It plays at the start of that prospect's video instead of the AI voice; nothing is generated or lip-synced.
- [ ] Greeting vs mouth check (Record step > Checks, inside the eye-contact card): on request it reads only the opening of your recording and estimates whether the greeting would play over a moving mouth, with safe options (name card, cover, record the name yourself; the paid lip-sync is information only).

### Recorder (22) — tour 91 s, reel 48 s
- [ ] Up to four sources at once: Webcam, Display and two alternative views
- [ ] Device pickers, Rescan devices, resolution limit, mirror, rotate and crop indicator
- [ ] Volume meter, timer, R to start or stop
- [ ] Save or discard each take; projects keep your takes in this browser
- [ ] Captions made in the browser (Whisper), editable word by word, SRT download
- [ ] Automatic trim to the first and last spoken word, with start and end offsets
- [ ] Scenes: video takes, title, table of contents, end card, Recorder intro
- [ ] Landscape (1920×1080) or square (1080×1080) layouts, light or dark theme
- [ ] Chapters, B-roll images and videos, music with fades, transitions
- [ ] End card with your own avatar, social handles and links
- [ ] Export to MP4 or WebM in the browser
- [ ] Camera effects on the webcam view: blur, virtual backgrounds, your own background image, touch-up
- [ ] Teleprompter on the webcam view: script, speed, font size; scrolls while recording
- [ ] Projects: create, switch and delete; 'my-video' is created automatically
- [ ] Show more views / Show Less, Screen capture with or without audio, Clear and Rescan devices
- [ ] Save to project with Download as file, Download without conversion and Preview
- [ ] **[reword]** Preview player with Play / Pause, position slider and caption editor (Arrow keys, Ctrl or Cmd+I, Esc)
- [ ] Hover a video scene to Delete recording
- [ ] B-roll files added in scene settings or dropped on the preview
- [ ] Takes & captions panel: Watch, Delete, add angles, Generate or Redo captions, Import a video as a take
- [ ] Export tab: Download MP4 or WEBM, Download captions (SRT)
- [ ] Opens from Video Outreach (Full Recorder button, with Use this video) and from Personalizer (Record a video button); it is not a side-menu entry.

### Video Pages (45) — tour 66 s
- [ ] Page designs (templates) with a live preview.
- [ ] Video from your library, from generated videos, or uploaded from your computer.
- [ ] Brand styling from your saved brands.
- [ ] Call to action and lead form on the page.
- [ ] Customer panel: personalize the page for one customer with tokens such as first name and company.
- [ ] Public link at /p/<slug> and an embed code.
- [ ] Page statistics and a contacts list (CSV import). Each contact's personal link can be turned off (the link then shows the generic page) and back on from the contacts table.
- [ ] AI copy rewrite for page sections with accept or reject.
- [ ] Create from a website: reads a business website with the free quick scan (or reuses saved research) and prepares an editable draft page from only what the site publishes, with a recommended design, approvals for pictures and quotes, a choice of which approved product, service and video to feature, and checks before publishing.
- [ ] Leads tab: score from your rules (you set the points; it is not a forecast of who will buy), with the reasons shown, sort, minimum-score filter and a score column in the CSV.
- [ ] Analytics tab: form abandonment (started, completed, abandoned; counts only, never what was typed) and an A/B test of the page headline and button text with views and clicks per version.
- [ ] Interactive video on the published page: timed buttons with a start and end second, clickable product hotspots over the picture, timed lead forms, chapters, a clickable transcript with captions, 'choose what you want to see' jumps, an end screen and a playlist. Add and edit them in the page editor's Interactive video panel, using Use playhead to copy the time from the preview.
- [ ] Multi-step form section: steps with a progress bar, Back and Next, a check on each step, questions that only appear for certain answers, and a personalized thank-you. Answers go to the same Leads list as every other page form, and qualification questions feed your lead-score rules.
- [ ] Version history that follows you: each Save, Publish and autosave is also kept online (the newest 50 per page, visible only to you), and the History panel lists those 'saved online' versions together with the ones kept on 'this device'. Restoring a version loads it into the editor and is only stored when you press Save. Offline, History shows this device's versions only.
- [ ] Video response request: a section that asks visitors for a short video reply (they record in the browser or choose a file, tick a consent box and send it). You review the replies in the Leads tab.
- [ ] Streaming (HLS) video: a Video player block plays .m3u8 links on the published page, with a visible message if the stream cannot be played.
- [ ] Savings calculator and Proposal acceptance sections (Business info group): the calculator has up to six sliders, a formula you type as JSON (numbers, inputs and add, sub, mul, div, min, max only, never run as code) and at least one assumption line. Without a valid formula it shows nothing on the published page. Proposal acceptance shows your text, asks for a name and a tick box, and stores who accepted, when, which version and a short id of the exact text as a lead. It is an acknowledgment, not a legally binding signature, and says so.
- [ ] Save protection: if you save a page from a copy that is out of date (it was saved in another tab or on another device after you opened it), the save is refused with a message and nothing is overwritten. Save then lets you choose to replace the other version with yours. Autosave does not retry a refused save. Views of a live page never count as a change.
- [ ] Design a thumbnail for the page picture, which is also the picture link previews show, and add an animated cover that moves over the video until it is played.
- [ ] Analytics headline numbers counted from the visit events the server stored: views, unique visitors (one per browser visit, not a person), plays, completed, completion rate, button clicks, leads and lead conversion rate. A dash means there is nothing to count it from. Booking-link and purchase-link clicks are shown apart from button clicks, and appointments and sales are not counted until a connected calendar or checkout confirms them. Do Not Track visitors are not counted at all.
- [ ] Prepare a campaign (Personal links tab): add your saved businesses as contacts in chunks of five, choose which businesses (Select all / Select none / one by one), see what each personal page is missing, approve and save the complete pages (color, subheading, live offer, and optionally the business's own calendar and hosted-checkout links), pick a video from your library for each contact (only https videos are offered; a video is never matched to a company on its own), cancel, resume and retry without duplicates, and export the links. Contacts added by Import CSV appear there at once. Nothing is discovered or sent from there.
- [ ] Website to page, with a review step: Read the website, then Review what was found (business details, services, products, offers, pictures, logos, videos, contacts, locations, testimonials, questions, brand colors and fonts). Tick Use on my page only for what is right; unticked items never reach the page. Pictures and videos also need an 'I own it' or 'I have a licence' answer.
- [ ] Featured item and Featured video (in the review): choose which approved product or service the top of the page promotes and which approved video plays there. 'Let the page decide' and 'My own video (as it is)' leave things as they were. Nothing is made up and words you typed yourself are kept.
- [ ] Brand colors and fonts from the website: tick the colors and fonts the page may use. A logo is used only after you approve it.
- [ ] After the form is sent: show the thank-you message, show a button with your link, or go to another page after a short pause (a redirect needs an http or https link; a button can also use mailto: or tel:).
- [ ] Share a published page: Copy link, Copy embed and Download QR (an SVG of the page link, made in your browser). The Search and sharing box also makes a branded 1200 x 630 social card and an accent-color QR to download.
- [ ] Help tips: the small i buttons beside the newer controls (featured item and video, brand colors and fonts, personal links, CSV import, the campaign steps, after-the-form-is-sent, schedule, QR, the Analytics numbers and the save-conflict message) open a short explanation on hover, keyboard focus or tap, and close with Escape or a tap elsewhere.
- [ ] Search and sharing: set the search title and description, the social card title, description and picture, and whether the page is public or anyone-with-the-link (asked to stay out of search). The link preview of a published page uses these settings once the page-meta function is deployed.
- [ ] Check this page: lists what must be fixed before publishing (the same checks the server runs), suggestions found by auditing the page at phone width (overflow, missing picture descriptions, headings, text contrast, keyboard use), pictures and videos that do not load, a picture shrinker that makes a smaller copy for download, and the browser's own speed timings for this device.
- [ ] Show or hide a section: every section has a 'Show this section only when' box with phone, tablet and desktop switches, 'only on a personal link' or 'only when it is not', one test on a personal value (first name, company, role, city, custom values) and a go-live and take-down date. In the editor a hidden section is still drawn, with a note saying when it is hidden.
- [ ] After-send rules: in a form's Lead form options you can add up to five rules such as 'when the company box is Bigco, show this button or open this page'. The first rule that matches the visitor's own typed answer wins; any other answer gets the form's normal thank-you. The lead is stored either way.
- [ ] Picture fit and focal point: every picture block can fill its frame (cover) or show whole (contain), choose a shape (wide, square, tall) and a focal point so the important part stays in view when the frame is cropped. Pictures below the top of the page load lazily.
- [ ] Questions over the video: add up to four questions that appear at a time you choose. A question can pause the video, offer answer buttons or a text box, and ask for a consent tick before the answer is sent. The answer is saved as a lead.
- [ ] Player controls: turn on a speed menu, a quality menu (your own list of files, one per line as 'name | https link') and a Picture in picture button. Changing quality keeps the place and the speed. Picture in picture only shows in browsers that support it.
- [ ] Steps and conditional boxes: each form box can sit on step 1 to 4 and can be shown only when an earlier box matches (equals, is one of, is filled in, and so on). A hidden box is never required and its answer is never sent.
- [ ] Progressive profiling: in a form's options, switch on 'Skip boxes a personal link already answers'. A box such as name or company that the visitor's personal link already fills is not asked again, but its value is still sent with the lead.
- [ ] Form and scoring panel (Design tab): add the standard budget, start date and interest questions or your own, set steps and show-when rules, write your own scoring rules (points from -100 to 100, up to 20) and try them with sample answers. Visitors only see the questions.
- [ ] Lead magnet delivery: after the form is sent the visitor can get a download button for a file you host (https), a booking button for a supported calendar, or be scrolled to a section of the page, instead of only a thank-you message.
- [ ] Page type filter: the design list in the Design tab can be narrowed to video sales letters, product demonstrations, service proposals, one-screen pages or local business pages. The design you are using always stays in the list.
- [ ] Embed on your website: choose responsive (fills its space up to a width you set) or fixed size, the shape (16:9, 4:3, 1:1, 9:16, 4:5), the width and a frame title, then copy the code.
- [ ] Brand kits, saved sections and my templates (Design tab): save this page's colors, fonts and logo as a named kit, save one section to add to another page, or save the whole design as a template. They are kept in this browser for your account only. 'Suggest a look' reads the page's saved business profile and applies colors only when you click.
- [ ] Custom link name: your page opens at /p/<name> as well as by its id (names are unique, not case sensitive, some words are reserved).
- [ ] Private pages: hidden even from people who hold the link, offered only when the database confirms it can enforce this.
- [ ] Brand kits, saved sections and my templates follow you to another computer when you are signed in.
- [ ] Start a page from a business you already saved in Personalization or Video Outreach, and save a reviewed profile back to your clients.

### SmartWarmupAI (18) — tour 137 s
- [ ] 'Features' link in the studio's top row opens the public SmartWarmupAI feature pages (/email-warmup); the Apps hub card has a matching 'Feature pages →' link.
- [ ] Runs on the live backend with your SmartVideo sign-in (no separate login); wakes with a 'Starting SmartWarmupAI…' message after a quiet period.
- [ ] Dashboard and Help tabs, with deep links to each main view
- [ ] Accounts: Add account for Google, Microsoft or any SMTP / IMAP mailbox
- [ ] Warmup per mailbox with a ramp, sending window and sending days
- [ ] Campaigns with a step-by-step New campaign wizard and a sequence of steps
- [ ] Inbox with views such as Action required, Hot leads and Needs a reply
- [ ] Contacts with segments, labels, suppression list, import and sheet sync
- [ ] Lead finder map search
- [ ] CRM: Pipelines, Deals, Tasks and Meetings
- [ ] Templates and hosted lead-capture Forms
- [ ] Automations and Integrations (HubSpot, Salesforce, Pipedrive, Apollo, Clay)
- [ ] Analytics, Reports, Deliverability and Placement tests
- [ ] Settings for account, workspace, developers and advanced options
- [ ] Ask Remie AI assistant
- [ ] Help site with guides
- [ ] **[reword]** API Keys: create scoped keys with rate limit, expiry and IP allowlist; see traffic; revoke or delete.
- [ ] Audit log: 90 days of workspace changes with filters, details and paging (owners and admins).

### SmartAgentSDR (17) — tour 94 s
- [ ] Analytics: Open Analytics from the side menu.
- [ ] Action required queue: Open Action required, under CRM.
- [ ] Pipeline board: Open Funnel, under CRM.
- [ ] Follow-up sequences: Open Sequences, under CRM.
- [ ] Leads database: Open Leads
- [ ] Companies: Open Leads, then the Companies tab.
- [ ] Email campaigns: Open Email, then Campaigns.
- [ ] Email inbox: Open Email, then Inbox.
- [ ] LinkedIn campaigns: Open LinkedIn, then Campaigns.
- [ ] WhatsApp campaigns: Open WhatsApp, then Message campaigns.
- [ ] Tasks: Open Email, then Inbox, then Tasks.
- [ ] Knowledge base: Open Settings, then Knowledge.
- [ ] Connect your mailboxes: Open Settings, then Email accounts.
- [ ] Tables and enrichment: Open Tables.
- [ ] Meetings: Open Meetings, under CRM.
- [ ] Deal fields: Open Settings, then Deal fields.
- [ ] Tooltips: point at a menu item, button, tab, filter or field.

### Website Builder (23) — tour 112 s
- [ ] Prompt-to-website AI agent that writes the code and plans the work.
- [ ] Live in-browser preview with no build wait.
- [ ] Follow-up chat to change the site.
- [ ] **[reword]** Model selector: you choose a provider and model you have a key for.
- [ ] Agent thinking level control in the prompt box.
- [ ] Upload files (+) button in the prompt box: text and code files, PDFs, zips and pictures are read in your browser and sent with your prompt (limits below).
- [ ] Deploy button that publishes the site to your own Cloudflare Pages account (connect it in Settings, Hosting).
- [ ] Download code as a ZIP.
- [ ] Dashboard with your projects, search and sort (Recent, Starred).
- [ ] Templates page and Community publishing ('Publish to Community').
- [ ] **[reword]** Settings with Account, Providers (API Keys and Model Providers), Knowledge and Danger Zone, including deleting your builder data.
- [ ] Multiple AI providers with automatic fallback to another provider on rate limits (per the app documentation).
- [ ] Signs in automatically with your SmartVideo account; works on free and paid accounts.
- [ ] Example idea chips under the prompt box.
- [ ] Templates page with live previews and 'Use this template'.
- [ ] **[reword]** Providers page to add, test, enable and remove your AI keys, including your own models.
- [ ] Settings, Hosting to connect Cloudflare for Deploy.
- [ ] Settings, Knowledge: custom instructions applied to every project.
- [ ] Share button to invite collaborators (view or edit) and an invite link.
- [ ] Backend button to connect your Supabase project.
- [ ] Device preview, fullscreen preview and click-to-edit mode, plus a read-only Code view.
- [ ] Project actions: star, rename, open in new tab, publish, delete; grid or list view.
- [ ] Profile page with your published apps and a Danger Zone to delete your builder data.

### SmartSales AI (14) — reel 103 s
- [ ] **[reword]** Free Practice with scripted customers, no API key and nothing sent anywhere
- [ ] Local AI: an AI customer that runs on your own device
- [ ] Advanced AI: a hosted workspace with live AI customers built from your own offer
- [ ] A briefing before every call: the person, a CRM-style document, three objectives and your sheet
- [ ] A real phone screen with mute, sound, captions, keypad and a timer
- [ ] A hidden brief: the customer's real budget, pain, decision maker and objections, which only the right questions reveal
- [ ] A graded debrief with your score, the objectives, the best and worst lines you said and a better alternative
- [ ] Progress with a trend, your personal best, the criteria to work on and recommended exercises
- [ ] Academy with 22 lessons, and a Library of 25 industries and 12 objections
- [ ] Practice from other studios: Lead Finder, Asset Finder, the personalization modal and the teleprompter
- [ ] The 56 sales scenarios: pick a situation from a cold call to a renewal, from the Sales scenario list in Free Practice or Local AI, or from Library > Sales scenarios (56)
- [ ] The SmartVideo Sales Playbook: 14 priced offers to practise selling, from a $500 single video to a $24,000-$48,000 annual contract, each with its own closing strategy and no guaranteed results
- [ ] Objection coaching: each of the 12 objections has its own customer replies and discovery questions, and a recommended rebuttal you can reveal when you are stuck
- [ ] Academy exercises and knowledge checks are saved for you alone and feed the exercises recommended in Progress

### Campaign Studio (9) — tour 113 s, reel 49 s
- [ ] 6 campaign goals; the chosen goal stays highlighted and can be changed.
- [ ] Optional direction or theme for the concepts.
- [ ] 4 AI-written concepts per run, each with title, key message, CTA and tone notes.
- [ ] 8 platform chips with per-platform aspect ratios and copy word limits.
- [ ] Assets generated up to three platforms at a time with running / done / error status rows.
- [ ] Asset cards with Edit (Asset Editor) and Animate (Animate Studio) buttons.
- [ ] Each goal's run saved as a campaign you can reopen from 'View campaign' or the Brand DNA page's 'Past campaigns'.
- [ ] Content plan (suggestions): 30, 60 or 90 day plans with a calendar, promo calendar, seasonal campaigns, post ideas and captions and blog ideas
- [ ] Competitor and social intel tab: public Open Graph, feeds, Bluesky and news reads for a competitor (sign in required)

## OTO 3

### Animation Agent (20) — tour 106 s, reel 52 s
- [ ] Prompt-to-animation: type what you want and the agent writes the animation code.
- [ ] Prompt check: before generating, a lightweight classifier rejects prompts that are not about visual motion graphics (questions, essays, chat, non-visual tasks).
- [ ] Skill detection: the agent picks relevant guidance (charts, typography, messaging, transitions, sequencing, spring physics, social media formats, 3D) for each request.
- [ ] Live preview player with the animation playing as soon as code is ready.
- [ ] Follow-up chat edits: small changes are applied as targeted edits to the code; big changes can replace the whole code.
- [ ] Model picker: six GPT-6 variants, from No Reasoning to High (see modelCapabilities).
- [ ] Reference images: attach up to 4 images (10 MB each) as visual reference, paste or drop them, or use the current preview frame as an image in chat.
- [ ] Prompt Examples chips for a quick start (Typewriter text, Chat messages, Metric counters, Bar chart, Doge screensaver).
- [ ] Editable code view with a copy button.
- [ ] Settings dialog for Duration (frames) and FPS.
- [ ] Render & Download: renders an MP4 in the browser and lets you download it.
- [ ] Automatic save: the rendered MP4 is uploaded and saved to your library.
- [ ] Prompt Examples chips on the first screen fill the box with ready-made prompts.
- [ ] Code and Video Preview tabs: edit MyAnimation.tsx by hand with Copy, or watch the live preview.
- [ ] Live 1920x1080 preview player with controls, looping, and clear error panels.
- [ ] Assistant Chat sidebar shows what each edit changed, collapses, and has a Reset button.
- [ ] Automatic error fixing: the agent retries compile errors up to 3 times.
- [ ] View Code examples gallery of ready-made animations by category.
- [ ] Brand Kit hand-off: 'Make with' Animation Agent opens the studio with an on-brand brief already written.
- [ ] After a render is saved, 'Create landing page' and 'Retarget' buttons appear.

### Motion Director (19) — tour 124 s, reel 57 s
- [ ] Chat that turns a prompt plus your site address into a storyboard and then a film.
- [ ] Real page capture of your website for product-page shots.
- [ ] About 150 shot recipes in ten categories: opening, typography, ui-entrance, camera, data, interaction, transition, rhythm, effects, outro.
- [ ] Ink Press template: a validated paper-and-ink launch film structure the director can offer.
- [ ] 'Work it out together' guided mode: the director proposes a product check, a visual direction and a shot plan, and you confirm each step.
- [ ] Templates picker to choose shot cards by hand (up to 12) with live previews, search and categories.
- [ ] Aspect ratio choice: 16:9, 9:16 or 1:1.
- [ ] Attach images, video or audio from your computer, and connect your brand (Use My Brand).
- [ ] Open in Motion Workbench: timeline, library, properties inspector, preview, Edit agent.
- [ ] Export video to MP4 in your browser with Fast draft (720p) and Without music options.
- [ ] Undo and redo, Export JSON, Import and Reset to sample for projects.
- [ ] Interface languages English, Chinese and Russian in the editor.
- [ ] Example prompts under the box and a Recent Projects grid with Continue editing and saved films.
- [ ] Film progress steps: Product, Capture, Storyboard, Animate, Beat sync, Frame QA, Deliver.
- [ ] Storyboard card with Approve & build film, Revise, Stop and New film.
- [ ] Finished film card: Render MP4, Fast draft, Render without music, Download MP4 and Design spec.
- [ ] Edit agent panel: change the film by typing commands or asking the AI director.
- [ ] Workbench library: Templates, My Motion Recipes, Media and Sound with search and Save to My Recipes.
- [ ] Workbench timeline, live preview, Properties and Film theme tabs, and resizable panels.

### Director (14) — tour 112 s, reel 46 s
- [ ] 48 AI agents in ten categories: Analysis, Search, Extract, Translate, Accessibility, Enhance, Audio, Edit, Create and Social.
- [ ] AI CHAT with a command box: type a request and Director picks the matching agent by keywords.
- [ ] AI AGENTS panel with a category filter (All Categories plus each category).
- [ ] QUICK ACTIONS: Summarize, Extract Highlights, Detect Scenes, Add Subtitles, Dub Video, Add B-Roll, Browse B-Roll from Pexels, Voiceover, Create Shorts, Color Correction, Stabilize.
- [ ] Live PROCESSING panel with step names and a Progress percentage bar, plus a Cancel button.
- [ ] ACTIVE AGENTS list and RECENT ACTIONS history in the left panel.
- [ ] RESULT panel that shows summaries, counts, playable video or audio, and a Download link.
- [ ] Inline mini-forms for agents that need extra input (for example voice text, two video URLs or a collection id).
- [ ] Chat history is remembered in your browser; Clear Chat resets it.
- [ ] Automatic retry for network errors, 429 and 5xx responses (up to 3 attempts).
- [ ] All 48 agents named by category: Analysis, Search, Extract, Translate, Accessibility, Enhance, Audio, Edit, Create, Social.
- [ ] Video preview player for the video opened from the Render studio.
- [ ] ACTIVE AGENTS shows the running agent; RECENT ACTIONS lists the last 10 commands and re-fills the command box when clicked.
- [ ] Suggestion chips and keyword hints appear when a command matches no agent.

## OTO 4

### Timeline Editor (57) — tour 122 s, reel 51 s
- [ ] Project Manager home screen with New project and Project name... field
- [ ] Top tabs: Elements, Spaces, Director, Edit, LLM, Export, Publish (was Leads) and Analytics (plus Settings)
- [ ] Multi-track timeline with Add Track, track Mute / Solo / Lock buttons
- [ ] Tool sidebar: Selection (V), Blade (B), Ripple Trim (R), Roll Trim (N), Slip (Y), Slide (U), Music, Fill Gap, Extend (E), Mask (X)
- [ ] Clip Viewer and Timeline Viewer side by side (dual viewer is on by default; the button in the Timeline Viewer header switches to a single viewer), with playback and frame stepping
- [ ] Snap toggle (S) and Add Marker (M) in the timeline tab bar
- [ ] Multiple timeline tabs inside one project (New Timeline, Close timeline)
- [ ] Fill Gap and Extend AI generation modals
- [ ] Music generation popup and a sound effects library
- [ ] Voice-over recording at the playhead
- [ ] Audio sync and batch sync, plus a proxy toggle for smoother playback on big projects
- [ ] Link / unlink audio from video (Ctrl or Cmd + L)
- [ ] Frame Chat on the clip under the playhead (Ctrl or Cmd + Shift + Space)
- [ ] Undo and redo (Ctrl or Cmd + Z, add Shift to redo)
- [ ] Export tab with preset, frame rate, aspect ratio, fit, bitrate, master quality and optional post-export check
- [ ] FCPXML export for Final Cut Pro, Premiere and DaVinci Resolve
- [ ] Publish tab, Share & Leads section: publish an interactive version, get a link and collect leads
- [ ] Elements tab: characters, locations, props and vehicles with folders, continuity looks and character voices.
- [ ] Spaces sidebar and Canvas: node graph with node palette, Workflows, Models and History panels.
- [ ] Spaces Studio composer and feed: Video or Image output, Frames / References / Edit video, Versions, Liked filter.
- [ ] Spaces Sets: import splat scans, save camera angles, stand-ins, Send this angle and Shape Shot.
- [ ] Director tab: Script, Breakdown, Shotlist, Storyboard and Generate with Look Bible and Auto-sync.
- [ ] LLM tab Copilot: chat that proposes cuts with Paper Edit, Visual Preview and Create Timeline.
- [ ] Skill Builder: built-in and custom Copilot skills, Import SKILL.md.
- [ ] Assistant drawer and Voice Director available on every tab.
- [ ] Publish tab sections Social, Contacts and Email beside Share & Leads.
- [ ] Analytics tab with Analytics, Audience, Retarget and Alerts views.
- [ ] **[reword]** Settings page: API keys, ElevenLabs, preferences and new-timeline defaults.
- [ ] Library with Animations, Effects, Looks, Overlays & forms, Sounds, Stock & AI media, Template videos and Transitions.
- [ ] Advanced clip tools: Sync Audio, Follow subject, Speed curve, color scopes and personalization.
- [ ] Add to timeline window and Library cards: click a card or its + button to add it at the playhead; Pause, Skip and Loop cards show a caption instead of a picture.
- [ ] Animations library: verified animations, components and scene templates (including Decision Tree and NYT Graph) with category, type and aspect filters.
- [ ] Publish > Social: choose a video from Your exports, Media pool or Template videos and open the Publish to social window (Write, Thumbnail, Destinations, Review & Publish).
- [ ] Social window Studio tabs: Preview, Platforms, Optimize, Media, Batch and Plan.
- [ ] Social window Media tab: reframe, trim, compress, subtitles, on-device Captions: generate & burn in, Audio adjustment, Animated text and image Background removal.
- [ ] Social window Batch tab: prepare many files in several shapes at once, with progress, cancel and retry.
- [ ] Social window Plan tab: schedule, drafts, calendar and Automatic publishing (with a custom YouTube thumbnail when it has a public link).
- [ ] Retarget status on the Publish card, a scene hint for videos with fewer than two scenes, and Turn on Retarget for videos you already published.
- [ ] **[reword]** Smart Speech voices: MiniMax and OpenAI (your own keys), a free Local (Kokoro) voice with 28 English voices plus Spanish, French, Hindi, Italian and Brazilian Portuguese voices, and a free Multilingual voice in 31 languages, both running in your browser
- [ ] Audio mix panel (personalized video editor): a Narration level in dB per voiceover, a Normalize to -16 LUFS (speech) button, loudness / peak / clipping / silence readouts per track, music ducking (amount, fade down, fade back) and a final-mix safety limiter that keeps narration plus music from clipping in the preview and the exported MP4
- [ ] Smart Speech fits a line into its room: it removes silence, asks the voice to speak a little faster, and, when the voice cannot go faster, stretches the finished audio with the pitch kept (SoundTouch, open source LGPL-2.1, up to 1.25x by default; choose 1.10x, 1.40x or never in the Fit panel). The stretched file is what is added to the timeline, so the preview and the exported video play the same sound, and no protected name, price or call to action is ever cut
- [ ] Reduce background noise (RNNoise, runs on this device, free): tick it in Smart Speech > Recorded or uploaded narration before adding, or press it on a voiceover track in the Audio mix panel (with Undo). It lowers hiss, hum and room noise; other voices and music stay
- [ ] Smart Speech controls: Voice sentence by sentence (free voices): each sentence of the line is listed, "Hear this sentence" voices just that one before anything else, "Voice again" redoes one sentence, an edit voices only the sentence that changed, and "Pause between sentences" adds real silence between them (0 to 1.5 s). Volume sets how loud the line is when it is added. A pronunciation kept for one recipient (Applies to: One recipient) is heard in that recipient's video only.
- [ ] Analyze video: scenes with pictures and lengths, optional on-screen text and speech, per-scene narration lines for Smart Speech, remembered per video
- [ ] Quality check (the tick button in the Overlays lane): reads the real timeline and every audio, picture and video file it uses, and reports raw {{placeholders}} for the previewed contact, missing files, narration that runs past the video or overlaps, silent or clipped narration, estimated word timing (with a Verify timing button that shows the Whisper download size first) and any paid AI service contacted this session. It also opens by itself after a Smart Speech line is added when something needs attention.
- [ ] Personalize window, step 3, 'Batch personalized MP4 videos': one real MP4 per recipient from a CSV, saved clients or saved contacts, with a free local voice, pause/resume/cancel/retry, and ZIP plus manifest downloads
- [ ] Export tab quality check: after a render finishes the exported file is probed (audio and video streams, duration vs the plan, silence, clipping, level) and you can press Listen and check the video to compare the spoken words with the narration script
- [ ] Smart Speech From the video / Scene by scene can now read your uploaded clip: Look at the video to find its scenes finds the scene cuts from the pictures on this device and, if you agree to a one-time 7 MB download, the text on screen; the lines then come from what the picture shows (on-screen text, never invented offers or prices)
- [ ] Smart Speech word times: Align to script fits the exact script to the audio letter by letter (English 91 MB, Spanish 339 MB, downloaded once after you say yes) and gives a confidence for every word; each timing is labelled native, forced, transcribed or estimated, and a word time can be corrected by hand
- [ ] Smart Speech fit panel: Fixed or Flexible video length, fastest natural speech speed, optional shorter wording with Undo, and intro/outro clips that never overlap existing voiceovers
- [ ] Export tab: sizes are checked against this browser's video encoder (720p, 1080p, 4K or a custom width and height; a size the encoder refuses is greyed out with the reason), frame rates 24, 25, 30, 50 and 60, aspect ratios including 9:16 and 1:1, MP4 (H.264 + AAC) with WebM (VP9 + Opus) when H.264 is missing, and WAV audio only
- [ ] Export tab: Cancel stops the real render, Retry runs it again, progress comes from the renderer, the fast path keeps the original picture and writes only the new sound when the picture is untouched, and Captions (.srt, .vtt, .json) plus Timing metadata (.json) save the spoken lines and where everything is placed
- [ ] Smart Speech Local voices in Japanese (5) and Mandarin Chinese (8): free, in your browser, with a one-time size-shown download of the voice model and a small text front end
- [ ] Simple / Advanced mode switch with a one-line step list (video, analyze, narration mode, language and voice, generate, synchronize, preview, render), Undo / Redo, Scene boundaries, word and phrase markers, scene lock, Regenerate narration, Captions from narration, Preview scene / composition
- [ ] Smart Speech Model manager (in the voice window): shows what this browser can run (WebGPU, WebAssembly, SIMD, CPU cores, memory, video encoders, storage), lists every stored voice model with its size and a Delete button, keeps to a storage limit you set, and downloads the Supertonic voice only after you agree, with progress, Cancel, Try again and resume from where an interrupted download stopped; each file is checked against its pinned size and SHA-256. Run mode (Low memory, Performance, Quality) decides how long a model stays loaded and whether Kokoro uses its 8-bit or full-precision file; only one heavy voice engine runs at a time.
- [ ] Smart Speech Write a script: eight kinds of script (marketing, product demonstration, service promotion, personalized outreach, video sales letter, educational, testimonial introduction, call to action) written only from the details you type; a sentence whose detail is missing is left out, one sentence can be written again, and Shorten / Expand to the scene fit a line to its scene length without touching names, the offer, the call to action, the website or the phone number
- [ ] Alerts bell in full screen: the Timeline runs full screen, which hides the top bar, so a small bell sits next to the Menu tab in the top-left corner. It shows your unread count and opens the notification center (alerts, filters, quiet hours and device settings). Click Menu to bring the top bar and its own bell back.

### Workbench (17) — tour 140 s, reel 55 s
- [ ] Multi-track timeline: upper tracks cover lower ones; drag clips, trim both ends, split, duplicate, move between tracks.
- [ ] Library tabs: Media, Motion, Sound and Themes. Click an item to preview it; drag it onto the timeline to add it.
- [ ] Motion cards: native text card, Ink Press title card, narration caption strip, warm-white flash transition and about 150 demo animation cards in categories.
- [ ] Properties inspector: Content & style, Timing & speed (Start, Duration, Speed, In point), Layer (Opacity, Scale, Offset X, Offset Y).
- [ ] Live preview with play controls; the preview matches the final render.
- [ ] **[reword]** Edit with AI chat using your own OpenAI key; every AI edit can be undone.
- [ ] + Add your generations picker for images, videos and audio you made in SmartVideo studios.
- [ ] Upload from computer (video, image, audio) with size limits.
- [ ] Export video renders MP4 in your browser and saves it to your library.
- [ ] Export JSON and Import for the project file; Undo and Redo; Reset to the sample project.
- [ ] Interface language: English, Chinese or Russian.
- [ ] Autosave in your browser.
- [ ] Preview player with Play / Pause, timecode, Loop, frame stepping and a clickable ruler.
- [ ] Click any library item to preview it on its own, then go Back to project.
- [ ] **[reword]** Keyboard shortcuts: Space, S, Ctrl/Cmd+D, Delete, Ctrl/Cmd+Z, arrow keys.
- [ ] Themes tab: presets, Replace colors editor, and Save, Import and Export palette.
- [ ] Drag the dividers to resize panels; right panel tabs Inspector and AI Chat.

### Smart Video Viral (19) — tour 109 s, reel 55 s
- [ ] Feed of trending AI image and video prompts with preview media.
- [ ] Hero stats: prompts, videos, images and providers counts, plus a trending preview carousel.
- [ ] Search box: 'Search prompts, tags, or authors… (press /)'.
- [ ] Media filter buttons: All, Images, Videos.
- [ ] Category dropdown (All Categories) with 15 categories.
- [ ] Model dropdown (All Models), built from the models seen in the feed.
- [ ] Sort options: Newest First, Most Popular, Most Likes.
- [ ] Exclude Chinese / Include Chinese toggle (Chinese-language prompts are excluded by default).
- [ ] Horizontal rails: Trending, Categories, Providers.
- [ ] Card buttons: Copy Prompt, Personalize This Demo, Create This Style, Source, and 'View Full Prompt ›' for long prompts.
- [ ] Refresh button, 'Updated ...' timestamp and automatic refresh every 5 minutes.
- [ ] Export of the currently filtered prompts as a JSON file.
- [ ] Infinite scroll in pages of 30 cards.
- [ ] Keyboard shortcuts: / search, r refresh, c toggle Chinese, ? help.
- [ ] On small screens a Filters button opens a bottom sheet with the same controls and an Apply Filters button.
- [ ] Hero counters, auto-rotating trending preview and Hero/Feed scroll dots.
- [ ] Rails: Trending (top 20), Categories pills that filter, and Providers counts.
- [ ] Image viewer: click a picture card to zoom, edit, download, personalize or put it on a video page.
- [ ] Mobile Filters sheet, Reset All Filters and Retry on errors.
