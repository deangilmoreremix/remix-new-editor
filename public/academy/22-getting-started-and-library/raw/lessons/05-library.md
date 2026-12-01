# Library

> Everything you generated and uploaded, in one place.

## What it is

Library (route #/library) is headed "Library" with the line "Everything you have generated and uploaded, in one place". The empty state says "Everything you create in any studio is saved here automatically". It shows a grid of your images, videos and audio clips with filter buttons (All, Images, Videos, Audio, Uploads) that show counts such as "Images · 4", a sort menu (Newest first, Oldest first) and a search box ("Search by prompt or model..."). History is loaded from cloud storage (Supabase) and from this browser, merged without duplicates; when a MuAPI key is saved, MuAPI's own generation history is also folded in on a best-effort basis. The Uploads view is a separate permanent Asset Library of files you uploaded in studios. The old "pexels-media" page now redirects to Library.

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

## Every feature, one by one

### Filters and counts

Buttons labelled All, Images, Videos, Audio and Uploads. The first four show a count after loading, for example "Videos · 3". Uploads shows your permanent uploaded files instead of generations.

**Why use it:** Narrow a long history.

**You need:** None

**Watch out:** Counts cover generations only (not Uploads).

### Search and sort

Type in "Search by prompt or model..." to match the prompt text, model name or template name. The sort menu offers "Newest first" and "Oldest first".

**Why use it:** Find an item by what you typed or which model made it.

**You need:** Any text

**Watch out:** Search matches text metadata only, not image content.

### Quick actions

Hover over an item to see four small buttons at the top left: Download, Copy prompt (only if the item has a prompt; shows "Prompt copied"), Save (copies it to Content; shows "Saved to Content") and Delete (asks "Delete this generation? This cannot be undone.").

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

## How to use it

1. Open Library from the left side menu.
2. Choose All, Images, Videos, Audio or Uploads.
3. Search or change the sort order if needed.
4. Hover an item for Download, Copy prompt, Save, Delete; or click it to preview.
5. In Uploads choose "Use in studio" to reuse a file.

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
- **Apps**: Searchable grid of all 26 tools. Pick one to open it.
- **Image Studio**: Generate images from text or reference photos with 80+ AI models.
- **Video Studio**: Create AI videos from text, images or existing videos with a large catalog of models.
- **Upscale Suite**: Next step Move there when: You want a sharper copy.
- **Edit Studio**: 16 AI photo tools plus 72 one-click apps: remove objects and backgrounds, reframe, ad shots, video effects and more.
- **Timeline Editor**: Multi-track timeline for editing and rendering your videos, with built-in AI tools.
- **Video Render**: Export and finish a generated video with presets and format options.
