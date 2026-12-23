# Never Lose a Result Again: Find, Reuse and Keep Every Generation

> Use the Library to search past prompts, download and save keepers, and reuse uploads across studios without re-uploading.

**Track:** Getting Started & Your Library  
**Time:** ~20 minutes  
**Prerequisites:** None

## The Problem

Last Tuesday you made a great product image, but you cannot remember the studio, model or prompt. You scroll for ten minutes, give up and regenerate, and the new one is worse. Everything is already saved; you just need to search it well.

## The Concept

- Library (#/library) automatically saves everything you generate or upload in any studio.
- Filters are All, Images, Videos, Audio and Uploads, with counts such as "Videos · 3", plus Newest first and Oldest first sorting.
- "Search by prompt or model..." matches prompt, model and template name, not image content.
- Hover quick actions are Download, Copy prompt, Save (to Content) and Delete, which cannot be undone.
- Uploads has "Use in studio", which sends a file to one of eight studios without re-uploading; Library itself cannot edit media.

## Do It

### Step 1: Filter by type and read the counts

Open Library from the left side menu and click a filter button. The counts after All, Images, Videos and Audio cover generations only, not Uploads.

* *Example:* Click Images
* *You should see:* The Images button shows a count such as "Images · 4" and the grid shows only images.

### Step 2: Search by a word and change the sort

Type a word you remember into "Search by prompt or model...", then clear it and use the sort menu. Search matches text only, not what is inside the image.

* *Example:* perfume, then Oldest first
* *You should see:* Only matching items show, and the order flips when you change the sort.

### Step 3: Read a result and copy its prompt

Click an image to see its prompt, model and date. Close it, then hover the item and press Copy prompt, which only shows if it has a prompt. Paste it into Image Studio to rebuild a similar image.

* *You should see:* The detail view shows the prompt, the toast says "Prompt copied" and pasting shows the original text.

### Step 4: Save your best results to Content

Hover your three best results and press Save on each. Library is the full history, so Save is how you mark keepers on a shorter shelf.

* *You should see:* The toast says "Saved to Content" and the items show under Saved in Content.

### Step 5: Reuse an upload with Use in studio

Open the Uploads filter, hover a file and press "Use in studio". Pick a studio from the chooser so you do not have to upload the file again.

* *Example:* Choose Upscale Suite
* *You should see:* Upscale Suite opens with your file queued.

## Launch It

- Download deliverables at the end of each session and press Save on anything reusable.
- Start prompts with a client word like "BrightDental" so one search pulls up the whole project.
- Clean up weekly: delete failed attempts, save keepers, and copy a prompt before deleting.

## Exercises

- Easy: Find a result from this week using search and Copy prompt. Success: pasting shows the original prompt text.
- Medium: Search a model name you used and compare three results. Success: you can state one pattern in what worked best.
- Hard: Tag a project with a keyword, find it by search, download finals, Save three and reuse one upload via "Use in studio". Success: all done and checked.

---

## Reference

## What it is

Library (route #/library) is headed "Library" with the line "Everything you have generated and uploaded, in one place". The empty state says "Everything you create in any studio is saved here automatically".

It shows a grid of your images, videos and audio clips. Filter buttons (All, Images, Videos, Audio, Uploads) show counts such as "Images · 4". There is also a sort menu (Newest first, Oldest first) and a search box ("Search by prompt or model...").

History is loaded from cloud storage (Supabase) and from this browser, merged without duplicates. When a MuAPI key is saved, MuAPI's own generation history is also folded in on a best-effort basis. The Uploads view is a separate permanent Asset Library of files you uploaded in studios. The old "pexels-media" page now redirects to Library.

**Best for:** Finding, previewing, downloading and reusing anything you have made or uploaded.

## When to use it

- You generated something and want to find or download it.
- You want to copy the prompt of a past result.
- You want to reuse an uploaded file in another studio without uploading again.
- You want to keep a favourite by saving it to Content.

## Key features

- Filters: All, Images, Videos, Audio, Uploads (with counts).
- Sort: Newest first / Oldest first.
- Search by prompt or model (also matches template name).
- Hover quick actions: Download, Copy prompt, Save, Delete.
- Click an image or video to open a detail view with a Download button.
- Uploads view with "Use in studio" and Delete.
- Audio clips play inline with a player.
- My Video Pages: open and manage your saved landing pages (edit, publish, share, analytics).
- Create landing page: from the preview of an image or video, build a landing page with it.
- Thumbnail: add a thumbnail to a result that is already saved. It opens the same Thumbnail drawer the studios use, and the thumbnail then shows on that result.

## Every feature, one by one

### Filters and counts

Buttons labeled All, Images, Videos, Audio and Uploads. The first four show a count after loading, for example "Videos · 3". Uploads shows your permanent uploaded files instead of generations.

**Why use it:** Narrow a long history.

**You need:** None

**Watch out:** Counts cover generations only (not Uploads).

### Search and sort

Type in "Search by prompt or model..." to match the prompt text, model name or template name. The sort menu offers "Newest first" and "Oldest first".

**Why use it:** Find an item by what you typed or which model made it.

**You need:** Any text

**Watch out:** Search matches text metadata only, not image content.

### Quick actions

Hover over an item to see four small buttons at the top left. Download downloads the item. Copy prompt appears only if the item has a prompt, and it shows "Prompt copied". Save copies the item to Content and shows "Saved to Content". Delete asks "Delete this generation? This cannot be undone."

**Why use it:** Act without opening the item.

**You need:** None

**Watch out:** Delete removes it from your Library history; MuAPI history will not bring it back.

### Preview

Click an image or video to open a detail view showing the prompt, model and date with a Download action. Audio items are played with the inline player instead.

**Why use it:** Look closely, read the prompt, download.

**You need:** None

**Watch out:** Audio items do not open the detail view.

### Uploads and Use in studio

The Uploads filter lists files you uploaded in a studio (stored permanently). Hover for "Use in studio" and "Delete". Use in studio opens a chooser listing Image Studio, Edit Studio, Upscale Suite, Effects Studio, Cinema Studio, Storyboard Studio, Video Tools and Audio Studio, plus Cancel. If the chosen studio is already open it receives the file; otherwise the file is queued and the studio opens.

**Why use it:** Reuse a reference image or video without re-uploading.

**You need:** None

**Watch out:** Only those eight studios appear in the chooser.

### My Video Pages

The "My Video Pages" button (next to the filters) opens a full-screen window titled "My Video Pages". It lists your saved landing pages. A "+ New page" button starts a new one.

Each page can be edited, published or unpublished ("Publish" / "Unpublish"), and shared with "Copy link". You can give a page contacts and check it on Analytics tabs. You can also remove it with "Delete this page". A draft is only visible to you until you publish it. A draft page saves itself a moment after your last edit (the label next to the title shows Saving, Saved, or that it could not save and is retrying). A page that is already live never saves by itself: its edits are kept on this device until you press Save or Publish. If the browser closes before you save, the editor offers to restore your unsaved edits next time you open the page. "History" lists the last 20 saves of the page, kept in this browser only, and Restore brings one back (press Save to keep it). On a live page, "Download QR" saves a QR code of the page link as an SVG, made in your browser. A "Schedule" box sits under the title: "Go live at" and "Expires at" are both optional and use your own time zone. Before the start time and after the expiry time the public link shows a plain "not available" page and never the content; this is enforced on the server, not just in your browser. After expiry you can show a short message or send visitors to an https link instead. A badge shows the state: Live, Goes live Tue 3pm, or Expired. A schedule only applies once the page is published, and on a live page it is saved with Save. Close the window with the close button, Escape, or by clicking outside it.

**Why use it:** Manage the shareable video landing pages you made from your results without leaving Library.

**You need:** None to open; a video or picture link or upload to build a page.

**Watch out:** A page only gets a public link after you publish it, and only while it is inside its optional go-live and expiry times (outside them the link shows a "not available" page, to you as well). Deleting a page also deletes its analytics and the link stops working.

### Create landing page

In the detail view of an image or video (click the item), a "Create landing page" button closes the view and opens the landing page picker with that result attached. If the item has no shareable link it shows "This video has no shareable link yet." instead. The detail view also has a Copy prompt control ("Prompt copied to clipboard"), "Show more" / "Show less" for long prompts, and closes with Escape.

**Why use it:** Turn a generated video into a public page with a call to action and lead form.

**You need:** A generated image or video that has a link.

**Watch out:** Not available for audio items, which do not open the detail view.

### Add a thumbnail to a saved result

On an image or video card, hover and press the Thumbnail icon, or open the item and press "Add thumbnail" (it reads "Change thumbnail" once one is set). The Thumbnail drawer opens with the result's prompt and shape. Pressing Apply keeps the thumbnail on that result: a video shows it before it plays, and an image shows it in the grid. Removing the thumbnail in the drawer goes back to the result's own picture.

**Why use it:** Give a video you already made a cover, or reuse a result with a better picture, without generating it again.

**You need:** An image or video already in your Library.

**Watch out:** Not offered on audio. Only a hosted (https) picture can be kept: a picture that exists only on your computer is refused with a message. Signed in, the thumbnail is saved to your account and follows you to other browsers; signed out it is saved in this browser only. Generating a new AI thumbnail in the drawer needs the SmartVideo AI plan, as in the studios.

## How to use it

1. Open Library from the left side menu.
2. Choose All, Images, Videos, Audio or Uploads.
3. Search or change the sort order if needed.
4. Hover an item for Download, Copy prompt, Save, Delete; or click it to preview.
5. In Uploads choose "Use in studio" to reuse a file.
6. To add a thumbnail to something you already made, hover its card and press the Thumbnail icon (or open it and press Add thumbnail), make the thumbnail in the drawer and press Apply.

## Inputs

- **Search by prompt or model...** (optional): Filters visible items by prompt, model or template text.

## What you get

- Downloaded files, copied prompts, items saved to Content, assets sent to a studio.

## Example workflows

### Reuse an upload

1. Open Library, choose Uploads.
2. Hover a file and press Use in studio.
3. Pick Upscale Suite.

### Keep a favourite

1. Hover a result.
2. Press Save.
3. Find it later under Content.

## Use cases

### Find a past prompt

Search and copy the prompt of an earlier result.

1. Search by a word you remember.
2. Hover the item and press Copy prompt.

**Result:** The prompt copied to your clipboard.

## Limits to know about

- **Library does not edit media**: You cannot trim or restyle inside Library. Workaround: Send an upload to a studio with Use in studio, or open the Timeline Editor.

## Troubleshooting

- **Deleted something by mistake** Why: Delete asks once, then removes it from your Library history. Fix: It cannot be undone from Library; regenerate it using the prompt if you copied it.

## FAQ

**Where do my generated files go?**

Everything you create in any studio is saved to Library automatically. Open Library from the left side menu.

**What is the difference between Library and Content?**

Library is the automatic history of everything generated or uploaded. Content is what you chose to keep: items you Saved, uploads, PDFs and stock media. Removing something from Content leaves it in Library.

**How do I download a result?**

Hover it and press Download, or click it and use Download in the detail view.

**How do I delete a result?**

Hover it, press Delete and confirm "Delete this generation? This cannot be undone."

**Can I reuse an uploaded file in another studio?**

Yes. Library > Uploads > Use in studio, then pick Image Studio, Edit Studio, Upscale Suite, Effects Studio, Cinema Studio, Storyboard Studio, Video Tools or Audio Studio.

## Tips

- Search by model name to compare results from the same model.
- Use Copy prompt to rebuild a good result.
- Save the best results to Content.
- Download important results soon after generating.
- Save keepers to Content so you can find them quickly.

## Related studios

- **Content**: Saved subset Move there when: You want your favourites in one place.
- **Apps**: Searchable grid of all 35 tools. Pick one to open it.
- **Image Studio**: Generate images from text or reference photos with 80+ AI models.
- **Video Studio**: Create AI videos from text, images or existing videos with a large catalog of models.
- **Upscale Suite**: Next step Move there when: You want a sharper copy.
- **Edit Studio**: 16 AI photo tools plus 72 one-click apps: remove objects and backgrounds, reframe, ad shots, video effects and more.
- **Timeline Editor**: Multi-track timeline for editing and rendering your videos, with built-in AI tools.
- **Video Render**: Export and finish a generated video with presets and format options.
