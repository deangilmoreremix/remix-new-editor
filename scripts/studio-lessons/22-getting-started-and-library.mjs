export default {
  apps: {
    title: 'Find the Right Studio in Seconds Instead of Hunting Through the Menu',
    summary: 'Use the Apps hub to search all 26 tools, pick a studio by the output you want, and get back to your favorites in one click.',
    time: '~15 minutes',
    problem:
      'You have a client brief open: a product photo, a 10-second clip and a voiceover. You open the side menu, scroll past a dozen names you half recognize, click the wrong studio, back out, and try another. Ten minutes later you have not made anything. New users lose their first session this way, and experienced ones lose it every time a tool they forgot about would have been the shortcut.',
    concept: [
      'The Apps hub (#/apps) is a map, not a generator. It is headed "Every creative tool, one place" and shows 26 cards in four sections: Image apps (6), Video apps (11), Agents apps (7) and My Work (2). Nothing is created here; you pick a card and land in the studio.',
      'The hub is built from the same list as the left side menu, so the two always match. The only difference is names: the menu uses short labels (Product Shot, Timeline, Viral, Website, Content) while the cards use the long ones (Product Shot Studio, Timeline Editor, Smart Video Viral, Website Builder).',
      'Start from the output, not the tool name. Pictures live under Image apps, moving video and audio under Video apps, AI-driven workflows (Video Agent, Director, Workbench, Personalizer) under Agents apps, and finished files under My Work (Library and Content).',
      'The "Search apps..." box matches card names and descriptions only, and empty sections disappear while the counts update. It will find "upscale" or "lip" instantly, but it will not find a model name or a badge.',
      'The Recently Used row shows up to 8 chips, but only for tools you opened by clicking a hub card, and it lives in this browser only. Opening from the side menu does not record anything, so the habit of starting at the hub is what makes the row useful.',
    ],
    doIt: [
      'Click the logo at the top left (its label is "All apps") to open the Apps hub. Confirm you see the three step cards (Choose an app, Create, Keep it) and the four sections.',
      'Type "upscale" into the "Search apps..." box. Check that only Upscale Suite remains and that the other sections vanished. Clear the box and type "lip" to find Lip Sync Studio.',
      'Plan the client brief from the sections: read Image apps for the product photo (Product Shot Studio), then Video apps for the clip (Video Studio for text or image to video, Cinema Studio for camera-controlled shots), then Audio Studio for the voiceover. Write the three studio names in a note before opening any of them.',
      'Click the Video Studio card. After the studio loads, click the logo to return to the hub and confirm a "Video Studio" chip now appears in Recently Used.',
      'Open two more tools from their cards, return to the hub, and check the chips are ordered most recent first.',
      'Open Library from the My Work section after you generate something and check that the result landed there. This is the "Keep it" step from the hub.',
      'Try the keyboard: press Tab until a card is focused and press Enter. Confirm it opens exactly like a click.',
    ],
    launchIt: [
      'Make the hub your home base. Always start a work session at Apps and click cards (not the side menu), so Recently Used becomes an accurate list of your real toolset.',
      'Build a one-page cheat sheet for your own services: for each thing you sell (product photos, short ads, voiceovers), write the studio that starts it and the badge hint on its card, for example "200+ effects" on Effects Studio.',
      'When a client asks "can you do X?", answer by searching the hub live or from memory of the sections. Knowing the 26 tools by group lets you scope jobs quickly and confidently.',
    ],
    exercises: [
      'Easy: Search the hub for three different words (for example "upscale", "lip", "avatar") and note which card each one finds. Success: you can name the studio and its section for all three without scrolling.',
      'Medium: For a "15-second product teaser with voiceover" brief, write the ordered list of studios you would open, with the section each lives in. Open each from its hub card. Success: all three show as chips in Recently Used afterwards.',
      'Hard: Write a one-page "which studio for which job" sheet covering all four sections, with at least one studio per section and one sentence on when you would pick it over a neighbor (for example Video Studio versus Cinema Studio). Success: a teammate can pick the right studio for three sample briefs using only your sheet.',
    ],
  },

  explore: {
    title: 'Turn Blank-Page Panic Into a Ready Prompt With the Explore Page',
    summary: 'Use Explore to grab a proven prompt, open a popular template, and keep a favorites list so you never start a session from zero.',
    time: '~20 minutes',
    problem:
      'It is Monday morning and you have to post something, but you have no idea what to make. You open Image Studio, stare at an empty prompt box and type "nice picture of a city". The result is generic and you burn credits trying to fix it. People who produce steadily do not wait for ideas; they keep a place that hands them a good starting point every time they sit down.',
    concept: [
      'Explore (#/explore) is an inspiration page, not a generator. Its sections are Your favorites, Trending Templates, Prompt Library, Browse by Category and All studios. Everything on it either opens a template or opens a studio with something pre-filled.',
      'The Prompt Library holds 12 curated prompts, each tagged with a category and a model name, for example "Sci-Fi / flux-dev". A "Try this prompt" button saves the prompt and opens Image Studio with it pre-filled. The model label is informational, so always check which model is selected in Image Studio before you press Generate.',
      'Good curated prompts follow a pattern: subject, setting, lighting, style. "Product photo of luxury perfume bottle on marble, golden hour light" works because each part does a job. Learning the pattern is worth more than any single prompt.',
      'Trending Templates are one-click starts such as TikTok Video Creator, Instagram Reel Generator, YouTube Thumbnail and Profile Picture Generator. Clicking a card opens the Template Studio, which asks for its own inputs.',
      'The star on any template card adds it to Your favorites. Signed in, favorites are saved to your account and follow you across devices; signed out, they stay in this browser. Recently opened templates are listed below the favorites.',
      'Browse by Category shows a row per template category with counts. The guide notes that category cards may open the Apps hub rather than a filtered list, and some industry rows show 0 templates, so treat this as a map and use the Templates page and its chips when you need real filtering.',
    ],
    doIt: [
      'Open Explore from the left side menu and scroll through all five sections once, without clicking anything. Note which prompt or template makes you think "I could use that".',
      'In the Prompt Library pick "Cyberpunk street market at night, neon signs, rain reflections, detailed" and click "Try this prompt". Check that Image Studio opens with that text in the prompt box.',
      'Before pressing Generate, look at the selected model. If you want to match the library label (flux-dev), select it; then press Generate and confirm the result appears in Library.',
      'Edit the prompt: keep the lighting and style words but change the subject, for example "Tokyo ramen street at night, neon signs, rain reflections, detailed". Generate again and compare the two results side by side in Library.',
      'Go back to Explore, click the TikTok Video Creator card, and check that the Template Studio opens and asks for your photo and a description.',
      'Click the star on two template cards you might use. Reload Explore and confirm both appear under Your favorites.',
      'Open the same prompt with a different model in Image Studio and compare. Write one line on which model suited that subject better.',
    ],
    launchIt: [
      'Make Explore a weekly ritual: every Monday spend ten minutes picking one prompt and one template, and produce both. Consistent practice beats waiting for inspiration.',
      'Keep your own prompt pattern file: for every prompt you like, rewrite it as subject, setting, lighting, style with blanks, so you can reuse it for client work.',
      'Star the three templates you use most so Your favorites becomes a personal menu, then open work from there instead of searching each time.',
    ],
    exercises: [
      'Easy: Run "Try this prompt" on any curated prompt and generate once. Success: the result is in Library and you can name the category and model label the prompt carried.',
      'Medium: Take one curated prompt, swap only the subject three times, and generate each. Success: three images that share the same lighting and style but show different subjects.',
      'Hard: Build a mini campaign from Explore: one Trending Template output, one Prompt Library image, and two starred templates you saved for later. Success: two results in Library, two entries under Your favorites, and a one-line note on how you would combine them for a single post.',
    ],
  },

  templates: {
    title: 'Ship Polished Videos and Images From a Template in Minutes',
    summary: 'Find the right template among 292, fill in your media, and use the Template Studio controls to get consistent branded results fast.',
    time: '~25 minutes',
    problem:
      'A local salon owner wants a short promo, and you have a single photo and no time to write a long cinematic prompt. If you open a blank video studio you will spend an hour guessing words. A template already knows the format, the pacing and the style, so the job becomes: choose it, add the photo, describe the business, generate.',
    concept: [
      'The Templates page (#/templates) holds 292 templates: 52 standard ones in eight categories (Social Media, Style Transfer, Entertainment, Commercial, VFX & Action, Portrait & Creator, Decade & Era, Camera & Cinematic) and 240 industry templates across 12 industries such as Restaurant & Cafe, Salon & Barbershop, Real Estate and Dental Office.',
      'Each template runs in one of two modes. Text to Image uses only your text (thumbnails, posters, banners). Image to Image transforms your uploaded photo (style transfer, decade looks, product shots). Video templates add a route such as Image to Video when you attach a reference image.',
      'Finding the template is half the work. The "Search templates..." box matches name, description, category, output type and niche, and the chips (All, Favorites, Recent, Prompts, Standard, categories, then a divider and the industries) narrow it down. Use the chips after the divider for industries, because some earlier chips can appear empty.',
      'Inside the Template Studio the AI Enhancer is on by default. It expands a short description with cinematic detail and scene logic. Turn it off only when you want a rawer prompt. The Advanced controls (Niche, Business Type, Audience, Subject, Setting, Visual Style, CTA, Extra Instructions) are all optional and steer tone and call to action.',
      'The right panel shows exactly what the AI receives: Enhanced Prompt, Scene Beats, Voiceover and Negative Prompt. You can edit the text, and changes apply to the next generation. The Voiceover tab gives a script you can borrow.',
      'Image templates and image to video templates need an image or you will see "Please upload an image before generating." You also need a Muapi API key saved in Settings, otherwise a key prompt appears when you press Generate.',
    ],
    doIt: [
      'Open Templates and type "Anime" into "Search templates...". Open Anime Converter and check that the Template Studio asks for "Upload your photo" and a description.',
      'Upload a clear, well-lit portrait and describe it in one or two sentences, for example "a barista smiling behind the counter, warm morning light". Confirm the Model picker shows an Image to Image route.',
      'Leave the AI Enhancer on, press Generate, and wait. If you need to stop, press Cancel. When it finishes, open the Enhanced Prompt tab and read what was actually sent.',
      'Press Regenerate once and compare. Then press Download on the better one and check the result also appears in Library.',
      'Switch to a business case: filter by the industry chip after the divider, for example Salon & Barbershop, and open a film template such as Final Cut Film.',
      'Click Advanced and fill Business Type "neighborhood barbershop", Audience "men 25 to 40", Visual Style "documentary" and CTA "Book your cut this week". Generate and check the result matches the tone.',
      'Open the Voiceover tab and copy the suggested script into your notes. Check it mentions the same call to action you set.',
    ],
    launchIt: [
      'Build a template shortlist per client type: star three to five templates for restaurants, three for salons, and so on, and open work from the Favorites chip. A repeatable menu lets you quote and deliver quickly.',
      'Keep a client brief form with the Advanced fields (Business Type, Audience, Subject, Setting, CTA) so every promo starts with the same questions and finishes in the same time.',
      'Offer a small recurring package: one industry template video per week, each with a new description and CTA, delivered from the same shortlist. Reusing templates is what makes the weekly price sustainable.',
    ],
    exercises: [
      'Easy: Open any standard template, upload a photo and generate once. Success: a result in the preview and the same item in Library.',
      'Medium: Run one image template twice, once with AI Enhancer on and once off, using the same description. Success: you can state in one sentence how the Enhanced Prompt differed and which result you prefer.',
      'Hard: Choose one industry and make a three-piece mini package: one Social Media template image, one industry video, and a voiceover script from the Voiceover tab. Success: all outputs are downloaded, named after the client, and share the same CTA.',
    ],
  },

  academy: {
    title: 'Learn Faster With the Academy: Pick a Track, Track Progress, Share Lessons',
    summary: 'Use the Academy hub, Learn/See/Create tabs, progress marks, bookmarks and Copy link to turn lessons into finished work instead of passive reading.',
    time: '~20 minutes',
    problem:
      'You opened the Academy, read half a lesson, got distracted, and a week later you cannot remember where you stopped or which lesson had the template you needed. The Academy has 23 tracks, 128 lessons and 138 templates, so without a routine it is easy to skim everything and finish nothing. A few habits fix that.',
    concept: [
      'The Academy (#/academy) is a learning area, not a generator. It never creates images, video or audio; buttons such as "Try this in <Studio>" or "Open in Studio" take you to a studio where you generate with that studio\'s own rules and credits.',
      'The hub shows an overall Progress bar, a Bookmarks list once you have bookmarks, and a grid of tracks. Open a track to see Lessons and Templates side by side. Track 01, AI Video Ads & UGC, has the richest lessons and seven interactive template editors, so it is the best first track.',
      'Every lesson has three tabs. Learn is the concept, with a "Read full lesson" button for the full text. See shows example media, and clicking an example gives "Try this in <Studio>". Create lists the linked templates with "Open template" and sometimes "Create With Smart Video". Reading is only the first third; the Create tab is where you produce a deliverable.',
      'Progress has three states: not started, in-progress (blue dot) and completed (green check). Opening a lesson marks it in-progress. Click the round button to complete it, and click again to mark it incomplete. Progress and bookmarks are stored in this browser only, so another device or cleared site data starts fresh.',
      'Bookmarks (the star, "Bookmark for later") work on lessons only, not templates, and show up under "Bookmarks (N)" on the hub. "Copy link" on a lesson copies a URL ending in #/academy/track/<trackSlug>/lesson/<lessonId> and shows "Copied!". The person you send it to sees the lesson but not your progress.',
      'Template editors in track 01 have a "Show example" toggle that fills in a sample. "Use Template" copies the filled text to your clipboard. What you type is not saved when you leave the page, so copy it out before you navigate away. "Reset progress" on the hub clears all progress with no confirmation.',
    ],
    doIt: [
      'Open the Academy and click "AI Video Ads & UGC". Check that the track page shows a Lessons column, a Templates column and a "completed/total completed" counter.',
      'Open the lesson "How AI UGC Actually Works". Read The problem and The concept on the Learn tab, then click "Read full lesson" and confirm the full text loads.',
      'Switch to the See tab and click an example image or video. Click "Try this in <Studio>" and check that the studio opens with the example text as a prompt, but do not generate yet.',
      'Go back to the lesson and open the Create tab. Click "Open template" on Ad Brief Checklist, press "Show example" to see a good answer, then clear it and fill your own product, platform and tone.',
      'Click "Use Template" and check the button shows "Copied!". Paste the text into a note outside the app so it survives leaving the page.',
      'Return to the lesson, click the round button to mark it complete, then click the star to bookmark the next lesson. Check the Progress bar moved and the Bookmarks (N) list appears on the hub.',
      'Click "Copy link" on a lesson, confirm "Copied!" appears, paste the link into a new tab and check it opens that same lesson.',
    ],
    launchIt: [
      'Set a fixed study slot, for example 30 minutes twice a week, and finish one lesson each time: Learn tab, one example from See, one template from Create. Mark it complete only when the exercise is done.',
      'Work in lesson order inside one track before starting another, and bookmark lessons from other tracks you want later instead of jumping around.',
      'Share lessons with clients or teammates using Copy link, for example the pricing lesson with a freelancer you work with, and keep copies of every filled template in your own notes.',
    ],
    exercises: [
      'Easy: Open one lesson, read the Learn tab, bookmark it and mark it in progress. Success: it appears under Bookmarks (N) on the hub and its track counter reflects your progress.',
      'Medium: Take one lesson from Learn to Create: read it, open one example in See, fill a linked template and click "Use Template". Success: the filled text is pasted in a note outside the app and the lesson is marked completed.',
      'Hard: Plan a two-week study schedule across two tracks that match your goals (for example UGC ads and AI Tools Mastery), with the lessons per day, the template you will produce for each, and one lesson link to send to a teammate. Success: every planned lesson has a deliverable named and the Copy link URL opens the right lesson when pasted.',
    ],
  },

  library: {
    title: 'Never Lose a Result Again: Find, Reuse and Keep Every Generation',
    summary: 'Use the Library to search past prompts, download and save keepers, and reuse uploads across studios without re-uploading.',
    time: '~20 minutes',
    problem:
      'Last Tuesday you made a great product image, but you cannot remember which studio, which model or what you typed. You scroll for ten minutes, give up and regenerate it, and the new one is not as good. Everything you generate is already saved automatically; the problem is only knowing how to search and organize it.',
    concept: [
      'The Library (#/library) is the automatic history of everything you generate or upload in any studio. You do not need to save anything for it to appear there. It merges cloud history and this browser, and when a MuAPI key is saved it folds in MuAPI history on a best-effort basis.',
      'Five filter buttons narrow the grid: All, Images, Videos, Audio and Uploads. The first four show counts such as "Videos · 3" (generations only). A sort menu offers Newest first and Oldest first.',
      'Search works on text: the "Search by prompt or model..." box matches the prompt, the model name and the template name, but not image content. Search by a word you remember typing, or by model name to compare results from the same model.',
      'Hovering an item shows four quick actions: Download, Copy prompt (only if it has a prompt, with the toast "Prompt copied"), Save (copies it to Content, with "Saved to Content") and Delete. Delete asks "Delete this generation? This cannot be undone." and MuAPI history will not bring it back.',
      'The Uploads view is a separate permanent list of files you uploaded in studios. Hover one and press "Use in studio" to send it to Image Studio, Edit Studio, Upscale Suite, Effects Studio, Cinema Studio, Storyboard Studio, Video Tools or Audio Studio, without uploading it again.',
      'Library does not edit media. You cannot trim or restyle inside it. To change something, send an upload to a studio with Use in studio, or open the Timeline Editor.',
    ],
    doIt: [
      'Open Library from the left side menu and click the Images filter. Check the label shows a count such as "Images · 4" and that Videos and Audio have their own counts.',
      'Type a word you remember from a prompt, for example "perfume", into "Search by prompt or model...". Confirm only matching items remain, then clear the box.',
      'Change the sort to Oldest first and back to Newest first, and check the order of the first item flips.',
      'Hover a good result and press Copy prompt. Check the toast says "Prompt copied", then paste it into Image Studio to rebuild a similar image.',
      'Hover your three best results and press Save on each. Open Content and confirm they appear under the Saved tab.',
      'Open the Uploads filter, hover one file and press "Use in studio". Choose Upscale Suite and check the studio opens with that file queued.',
      'Click an image to open the detail view and check you can read the prompt, model and date before pressing Download.',
    ],
    launchIt: [
      'Adopt a "download, then save" rule: at the end of each session, download deliverables to a folder named after the client and press Save on anything you may reuse. Do not rely on the Library as your only copy.',
      'Put a client or project word in your prompts, for example "BrightDental" at the start, so searching it later pulls up the whole project in one search.',
      'Do a weekly clean-up: filter by type, delete obvious failed attempts, and save keepers to Content. Deleting is permanent from Library, so copy the prompt first if you might regenerate it.',
    ],
    exercises: [
      'Easy: Find any result from this week using search and Copy prompt. Success: the toast says "Prompt copied" and pasting shows the original text.',
      'Medium: Pick a model name you have used and search for it, then compare three results from that model. Success: you can state one pattern, such as which prompt style worked best.',
      'Hard: Run a project clean-up: label a project with a keyword, find all its items by search, download the final ones, Save the best three to Content and reuse one upload in a second studio through Use in studio. Success: downloads are in a named folder, three items show under Saved in Content, and the second studio opened with the uploaded file.',
    ],
  },

  'content-library': {
    title: 'Build a Personal Shelf of Keepers, References and Stock Footage',
    summary: 'Use Content to keep favorites, upload references and PDFs, and pull Pexels stock with credit so your best assets are one click away.',
    time: '~15 minutes',
    problem:
      'You have a Library with hundreds of items, and the three clips a client approved are buried among forty failed attempts. You also need a reference PDF and some free b-roll for the next job. A second, smaller shelf containing only what you chose to keep makes the next project much faster.',
    concept: [
      'Content (#/content-library, shown as "Content" in the menu) holds what you chose to keep: saved generations, uploads, PDFs and stock media. Library is the automatic full history; Content is the short list on top of it.',
      'The filter tabs are All, Saved, Images, Videos, Audio and PDFs, and the "Search saved content..." box matches filename, prompt and model. A status line shows the count, for example "3 items in saved".',
      'Items arrive three ways: pressing Save on a result in a studio or in Library ("Saved to Content"), choosing Browse Stock Media (Pexels), or using the upload button. Stock items carry the photographer credit ("Name on Pexels") and a PEXELS badge, and you should keep that attribution when you publish.',
      'Where things are stored matters. Saved generations live in this browser, so they do not follow you to another browser or device and vanish if you clear site data. Cloud upload accepts only PDF and video files; without the cloud setup, entries stay local. Download anything critical from the preview.',
      'Removing an item is safe in one direction. Deleting a saved item from Content shows "Remove this from Content? (It stays in your Library.)", so the original remains in Library. The reverse is not true: deleting from Library removes it from history.',
    ],
    doIt: [
      'Open Library, hover your best result and press Save. Check the toast says "Saved to Content", then open Content and click the Saved tab to confirm it is there with its prompt and model.',
      'Press Browse Stock Media, search for "coffee shop", and choose two clips. Check they appear in Content with the PEXELS badge and a photographer credit.',
      'Use the upload button to add a short client reference PDF or video. Confirm a PDF badge or video badge appears and the item shows in the matching tab.',
      'Type the client name into "Search saved content..." and check only the matching items remain. Then try the Videos tab alone.',
      'Click an item to open the preview, check the filename, size and attribution, and press Download. Close with the X.',
      'Hover a test item and press the red delete button. Read the confirmation, confirm, then check in Library that the original is still there.',
    ],
    launchIt: [
      'Treat Content as your client shelf: name uploads with the client name first (for example "BrightDental-logo-brief"), so search groups a whole project together.',
      'Keep a b-roll stock folder of reusable Pexels clips you vetted, with credit text copied in your notes. Check Pexels license terms before any commercial use, since the app does not describe them.',
      'Back up before you rely on it. Because saved items live in one browser, download each approved deliverable at the end of the job and store it with the client files.',
    ],
    exercises: [
      'Easy: Save two results from Library to Content. Success: both show under the Saved tab and the status line counts them.',
      'Medium: Add one stock clip and one upload, then find both using the tabs and the search box. Success: the stock item has a PEXELS badge with credit, and each item is reachable in under two clicks.',
      'Hard: Set up a mini project shelf for a pretend client: three saved generations, two stock clips and one reference file, all named with the client prefix, then download all of them. Success: a single search on the prefix shows the full set, and the downloaded files are in a folder you can hand over.',
    ],
  },
};
