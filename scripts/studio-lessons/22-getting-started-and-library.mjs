export default {
  apps: {
    title: 'Find the Right Studio in Seconds Instead of Hunting Through the Menu',
    summary: 'Use the Apps hub to search all 26 tools, pick a studio by the output you want, and get back to your favorites in one click.',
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
    doIt: [
      'Click the logo at the top left ("All apps") and check you see the three step cards and four sections.',
      'Type "upscale" in "Search apps...", confirm only Upscale Suite remains, then try "lip" for Lip Sync Studio.',
      'Plan the brief: Product Shot Studio for the photo, Video Studio for the clip, Audio Studio for the voiceover.',
      'Open Video Studio from its card, click the logo to return, and check a "Video Studio" chip is in Recently Used.',
      'After generating, open Library from My Work and check the result landed there.',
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
      'You need to post something today but have no idea what to make. You open Image Studio, type "nice picture of a city", get a generic result and burn credits fixing it. Steady creators keep a place that hands them a starting point.',
    concept: [
      'Explore (#/explore) generates nothing; it opens templates or studios with something pre-filled.',
      'The Prompt Library has 12 curated prompts with a category and model label, and "Try this prompt" opens Image Studio pre-filled.',
      'The model label is informational, so check the selected model in Image Studio before you press Generate.',
      'Good prompts follow a pattern: subject, setting, lighting, style, as in "Product photo of luxury perfume bottle on marble, golden hour light".',
      'Trending Templates (such as TikTok Video Creator) open the Template Studio, and the star adds a template to Your favorites.',
    ],
    doIt: [
      'Open Explore and scroll all five sections once, noting any prompt or template you could use.',
      'Click "Try this prompt" on "Cyberpunk street market at night, neon signs, rain reflections, detailed" and check Image Studio is pre-filled.',
      'Check the selected model, press Generate, and confirm the result appears in Library.',
      'Edit the prompt: keep the lighting and style, swap the subject to "Tokyo ramen street", and generate again to compare.',
      'Click the TikTok Video Creator card, then star two templates and confirm they appear under Your favorites.',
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
    title: 'Ship Polished Videos and Images From a Template in Minutes',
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
    doIt: [
      'Search "Anime", open Anime Converter, and check it asks for "Upload your photo" and a description.',
      'Upload a well-lit portrait, describe it as "a barista smiling behind the counter, warm morning light", and press Generate.',
      'Open the Enhanced Prompt tab to read what was sent, then press Regenerate and Download the better one.',
      'Pick the Salon & Barbershop chip after the divider and open Final Cut Film.',
      'In Advanced set Business Type "neighborhood barbershop" and CTA "Book your cut this week", then generate and check the Voiceover tab.',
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
    doIt: [
      'Open "AI Video Ads & UGC", then the lesson "How AI UGC Actually Works", and click "Read full lesson".',
      'On the See tab click an example and "Try this in <Studio>", and check the studio opens pre-filled; do not generate yet.',
      'On the Create tab open Ad Brief Checklist, press "Show example", clear it, and fill your own product and tone.',
      'Click "Use Template", check it shows "Copied!", and paste the text into a note outside the app.',
      'Mark the lesson complete, bookmark the next one, and check the Progress bar and "Bookmarks (N)" on the hub.',
      'Click "Copy link", paste it into a new tab, and check it opens the same lesson.',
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
    doIt: [
      'Open Library, click Images, and check the label shows a count such as "Images · 4".',
      'Search a word you remember, such as "perfume", then clear it and flip the sort to Oldest first.',
      'Hover a good result, press Copy prompt, check the toast says "Prompt copied", and paste it into Image Studio.',
      'Press Save on your three best results and confirm they appear under Saved in Content.',
      'Open Uploads, hover a file, press "Use in studio", choose Upscale Suite, and check the file is queued there.',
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
    doIt: [
      'In Library hover your best result, press Save, and check the toast says "Saved to Content".',
      'Open Content, click Saved, and confirm the item shows with its prompt and model.',
      'Press Browse Stock Media, search "coffee shop", pick two clips, and check the PEXELS badge and credit.',
      'Upload a short reference PDF or video and check it appears under the matching tab.',
      'Search the client name in "Search saved content...", then open one item, check its size and attribution, and press Download.',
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
