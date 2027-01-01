export default {
  "video-agent": {
    "title": "Turn a Text Description into a Rendered Motion Graphic",
    "summary": "Describe an animated title, chart or chat mockup, refine it by chatting, and render a finished MP4 you can post or hand to a client.",
    "time": "~30 minutes",
    "problem": "A gym owner wants an animated bar chart of member growth for Monday's post and a kinetic title for her next video. You do not code and want no After Effects job. You need plain English in, an MP4 with her real numbers out.",
    "concept": [
      "Video Agent writes animation code from your description, plays it live and renders an MP4 in your browser tab.",
      "It runs on your own OpenAI key, saved in Settings, API keys (OpenAI API Key); your OpenAI account pays for usage.",
      "Prompts must describe something visual; questions and essays are rejected with 'No valid motion graphics prompt.'",
      "Follow-up chat applies small edits to the code or a full rewrite; vague edits can fail, so name the exact text.",
      "Type real numbers into the prompt, and give a public image URL if a logo must appear; attached images are reference only.",
      "Length comes from Duration (1 to 1000 frames) and FPS (1 to 60) in Settings: 150 frames at 30 FPS is 5 seconds."
    ],
    "steps": [
      {
        "title": "Add your OpenAI key in Settings",
        "body": "Video Agent runs on your own OpenAI key, so nothing generates without it. Open Settings, API keys, paste the OpenAI API Key and save, then open Video Agent from the Agents group.",
        "example": "Settings > API keys > OpenAI API Key",
        "expect": "No 'add your OpenAI key' message appears when you open the prompt box."
      },
      {
        "title": "Describe a bar chart with your real numbers",
        "body": "Click the Bar chart Prompt Examples chip and replace the sample with your client's data. The agent invents numbers if you do not give any, so type them in the prompt and submit.",
        "example": "Animated bar chart, dark background, green bars: Jan 120, Feb 150, Mar 210, Apr 260. Title Member Growth.",
        "expect": "A live preview plays with four bars and the title.",
        "feature": "describe-your-animation"
      },
      {
        "title": "Check labels and fix mistakes by chat",
        "body": "Compare every label and number in the preview with your data. Use the Tune your animation chat for small fixes; name the exact text, or the edit may fail to find it.",
        "example": "Change the title text to Members per Month",
        "expect": "The preview updates and no edit-failed message appears.",
        "feature": "follow-up-chat-tune-your-animation"
      },
      {
        "title": "Add motion and point at problems",
        "body": "Ask for the feel you want in plain words. If something looks wrong, click the current-frame button so the agent sees exactly which frame you mean.",
        "example": "Make the bars appear one after another with a bouncy spring",
        "expect": "The bars animate in sequence, and an attached frame shows as an image in the chat.",
        "feature": "use-current-frame-as-image"
      },
      {
        "title": "Set Duration and FPS",
        "body": "Open Settings above the player and set Duration (frames) and FPS. Seconds equal frames divided by FPS, so choose numbers that give the length your post needs.",
        "example": "Duration 180 frames, FPS 30",
        "expect": "The dialog shows 'Video length: 6.00s (180 frames / 30 FPS)'.",
        "feature": "settings-duration-and-fps"
      },
      {
        "title": "Render and download the MP4",
        "body": "Click Render & Download and keep the tab open, because rendering happens in your browser. When the button becomes Download video, download and watch the file once.",
        "expect": "A progress bar finishes, the MP4 downloads and 'Saved to your library' appears.",
        "feature": "render-and-download"
      }
    ],
    "launchIt": [
      "Offer animated stat posts, kinetic titles and logo intros to local businesses, priced per piece.",
      "Collect real numbers, brand colors and a public logo URL first; the agent only knows what you type.",
      "Save code you like with the copy button and reuse it by swapping text and colors for the next client."
    ],
    "exercises": [
      "Easy: Render a 5 second typewriter title with your name. Success: the MP4 plays and the text is spelled right.",
      "Medium: Build a bar chart from four real numbers and change its color with a follow-up. Success: bars and labels match your data.",
      "Hard: Make a 6 second logo intro from a public logo URL plus tagline. Success: the logo really appears and you can state your Duration and FPS."
    ]
  },
  "director": {
    "title": "Edit an Existing Video by Chatting with 48 AI Agents",
    "summary": "Run summaries, subtitles, dubs, shorts and quick fixes on a video you already have, and turn one long recording into several deliverables.",
    "time": "~35 minutes",
    "problem": "A coach sends a 40 minute webinar and wants captions, a Spanish version and vertical clips for Reels. Cutting it by hand takes a day. You need to analyse it and pull clips and subtitles without a manual editor.",
    "concept": [
      "Director is an AI chat with 48 agents in ten categories, from Analysis and Search to Social; you click a card or type a request.",
      "A video must be loaded: open Director from the Render studio, since there is no upload control.",
      "Most agents run as jobs on your own VideoDB and OpenAI keys and an active plan, with a 10 minute limit.",
      "Commands match keywords like summarize, subtitle, dub, highlight, shorts, color or stabilize; no match gives suggestion chips.",
      "Dub Video always sends 'dub to Spanish', and speed defaults to 1.5 unless you write 'speed 2'."
    ],
    "steps": [
      {
        "title": "Open Director from the Render studio",
        "body": "Director has no upload control and reads the video from the page link. Pick the webinar in Render, open Director from there, and confirm your VideoDB and OpenAI keys are saved in Settings.",
        "expect": "The AI AGENTS panel shows its cards and no 'No video loaded' notice appears."
      },
      {
        "title": "Summarize and detect scenes first",
        "body": "Click the Summarize Quick Action, then Detect Scenes. Understanding a 40 minute video first tells you where the good moments are before you cut anything.",
        "example": "Summarize this video",
        "expect": "The RESULT panel shows a summary and a scene count.",
        "feature": "quick-actions"
      },
      {
        "title": "Extract highlights and create shorts",
        "body": "Click Extract Highlights, then Create Shorts. Play every clip in RESULT and reject any that starts mid-sentence before you download.",
        "expect": "RESULT lists a count of shorts with playable clips and a Download link.",
        "feature": "result-panel"
      },
      {
        "title": "Add subtitles and check the SRT",
        "body": "Click Add Subtitles and watch the PROCESSING panel. Download the SRT and spot-check names and product terms, since AI captions can misspell them.",
        "expect": "The SRT downloads and the sample lines match what is said.",
        "feature": "processing-panel-and-cancel"
      },
      {
        "title": "Dub into another language",
        "body": "The Dub Video action always sends 'dub to Spanish', so type your own command in the box to pick a language. Play the dubbed video before you deliver it.",
        "example": "dub to French",
        "expect": "PROCESSING shows steps from extract audio to mix and a dubbed video plays.",
        "feature": "command-box-ai-chat"
      },
      {
        "title": "Cancel, clear and return to Render",
        "body": "Click Cancel in the header if you picked the wrong agent, and Clear Chat to wipe the browser-saved history. Use the back arrow to return to Render with your video for export.",
        "expect": "Cancel shows 'Job cancelled' and the back arrow reopens Render.",
        "feature": "clear-chat-and-back"
      }
    ],
    "launchIt": [
      "Sell repurposing packages: summary, SRT, dubbed version and vertical clips from one long recording.",
      "Review all AI output before delivery and tell the client what was machine generated.",
      "Offer a retainer for weekly recorders: you run the same agents on each new recording."
    ],
    "exercises": [
      "Easy: Run Summarize and Detect Scenes on a loaded video. Success: you can describe its structure from the RESULT panel.",
      "Medium: Run Add Subtitles and Create Shorts. Success: you fixed or confirmed five SRT lines and one clip starts cleanly.",
      "Hard: Deliver a summary, SRT, 'dub to French' version and two shorts from one video. Success: all play and you note one thing you verified."
    ]
  },
  "motion-director": {
    "title": "Turn a Website into a Launch Film with an AI Director",
    "summary": "Paste a site address, approve an AI storyboard of real page shots, then edit and export a promo film in 9:16, 1:1 or 16:9.",
    "time": "~40 minutes",
    "problem": "A SaaS founder has a new landing page and wants a 30 second launch film but has no footage, only the live site. Building shots and titles by hand takes days. You need his real pages turned into an editable film he can approve first.",
    "concept": [
      "Motion Director captures your real pages, proposes a storyboard from about 150 shot recipes and builds an editable film.",
      "It lives at #/motion-director, not the side menu, and needs your OpenAI key and a plan including SmartVideo GO.",
      "Put the full https:// address, length and goal in your first message; films run 5 to 90 seconds, 20 by default.",
      "Choose Use Ink Press, Let the director pick shots or Work it out together, or hand-pick up to 12 shot cards in Templates.",
      "Open in Motion Workbench for the Edit agent and timeline; Export video renders the MP4, with Fast draft (720p) for reviews."
    ],
    "steps": [
      {
        "title": "Open Motion Director and set the ratio",
        "body": "Go to #/motion-director, since it is not in the side menu, and confirm your OpenAI key is saved. Set the Aspect ratio pill first: 9:16 for Reels, 1:1 for feeds, 16:9 for the web.",
        "example": "Aspect ratio: 9:16",
        "expect": "The pill shows your chosen ratio before you write the prompt.",
        "feature": "aspect-ratio"
      },
      {
        "title": "Describe the film with your site address",
        "body": "In 'Describe your motion video' include the full https:// address, the length and the goal, then click Generate. Without a length the film is 20 seconds.",
        "example": "Make a 30 second launch film for https://your-product.com with the Ink Press template",
        "expect": "The progress list starts and a plan check does not block you with an upgrade prompt.",
        "feature": "describe-your-motion-video-chat-composer"
      },
      {
        "title": "Read what the director captured",
        "body": "Watch 'Capturing <address>', which takes about 2 minutes, then read the director's message. It lists the title, headline, calls to action and the pages, images and logo it captured.",
        "expect": "A message listing the captured pages and logo appears."
      },
      {
        "title": "Review and revise the storyboard",
        "body": "Answer the director's question (Use Ink Press, Let the director pick shots or Work it out together) and ask for changes in chat before approving. Check it says it uses your captured pages.",
        "expect": "The storyboard says 'using your captured pages' before the film is built.",
        "feature": "storyboard-planning-with-your-options"
      },
      {
        "title": "Fix missing pages with shot cards",
        "body": "If the real page is missing, open Templates and pick shot cards tagged 'Shows your site's pages', or attach screenshots. You can pick up to 12 cards and they are used in order.",
        "example": "Templates > cards tagged 'Shows your site's pages'",
        "expect": "Picked cards appear as chips and the film shows your real page.",
        "feature": "templates-picker"
      },
      {
        "title": "Edit and export the MP4",
        "body": "Click Open in Motion Workbench, change the headline with the Edit agent, then click Export video. Tick Fast draft (720p) for review versions and keep the tab open.",
        "example": "Make the headline shorter",
        "expect": "Export shows 'Exporting N%' then 'Exported' with a file to download.",
        "feature": "open-in-motion-workbench"
      }
    ],
    "launchIt": [
      "Offer launch films to founders and agencies: take their live URL and deliver MP4s in the ratios they need.",
      "Show the storyboard to the client before building; changing it in chat is cheaper than fixing a finished film.",
      "Sell a refresh retainer: re-run the director when the client ships a new page or feature."
    ],
    "exercises": [
      "Easy: Run the example prompt on a site you may use. Success: you can name the pages and assets the director captured.",
      "Medium: Make a 20 second 9:16 film, change the headline with the Edit agent and export at 720p. Success: the MP4 shows your headline.",
      "Hard: Deliver a 30 second film with three hand-picked shot cards and one storyboard revision. Success: the picks appear in order and exports at full quality."
    ]
  },
  "viral": {
    "title": "Find Trending AI Prompts and Recreate the Style Yourself",
    "summary": "Browse a live feed of proven image and video prompts, filter by model and category, and send one to a studio to generate your own version.",
    "time": "~25 minutes",
    "problem": "A sneaker client wants ad concepts in a style that is working right now, and you stare at an empty prompt box while other creators go viral. You need proven prompts, the model they used, and a one-click way to start.",
    "concept": [
      "Smart Video Viral is a prompt library of cards from X posts; browsing, copying and exporting cost no credits.",
      "Filter with search (press /), All, Images, Videos, 15 categories, a Model list and sort by Newest, Most Popular or Most Likes.",
      "Copy Prompt copies the text; Create This Style opens Video Studio or Image Studio with it prefilled.",
      "Prompts can look different on other models, so start with the card's recommended model.",
      "Chinese-language prompts are hidden by default; toggle Include Chinese, and credit the Source post when you recreate a style."
    ],
    "steps": [
      {
        "title": "Sort the feed by Most Popular videos",
        "body": "Click Videos and set Sort to Most Popular, then scan the Trending rail. The most-engaged prompts come first.",
        "expect": "Cards show only videos ordered by popularity.",
        "feature": "filters-and-sorting"
      },
      {
        "title": "Narrow to Product Ads and search",
        "body": "Choose the Product Ads category and type your client's subject in the search box (press / to jump there). Only the loaded feed is searched.",
        "example": "Category: Product Ads, search 'sneaker'",
        "expect": "The list narrows to Product Ads cards that match your search word.",
        "feature": "categories"
      },
      {
        "title": "Read the full prompt and note the model",
        "body": "Click View Full Prompt on two or three cards to read how they describe subject, camera and lighting. Note each card's recommended model and keep its Source link.",
        "expect": "The full prompt opens in the viewer and you can name the model on each card.",
        "feature": "source-and-view-full-prompt"
      },
      {
        "title": "Copy the prompt you like best",
        "body": "Click Copy Prompt on the best card so you can paste the full text into any studio and keep it in your notes.",
        "expect": "The toast 'Prompt copied to clipboard!' appears.",
        "feature": "copy-prompt"
      },
      {
        "title": "Open the style in a studio",
        "body": "Click Create This Style; video prompts open Video Studio and image prompts open Image Studio, prefilled. Replace the sample subject with your client's exact product.",
        "example": "Sneaker name and colorway of the client",
        "expect": "A studio opens with the prompt prefilled and your product swapped in.",
        "feature": "create-this-style"
      },
      {
        "title": "Generate and refine one detail at a time",
        "body": "Click Generate in the studio, which uses that studio's credits. Compare with the original preview and change one thing, such as camera move or lighting, per attempt.",
        "expect": "You get a result you can compare with the original card."
      },
      {
        "title": "Export your research as JSON",
        "body": "Use the export button to save the filtered prompts for later. Keep the Source link so you can credit the original author.",
        "expect": "A viral-prompts-YYYY-MM-DD.json file downloads and 'Exported N prompts' shows.",
        "feature": "refresh-and-export"
      }
    ],
    "launchIt": [
      "Bring clients three style options with models and sample generations instead of asking for a look in words.",
      "Keep a JSON export per niche and build your own prompt library to speed up every brief.",
      "Credit original authors and change names and details so the work is yours, never passing off someone's post."
    ],
    "exercises": [
      "Easy: Copy one top video prompt. Success: you see the copied toast and can paste the full text elsewhere.",
      "Medium: Click Create This Style on a Product Ads prompt and generate with your product. Success: the studio opened prefilled and shows your product.",
      "Hard: Filter a niche by model, export the JSON and note three prompts with changes. Success: the file exists and each note has a model and source link."
    ]
  },
  "timeline": {
    "title": "Cut and Export a Finished Video on a Multi-Track Timeline",
    "summary": "Assemble clips, music and voice-over on tracks, use AI to bridge gaps, and export an MP4 or an FCPXML file for a client.",
    "time": "~45 minutes",
    "problem": "A client sent interview clips, AI b-roll, music and a voice-over, and wants a tight 60 second video tomorrow. The clips come from different studios and there is a jump in the middle. You need a browser editor that trims precisely and exports.",
    "concept": [
      "Timeline Editor (#/timeline) is the full editor; the Edit tab has the media pool, viewers, tool sidebar and tracks.",
      "Tools: Blade (B) splits, Ripple Trim (R) closes gaps, Roll Trim (N) moves a cut, Slip (Y) and Slide (U) shift content.",
      "Fill Gap, Extend, Music and Mask are AI tools in the sidebar; they may need a provider key in Settings.",
      "Import media files from other studios first; there is no one-click send. Keep music and voice on separate tracks.",
      "Export renders the active timeline at Draft 720p, Standard 1080p or High Quality 4K; Export FCPXML needs relinking after import."
    ],
    "steps": [
      {
        "title": "Create a project",
        "body": "Open #/timeline and click New project, type a name in the Project name box and open it. Then switch to the Edit tab, where the media pool and tracks are.",
        "example": "Client interview cut",
        "expect": "The workspace opens on the Edit tab with an empty timeline.",
        "feature": "project-manager"
      },
      {
        "title": "Import clips and place them on tracks",
        "body": "Use Import media files to bring in your clips, music and voice-over, since other studios cannot send directly. Drag the interview to track one and turn Snap on (S).",
        "example": "interview.mp4, music.mp3, voice.wav",
        "expect": "Clips sit on tracks with no accidental gaps.",
        "feature": "import-media-files"
      },
      {
        "title": "Cut and tighten with Blade and Ripple Trim",
        "body": "Use Blade (B) to cut mistakes, then Ripple Trim (R) to shorten clips while later clips close the gap. Roll Trim (N) moves a cut point without changing total length.",
        "expect": "Mistakes are gone and no holes remain between clips.",
        "feature": "tool-sidebar-and-shortcuts"
      },
      {
        "title": "Bridge a jump with Fill Gap",
        "body": "Pick the Fill Gap tool (G) at the gap between two clips and describe what should happen; it uses the surrounding frames. Empty prompts are refused, and a provider key may be needed.",
        "example": "Slow push-in on the product on the desk, same lighting",
        "expect": "Generated footage fills the gap and plays naturally.",
        "feature": "fill-gap"
      },
      {
        "title": "Balance audio on separate tracks",
        "body": "Put the voice-over on its own track and lower the music's volume in the clip properties. Use Solo and Mute on each track to check every layer alone.",
        "expect": "The voice is clear over the music on each Solo check.",
        "feature": "tracks"
      },
      {
        "title": "Export the MP4",
        "body": "Open Export, choose a Preset, Frame Rate, aspect ratio and fit, then click Render. When it finishes click Open Export and save the file from the new tab.",
        "example": "Standard 1080p, 30 fps",
        "expect": "The progress shows a file size and an 'Open Export' button.",
        "feature": "export-tab"
      }
    ],
    "launchIt": [
      "Sell the finish: clients bring raw and AI clips, you deliver a clean edit priced per project with set revisions.",
      "Use timeline tabs to keep a short and a long cut in one project, and export each separately.",
      "Offer a Draft 720p render for approvals, then the final export and FCPXML for studios finishing elsewhere."
    ],
    "exercises": [
      "Easy: Arrange three clips with Blade and Selection. Success: the timeline plays start to finish with no gaps.",
      "Medium: Add music and voice-over on separate tracks and export 1080p at 30 fps. Success: both layers are audible and the voice is clear.",
      "Hard: Make two versions in two timeline tabs, fix a jump with Fill Gap and export an MP4 and an FCPXML. Success: both export and the fill looks natural."
    ]
  },
  "render": {
    "title": "Export One Video in Every Format and Size a Client Needs",
    "summary": "Pick a look preset, set format and quality, and produce trailers, shorts and social variants from a single library video.",
    "time": "~25 minutes",
    "problem": "A client approved one video and now wants it for Instagram, a square feed post, YouTube and a short teaser. Re-editing four versions eats your afternoon. You need a finishing step that works from the library video.",
    "concept": [
      "Video Render (#/render) finishes videos already in your library; it is not in the side menu.",
      "Presets are Luxury Brand Grade, Documentary Contrast, Film Trailer Punch and Emotional Story Tone.",
      "Output Format lists only what your browser can encode; Frame Rate is 24, 30 or 60; Quality runs 1 to 100, default 82.",
      "Social Resize makes 9:16, 1:1, 4:5 and 16:9 files; Trailer Cut, Download Frame and Publish / Deliver add more.",
      "Exports run in your browser and need full access; the queue and saved drafts stay in this browser only."
    ],
    "steps": [
      {
        "title": "Choose the approved video",
        "body": "Open #/render and click the video the client approved in the library grid. Render only edits videos that already exist, so generate one in Video Studio first if the grid is empty.",
        "expect": "The header shows the video's title and ID.",
        "feature": "choosing-a-video"
      },
      {
        "title": "Pick a look preset",
        "body": "Click the Film Trailer Punch preset to set the finishing style. Each preset shows its Color Profile, Pacing and Export Profile, so you can compare before exporting.",
        "example": "Preset: Film Trailer Punch",
        "expect": "A toast says 'Preset: Film Trailer Punch' and its profile details show.",
        "feature": "presets"
      },
      {
        "title": "Cut the trailer and the social variants",
        "body": "Click Trailer Cut for a teaser, then Social Resize for 9:16, 1:1, 4:5 and 16:9 versions. Open each file and check the main subject is not cropped out.",
        "expect": "Toasts say 'Trailer cut exported' and 'Social variants exported', and the files download.",
        "feature": "trailer-cut-social-resize-remix-scene"
      },
      {
        "title": "Grab a thumbnail frame",
        "body": "Position the video on the best frame and click Download Frame to save a PNG still you can use as a thumbnail.",
        "expect": "'Frame downloaded' shows and the file name ends _frame.png.",
        "feature": "download-frame"
      },
      {
        "title": "Set the output for your master",
        "body": "Choose an Output Format your browser offers, a Frame Rate (24, 30 or 60) and Quality. A Quality of 85 or more is labelled a high quality master export.",
        "example": "MP4 (H.264), 30 FPS, Quality 85",
        "expect": "The Quality slider label reads 'High quality master export'.",
        "feature": "output-settings"
      },
      {
        "title": "Export the master or queue several renders",
        "body": "Click Export Video for the master. With several jobs to run, click Queue Render instead and download each file when it finishes.",
        "expect": "'Video exported successfully' shows, or the queue offers Download render.",
        "feature": "export-video"
      },
      {
        "title": "Save the setup as a template",
        "body": "Click Save as Template so Duplicate Render can reuse the settings on the next video. Templates and drafts are stored in this browser only.",
        "expect": "A toast says 'Saved as template'.",
        "feature": "drafts-templates-and-saved-items"
      }
    ],
    "launchIt": [
      "Sell a delivery package: master, platform variants, trailer cut and a thumbnail still.",
      "Keep the original untouched; every export is a new file, so you can re-export any time.",
      "Save a template per client and quote repeat deliveries lower, since only the source video changes."
    ],
    "exercises": [
      "Easy: Download one frame as a PNG. Success: the file ends _frame.png and shows your chosen frame.",
      "Medium: Run Social Resize and download all four variants. Success: none crops out the main subject.",
      "Hard: Deliver a Film Trailer Punch trailer, a master at 85 or above and a Publish / Deliver set. Success: all files play and you list the master settings."
    ]
  },
  "workbench": {
    "title": "Combine AI Clips, Titles and Sound into One Finished Video",
    "summary": "Bring your generations onto a timeline, add motion cards and captions, use AI chat for quick edits, and export an MP4 to your library.",
    "time": "~35 minutes",
    "problem": "You generated six AI clips, a product image and a music track in different studios, and a client wants one 20 second ad with a title card. Stitching the pieces elsewhere is slow. You need one place to arrange, retitle and export.",
    "concept": [
      "Workbench has Media, Motion, Sound and Themes tabs, a preview, a Properties inspector and a multi-track timeline where upper tracks cover lower ones.",
      "Add media with + Add your generations or Upload from computer (50 MB video, 10 MB images, 10 MB audio).",
      "Director, Timeline and Video Agent results are not offered in the picker; download and upload them instead.",
      "Edit with AI needs your OpenAI key, applies only valid edits and can be undone with Ctrl or Cmd+Z.",
      "Export video renders an MP4 in your browser and saves it to your library; Export JSON backs up the project."
    ],
    "steps": [
      {
        "title": "Add your generations to the timeline",
        "body": "Click + Add your generations, select tiles, and click the Add to timeline button. Name the project at the top so exports are easy to find.",
        "example": "Select 3 video tiles > Add 3 to timeline",
        "expect": "Three clips appear on the timeline.",
        "feature": "add-your-generations"
      },
      {
        "title": "Drag in a title card",
        "body": "In the Motion tab hover thumbnails to preview, then drag a title card to a top track at the start. Select it and change its text in Properties under Content & style.",
        "example": "Headline: Summer Sale",
        "expect": "The preview shows your headline over the first clip.",
        "feature": "properties-inspector"
      },
      {
        "title": "Upload your music track",
        "body": "In the Media tab drop or choose the audio file (up to 10 MB) and drag it onto its own track. Video files can be up to 50 MB and images 10 MB.",
        "example": "summer-beat.mp3",
        "expect": "The status shows 'summer-beat.mp3 saved' and an audio clip sits on its own track.",
        "feature": "upload-from-computer"
      },
      {
        "title": "Lower the music with Edit with AI",
        "body": "Open Edit with AI and describe the change. It needs your OpenAI key, applies only valid edits and can only use media already in the project.",
        "example": "Fade the music to 40% volume",
        "expect": "A note like 'N changes applied - Ctrl/Cmd+Z to undo' appears.",
        "feature": "edit-with-ai-chat"
      },
      {
        "title": "Trim to length",
        "body": "Use Split (S) and drag the side handles to bring the video to about 20 seconds. Click Fit to see the whole timeline and Hide track to check what is underneath.",
        "expect": "Total length is about 20 seconds with no hidden overlaps.",
        "feature": "timeline"
      },
      {
        "title": "Add a caption strip and transition",
        "body": "Place a caption strip and a transition card from the Motion tab, then adjust Start and Duration in Timing & speed. Press Space to preview and Ctrl or Cmd+Z to undo any bad edit.",
        "expect": "The preview plays the transition and captions smoothly.",
        "feature": "library-media-motion-sound-themes"
      },
      {
        "title": "Export and back up",
        "body": "Click Export video and keep the tab open, then click Export JSON for a project backup. The MP4 is also uploaded to your library.",
        "expect": "'Export saved to your library' appears and a JSON file downloads.",
        "feature": "export-video"
      }
    ],
    "launchIt": [
      "Pitch yourself as the person who turns piles of AI generations into one ready-to-post video.",
      "Build a reusable social layout: title on top, footage below, caption strip and music; swap media per client.",
      "Deliver the project JSON with the MP4 for retainer clients so revisions start from your edit."
    ],
    "exercises": [
      "Easy: Add two generations and export a short MP4. Success: it plays and appears in your library.",
      "Medium: Add a title card, caption strip and music on separate tracks. Success: your text sits over footage and the music is lowered.",
      "Hard: Build a 20 second ad from four clips with a transition, using two AI edits and one manual fix. Success: it exports cleanly and you saved a JSON backup."
    ]
  },
  "recorder": {
    "title": "Record Webcam and Screen, Caption It, and Export a Polished Video",
    "summary": "Record yourself and your screen together, fix captions word by word, add a title and end card, and export a finished MP4 or WebM.",
    "time": "~30 minutes",
    "problem": "A client needs a product walkthrough with you on camera and your screen. A normal screen recorder gives one flat file with no captions, title or end card. You want one browser tool that records, captions and finishes it.",
    "concept": [
      "Recorder (#/recorder) has Record, Edit and Export tabs; each view (Webcam, Display and up to two more) records as its own file.",
      "Save to your project converts the take in the browser and makes captions with Whisper (about 80 MB model on first run).",
      "Edit builds scenes: Video, Title, Table of contents, End card and Recorder intro, in Landscape or Square.",
      "Click any caption word in the preview to fix it; silence is trimmed to the first and last spoken word.",
      "Export gives MP4 in Chrome or Edge, WebM elsewhere, plus an SRT; takes stay in this browser, so export to keep them."
    ],
    "steps": [
      {
        "title": "Choose devices for each view",
        "body": "Open #/recorder. Under Webcam pick your camera and microphone, and under Display pick Screen capture; each view is recorded as its own file.",
        "expect": "Both previews show and the volume meter moves when you speak.",
        "feature": "record"
      },
      {
        "title": "Load a script into the teleprompter",
        "body": "Click the teleprompter button on the Webcam view, tick Show the teleprompter and paste a short script. It shows over the preview and is never recorded.",
        "example": "Paste a 5 line product script",
        "expect": "The script shows over the camera preview with the current line highlighted.",
        "feature": "teleprompter"
      },
      {
        "title": "Record and save the take",
        "body": "Press R, pause a moment before speaking, walk through your product for about a minute, then stop and click Save to your project. Captions are made automatically.",
        "expect": "The take is listed and captions are generated, with a first-run model download."
      },
      {
        "title": "Build scenes in Edit",
        "body": "Open Edit, choose Landscape and add a Title scene and an End card with your handles and links. Record each topic as its own take so it becomes its own scene and chapter.",
        "expect": "The preview shows your title first and the end card last.",
        "feature": "scenes"
      },
      {
        "title": "Fix caption words",
        "body": "Click any wrong word in the preview to correct it, and delete invented words in silent stretches. Changes save at once.",
        "expect": "Corrected words show in the preview captions.",
        "feature": "captions"
      },
      {
        "title": "Export the video and SRT",
        "body": "Open Export and click Export video, then Download and Download captions (SRT). MP4 needs Chrome or Edge; other browsers export WebM.",
        "expect": "A progress bar finishes and both files download.",
        "feature": "export"
      }
    ],
    "launchIt": [
      "Offer branded tutorials and demos to software companies and coaches, with chapters, captions and an end card.",
      "Deliver the SRT with the MP4 so clients can reuse captions on other platforms.",
      "From Video Outreach, open Full Recorder and use Use this video to send your captioned export back as the campaign video."
    ],
    "exercises": [
      "Easy: Record and save a 20 second webcam take. Success: it appears in your project with captions.",
      "Medium: Record webcam plus screen, add a Title and End card and fix three caption words. Success: the preview shows all three changes.",
      "Hard: Build a 2 to 3 minute tutorial from three takes, each its own chapter, and export MP4 plus SRT. Success: chapters show and both files play."
    ]
  },
  "video-pages": {
    "title": "Turn Any Video into a Landing Page That Collects Leads",
    "summary": "Wrap a video in a branded page with a call to action and lead form, personalize it for one customer, and track views and contacts.",
    "time": "~25 minutes",
    "problem": "You made a sales video for a local dentist but send it as a raw file, with no way for viewers to book or leave details and no idea if anyone watched. You need a shareable page with one clear action and basic analytics.",
    "concept": [
      "Press Video Pages in the top bar or choose Create landing page on a video, then pick a page design with a live preview.",
      "Add your brand, a call to action and a lead form; visitors' details land in your contacts list.",
      "Attach a customer and tokens like first name and company are filled in for that prospect.",
      "Pages publish at /p/<slug>, with a link, an embed code, statistics and AI copy rewrite you can accept or reject.",
      "Videos over the size limit are rejected, and an unpublished page will not open, so publish and test the link."
    ],
    "steps": [
      {
        "title": "Start from a finished video",
        "body": "In Library choose Create landing page on the finished sales video, or press Video Pages in the top bar. If the video needs changes, edit it in the Timeline Editor first.",
        "expect": "The page builder opens with your video loaded."
      },
      {
        "title": "Pick a design and apply your brand",
        "body": "Choose a page design and check the live preview, then apply a saved brand so colors and logo match the business.",
        "expect": "The preview shows your video in the chosen layout with brand styling.",
        "feature": "page-design"
      },
      {
        "title": "Write one headline and one call to action",
        "body": "Edit the sections with a single clear action. Try the AI rewrite and accept only copy that sounds like the business.",
        "example": "Book a free consultation",
        "expect": "The page shows one headline and one call to action button."
      },
      {
        "title": "Turn on the lead form",
        "body": "Switch on the lead form so visitors can leave their name and email next to the video. Keep it short, since each submission lands in your contacts.",
        "expect": "The form appears next to the video in the preview.",
        "feature": "lead-form"
      },
      {
        "title": "Personalize for one customer",
        "body": "Attach a customer in the customer panel and use tokens such as first name and company in the text. Preview the page as that customer.",
        "example": "Hi {{firstname}}, here is a video for {{company}}",
        "expect": "The preview replaces the tokens with the customer's details.",
        "feature": "customer-personalisation"
      },
      {
        "title": "Publish and test the link",
        "body": "Publish, copy the /p/<slug> link and open it in a private window. Submit the form yourself, then check page statistics and contacts.",
        "expect": "The page opens publicly and your test contact appears."
      }
    ],
    "launchIt": [
      "Sell a video plus landing page package to local businesses, with a monthly report of views and leads.",
      "Give each page one clear action; one booking button and a short form beat five asks.",
      "Contact only people who submitted the form or consented, and tell the business to handle those contacts responsibly."
    ],
    "exercises": [
      "Easy: Publish a page from any video. Success: the /p/<slug> link opens in a private window.",
      "Medium: Add a call to action and lead form and submit a test email. Success: the contact appears in your list.",
      "Hard: Build a personalized page with name and company tokens and test its embed code. Success: the live link shows the prospect's details."
    ]
  },
  "website-builder": {
    "title": "Build and Publish a Website from a Written Brief",
    "summary": "Describe a landing page or portfolio, preview it live, refine it by chat, then deploy a public link or download the code.",
    "time": "~40 minutes",
    "problem": "A photographer wants a one-page portfolio with a gallery, about section and contact form live this week. A developer is too slow and templates feel generic. You need a real, shareable site from a written brief that you can refine and hand over.",
    "concept": [
      "Website Builder (the OpenThorn builder) signs in with your SmartVideo account and builds websites, not videos.",
      "It runs on your own AI provider key added under Settings, Providers; your provider bills you directly.",
      "Describe the site in 'Describe your website idea', preview it live and keep chatting to change it.",
      "Deploy returns a public URL, and you can download the source as a ZIP at any time.",
      "Strong briefs name purpose, audience, sections, colors and tone; change one thing per follow-up message."
    ],
    "steps": [
      {
        "title": "Open the builder and add a provider key",
        "body": "Open Website Builder and let it connect your SmartVid account. In Settings, Providers add your AI provider key, since the AI runs on your key and your provider bills you directly.",
        "example": "Settings > Providers > API Keys & Model Providers",
        "expect": "A model appears in the selector instead of \"Please select a model first.\"",
        "feature": "model-and-provider-keys"
      },
      {
        "title": "Write a concrete brief",
        "body": "On the Dashboard describe purpose, sections, colors and tone, choose a model and send. Specific briefs give better first results than short ones.",
        "example": "One-page portfolio for a wedding photographer: hero, 12 image gallery, about, three packages, contact form, white with sage green accents.",
        "expect": "The agent starts building and a live preview appears.",
        "feature": "prompt-box"
      },
      {
        "title": "Check the live preview",
        "body": "Review the preview in a phone-size window for missing sections or placeholder text before you refine anything.",
        "expect": "All requested sections are present and readable on a narrow screen."
      },
      {
        "title": "Refine one change at a time",
        "body": "Send single-change follow-ups so you can see what each does, and attach the client's images with Upload files.",
        "example": "Make the hero headline larger",
        "expect": "The preview shows exactly that one change.",
        "feature": "live-preview-and-iteration"
      },
      {
        "title": "Deploy and test the public site",
        "body": "Click Deploy, wait for the public URL and open it. Test every link and the contact form on the live site.",
        "expect": "A public URL opens your site and you can click through its links and form.",
        "feature": "deploy"
      },
      {
        "title": "Download the code as a backup",
        "body": "Download the ZIP as a backup, or to host the site yourself. Later, find the project again on the Dashboard with the search box and the sort menu.",
        "expect": "A ZIP downloads and the project is listed on the Dashboard.",
        "feature": "download-code"
      }
    ],
    "launchIt": [
      "Offer one-page sites and campaign microsites, delivering the live link and the ZIP so the client owns the code.",
      "Charge for your brief, edits and testing, and be clear that provider costs on a client's own key are separate.",
      "Link a launch microsite from your promo video, and keep provider keys private, rotating any exposed one."
    ],
    "exercises": [
      "Easy: Build a one-page site from a three-sentence brief. Success: the preview shows a hero and three matching sections.",
      "Medium: Make three single-change refinements and deploy. Success: the public URL shows all three changes.",
      "Hard: Build, deploy and phone-test a portfolio with a client's own images. Success: the live link and the ZIP are ready to hand over."
    ]
  },
  "leadfinder": {
    "title": "Build a Local Prospect List and Track It Through a Pipeline",
    "summary": "Search local businesses by niche and area, pull their real branding, save leads and move each one through a sales pipeline.",
    "time": "~25 minutes",
    "problem": "You want to offer video services to local businesses but you are guessing who to contact and keeping a messy spreadsheet. You need real businesses in one niche and area, their branding before you pitch, and a record of who you contacted.",
    "concept": [
      "Lead Finder (#/leadfinder) searches OpenStreetMap by niche, location and radius of 5, 10, 15, 25 or 50 miles.",
      "There are 18 niches, such as Home Contractors, Beauty / Salon and Restaurants / Food; OpenStreetMap data can lack phones or websites.",
      "Find My Brand is free: paste a business website to pull its real logo, photos and branding.",
      "Saved leads need sign-in and move through eight stages, from New to Converted or Not Interested, with Notes and a star.",
      "A lead is a prospect, not permission; review the website and only contact people you can reach legitimately."
    ],
    "steps": [
      {
        "title": "Open the search and choose a niche",
        "body": "Open #/leadfinder and click Find businesses. Pick a Business Type / Niche from the supported list so the server accepts the search.",
        "example": "Home Contractors",
        "expect": "The Find Local Business step shows your niche selected.",
        "feature": "niches"
      },
      {
        "title": "Enter a location and radius",
        "body": "Type a city and click a Search Radius button, which runs the search at that distance. Results come from OpenStreetMap and may lack phones or websites.",
        "example": "Tampa, Florida, 25 mi",
        "expect": "Scored businesses appear under Search Results.",
        "feature": "search-radius"
      },
      {
        "title": "Judge prospects by their websites",
        "body": "Open the top results' websites and decide who would benefit from video. Select one business and run Find My Brand on its site to pull the logo and photos.",
        "expect": "A summary shows the details found and a logo marked Found.",
        "feature": "find-my-brand-button"
      },
      {
        "title": "Save the lead and set its stage",
        "body": "Save the lead, set Lead stage to Qualified and add a Notes entry. Saving needs you to be signed in.",
        "example": "Note: No video on homepage, strong reviews",
        "expect": "The lead appears under Saved leads with its stage badge.",
        "feature": "pipeline-stages"
      },
      {
        "title": "Refresh and keep stages honest",
        "body": "Click Refresh on Saved leads and check the count in the heading. Move stages as you work, such as Demo Created or Contacted, and star the best leads.",
        "expect": "The list count and stage badges match your work.",
        "feature": "saved-leads"
      }
    ],
    "launchIt": [
      "Run a weekly routine: 10 qualified leads in one niche, one demo each, tracked through the pipeline.",
      "Lead with value: use the business's real logo and photos in a short demo with a specific offer.",
      "Respect consent: honest relevant outreach, easy opt-out, and mark Not Interested leads so you never contact them again."
    ],
    "exercises": [
      "Easy: Search one niche in your city and save two leads. Success: both appear in Saved leads with the right count.",
      "Medium: Run Find My Brand on three websites and add a stage and note to each. Success: every lead has a stage and a useful note.",
      "Hard: Build 10 reviewed leads in one niche with a one-line pitch each. Success: stages are accurate and each pitch cites something on that site."
    ]
  },
  "outreach": {
    "title": "Send Personal Videos That Greet Every Contact by Name",
    "summary": "Record once, clone your own voice, generate a greeting per contact, and share personal links with a booking button and view tracking.",
    "time": "~45 minutes",
    "problem": "Your cold emails get ignored, recording 50 custom videos is impossible and a generic video feels like spam. You want each prospect to see one short video that says their name in your voice, with a booking button and view tracking.",
    "concept": [
      "Video Outreach (#/outreach) runs a campaign: Record, AI intro, Page, Prospects, then Generate & share; only the greeting is personalized.",
      "Leave a two-second pause at the start of your recording because the greeting plays there.",
      "Clone only your own voice: 10+ seconds, your MuAPI key and the 'This is my own voice' tick; or use a stock voice.",
      "Greetings use {{firstname}} or {{company}} up to 70 characters, with a fallback for missing names.",
      "Each named greeting is a paid speech request on your MuAPI key; you confirm before generating.",
      "The app does not send email itself, and links contain the contact's name and company, so contact only people you legitimately can."
    ],
    "steps": [
      {
        "title": "Record your video with a pause",
        "body": "Click + New dynamic video, name it and choose AI greeting, then open Record and choose Both. Start with a two-second pause because the greeting plays there, then click Use this take.",
        "expect": "Your recording card shows its length and that it has sound.",
        "feature": "record"
      },
      {
        "title": "Clone your own voice",
        "body": "Choose My cloned voice, tick 'This is my own voice' and click Clone from my recording. This needs your MuAPI key and at least 10 seconds of speech; clone only your own voice.",
        "expect": "'Cloned voice ready' appears.",
        "feature": "clone-your-voice"
      },
      {
        "title": "Write the greeting and fallback",
        "body": "Type the greeting with a token, pick there as the fallback and click Generate greeting. Each generate or preview is a paid speech request on your MuAPI key.",
        "example": "Hi {{firstname}}!",
        "expect": "Previewing with the name Mike plays the greeting in your voice.",
        "feature": "greeting-and-fallback"
      },
      {
        "title": "Set up the landing page",
        "body": "Write a header and message with tokens and add a booking button with an https:// link. Test that link yourself before sharing.",
        "example": "Header: A quick idea for {{company}}",
        "expect": "The live preview shows a sample contact and a working booking button.",
        "feature": "customize-the-landing-page"
      },
      {
        "title": "Import your contacts",
        "body": "Upload a .csv, match the columns and click Import. Rows without a name or email are skipped and repeated emails are added once; use only people you can legitimately contact.",
        "example": "First name, Email, Company, Website",
        "expect": "The contact list on the right shows everyone imported.",
        "feature": "contacts"
      },
      {
        "title": "Generate and share the links",
        "body": "Confirm the cost prompt and click Generate campaign. Open two personal links to check the greeting, then use Copy link or Download the .csv of links to paste into your own email tool.",
        "expect": "Each contact has a personal link and the app does not send email itself.",
        "feature": "generate-campaign"
      },
      {
        "title": "Track who watched",
        "body": "Open Campaigns to see videos, how many watched and button clicks, and per-contact views. Follow up with people who watched.",
        "expect": "Your campaign row shows watched and click counts.",
        "feature": "campaigns"
      }
    ],
    "launchIt": [
      "Offer personalized video outreach to agencies and sales teams: you handle script, list prep and setup.",
      "Start with 20 well-chosen prospects, read views and clicks and improve your first 10 seconds before scaling.",
      "Only contact people with a legitimate reason, include an opt-out, honor stop requests and never clone another voice."
    ],
    "exercises": [
      "Easy: Record 30 seconds and write a greeting with {{firstname}}. Success: the preview plays it and a blank name hears the fallback.",
      "Medium: Import five contacts with an https booking link and generate. Success: each link shows the name and the button opens.",
      "Hard: Run a campaign to 10 consenting contacts and review results after two days. Success: you read views and clicks and note one opening change."
    ]
  },
  "smart-video-scheduler": {
    "title": "Publish a Video to Social Accounts with an AI Thumbnail",
    "summary": "Use the Publish to Social window to add a video, create a thumbnail, write the copy and post to YouTube, TikTok, Instagram or Facebook.",
    "time": "~20 minutes",
    "problem": "You finished a client's video and must upload it, make a thumbnail and write captions on each platform, and you expect this page to schedule posts for next week. You need to know what it really does so you do not promise a calendar that does not exist.",
    "concept": [
      "Smart Video Scheduler (#/smart-video-scheduler) has Calendar, Publish and Analytics tabs; Calendar and Analytics are placeholders with no data.",
      "Publish to Social opens a window with Media, Thumbnail, Copy, Platform and Preview steps.",
      "Posts go out immediately; there is no date or time picker, so do not promise scheduled posts.",
      "You need a public video link, a connected account and your muapi API key; connect accounts on the Platform step.",
      "Thumbnail creates an AI thumbnail (required on Instagram), and Copy has an Enhance button."
    ],
    "steps": [
      {
        "title": "Open the scheduler and the Publish tab",
        "body": "Open #/smart-video-scheduler. The Calendar tab loads first and Analytics sits beside it; both are placeholders with no data, so do not plan around them.",
        "expect": "The Calendar tab says a calendar of your posts is not available yet.",
        "feature": "calendar-tab"
      },
      {
        "title": "Open the Publish to Social window",
        "body": "Click the Publish tab, then Publish to Social. The window walks you through Media, Thumbnail, Copy, Platform and Preview.",
        "expect": "The tab shows 'Publish a video' and the Publish to Social window opens.",
        "feature": "publish-tab"
      },
      {
        "title": "Add the media link",
        "body": "On the Media step paste the public link to your finished video and confirm it plays. You also need a connected account and your muapi API key.",
        "example": "Public link to your MP4",
        "expect": "The Media step shows the link you pasted."
      },
      {
        "title": "Create an AI thumbnail",
        "body": "On the Thumbnail step describe the image you want. Instagram requires a thumbnail, and on YouTube it is applied after the upload.",
        "example": "Bold title text, product on the left, bright background",
        "expect": "A thumbnail is generated that you would actually use."
      },
      {
        "title": "Write and enhance the copy",
        "body": "On the Copy step write the title, description and caption, then click Enhance. Read the suggestion and edit it yourself before accepting.",
        "expect": "Your final caption includes your own edits."
      },
      {
        "title": "Connect an account and publish",
        "body": "On the Platform step use Connect YouTube, TikTok, Instagram or Facebook and check the account shows as connected. Review Preview, then publish; there is no date or time picker, so it posts now.",
        "expect": "The post goes live immediately on the chosen account.",
        "feature": "publish-tab"
      },
      {
        "title": "Verify the live post",
        "body": "Open the platform and confirm the post, caption and thumbnail are live. Note what you did so you can repeat it for the next client.",
        "expect": "The post is visible with its thumbnail on the platform."
      }
    ],
    "launchIt": [
      "Use it as the last step of a content service: video, thumbnail and caption, published to the client's account with permission.",
      "Be honest about timing: posts publish when you click, so agree a time and publish at that time.",
      "Publish only to accounts you are authorized to use, with a checklist: link plays, thumbnail, caption reviewed, right account."
    ],
    "exercises": [
      "Easy: Walk to the Preview step without publishing. Success: you name all five steps and which needs a connected account.",
      "Medium: Create a thumbnail and enhanced caption, then edit the caption yourself. Success: you have a thumbnail you would use and your own caption edits.",
      "Hard: Publish one real video to your own account. Success: the post is live with its thumbnail and you document the client handoff steps."
    ]
  },
  "smartwarmupai": {
    "title": "Warm Up Mailboxes and Run a Safe Cold Email Sequence",
    "summary": "Connect mailboxes, warm them up, launch a stop-on-reply sequence, manage replies in one inbox and check deliverability.",
    "time": "~45 minutes",
    "problem": "You want to run cold email for a client, but a new mailbox sending 200 emails on day one lands in spam and replies scatter across inboxes. You need a process: warm up, send a short sequence that stops on reply, and check results before scaling.",
    "concept": [
      "SmartWarmupAI (#/smartwarmupai) has Accounts, Campaigns, Inbox, Contacts, CRM, Deliverability and an Ask Remie assistant.",
      "The studio is built in demo mode: sample numbers, nothing sent, no real mailboxes and edits lost on reload.",
      "Warmup sets a ramp, sending window and days; the Help default starts at 10 a day rising by 1 to 40, with no placement guarantee.",
      "Campaigns use a wizard with Email and logic steps and switches like Stop on reply and Unsubscribe header.",
      "Check SPF, DKIM and DMARC, keep sends modest, run a Placement test and keep the Suppression list current."
    ],
    "steps": [
      {
        "title": "Open the dashboard and check the mode",
        "body": "Open #/smartwarmupai and go to Accounts. In demo mode the numbers are samples, nothing is sent and edits vanish on reload, so treat it as practice; real use needs a real backend.",
        "expect": "The Accounts list shows mailboxes with Warmup, Inbox and Health.",
        "feature": "connect-mailboxes-accounts"
      },
      {
        "title": "Check authentication and start warmup",
        "body": "Open a mailbox, check Domain authentication for SPF, DKIM and DMARC, then on the Warmup tab click Start warmup. The Help default is 10 emails a day rising by 1 to 40.",
        "example": "Start 10, daily increase 1, max 40",
        "expect": "The drawer shows Warmup today and Days warming.",
        "feature": "warmup"
      },
      {
        "title": "Import properly sourced contacts",
        "body": "In Contacts click Import, upload a CSV, map the columns and review. Only import prospects you have a legitimate reason to email.",
        "example": "prospects.csv",
        "expect": "The imported people show on All contacts.",
        "feature": "contacts"
      },
      {
        "title": "Build a safe two-step campaign",
        "body": "In Campaigns click New campaign, add two Email steps and turn on Stop on reply and Unsubscribe header. Set a low Maximum per mailbox per day.",
        "example": "Step 2 follow-up after 3 days",
        "expect": "Review and launch shows a Launch plan with both steps.",
        "feature": "campaigns-and-sequences"
      },
      {
        "title": "Run a placement test before you launch",
        "body": "Open Placement tests in the side menu and click New test to check where your email lands before a big send.",
        "expect": "A test appears in Placement tests (sample data in demo mode).",
        "feature": "deliverability-and-placement-tests"
      },
      {
        "title": "Launch and work replies in one inbox",
        "body": "Click Review and launch, then open Inbox and work replies in views such as Action required and Hot leads. In demo mode these replies are samples.",
        "expect": "Replies from all mailboxes appear in one Inbox list.",
        "feature": "inbox"
      },
      {
        "title": "Review results and slow down if needed",
        "body": "Open Analytics for Emails sent, Open rate and Reply rate, then Deliverability for Inbox rate and Spam rate. If spam is high, lower daily sends and fix authentication.",
        "expect": "You can read sent, reply, inbox and spam rates.",
        "feature": "analytics-and-reports"
      }
    ],
    "launchIt": [
      "Offer cold email setup for B2B clients: warm mailboxes, build the sequence, handle replies and share Reports.",
      "Combine with video: import the Video Outreach links .csv and put each link in an Email step.",
      "Send responsibly: relevant contacts, clear opt-out, honor unsubscribes and never buy or scrape lists to spam."
    ],
    "exercises": [
      "Easy: Explore Inbox, Campaigns and Deliverability. Success: you explain how warmup mail differs from campaign mail.",
      "Medium: Build a two-step practice campaign with Stop on reply and an unsubscribe header. Success: the Launch plan shows both settings.",
      "Hard: Write a one-page launch plan with ramp, daily cap, authentication checklist and metrics. Success: it states numbers and what you change if spam rises."
    ]
  },
  "agentsdr": {
    "title": "Find Leads and Run a Multi-Channel Outreach Sequence",
    "summary": "Connect a mailbox, teach the AI your offer, build a lead list, run a stop-on-reply email campaign and work replies and next steps in the CRM.",
    "time": "~45 minutes",
    "problem": "You have a product and a rough idea of who should buy it, but leads sit in spreadsheets, follow-ups get forgotten and replies are spread across inboxes. You need one place to find the right people, contact them on the channels they answer, and see what needs your attention next.",
    "concept": [
      "SmartAgentSDR (#/agentsdr) is a full sales development app inside SmartVideo, with Analytics, CRM (Action required, Funnel, Leads, Sequences), Outreach (Email, LinkedIn, WhatsApp) and Data (Tables, Prospecting).",
      "Anyone can open it and look around a preview with sample data; using it needs the SmartAgentSDR add-on, and buyers go straight into their own private workspace with their SmartVideo account.",
      "The AI writes messages and drafts replies from what you put in the Knowledge base, and nothing it drafts is sent until you approve it.",
      "Sequences stop when a lead replies, so nobody gets a follow-up after answering.",
      "Send from your own connected mailboxes and keep volumes modest, with relevant contacts and a clear way to opt out."
    ],
    "steps": [
      {
        "title": "Connect the mailbox you send from",
        "body": "Open #/agentsdr, then Settings, then Email accounts, and connect the mailbox your campaigns will send from. Sending limits and warm-up settings are per mailbox.",
        "expect": "The mailbox appears in Email accounts as connected.",
        "feature": "connect-your-mailboxes"
      },
      {
        "title": "Teach the AI your offer",
        "body": "Open Settings, then Knowledge, and add the facts about your offer, your customers and your tone of voice. The AI uses them when it writes messages and replies.",
        "example": "We help Series B SaaS teams cut onboarding time in half; friendly, short, no jargon.",
        "expect": "Your facts are listed in the Knowledge base.",
        "feature": "knowledge-base"
      },
      {
        "title": "Build your lead list",
        "body": "Open Leads and import a CSV or Excel file of prospects you have a legitimate reason to contact, then filter and save a view for this campaign.",
        "example": "series-b-founders.csv",
        "expect": "The people show in the Leads table with their company and reach icons.",
        "feature": "leads-database"
      },
      {
        "title": "Enrich the list in bulk",
        "body": "Open Tables, build a table from your leads and add an enrichment column, such as a company summary or a verified email, so each message has something specific to say.",
        "expect": "The new column fills in row by row.",
        "feature": "tables-and-enrichment"
      },
      {
        "title": "Create a stop-on-reply email campaign",
        "body": "Open Outreach, then Email, then Campaigns. Create a campaign, write or generate two or three steps, pick the leads and the sending mailbox, and start it with a low daily limit.",
        "example": "Step 2: a short follow-up 3 days later",
        "expect": "The campaign shows its steps, leads and first sends.",
        "feature": "email-campaigns"
      },
      {
        "title": "Work replies in one inbox",
        "body": "Open Outreach, then Email, then Inbox. Replies from every mailbox are classified by what the person meant, each with an AI-drafted answer you edit and approve.",
        "expect": "Replies appear in one list with a suggested answer.",
        "feature": "email-inbox"
      },
      {
        "title": "Clear the Action required queue",
        "body": "Open CRM, then Action required. Approve or edit drafted replies, book meetings with interested leads and move each conversation along the Funnel.",
        "expect": "The queue gets shorter and leads move to the next stage.",
        "feature": "action-required-queue"
      },
      {
        "title": "Check results before you scale",
        "body": "Open Analytics to see sends, opens, replies and meetings over time. Only add leads or channels once reply rates hold up.",
        "expect": "You can read reply and meeting numbers for the campaign.",
        "feature": "analytics"
      }
    ],
    "launchIt": [
      "Offer outbound setup as a service: connect mailboxes, write the Knowledge base, build the list and run the first sequence for a client.",
      "Add LinkedIn or WhatsApp campaigns for leads who do not answer email, using the same lead list.",
      "Combine with video: put a Video Outreach link in an email step so each prospect gets a personal video.",
      "Send responsibly: relevant contacts, a clear opt-out, honor unsubscribes and never buy or scrape lists to spam."
    ],
    "exercises": [
      "Easy: Open the preview and name every section in the side menu. Success: you can say which section holds leads, campaigns and replies.",
      "Medium: Write a Knowledge base entry and a two-step email campaign with a follow-up after 3 days. Success: both steps read as specific to your offer.",
      "Hard: Run a campaign to 25 real, relevant leads and report sends, replies and meetings after a week. Success: you state what you would change before scaling."
    ]
  },
  "smartsales": {
    "title": "Practice a Sales Call and Read Your Scorecard",
    "summary": "Pick a situation, talk to a simulated customer, end the call and use your scorecard and the Academy to get better before a real prospect.",
    "time": "~20 minutes",
    "problem": "You have a call with a real prospect coming up and you are not sure how you will handle a price objection or a customer who says they already have a supplier. Practising on a real prospect costs you the deal. You need a safe place to say it out loud, see how it landed and try again.",
    "concept": [
      "SmartSales AI (#/smartsales) is a sales practice studio. Free practice is a scripted customer that reacts to what you actually say; it runs on your device, uses no AI credits and sends nothing anywhere.",
      "Local AI runs a small language model inside your browser. It asks before it downloads anything, saves the model for next time and can be removed; on a device that cannot run it you are offered Free practice instead.",
      "The Advanced AI call is the full hosted app. It starts only when you open it and uses your own AI provider key, never a shared one.",
      "The Academy has 22 lessons with exercises and knowledge checks, and the Practice library holds 25 industries and 12 objection types to practise against.",
      "Every call is practice. Nothing you say is sent to a real person, and your history is kept on this device for your account."
    ],
    "steps": [
      {
        "title": "Choose the situation",
        "body": "Open #/smartsales and stay on Free practice. Pick an industry, an objection and a difficulty, and add a business name if you want one; leave it blank and a made-up one is used.",
        "example": "Dentists, It's too expensive for us, Medium.",
        "expect": "The Start call button is ready under the three choices.",
        "feature": "free-practice"
      },
      {
        "title": "Have the call",
        "body": "Press Start call and reply to the customer by typing or speaking. The customer reacts to what you actually say, so ask a question before you present anything.",
        "example": "What does a missed appointment cost you in a typical month?",
        "expect": "The customer answers and the conversation continues turn by turn.",
        "feature": "free-practice"
      },
      {
        "title": "Read the scorecard",
        "body": "End the call to see your score, the skills behind it and what to work on next. The call is saved in Progress on this device.",
        "expect": "A scorecard with an overall score and a weakest skill.",
        "feature": "progress"
      },
      {
        "title": "Learn the skill you scored lowest on",
        "body": "Open the Academy, find the lesson that matches your weakest skill, read it and answer the knowledge check. Your progress is saved on this device.",
        "expect": "The lesson shows as complete in the Academy list.",
        "feature": "academy"
      },
      {
        "title": "Rehearse a specific customer",
        "body": "Open the Practice library, read what may come up for an industry and start a call from it. Use the same objection again to see whether your score improves.",
        "expect": "A new call starts with the scenario you chose.",
        "feature": "practice-library"
      },
      {
        "title": "Try it with a model on your device",
        "body": "Open Local AI and read the device check. If your browser can run a model, confirm the download and practise against it; if not, keep using Free practice.",
        "expect": "Either a ready model with a progress bar, or a clear message that this device is not supported.",
        "feature": "local-ai"
      },
      {
        "title": "Set your voice and microphone",
        "body": "Open Preferences to choose the customer voice, your microphone and your default difficulty. Allow the microphone when the browser asks.",
        "expect": "The input level moves when you speak.",
        "feature": "preferences"
      },
      {
        "title": "Check or clear what is saved",
        "body": "Open This device to see the calls, recordings and downloaded models kept in this browser. Export them or delete them from there.",
        "expect": "A list of what is saved with export and delete controls.",
        "feature": "this-device"
      }
    ],
    "launchIt": [
      "Before a real call, run one Free practice call on the objection you fear most and repeat it until the score stops improving.",
      "Open the Advanced AI call only when you want the hosted version; it needs your own AI provider key saved in your SmartVideo settings.",
      "Never treat practice scores as a performance review; they are training evaluations."
    ],
    "exercises": [
      "Easy: Run one Free practice call and end it. Success: you can read your overall score and name your weakest skill.",
      "Medium: Repeat the same industry and objection three times. Success: you can say what you changed between calls and whether the score moved.",
      "Hard: Finish two Academy lessons for your weakest skill, then practise the same scenario again. Success: you can show a higher score and explain which lesson helped."
    ]
  },
  "social": {
      "title": "Plan a Post and Approve It Before It Is Published",
      "summary": "Open SmartSocial, plan a post on the calendar and approve it yourself before anything is published.",
      "time": "~10 minutes",
      "problem": "You want a week of social posts planned in one place, but you do not want anything to go out by accident. A date on a calendar should never publish a post, and every post should be checked by you first.",
      "concept": [
          "SmartSocial (#/social, under Marketing & Outreach) is the social content workspace. It signs you in with your SmartVideo account, so there is no second login.",
          "If SmartSocial is not part of your plan you see a locked preview with an upgrade prompt, and nothing is created for you.",
          "The calendar is for planning. Placing a post on a date never publishes it.",
          "A post is published only after you approve its exact content.",
          "The first open can take a moment because the shared service starts when someone uses it."
      ],
      "steps": [
          {
              "title": "Open SmartSocial",
              "body": "Open SmartSocial from Marketing & Outreach in the side menu. If you see a preview with an upgrade prompt, SmartSocial is not part of your plan yet.",
              "expect": "The workspace opens signed in, or a preview with an upgrade prompt."
          },
          {
              "title": "Write a post",
              "body": "Open the composer and write the post for one channel. Check the preview for that channel and its length limit.",
              "example": "A short announcement for next week's offer.",
              "expect": "A preview of the post for the channel you picked.",
        "feature": "post-composer"
          },
          {
              "title": "Plan it on the calendar",
              "body": "Add the post to the calendar on the day you want it to go out. The date is a plan only.",
              "expect": "The post appears on that day and is not published.",
        "feature": "calendar"
          },
          {
              "title": "Review and approve",
              "body": "Open the post, read the exact content and approve it when it is right. Nothing is published before this step.",
              "expect": "The post shows as approved by you."
          }
      ],
      "launchIt": [
          "Plan a small batch first and approve each post one by one.",
          "Check the channel preview before approving, because approval publishes exactly what you see.",
          "If the workspace says it is not set up yet, try again later; the service is switched on separately."
      ],
      "exercises": [
          "Easy: Open SmartSocial and describe what you see. Success: you can say whether you have the workspace or the preview.",
          "Medium: Plan two posts on different days. Success: both show on the calendar and neither is published.",
          "Hard: Approve one of them after editing the text. Success: you can explain why approval is needed even though a date was set."
      ]
  },
  "zackd": {
    "title": "Go from One Question to a Finished Short Video",
    "summary": "Type a question, approve the script, then run characters, keyframes, clips and final cut step by step, with free on-device captions.",
    "time": "~35 minutes",
    "problem": "You want to post a short explainer every few days, but scripting, characters, shots and assembly take hours and you fear wasting credits. You need a guided pipeline from one question where you fix the story before the costly steps run.",
    "concept": [
      "One pipeline button steps through Write script, Approve script, character sheets, keyframes, Animate clips and Render final cut.",
      "The script is editable beat cards; approving locks the plan and unlocks the paid steps.",
      "Character sheets, keyframes and clips use credits and ask for confirmation; captions are free.",
      "Use Redo on one failed item instead of restarting, and load a Template to explore without any paid call.",
      "Free Captions transcribes on your device with Whisper; download the MP4 and .srt or Save captioned to library."
    ],
    "steps": [
      {
        "title": "Explore a template for free",
        "body": "Load a template to see a finished project. Loading a template never calls a paid API, so you can learn the flow without spending credits; then click New project.",
        "expect": "A script or finished project loads with no credit charge.",
        "feature": "templates"
      },
      {
        "title": "Write the script from a question",
        "body": "Type a question and click Write script. The script appears as editable beat cards.",
        "example": "Why does the moon look bigger near the horizon?",
        "expect": "Beat cards appear and the button now says Approve script.",
        "feature": "pipeline-button"
      },
      {
        "title": "Tighten and approve the script",
        "body": "Sharpen the hook, cut repeated beats, then click Approve script. Approving locks the plan before any paid step runs.",
        "expect": "The button changes to Generate character sheets.",
        "feature": "approve-script"
      },
      {
        "title": "Generate characters and keyframes",
        "body": "Pick a Look and voice, then run Generate character sheets and Generate keyframes, confirming each cost. Use Redo only on an item that is wrong.",
        "expect": "Sheets and keyframes appear and a failed one can be redone."
      },
      {
        "title": "Animate clips and render the final cut",
        "body": "Click Animate clips and confirm, then Render final cut, which assembles in your browser. Download the MP4 right away.",
        "expect": "The final cut plays and Download MP4 is available."
      },
      {
        "title": "Burn in free captions",
        "body": "Under the final cut click Free Captions, fix wrong words, pick a look and render. Then use Save captioned to library and Download captions (.srt).",
        "expect": "A captioned video plays and the .srt downloads.",
        "feature": "burn-captions"
      }
    ],
    "launchIt": [
      "Run a recurring short series of curiosity questions or explainers in one consistent style.",
      "Sell the format to clients with a topic but no time: approve the script with them, deliver the captioned MP4 and SRT.",
      "Download the final cut right away, keep the approved script and disclose AI content where platforms require it."
    ],
    "exercises": [
      "Easy: Open a template and read its script. Success: you name each pipeline step and which ones cost credits.",
      "Medium: Write and approve a script for your own question with two edited beats. Success: it is approved and you explain each change.",
      "Hard: Produce one full short with at least one Redo and free captions. Success: the captioned MP4 and SRT download and you list what you redid."
    ]
  },
  "smartchat": {
    "title": "Edit a Video by Chatting with an AI Agent",
    "summary": "Open a project in SmartChat, describe the edit you want, refine it on the timeline and export an MP4.",
    "time": "~30 minutes",
    "problem": "You want a first cut done from a plain description, with a real timeline to fix the details yourself.",
    "concept": [
      "The agent chat and the timeline work on the same project.",
      "The built-in agent and generation features need a provider set up in SmartChat's own Settings. Manual timeline editing does not.",
      "SmartChat is a separate app: it does not use your SmartVideo credits or saved keys, and its projects are not stored in your SmartVideo Library.",
      "It only opens on sites where a SmartChat address is set up."
    ],
    "steps": [
      {
        "title": "Open a project",
        "body": "Open SmartChat from Editors in the side menu. Click New Project, or open the Sample Project.",
        "expect": "The editor opens with the chat on the left and the timeline on the right."
      },
      {
        "title": "Add your media",
        "body": "Upload your video, audio or image files in the My Media tab.",
        "expect": "Your files appear in the media pool.",
        "feature": "my-media"
      },
      {
        "title": "Describe the edit",
        "body": "Type the change you want in the chat, or pick a starter workflow. This needs a provider set up in Settings.",
        "example": "Clean talking-head edit",
        "expect": "The agent applies the change to the open project.",
        "feature": "agent-chat"
      },
      {
        "title": "Refine on the timeline",
        "body": "Review the result and adjust it with the selection, trim, slip and blade tools. Add captions, effects or transitions.",
        "expect": "The preview shows your changes.",
        "feature": "timeline"
      },
      {
        "title": "Export",
        "body": "Press Export MP4 and keep the file.",
        "expect": "A rendered MP4.",
        "feature": "export"
      }
    ],
    "launchIt": [
      "Start with a starter workflow, then refine by hand.",
      "Use version history to compare earlier versions."
    ],
    "exercises": [
      "Easy: open the Sample Project and trim one clip.",
      "Medium: upload a clip of your own and add captions.",
      "Hard: ask the agent for a first cut, refine it on the timeline and export it."
    ]
  },
  "smartreports": {
    "title": "Audit a Local Business and Export the Report",
    "summary": "Run a SmartReports audit for a business, check what it covered and download the report.",
    "time": "~25 minutes",
    "problem": "You want to show a local business where it stands online without gathering the data by hand.",
    "concept": [
      "The New audit collects public data from a business name; the Free site audit starts from a website address and needs no API keys.",
      "A module whose key is missing is marked unavailable. It is never filled with made-up data.",
      "Reports and saved keys are shared by everyone who can open SmartReports, so do not save anything there you want to keep private.",
      "Opening the service needs SmartVideo full access."
    ],
    "steps": [
      {
        "title": "Open SmartReports",
        "body": "Open SmartReports from the side menu, under Marketing & Outreach.",
        "expect": "The Audits page opens."
      },
      {
        "title": "Run an audit",
        "body": "Choose New audit and enter the business name, plus the city and state if you know them. For a check with no keys, choose Free site audit and enter the website.",
        "expect": "The finished report appears.",
        "feature": "run-an-audit"
      },
      {
        "title": "Check the coverage",
        "body": "Read the Audit Coverage section before you trust a score: it is still calculated when most sources are unavailable.",
        "expect": "You know which sources were used."
      },
      {
        "title": "Download the report",
        "body": "Download it as PDF, DOCX, PPTX or XLSX.",
        "expect": "The report file is saved on your device.",
        "feature": "export"
      }
    ],
    "launchIt": [
      "Add the city and state to avoid auditing a business with the same name elsewhere.",
      "Review every section before you send a report to a client."
    ],
    "exercises": [
      "Easy: run a Free site audit on a website you manage.",
      "Medium: run a New audit and list the unavailable sources.",
      "Hard: export a report and write three fixes you would propose."
    ]
  }
};
