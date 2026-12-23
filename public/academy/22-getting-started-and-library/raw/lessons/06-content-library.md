# Build a Personal Shelf of Keepers, References and Stock Footage

> Use Content to keep favorites, upload references and PDFs, and pull Pexels stock with credit so your best assets are one click away.

**Track:** Getting Started & Your Library  
**Time:** ~15 minutes  
**Prerequisites:** None

## The Problem

Your Library has hundreds of items, and the three clips a client approved are buried among forty failed attempts. You also need a reference PDF and some free b-roll. A smaller shelf of only what you chose to keep saves time.

## The Concept

- Content (#/content-library) holds what you chose to keep: saved generations, uploads, PDFs and stock media.
- Tabs are All, Saved, Images, Videos, Audio and PDFs, and "Search saved content..." matches filename, prompt and model.
- Items arrive by Save from a result, Browse Stock Media (Pexels, with credit and a PEXELS badge), or the upload button.
- Saved generations live in this browser only, and cloud upload accepts only PDF and video files, so download what matters.
- Removing a saved item says "(It stays in your Library.)", but deleting from Library removes it from history.

## Do It

### Step 1: Save a result from Library

In Library hover your best result and press Save. It copies the item to Content with its prompt and model, so keepers sit apart from your full history.

* *You should see:* The toast says "Saved to Content".

### Step 2: Find it under the Saved tab

Open Content from the left side menu and click the Saved tab. The status line gives a count, and saved items are stored in this browser only.

* *You should see:* The item shows with its prompt and model, and the status line reads like "1 items in saved".

### Step 3: Add free stock with Browse Stock Media

Press Browse Stock Media, search in the picker and choose a clip, then repeat for another. Each saves with the photographer credit, which you should keep when you publish.

* *Example:* Search "coffee shop", choose two clips
* *You should see:* Both clips appear with a PEXELS badge and "Name on Pexels" credit.

### Step 4: Upload a reference file

Use the upload button to add a short reference PDF or video. Cloud upload accepts only PDF and video files ("Only PDF and video files are allowed."); without the cloud setup, entries stay in this browser.

* *Example:* A client brief PDF
* *You should see:* The file shows under the matching tab, such as PDFs.

### Step 5: Search, preview and download

Type the client name into "Search saved content...", then click an item to open the preview. Check the size and attribution, then press Download.

* *You should see:* Only matching items show, and the file downloads from the preview.

## Launch It

- Name uploads with the client first, like "BrightDental-logo-brief", so search groups a project.
- Keep a vetted b-roll set with credit text in your notes, and check Pexels license terms before commercial use.
- Download each approved deliverable at the end of the job, since saved items live in one browser.

## Exercises

- Easy: Save two results from Library to Content. Success: both show under Saved and the status line counts them.
- Medium: Add one stock clip and one upload, then find both by tab and search. Success: the stock item shows a PEXELS badge with credit.
- Hard: Build a pretend client shelf: three saved results, two stock clips, one reference file, all prefixed and downloaded. Success: one search shows the full set.

---

## Reference

## What it is

Content (route #/content-library, shown in the menu as "Content") is headed "Content" with the line "Your saved content — generations you saved, uploads, PDFs and stock media". Filter tabs are All, Saved, Images, Videos, Audio and PDFs. There is a search box ("Search saved content..."), a "Browse Stock Media" button (Pexels), and an upload button. The upload picker accepts up to 10 images, and videos are accepted. A status line shows the count, for example "3 items in saved".

The empty state says "Nothing saved yet - Use Save to Content on any result in a studio or in your Library, or upload files here."

When you are signed in and the deployment has its shared database, saved generations are kept with your account, so they appear in Content on any browser or device you sign in on. Until the account has an item (for example after a network error), it waits in this browser, is still shown here, and is sent again each time Content opens. Signed out, saved generations are kept in this browser. The first account that signs in on this browser takes over what was saved there before; items saved signed out after that stay in this browser. Uploads and stock-media entries go to the cloud content library when the deployment has it configured. Otherwise they are kept in the browser too.

**Best for:** Keeping and reusing the files you care about: favourites, reference uploads, PDFs and licensed stock clips/photos.

## When to use it

- You want a short list of keepers apart from your full history.
- You want to upload PDFs or videos to reuse.
- You want free stock photos or videos from Pexels.

## Key features

- Tabs: All, Saved, Images, Videos, Audio, PDFs.
- Search saved content by filename, prompt or model.
- Browse Stock Media (Pexels) with automatic attribution.
- Upload files (images, videos, audio; PDFs are supported in the content library).
- Preview overlay with Download.
- Badges: IMAGE, VIDEO, PDF, PEXELS.
- Filters, search and item count: Find one saved item quickly in a growing collection.

## Every feature, one by one

### Save to Content

In a studio result or in Library, press Save (the toast says "Saved to Content"). The item then appears here under Saved with its prompt and model.

**Why use it:** Mark keepers.

**You need:** None

**Watch out:** Signed in, saved items are kept with your account and follow you to other browsers and devices once the account has them; an item whose save failed waits in this browser and is sent again when Content opens. Signed out, they are kept in this browser only. The first account that signs in on this browser takes over what was saved there before, and no other account sees it; items saved signed out later stay in this browser.

### Browse Stock Media

Opens a stock picker titled "Stock Media" for images and videos from Pexels. Choosing one saves it here with the photographer credit ("Name on Pexels") and a PEXELS badge.

**Why use it:** Free stock for backgrounds and b-roll.

**You need:** Search in the picker

**Watch out:** You can add your own Pexels key in Settings (optional); otherwise shared access is used. Keep the attribution when you publish.

### Upload

Use the upload button to add files. Each file is saved to Content. Cloud uploads accept PDF, video and audio files. Other types are refused with "Only PDF, video and audio files are allowed." The picker offers up to 10 files at a time, with Upload files, From URL and Library sources.

**Why use it:** Keep references and documents.

**You need:** A file

**Watch out:** Cloud upload accepts only PDF and video files ("Only PDF and video files are allowed."). Without the cloud setup, entries stay local.

### Remove / delete

Hover an item and press the red delete button. For saved items the prompt is "Remove this from Content? (It stays in your Library.)". For other files it asks to delete the file by name.

**Why use it:** Tidy up.

**You need:** Confirm

**Watch out:** Deleting a saved item only removes it from Content (and from your account when signed in); the original result and its file are not deleted. If the account removal fails, the item stays hidden in this browser and the removal is tried again each time Content opens; until then other devices may still show it.

### Preview

Click an item to see it large (image, video with controls, audio player or PDF viewer), its filename, attribution if any, size, and a Download button.

**Why use it:** Check and download.

**You need:** None

**Watch out:** Close with the X or by clicking outside.

### Filters, search and item count

Round tabs labeled All, Saved, Images, Videos, Audio and PDFs narrow the grid (Saved shows only items you saved from a studio or Library). The search box "Search saved content..." matches filename, prompt and model text. A line above the grid shows the count, for example "3 items in images". Cards carry badges (IMAGE, VIDEO, PDF, PEXELS) and the hover caption shows the prompt or filename plus "Saved · model" or the file size. Audio items show an icon card.

**Why use it:** Find one saved item quickly in a growing collection.

**You need:** None (search text optional)

**Watch out:** Search matches text only, not what is in the picture or audio. Filters and search work on the items already loaded.

## How to use it

1. Open Content from the left side menu.
2. Add items by Save (from Library/studios), Browse Stock Media, or upload.
3. Filter with the tabs and search.
4. Click an item to preview or download.
5. Delete items you no longer need.

## Inputs

- **Search saved content...** (optional): Matches filename, prompt and model.
- **Upload picker** (optional): Adds files (up to 10 images at once, videos accepted).

## What you get

- A personal shelf of saved items you can preview and download.

## Example workflows

### Collect stock b-roll

1. Open Content.
2. Press Browse Stock Media.
3. Choose clips; they appear with a PEXELS badge.
4. Open one and press Download.

## Use cases

### Favourites board

Save the best generations.

1. In Library press Save on keepers.
2. Open Content and use the Saved tab.

**Result:** A short list of your best results.

## Limits to know about

- **Saved items made while signed out stay in this browser**: Signed out, saved items disappear if you clear site data or switch device. Workaround: Sign in: saved items are then kept with your account. What this browser saved while signed out moves to the first account that signs in here; later signed-out saves stay in this browser, so save them again while signed in.

## Troubleshooting

- **Removed from Content but still in Library** Why: Content and Library are separate shelves; removing a saved item keeps the original in Library. Fix: Delete it from Library too if you want it gone.

## FAQ

**What is Content?**

The shelf for what you chose to keep: saved generations, uploads, PDFs and Pexels stock media.

**How is Content different from Library?**

Library holds everything you generate automatically. Content holds items you saved or added. Removing from Content keeps the item in Library.

**How do I save something to Content?**

Press Save on a result in a studio or hover an item in Library and press Save.

**Is stock media free to use?**

The code credits the photographer ("Name on Pexels") and shows a PEXELS badge. Pexels licence terms are not described in the app, so check Pexels before commercial use.

**Do my saved items follow me to another device?**

Yes, when you are signed in: saved items are kept with your account once it has them (one that failed to send waits in this browser and is sent again when Content opens). The first account that signs in on a browser takes over what was saved there while signed out; anything saved signed out after that stays in that browser.

## Tips

- Use the Saved tab for a quick favourites view.
- Keep attribution text when publishing Pexels media.
- Sign in so saved items are kept with your account; download critical files too.

## Related studios

- **Library**: Source of saved items Move there when: You want the full history.
- **Apps**: Searchable grid of all 35 tools. Pick one to open it.
- **Image Studio**: Generate images from text or reference photos with 80+ AI models.
- **Video Studio**: Create AI videos from text, images or existing videos with a large catalog of models.
- **Timeline Editor**: Multi-track timeline for editing and rendering your videos, with built-in AI tools.
