export default {
  apps: {
    title: 'Find the Right Studio in Seconds Instead of Hunting Through the Menu',
    summary: 'Use the Apps hub to search all 26 tools, pick a studio by the output you want, and jump back to recent tools in one click.',
    time: '~15 minutes',
    problem:
      'A client brief needs a product photo, a 10-second clip and a voiceover. You scroll the side menu, click the wrong studio, back out, try another. Ten minutes later you have made nothing. A map of the tools fixes that.',
    concept: [
      'The Apps hub (#/apps) generates nothing; it shows 26 cards in four sections: Image, Video, Agents and My Work.',
      'The hub and the left side menu list the same tools, but cards use long names (Product Shot Studio) and the menu short ones (Product Shot).',
      'Start from the output you want: pictures under Image apps, video and audio under Video apps, workflows under Agents apps.',
      'The "Search apps..." box matches card names and descriptions only, so "upscale" finds Upscale Suite but a model name will not.',
      'Recently Used keeps up to 8 chips in this browser, and only for tools you opened by clicking a hub card.',
    ],
    steps: [
      {
        title: 'Open the Apps hub from the logo',
        body: 'Click the logo at the top left (its label is "All apps") to reach the hub. It is the one place that lists every tool, so make it your starting point instead of the side menu.',
        expect: 'You see the three step cards (Choose an app, Create, Keep it) and four sections of cards.',
      },
      {
        title: 'Search for a tool by name',
        body: 'Type a word into the "Search apps..." box. Cards match on name and description, so more than one tool can show; sections with no match disappear and the counts update.',
        example: 'Type "upscale", then clear it and type "lip"',
        expect: 'Upscale Suite shows for "upscale" and Lip Sync Studio for "lip", and sections with no match disappear.',
        feature: 'search-apps',
      },
      {
        title: 'Plan a brief using the sections',
        body: 'Start from the output you want rather than the tool name. Read Image apps for photos, Video apps for clips and audio, and note the studio for each part of the job before opening anything.',
        example: 'Product Shot Studio, Video Studio, Audio Studio',
        expect: 'You can point to Product Shot Studio under Image apps, and Video Studio and Audio Studio under Video apps.',
        feature: 'section-groups',
      },
      {
        title: 'Open a tool and check Recently Used',
        body: 'Click the Video Studio card, then click the logo to come back. Only tools opened from hub cards are remembered, so this is how the Recently Used row builds up.',
        example: 'Video Studio card',
        expect: 'A "Video Studio" chip shows in the Recently Used row, with the newest tool first.',
        feature: 'recently-used',
      },
      {
        title: 'Find your results in Library',
        body: 'After you generate in any studio, open Library from the My Work section. The hub step card "Keep it" says results land in your Library.',
        expect: 'Your new result is listed in Library without you saving anything.',
      },
    ],
    launchIt: [
      'Start every session at the hub and click cards, so Recently Used becomes your real toolset.',
      'Write a cheat sheet mapping each service you sell to the studio that starts it.',
      'When a client asks "can you do X?", answer by section and scope the job on the spot.',
    ],
    exercises: [
      'Easy: Search the hub for "upscale", "lip" and "avatar". Success: you can name the studio and section for each.',
      'Medium: List the studios for a 15-second product teaser and open each from its card. Success: all show as Recently Used chips.',
      'Hard: Write a one-page "which studio for which job" sheet for all four sections. Success: a teammate picks the right studio for three briefs using it.',
    ],
  },

  explore: {
    title: 'Turn Blank-Page Panic Into a Ready Prompt With the Explore Page',
    summary: 'Use Explore to grab a proven prompt, open a popular template, and keep a favorites list so you never start a session from zero.',
    time: '~20 minutes',
    problem:
      'You need to post something today but have no idea what to make. You open Image Studio, type "nice picture of a city", get a generic result and waste attempts fixing it. Steady creators keep a place that hands them a starting point.',
    concept: [
      'Explore (#/explore) generates nothing; it opens templates or studios with something pre-filled.',
      'The Prompt Library has 12 curated prompts with a category and model label, and "Try this prompt" opens Image Studio pre-filled.',
      'The model label is informational, so check the selected model in Image Studio before you press Generate.',
      'Good prompts follow a pattern: subject, setting, lighting, style, as in "Product photo of luxury perfume bottle on marble, golden hour light".',
      'Trending Templates (such as TikTok Video Creator) open the Template Studio, and the star adds a template to Your favorites.',
    ],
    steps: [
      {
        title: 'Scan every section of Explore once',
        body: 'Open Explore from the left side menu and scroll through Your favorites, Trending Templates, Prompt Library, Browse by Category and All studios. Just look first and note anything you could use this week.',
        expect: 'You have seen all five sections and noted one prompt and one template to try this week.',
      },
      {
        title: 'Send a curated prompt to Image Studio',
        body: 'In the Prompt Library choose a prompt and click "Try this prompt". It saves the prompt and opens Image Studio with the text already filled in.',
        example: 'Cyberpunk street market at night, neon signs, rain reflections, detailed',
        expect: 'Image Studio opens with that prompt in the prompt box.',
        feature: 'prompt-library',
      },
      {
        title: 'Check the model, then generate',
        body: 'The model name beside each prompt is only a label. Check which model Image Studio has selected, change it if you want, then press Generate. The result is also saved in Library.',
        example: 'The cyberpunk prompt is labelled Sci-Fi / flux-dev',
        expect: 'A generated image appears, and the same image is in Library.',
      },
      {
        title: 'Edit the prompt using the pattern',
        body: 'Keep the lighting and style words and swap only the subject, then generate again. This teaches you the subject, setting, lighting, style pattern instead of copying one prompt.',
        example: 'Tokyo ramen street at night, neon signs, rain reflections, detailed',
        expect: 'Two images share the same lighting and style but show different subjects.',
      },
      {
        title: 'Open a trending template and star two',
        body: 'Go back to Explore and click a Trending Templates card. It opens in the Template Studio and asks for its own inputs. Click the star on two template cards to add them to Your favorites.',
        example: 'TikTok Video Creator',
        expect: 'The studio asks for your photo and a description, and the two starred templates show under Your favorites.',
        feature: 'trending-templates',
      },
    ],
    launchIt: [
      'Make Explore a Monday ritual: one prompt and one template, both produced.',
      'Keep a file of prompts rewritten as subject, setting, lighting, style with blanks, ready for client work.',
      'Star your three most-used templates so Your favorites becomes a personal menu.',
    ],
    exercises: [
      'Easy: Run "Try this prompt" and generate once. Success: the result is in Library and you can name its category and model label.',
      'Medium: Swap only the subject of one curated prompt three times. Success: three images with the same lighting and style, different subjects.',
      'Hard: Produce one Trending Template result and one Prompt Library image, and star two templates. Success: two results in Library, two favorites.',
    ],
  },

  templates: {
    title: 'Get a Branded Video or Image From a Template Without a Long Prompt',
    summary: 'Find the right template among 292, fill in your media, and use the Template Studio controls to get consistent branded results fast.',
    time: '~25 minutes',
    problem:
      'A salon owner wants a short promo and you have one photo and no time for a long cinematic prompt. A blank video studio means an hour of guessing words. A template already knows the format and style, so you just add the photo.',
    concept: [
      'Templates (#/templates) holds 292: 52 standard ones in eight categories and 240 industry templates across 12 industries.',
      'Text to Image templates use only your text; Image to Image templates transform your uploaded photo.',
      'The "Search templates..." box matches name, description, category, output type and niche; use chips after the divider for industries.',
      'AI Enhancer is on by default and expands a short description; Advanced adds Business Type, Audience, Visual Style and CTA.',
      'The output tabs (Enhanced Prompt, Scene Beats, Voiceover, Negative Prompt) show what the AI receives, and you need a Muapi API key saved in Settings.',
    ],
    steps: [
      {
        title: 'Search for a template and open it',
        body: 'Type a look into "Search templates..." and click the matching card. It opens in the Template Studio and asks for your photo and a description.',
        example: 'Search "Anime", open Anime Converter',
        expect: 'The studio shows "Upload your photo" and a description field.',
        feature: 'template-categories-standard',
      },
      {
        title: 'Add your photo and description, then generate',
        body: 'Upload a clear, well-lit photo, describe it in a sentence or two and press Generate. With no photo you see "Please upload an image before generating."; with no Muapi API key saved in Settings, a key prompt appears.',
        example: 'a barista smiling behind the counter, warm morning light',
        expect: 'A result appears in the preview and is saved to Library.',
        feature: 'template-studio-model-and-media-sources',
      },
      {
        title: 'Read the Enhanced Prompt and compare',
        body: 'The AI Enhancer is on by default and expands your short text. Open the Enhanced Prompt tab to read what was sent, then switch the enhancer off, press Regenerate and Download the version you prefer.',
        expect: 'You can read the expanded prompt, compare it with the raw-prompt result, and have one downloaded file.',
        feature: 'ai-enhancer',
      },
      {
        title: 'Switch to an industry template',
        body: 'Use the industry chips after the "|" divider, because earlier chips can show an empty list. Open a film template made for the business you are serving.',
        example: 'Salon & Barbershop chip, then Final Cut Film',
        expect: 'Industry templates are listed and the chosen one opens in the Template Studio.',
        feature: 'industry-niche-templates',
      },
      {
        title: 'Steer it with Advanced controls',
        body: 'Click Advanced and fill the optional fields, such as Business Type, Audience, Visual Style and CTA. Generate again, then open the Voiceover tab to read the suggested script for video templates.',
        example: 'Business Type "neighborhood barbershop", CTA "Book your cut this week"',
        expect: 'Your Advanced fields are filled in and the Voiceover tab shows a script you can copy.',
        feature: 'advanced-controls',
      },
    ],
    launchIt: [
      'Star three to five templates per client type and work from the Favorites chip.',
      'Use one client brief form with the Advanced fields so every promo starts with the same questions.',
      'Offer a weekly industry template video with a fresh description and CTA each time.',
    ],
    exercises: [
      'Easy: Open a standard template, upload a photo and generate once. Success: a preview result that also appears in Library.',
      'Medium: Run one template with AI Enhancer on and off. Success: you can say how the Enhanced Prompt differed and which result you prefer.',
      'Hard: Make a mini package: one Social Media image, one industry video and a Voiceover script. Success: all downloaded, with the same CTA.',
    ],
  },

  academy: {
    title: 'Learn Faster With the Academy: Pick a Track, Track Progress, Share Lessons',
    summary: 'Use the Academy hub, Learn/See/Create tabs, progress marks, bookmarks and Copy link to turn lessons into finished work instead of passive reading.',
    time: '~20 minutes',
    problem:
      'You read half a lesson, got distracted, and a week later cannot remember where you stopped or which lesson had the template. With 23 tracks and 128 lessons, it is easy to skim everything and finish nothing.',
    concept: [
      'The Academy (#/academy) never generates; "Try this in <Studio>" sends you to a studio where you generate.',
      'Each lesson has three tabs: Learn (with "Read full lesson"), See (examples) and Create (linked templates).',
      'Progress has three states: not started, in-progress (blue dot) and completed (green check), set by the round button.',
      'Progress and bookmarks live in this browser only, and "Reset progress" clears progress with no confirmation.',
      '"Copy link" gives a lesson URL, bookmarks cover lessons only, and template text you type is not saved, so copy it out with "Use Template".',
    ],
    steps: [
      {
        title: 'Open a track and a lesson',
        body: 'From the hub click a track card, then click a lesson under "Lessons (N)". Opening a lesson marks it in-progress, and the Learn tab shows the concept.',
        example: 'AI Video Ads & UGC, then How AI UGC Actually Works',
        expect: 'The lesson opens with Learn, See and Create tabs, and its round status button shows a blue dot.',
        feature: 'track-page',
      },
      {
        title: 'Read the full lesson on the Learn tab',
        body: 'Read The problem and The concept, then click "Read full lesson" for the complete text. Reading first means the template in the Create tab will make sense.',
        expect: 'The full text loads, and the button changes to "Hide full lesson".',
        feature: 'lesson-page-learn-tab',
      },
      {
        title: 'Preview an example on the See tab',
        body: 'Click an example image or video to enlarge it, then click "Try this in <Studio>". It sends the example text to the studio mapped to that track. Do not generate yet: generation uses that studio\'s own rules and credits.',
        example: 'A track 01 example opens Video Studio',
        expect: 'A studio opens with the example title and description as a prompt.',
        feature: 'lesson-page-see-tab',
      },
      {
        title: 'Fill a template on the Create tab',
        body: 'Click "Open template" on a linked template and press "Show example" to see a good answer. Clear it, fill your own fields, then click "Use Template" to copy the text.',
        example: 'Ad Brief Checklist: your product and tone',
        expect: 'The button shows "Copied!"; paste the text in a note, as template inputs are not saved.',
        feature: 'template-editor',
      },
      {
        title: 'Mark the lesson completed',
        body: 'Click the round button next to the lesson title to mark it completed. Click it again to clear it. Progress is stored in this browser only, not in your account.',
        expect: 'The button turns into a green check and the track\'s "completed/total" counter goes up.',
        feature: 'progress-tracking',
      },
      {
        title: 'Bookmark a lesson for later',
        body: 'Click the star ("Bookmark for later") on another lesson row. Bookmarks cover lessons only, not templates, and are stored in this browser only.',
        expect: '"Bookmarks (N)" appears on the hub with that lesson and a Remove button.',
        feature: 'bookmarks',
      },
      {
        title: 'Share a lesson with Copy link',
        body: 'On the lesson page click "Copy link" and paste it into a new tab to test it. Whoever opens it sees the lesson but not your progress or bookmarks.',
        expect: 'The button shows "Copied!" and the pasted link opens the same lesson.',
        feature: 'copy-link-share-a-lesson',
      },
    ],
    launchIt: [
      'Block 30 minutes twice a week and finish one lesson each time: Learn, one example, one template.',
      'Work through one track in order and bookmark lessons from other tracks for later.',
      'Send lessons to teammates with Copy link and keep your filled templates in your own notes.',
    ],
    exercises: [
      'Easy: Bookmark one lesson and open it. Success: it appears under "Bookmarks (N)" and its track counter shows progress.',
      'Medium: Take one lesson from Learn to Create and copy a filled template. Success: the text is pasted outside the app and the lesson is completed.',
      'Hard: Plan a two-week study schedule across two tracks, naming a template per lesson. Success: every lesson has a deliverable and the Copy link URL works.',
    ],
  },

  library: {
    title: 'Never Lose a Result Again: Find, Reuse and Keep Every Generation',
    summary: 'Use the Library to search past prompts, download and save keepers, and reuse uploads across studios without re-uploading.',
    time: '~20 minutes',
    problem:
      'Last Tuesday you made a great product image, but you cannot remember the studio, model or prompt. You scroll for ten minutes, give up and regenerate, and the new one is worse. Everything is already saved; you just need to search it well.',
    concept: [
      'Library (#/library) automatically saves everything you generate or upload in any studio.',
      'Filters are All, Images, Videos, Audio and Uploads, with counts such as "Videos · 3", plus Newest first and Oldest first sorting.',
      '"Search by prompt or model..." matches prompt, model and template name, not image content.',
      'Hover quick actions are Download, Copy prompt, Save (to Content) and Delete, which cannot be undone.',
      'Uploads has "Use in studio", which sends a file to one of eight studios without re-uploading; Library itself cannot edit media.',
    ],
    steps: [
      {
        title: 'Filter by type and read the counts',
        body: 'Open Library from the left side menu and click a filter button. The counts after All, Images, Videos and Audio cover generations only, not Uploads.',
        example: 'Click Images',
        expect: 'The Images button shows a count such as "Images · 4" and the grid shows only images.',
        feature: 'filters-and-counts',
      },
      {
        title: 'Search by a word and change the sort',
        body: 'Type a word you remember into "Search by prompt or model...", then clear it and use the sort menu. Search matches text only, not what is inside the image.',
        example: 'perfume, then Oldest first',
        expect: 'Only matching items show, and the order flips when you change the sort.',
        feature: 'search-and-sort',
      },
      {
        title: 'Read a result and copy its prompt',
        body: 'Click an image to see its prompt, model and date. Close it, then hover the item and press Copy prompt, which only shows if it has a prompt. Paste it into Image Studio to rebuild a similar image.',
        expect: 'The detail view shows the prompt, the toast says "Prompt copied" and pasting shows the original text.',
        feature: 'preview',
      },
      {
        title: 'Save your best results to Content',
        body: 'Hover your three best results and press Save on each. Library is the full history, so Save is how you mark keepers on a shorter shelf.',
        expect: 'The toast says "Saved to Content" and the items show under Saved in Content.',
        feature: 'quick-actions',
      },
      {
        title: 'Reuse an upload with Use in studio',
        body: 'Open the Uploads filter, hover a file and press "Use in studio". Pick a studio from the chooser so you do not have to upload the file again.',
        example: 'Choose Upscale Suite',
        expect: 'Upscale Suite opens with your file queued.',
        feature: 'uploads-and-use-in-studio',
      },
    ],
    launchIt: [
      'Download deliverables at the end of each session and press Save on anything reusable.',
      'Start prompts with a client word like "BrightDental" so one search pulls up the whole project.',
      'Clean up weekly: delete failed attempts, save keepers, and copy a prompt before deleting.',
    ],
    exercises: [
      'Easy: Find a result from this week using search and Copy prompt. Success: pasting shows the original prompt text.',
      'Medium: Search a model name you used and compare three results. Success: you can state one pattern in what worked best.',
      'Hard: Tag a project with a keyword, find it by search, download finals, Save three and reuse one upload via "Use in studio". Success: all done and checked.',
    ],
  },

  'content-library': {
    title: 'Build a Personal Shelf of Keepers, References and Stock Footage',
    summary: 'Use Content to keep favorites, upload references and PDFs, and pull Pexels stock with credit so your best assets are one click away.',
    time: '~15 minutes',
    problem:
      'Your Library has hundreds of items, and the three clips a client approved are buried among forty failed attempts. You also need a reference PDF and some free b-roll. A smaller shelf of only what you chose to keep saves time.',
    concept: [
      'Content (#/content-library) holds what you chose to keep: saved generations, uploads, PDFs and stock media.',
      'Tabs are All, Saved, Images, Videos, Audio and PDFs, and "Search saved content..." matches filename, prompt and model.',
      'Items arrive by Save from a result, Browse Stock Media (Pexels, with credit and a PEXELS badge), or the upload button.',
      'Saved generations live in this browser only, and cloud upload accepts only PDF and video files, so download what matters.',
      'Removing a saved item says "(It stays in your Library.)", but deleting from Library removes it from history.',
    ],
    steps: [
      {
        title: 'Save a result from Library',
        body: 'In Library hover your best result and press Save. It copies the item to Content with its prompt and model, so keepers sit apart from your full history.',
        expect: 'The toast says "Saved to Content".',
        feature: 'save-to-content',
      },
      {
        title: 'Find it under the Saved tab',
        body: 'Open Content from the left side menu and click the Saved tab. The status line gives a count, and saved items are stored in this browser only.',
        expect: 'The item shows with its prompt and model, and the status line reads like "1 items in saved".',
      },
      {
        title: 'Add free stock with Browse Stock Media',
        body: 'Press Browse Stock Media, search in the picker and choose a clip, then repeat for another. Each saves with the photographer credit, which you should keep when you publish.',
        example: 'Search "coffee shop", choose two clips',
        expect: 'Both clips appear with a PEXELS badge and "Name on Pexels" credit.',
        feature: 'browse-stock-media',
      },
      {
        title: 'Upload a reference file',
        body: 'Use the upload button to add a short reference PDF or video. Cloud upload accepts only PDF and video files ("Only PDF and video files are allowed."); without the cloud setup, entries stay in this browser.',
        example: 'A client brief PDF',
        expect: 'The file shows under the matching tab, such as PDFs.',
        feature: 'upload',
      },
      {
        title: 'Search, preview and download',
        body: 'Type the client name into "Search saved content...", then click an item to open the preview. Check the size and attribution, then press Download.',
        expect: 'Only matching items show, and the file downloads from the preview.',
        feature: 'preview',
      },
    ],
    launchIt: [
      'Name uploads with the client first, like "BrightDental-logo-brief", so search groups a project.',
      'Keep a vetted b-roll set with credit text in your notes, and check Pexels license terms before commercial use.',
      'Download each approved deliverable at the end of the job, since saved items live in one browser.',
    ],
    exercises: [
      'Easy: Save two results from Library to Content. Success: both show under Saved and the status line counts them.',
      'Medium: Add one stock clip and one upload, then find both by tab and search. Success: the stock item shows a PEXELS badge with credit.',
      'Hard: Build a pretend client shelf: three saved results, two stock clips, one reference file, all prefixed and downloaded. Success: one search shows the full set.',
    ],
  },
};
