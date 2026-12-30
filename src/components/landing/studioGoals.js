// Curated goals for the /outcomes page and the landing page "pick your outcome" section.
// `slugs` are the studios featured on the landing page (at most 4 per goal).
// The outcomes page also uses `steps` (how you get there), `need`, `get`, `limits` and `also`
// (other studios that help). Every slug must exist in src/data/studioGuideIndex.json, and every
// claim here must match that studio's guide in src/data/askKb/<route>.json (checked by unit tests
// for coverage, by hand for wording).
export const STUDIO_GOALS = [
  { id: 'product-video', title: 'Sell a product with video', promise: 'Studio photos, motion and on-brand campaigns from one product shot.',
    slugs: ['product-shot-studio', 'photo-studio', 'animate-studio', 'campaign-studio'],
    also: ['brand-studio', 'brand-dna-editor', 'asset-editor', 'text-to-image', 'image-to-image', 'image-to-video'],
    steps: [
      { slug: 'product-shot-studio', text: 'Upload one sharp product photo and pick a scene preset. You get a product image to download. Its Ad video mode can also make a short ad from a script.' },
      { slug: 'photo-studio', text: 'Want a set instead? Upload the product and pick presets (30 to choose from), with your saved brand if you have one. You get one PNG per preset, and the shoot is saved to that brand.' },
      { slug: 'animate-studio', text: 'Choose "From Photo Studio" as the source, or upload a downloaded image yourself, and describe the movement. You get a 3 to 12 second clip.' },
      { slug: 'campaign-studio', text: 'With a brand saved from your website, pick a goal and a concept. You get a picture, headline, body and call to action for each platform you select.' },
    ],
    need: ['A clear product photo with the whole product visible.', 'A MuAPI API key with credits, and a signed-in account with an active plan.', 'Your website address, if you want Brand Studio to read your brand.'],
    get: ['Product photos (PNG or image downloads).', 'Short product videos.', 'A saved campaign with copy and pictures per platform.'],
    limits: ['Product scenes are presets: there is no free-text scene box or multi-product layout.', 'Campaign Studio and the Asset Editor have no download button, so asset layouts stay in the app, stored in your browser.', 'It does not promise sales: you still test what your buyers respond to.'] },

  { id: 'ai-influencer', title: 'Build an AI influencer', promise: 'A consistent face and voice you can put in every post.',
    slugs: ['ai-influencer', 'character-studio', 'avatar-studio', 'image-studio'],
    also: ['audio-studio', 'text-to-image'],
    steps: [
      { slug: 'ai-influencer', text: 'Upload a reference photo, pick face, body and style attributes and a style preset. You get one still of your character. Save the one you like.' },
      { slug: 'character-studio', text: 'Upload that saved image as the reference face and describe a new outfit or scene. Repeat for each post, using the same reference every time to keep the face close.' },
      { slug: 'audio-studio', text: 'Type the words and pick a voice. Download the audio file and keep note of the voice so you can reuse it.' },
      { slug: 'avatar-studio', text: 'Upload the character image and the audio file yourself. You get a talking video to download.' },
    ],
    need: ['A clear, front-facing reference photo you have the right to use.', 'A MuAPI API key with credits, and an active plan.', 'A script for what the character says.'],
    get: ['Character images in different settings.', 'Voice recordings.', 'Talking videos, with optional AI captions.'],
    limits: ['There is no identity lock or training step, so the likeness can drift between images.', 'There is no saved voice or avatar library here: you supply the image and audio each time.', 'It does not promise followers, views or brand deals. Tell your audience the character is AI and follow each platform’s rules.'] },

  { id: 'direct-film', title: 'Direct a film from an idea', promise: 'Plan scenes, set the camera, add effects and render.',
    slugs: ['storyboard-studio', 'cinema-studio', 'motion-director', 'ai-vfx-studio'],
    also: ['cinema-templates', 'effects-studio', 'director', 'video-render', 'text-to-video', 'image-to-video'],
    steps: [
      { slug: 'storyboard-studio', text: 'Describe the story. You get a board of shots with camera notes, narration and optional frame images, exportable as a PDF shot sheet or CSV.' },
      { slug: 'cinema-studio', text: 'Take a shot from your board, attach its frame as the start frame and set camera, lens, movement and film look. You carry the frame and the shot description across yourself, and get one clip per shot.' },
      { slug: 'cinema-templates', text: 'For a ready-made trailer or brand film format, fill in a template’s fields and add a start image. Storyboard frames can also be passed here.' },
      { slug: 'ai-vfx-studio', text: 'Upload a still, pick a camera move or effect preset and get a 5 or 10 second effect clip.' },
      { slug: 'workbench', text: 'Use "Add your generations" to pull your clips onto a timeline, trim them, add titles and music, and export one MP4.' },
    ],
    need: ['An idea, and ideally a clear opening image for each shot.', 'A MuAPI API key with credits.', 'An OpenAI key for a custom storyboard (without one you get a template story arc).'],
    get: ['A shot sheet (PDF, CSV or JSON).', 'Individual video clips.', 'A joined MP4 from the editor.'],
    limits: ['Camera and lens choices are words added to the prompt, not real optics.', 'Clips are short and generated one at a time: a long film takes many runs and hand editing.', 'Characters and sets may change from shot to shot.'] },

  { id: 'story-video', title: 'Turn a topic or story into a finished video', promise: 'Script-to-video pipelines and motion graphics, with you approving the steps.',
    slugs: ['zack-d-studio', 'smartdrama', 'video-agent', 'motion-director'],
    also: ['smart-video-academy', 'text-to-video'],
    steps: [
      { slug: 'zack-d-studio', text: 'For explainers: type a topic, edit and approve the script, then run character sheets, keyframes and clips. The final cut is assembled in your browser with optional voice-over, music and captions.' },
      { slug: 'smartdrama', text: 'For short drama: paste an idea or script and make it in one click, or step by step with editable characters, scenes and storyboard.' },
      { slug: 'video-agent', text: 'For animated text, charts and logo intros: describe the animation, refine it by chat, and render it to MP4. It saves to your library.' },
      { slug: 'motion-director', text: 'For product launch films: give your website address. It captures your pages, proposes a storyboard and builds an editable film you can export as MP4.' },
      { slug: 'smart-video-academy', text: 'Stuck on the script or the angle? Read a lesson and copy a filled-in template into the studio you are using.' },
    ],
    need: ['A topic, script or website address.', 'A MuAPI API key with credits (Zack D, SmartDrama).', 'Your own OpenAI key (Zack D, Animation Agent, Motion Director).', 'A plan that includes SmartVideo GO for Motion Director.'],
    get: ['A finished MP4.', 'SRT captions (Zack D, or SmartDrama step by step).', 'Editable animation code from Animation Agent.'],
    limits: ['Each pipeline is separate: a script in one does not move to another.', 'Animation Agent and Motion Director make motion graphics from code and shot recipes, not filmed or photoreal footage.', 'SmartDrama one-click dramas cannot be edited afterwards, and clips are 5 or 10 seconds.'] },

  { id: 'watchable-content', title: 'Make content people watch', promise: 'Borrow proven prompt styles, generate, add captions and post on a schedule.',
    slugs: ['smart-video-viral', 'video-studio', 'smart-video-scheduler', 'smartsocial'],
    also: ['effects-studio', 'image-studio', 'smartvid-studio', 'text-to-image', 'text-to-video'],
    steps: [
      { slug: 'smart-video-viral', text: 'Browse prompts with preview media, then press "Create This Style". It opens a creation studio with the prompt filled in.' },
      { slug: 'video-studio', text: 'Edit the prompt, attach a start image if you have one, and generate. Use "Add AI Captions", then download or "Publish to Social".' },
      { slug: 'effects-studio', text: 'For a quick visual hook, upload one photo or clip and apply a named effect. You get an image or a 5 second video.' },
      { slug: 'smart-video-scheduler', text: 'Pick a connected YouTube, TikTok or Instagram account, add the media link and copy, and choose the time. It publishes then and shows the status.' },
      { slug: 'smartsocial', text: 'If your plan includes it, plan posts on a calendar and approve each one before it goes out.' },
    ],
    need: ['A MuAPI API key with credits.', 'A connected social account for publishing.', 'SmartSocial in your plan, if you use it. Its shared service may not be switched on yet; you will see "Social is not set up" until it is.'],
    get: ['Short videos and images.', 'Captioned previews.', 'Scheduled posts with a status record.'],
    limits: ['Smart Video Viral only shows prompts; check reuse rights before copying someone’s style or media.', 'Scheduler history shows your scheduling record, not views or likes.', 'No studio can promise that a video will be watched or go viral.'] },

  { id: 'edit-repurpose', title: 'Edit and repurpose what you have', promise: 'Turn long footage and old videos into new cuts, captions and formats.',
    slugs: ['smartviddownloader', 'video-tools', 'timeline-editor', 'smartchat'],
    also: ['workbench', 'director', 'video-render', 'video-to-video'],
    steps: [
      { slug: 'smartviddownloader', text: 'Paste a link to your own video. You get the file and a transcript with speaker labels. Files are kept on the server, so open and save the one you need.' },
      { slug: 'video-tools', text: 'Upload that file yourself and run AI Clipping, Luma Flash Reframe, a translation or captions. Download the result.' },
      { slug: 'timeline-editor', text: 'Import clips into a project, cut on a multi-track timeline, add captions and export MP4 at your aspect ratio.' },
      { slug: 'smartchat', text: 'Or edit by chat: add your media, ask for a clean talking-head cut or highlights, check it on the timeline and export.' },
      { slug: 'video-render', text: 'Open a library video, choose a look and format, and export social size variants or a highlight reel.' },
    ],
    need: ['Footage you own or have permission to reuse.', 'SmartVidDownloader needs an allowlisted, signed-in account.', 'A MuAPI key for Video Tools, and your own OpenAI key for chat editing in Timeline or Workbench.', 'SmartChat needs its own provider settings, and only opens where it is set up.', 'Director needs your own VideoDB and OpenAI keys and an active plan.'],
    get: ['Downloaded video, audio and subtitle files.', 'Transcripts (text, Markdown, SRT).', 'Edited MP4 exports.'],
    limits: ['The editors do not share projects: you export from one and import into the next yourself.', 'SmartVidDownloader is shared by everyone allowed in: history and files are visible to them, and deleting removes it for all.', 'Automatic cuts and transcripts can be wrong, so watch them before posting.'] },

  { id: 'fix-upscale', title: 'Fix, clean up and upscale', promise: 'Sharpen images, remove objects and watermarks, enhance video.',
    slugs: ['upscale-suite', 'edit-studio', 'video-tools', 'video-watermark-remover'],
    also: ['image-studio', 'image-to-image'],
    steps: [
      { slug: 'edit-studio', text: 'Upload a photo and pick a tool, such as Remove Object or Remove Background. Use "Use result as new source" to chain edits, then download.' },
      { slug: 'upscale-suite', text: 'Upload the downloaded image and pick an upscale method. You get a larger file.' },
      { slug: 'video-tools', text: 'For video, pick an upscaler or watermark remover, upload the clip and download the processed version.' },
      { slug: 'video-watermark-remover', text: 'This page explains the removal tools and sends you to Video Studio, where you upload the clip and generate.' },
    ],
    need: ['The original file (images up to 10MB, videos up to 50MB).', 'A MuAPI API key with credits.', 'The right to edit the file and to remove any mark on it.'],
    get: ['Edited images with a before and after view.', 'Upscaled images.', 'Processed video files.'],
    limits: ['AI fills in detail by guessing: it cannot recover what was never captured.', 'Upscale Suite works on still images only, one at a time.', 'Only remove watermarks from content you own or have permission to change.'] },

  { id: 'voice-personal', title: 'Talk to camera, at scale', promise: 'Lip sync, voiceover and personalized videos for every contact.',
    slugs: ['lip-sync-studio', 'audio-studio', 'recorder', 'video-outreach'],
    also: ['personalizer', 'avatar-studio'],
    steps: [
      { slug: 'recorder', text: 'Record yourself with camera or screen, fix the captions and export. Video Outreach can also record inside its own first step.' },
      { slug: 'video-outreach', text: 'Upload that video, clone your own voice (you confirm it is yours), write "Hi {{firstname}}!" and add contacts by CSV. Each contact gets a voiced greeting and a personal link.' },
      { slug: 'lip-sync-studio', text: 'To re-voice a clip or make a photo talk, upload the video or portrait plus an audio file (from Audio Studio or your own recording).' },
      { slug: 'personalizer', text: 'For one business at a time: find the business, pick your clip, edit the layers and captions, approve and download.' },
    ],
    need: ['A recording with at least 10 seconds of natural speech for voice cloning.', 'Your own MuAPI key, and SmartVideo full access for Video Outreach.', 'A contact list you are allowed to email.'],
    get: ['Recorded and captioned video.', 'A campaign page, one personal link per contact and a CSV of links.', 'Views, plays and clicks per contact.'],
    limits: ['The greeting is personal; the rest of the recording is the same for everyone.', 'Video Outreach gives you links and email HTML; you send them yourself.', 'Only clone a voice or lip sync a face with that person’s consent.'] },

  { id: 'outreach', title: 'Find leads and automate outreach', promise: 'Find prospects, warm up inboxes, publish pages and schedule posts.',
    slugs: ['lead-finder', 'smartwarmupai', 'video-pages', 'smartagentsdr'],
    also: ['smart-video-scheduler', 'find-my-brand'],
    steps: [
      { slug: 'lead-finder', text: 'Choose a business type and town. You get a list from OpenStreetMap that you can save; CSV export is in its Advanced Editing.' },
      { slug: 'smartwarmupai', text: 'Connect your mailbox and start warmup. When it is ready, import your CSV into Contacts yourself and launch an email sequence.' },
      { slug: 'video-pages', text: 'Turn a video into a landing page with a call to action and lead form, publish it, and paste its link into your emails.' },
      { slug: 'smartagentsdr', text: 'If you have the add-on, it runs email, LinkedIn and WhatsApp sequences with AI-drafted replies that wait for your approval by default.' },
    ],
    need: ['Your own mailbox to send from.', 'A signed-in account; SmartAgentSDR is a separate add-on.', 'Email addresses you have lawfully obtained.'],
    get: ['A saved lead list and CSV.', 'Warmed mailboxes and sent sequences.', 'Published pages with visit and lead records.'],
    limits: ['Lead data is incomplete and may not include an email address.', 'Warmup does not guarantee inbox placement.', 'No promise of replies or meetings, and you are responsible for email and privacy law.'] },

  { id: 'close-clients', title: 'Close clients', promise: 'Audit a prospect, show them what to fix, rehearse the call and follow up.',
    slugs: ['smartreports', 'website-builder', 'smartsales', 'video-analytics-retarget'],
    also: ['find-my-brand', 'personalizer', 'video-pages'],
    steps: [
      { slug: 'smartreports', text: 'Enter the prospect’s website and run the free audit. Check the findings, then download the report and edit the sales proposal with your prices.' },
      { slug: 'website-builder', text: 'Where the audit shows a weak site, describe a better one, preview it, and deploy to your own Cloudflare account or download the code.' },
      { slug: 'smartsales', text: 'Rehearse the sales call (Free Practice uses scripted customers; Advanced AI uses your own OpenAI key) and read the scorecard.' },
      { slug: 'video-analytics-retarget', text: 'Send your pitch video as a public link, map its sections to your services, and see which parts were watched before you follow up.' },
    ],
    need: ['The prospect’s website.', 'SmartReports needs full access; SmartSales AI must be part of your account.', 'Your own AI provider key for Website Builder, and a Cloudflare account to publish.'],
    get: ['Audit reports in PDF, Word, PowerPoint and Excel.', 'A proposal and a website or ZIP of its code.', 'Call scorecards and viewing analytics.'],
    limits: ['An audit can score well even when sources are missing: check the coverage section before you send it.', 'Viewing data is anonymous sessions, not named people.', 'Nothing here closes a deal for you or promises income.'] },
];

/** Every studio an outcome shows: featured, used in a step, or listed as also useful. */
export const outcomeSlugs = (goal) => [...new Set([...goal.slugs, ...(goal.steps || []).map((s) => s.slug), ...(goal.also || [])])];
