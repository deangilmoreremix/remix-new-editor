# Combine AI Clips, Titles and Sound into One Finished Video

> Bring your generations onto a timeline, add motion cards and captions, use AI chat for quick edits, and export an MP4 to your library.

**Track:** AI Agents & Automation  
**Time:** ~35 minutes  
**Prerequisites:** None

## The Problem

You generated six AI clips, a product image and a music track in different studios, and a client wants one 20 second ad with a title card. Stitching the pieces elsewhere is slow. You need one place to arrange, retitle and export.

## The Concept

- Workbench has Media, Motion, Sound and Themes tabs, a preview, a Properties inspector and a multi-track timeline where upper tracks cover lower ones.
- Add media with + Add your generations or Upload from computer (50 MB video, 10 MB images, 10 MB audio).
- Director, Timeline and Video Agent results are not offered in the picker; download and upload them instead.
- Edit with AI needs your OpenAI key, applies only valid edits and can be undone with Ctrl or Cmd+Z.
- Export video renders an MP4 in your browser and saves it to your library; Export JSON backs up the project.

## Do It

### Step 1: Add your generations to the timeline

Click + Add your generations, select tiles, and click the Add to timeline button. Name the project at the top so exports are easy to find.

* *Example:* Select 3 video tiles > Add 3 to timeline
* *You should see:* Three clips appear on the timeline.

### Step 2: Drag in a title card

In the Motion tab hover thumbnails to preview, then drag a title card to a top track at the start. Select it and change its text in Properties under Content & style.

* *Example:* Headline: Summer Sale
* *You should see:* The preview shows your headline over the first clip.

### Step 3: Upload your music track

In the Media tab drop or choose the audio file (up to 10 MB) and drag it onto its own track. Video files can be up to 50 MB and images 10 MB.

* *Example:* summer-beat.mp3
* *You should see:* The status shows 'summer-beat.mp3 saved' and an audio clip sits on its own track.

### Step 4: Lower the music with Edit with AI

Open Edit with AI and describe the change. It needs your OpenAI key, applies only valid edits and can only use media already in the project.

* *Example:* Fade the music to 40% volume
* *You should see:* A note like 'N changes applied - Ctrl/Cmd+Z to undo' appears.

### Step 5: Trim to length

Use Split (S) and drag the side handles to bring the video to about 20 seconds. Click Fit to see the whole timeline and Hide track to check what is underneath.

* *You should see:* Total length is about 20 seconds with no hidden overlaps.

### Step 6: Add a caption strip and transition

Place a caption strip and a transition card from the Motion tab, then adjust Start and Duration in Timing & speed. Press Space to preview and Ctrl or Cmd+Z to undo any bad edit.

* *You should see:* The preview plays the transition and captions smoothly.

### Step 7: Export and back up

Click Export video and keep the tab open, then click Export JSON for a project backup. The MP4 is also uploaded to your library.

* *You should see:* 'Export saved to your library' appears and a JSON file downloads.

## Launch It

- Pitch yourself as the person who turns piles of AI generations into one ready-to-post video.
- Build a reusable social layout: title on top, footage below, caption strip and music; swap media per client.
- Deliver the project JSON with the MP4 for retainer clients so revisions start from your edit.

## Exercises

- Easy: Add two generations and export a short MP4. Success: it plays and appears in your library.
- Medium: Add a title card, caption strip and music on separate tracks. Success: your text sits over footage and the music is lowered.
- Hard: Build a 20 second ad from four clips with a transition, using two AI edits and one manual fix. Success: it exports cleanly and you saved a JSON backup.

---

## Reference

## What it is

Workbench (the Motion Workbench) is a post-production editor shown inside SmartVideo. It has a library on the left (Media, Motion, Sound and Themes tabs), a live preview in the middle, a Properties inspector on the right and a multi-track timeline at the bottom.

You bring in your own generations (images, videos and audio made in other studios) with the + Add your generations button or the Edit in Workbench option that appears after generating. You can also upload files from your computer. You can drag motion cards onto the timeline. These include title cards, caption strips, transitions and about 150 demo animation cards. You can trim, split, change speed, adjust opacity and position, and change card text and colors.

An AI chat called 'Edit with AI' applies edits you describe in plain language, and every AI edit can be undone. Export video renders an MP4 in your own browser and saves it to your library. The older CineGen Studio route (#/cinegen) now opens the Workbench. Note that Workbench is a timeline editor. It is not a node graph for chaining generation steps.

**Best for:** Creators who already have clips, images and audio from the other SmartVideo studios and want to assemble, caption and polish them into a finished video without leaving the app.

## When to use it

- You generated several clips or images in other studios and want to combine them into one video.
- You want to add title cards, captions, transitions or motion effects from the Motion library.
- You want to add or adjust sound: your own audio, the project's audio or background music options.
- You want to trim, split, speed up or slow down clips (speed 0.25x to 4x).
- You want to tell an AI 'trim the first clip to 3 seconds' or 'add a title card that says Hello' and have it applied for you.
- You want to export a finished MP4 from your browser.

## Key features

- Multi-track timeline: upper tracks cover lower ones; drag clips, trim both ends, split, duplicate, move between tracks.
- Library tabs: Media, Motion, Sound and Themes. Click an item to preview it; drag it onto the timeline to add it.
- Motion cards: native text card, Ink Press title card, narration caption strip, warm-white flash transition and about 150 demo animation cards in categories.
- Properties inspector: Content & style, Timing & speed (Start, Duration, Speed, In point), Layer (Opacity, Scale, Offset X, Offset Y).
- Live preview with play controls; the preview matches the final render.
- Edit with AI chat using your own OpenAI key; every AI edit can be undone.
- + Add your generations picker for images, videos and audio you made in SmartVideo studios.
- Upload from computer (video, image, audio) with size limits.
- Export video renders MP4 in your browser and saves it to your library.
- Export JSON and Import for the project file; Undo and Redo; Reset to the sample project.
- Interface language: English, Chinese or Russian.
- Autosave in your browser.
- Preview player with Play / Pause, timecode, Loop, frame stepping and a clickable ruler.
- Click any library item to preview it on its own, then go Back to project.
- Keyboard shortcuts: Space, S, Ctrl/Cmd+D, Delete, Ctrl/Cmd+Z, arrow keys.
- Themes tab: presets, Replace colors editor, and Save, Import and Export palette.
- Drag the dividers to resize panels; right panel tabs Inspector and AI Chat.

## Modes

- **Manual timeline editing**: Drag, trim, split and adjust clips yourself. Use it for: Precise control.
- **Edit with AI (chat edits)**: You describe a change; the AI returns a list of validated edit operations that are applied to the project. Use it for: Quick structural or text changes.
- **Library hand-off**: Generations arrive from + Add your generations or Edit in Workbench, either as a new project or appended to the current one. Use it for: Bringing in material from other studios.

## Every feature, one by one

### + Add your generations

A button in the bar above the editor opens a picker titled 'Add your generations' showing your recent generations (up to 120) as tiles with VIDEO, IMAGE or AUDIO badges. Click tiles to select them; the footer button reads 'Add to timeline' or 'Add N to timeline'. Close with the Close button.

**Why use it:** Quickest way to bring work from other studios onto the timeline.

**You need:** At least one saved generation.

**Watch out:** If you have none it says 'No generations yet. Create something in any AI studio (Image, Video, Cinema, Audio...) first.' Generations from Director, Timeline and Video Agent are not offered because those studios keep their own editors.

### Edit in Workbench hand-off

After a studio finishes a generation, its notification can offer 'Edit in Workbench', which opens the Workbench with that result ready to add. The hand-off expires after 10 minutes.

**Why use it:** Skip manual picking.

**You need:** A finished generation.

**Watch out:** Not offered for Director, Timeline, Video Agent or Workbench's own exports.

### Library: Media, Motion, Sound, Themes

Media holds your imported clips and an 'Upload from computer' drop area. Motion lists motion cards (native cards first, then demo cards by category); thumbnails are still frames and play when you hover. Sound lists project audio and BGM options, with a 'Find sounds on Freesound' link. Themes holds color palettes you can apply and save, with Import palette and Export palette. Hint: 'Click to preview, drag onto the timeline'.

**Why use it:** Everything you can add to your video lives here.

**You need:** None.

**Watch out:** Cards marked 'tunable' have editable text and style fields; other demo cards can be trimmed, sped up, frozen and transformed but not re-worded. Some Sound features (such as project audio and Freesound downloading) belong to the developer workflow and may not apply to normal use.

### Timeline

Toolbar buttons: Split (S) cuts the selected clip at the playhead, Duplicate (Ctrl/Cmd+D), Delete (Delete key), + Track (adds a track on top), Fit (zoom to fit) and a Zoom slider. Track headers let you drag to reorder, Hide track or Show track, and Delete track (asks for confirmation). Clips snap to other clips; drag the side handles to trim.

**Why use it:** Assemble and refine your edit.

**You need:** None.

**Watch out:** Clips on the same track may overlap; use more tracks for layering. Speed is a constant speed change (no speed curves).

### Properties inspector

Select a clip to edit it. Content & style shows the card's own fields (text, colors, sizes). Timing & speed has Start, Duration, Speed, In point and a restore-original-duration button. Layer has Opacity, Scale, Offset X and Offset Y. A Delete clip button is at the bottom.

**Why use it:** Precise control of each clip.

**You need:** A selected clip.

**Watch out:** With nothing selected it says 'Select a clip on the timeline to edit its text, colors, animation timing, speed and layer.'

### Edit with AI (chat)

Describe an edit such as 'Cut the intro to 2s and add a caption "Summer sale"'. The AI replies briefly and returns edit operations. These can update a clip, set card text, add, remove, split or move clips, add or remove tracks, rename the project or set its background.

The app checks every operation and applies only valid ones. It then shows a note such as '2 changes applied - Ctrl/Cmd+Z to undo' and, if some were skipped, how many. While it works it shows 'Editing...'. Suggestion buttons include 'Trim the first clip to 3 seconds', 'Add a title card at the start that says "Hello"', 'Slow the second clip down to half speed' and 'Fade the music to 40% volume'.

**Why use it:** Faster than clicking through panels for simple edits.

**You need:** Your own OpenAI key saved in Settings and a message.

**Watch out:** Messages are cut at 4,000 characters, the last 12 chat turns are sent as history, and the project must be under about 200,000 characters of data ('Project is too large for AI editing.'). The AI can only reuse media files already in your project; it is told never to invent file addresses. Speed must stay between 0.25 and 4, opacity 0 to 1, durations at least 2 frames.

### Upload from computer

Drop or choose a video, image or audio file in the Media tab ('Upload from computer' area). You can also use the top bar Upload button, or drag files onto the timeline or anywhere else in the editor. The file is stored so the clip keeps working after reload. The status text shows 'Uploading <name>...' then '<name> saved', or 'Couldn't save <name> - <reason>'.

**Why use it:** Use your own footage, pictures or music.

**You need:** A media file.

**Watch out:** Maximum sizes are 50 MB for video, 10 MB for images and 10 MB for audio. Wrong types show '<name> isn't a video, image or audio file.' Large files show '<name> is too large (max N MB for <type>).' Accepted extensions include mp4, mov, webm, m4v, mkv, ogv and 3gp (video). Images accept jpg, jpeg, png, gif, webp, svg, bmp, avif and heic. Audio accepts mp3, wav, aac, ogg, flac, m4a, opus, aiff and aif.

### Export video

The top bar Export video button renders the project to MP4 in your browser (tooltip 'Render the current project to MP4 in your browser'). It shows 'Exporting N%' with a Cancel button next to it. Then it shows 'Exported - Download again' (plus an Export again button). On failure it shows 'Export failed - Retry' or 'Export failed to start'.

The file also downloads to your computer, and the finished MP4 is uploaded to your library. The status text reads 'Saving export to your library...' and then 'Export saved to your library'.

**Why use it:** Get your finished video.

**You need:** A project with clips.

**Watch out:** Runs in your browser tab, so keep it open. If the upload fails you see 'Export downloaded - couldn't save to library (<reason>)'.

### Project tools

Project name (click to edit), Undo and Redo (Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z), Export JSON, Import (project JSON) and Reset demo (asks 'Reset to the demo project? Current content will be replaced (undoable).'). An Interface language selector offers English, Chinese and Russian. Changes autosave in your browser.

**Why use it:** Back up and manage your project.

**You need:** A project JSON for Import.

**Watch out:** Invalid files show 'Import failed: not a valid project JSON'.

### Preview player and playback controls

The centre of the editor shows a live preview of the whole project at its own size. A bar below it has a go-to-start button, Play / Pause (Space), and a timecode showing the current time and the total length. It also has a Loop checkbox and the project size and frame rate (for example 1920x1080 and 30fps).

Clicking the picture also plays or pauses. Left and Right arrow keys step one frame, and Shift plus an arrow steps ten frames. Click or drag the ruler at the top of the timeline to jump the playhead.

**Why use it:** Check timing and the look of the edit before you export.

**You need:** None.

**Watch out:** Loop is on by default. The frame-step keys and Space do nothing while you are typing in a text box.

### Preview a library item

Clicking any item in the Library (a motion card, video, image or sound) replaces the preview with just that item playing on a loop. The preview shows a 'Preview' tag, the item name, the hint 'Drag media onto the timeline to add it' and a 'Back to project' button. Audio items show a small audio player. Audio cards show 'Audio card'.

**Why use it:** Listen to or watch an item before you add it to the timeline.

**You need:** Click an item in the Library.

**Watch out:** The playback bar for the project is hidden while an item preview is open. Opening the Themes tab returns you to the project preview.

### Keyboard shortcuts

Space plays or pauses. Left and Right arrows step one frame (Shift for ten). S splits the selected clip at the playhead. Ctrl/Cmd+D duplicates the selected clip. Delete or Backspace removes it. Ctrl/Cmd+Z undoes and Shift+Ctrl/Cmd+Z redoes. The Properties panel lists the main shortcuts when nothing is selected.

**Why use it:** Edit faster without reaching for buttons.

**You need:** A selected clip for split, duplicate and delete.

**Watch out:** Shortcuts are ignored while you type in a text field, number box or drop-down.

### Themes and palette editor

The Themes tab shows Presets (the project's styles, with a tick on the active one). Next comes 'My themes' (palettes you saved). Then comes a 'Replace colors' editor with a colour swatch and HEX box for Background, Card, Text, Secondary text, Accent, Light fill and Border.

The tab also has an optional Palette name box and the buttons Save palette, Import palette (a JSON file under 64 KB) and Export palette, plus Reset preset. Palette changes apply to preview and export and can be undone. Colours you set on an individual clip win over the palette.

**Why use it:** Restyle a whole film in one place and keep palettes you like.

**You need:** A project that provides themes; a HEX colour like #RRGGBB.

**Watch out:** If the project has no themes the tab says 'This project provides no themes yet.' Saved palettes live only in this browser (up to 50: '50 palettes saved. Delete unused ones first.'). Switching presets resets the palette, and the original paper theme keeps its screenshots, so its full palette is not editable.

### Resizable panels and side tabs

The editor has the Library on the left, the preview in the middle, a right-hand panel and the timeline at the bottom. Drag the dividers to resize the library width, the right panel width or the timeline height (tooltips 'Drag to resize the library', 'Drag to resize the properties panel', 'Drag to resize the timeline'). Sizes are remembered. The right panel has two tabs, 'Inspector' (the Properties editor) and 'AI Chat'.

**Why use it:** Give the timeline or preview more room, and switch between manual and AI editing.

**You need:** None.

**Watch out:** Panels have minimum and maximum sizes, so they cannot be dragged to zero.

## How to use it

1. Open Workbench or choose Edit in Workbench from a generation notification.
2. Add media with + Add your generations or Upload from computer.
3. Add motion cards and sound by dragging from the library onto tracks.
4. Select clips and fine-tune them in Properties.
5. Trim, split and rearrange on the timeline.
6. Optionally ask Edit with AI to make changes.
7. Preview with Space.
8. Click Export video and download the MP4.

## Inputs

- **Generations from your library** (optional): Images, videos and audio you created in SmartVideo studios.
- **Uploaded files** (optional): Your own video, image or audio files.
- **OpenAI API key** (optional): Your own key, used only for the Edit with AI chat.
- **Project JSON** (optional): A saved project file.

## What you get

- A multi-track edited project (autosaved in your browser)
- An MP4 exported from your browser and saved to your library
- A project JSON file (Export JSON)
- A color palette JSON (Themes tab, Export palette)

## Example workflows

### Stitch three clips with a title

1. Open Workbench and click + Add your generations.
2. Select three video tiles and click Add 3 to timeline.
3. Open the Motion tab, preview a title card and drag it to a top track at the start.
4. Edit its text in Properties under Content & style.
5. Click Export video and download the MP4.

### Fix pacing with AI chat

1. Open Edit with AI.
2. Type 'Slow the second clip down to half speed' and send.
3. Check the note that says how many changes were applied.
4. Press Ctrl/Cmd+Z if you want to undo.

## Use cases

### Social video from AI shots

Combine several AI clips with captions and music.

1. Add your clips and an audio file.
2. Add a caption card from the Motion tab.
3. Trim to a target length and export.

**Result:** A single MP4 ready to post.

### Photo slideshow with transitions

Make images flow with transition cards.

1. Add images from your generations.
2. Place a transition card between clips.
3. Adjust durations in Properties.

**Result:** A slideshow MP4.

## Limits to know about

- **AI chat needs an OpenAI key**: Without a key, chat replies with an error message instead of editing. Workaround: Add your OpenAI key in Settings, API keys, or edit manually.
- **Large projects**: Very large projects return 'Project is too large for AI editing.' Workaround: Split work into smaller projects or edit manually.
- **Upload size limits**: Big files are refused with a too-large message. Workaround: Compress or trim the file first, or use a generation from your library.
- **Browser export**: Long or heavy projects export slowly. Workaround: Keep the tab open, close other heavy tabs, or shorten the project.

## Troubleshooting

- **I cannot change the text of a motion card** Why: Demo cards without the 'tunable' tag have no text fields. Fix: Use a native text card or a card marked tunable, or add a separate text card.
- **Clips overlap and one is hidden** Why: Upper tracks cover lower ones. Fix: Reorder tracks by dragging the handle, hide a track, or move the clip to another track.
- **The AI did not do what I asked** Why: Invalid edits are skipped. Fix: Press Ctrl/Cmd+Z, rephrase, or make the change manually.

## FAQ

**Do I need an API key?**

Only for the Edit with AI chat, which uses your own OpenAI key. Manual editing and export need no key.

**Where does my export go?**

It is rendered in your browser, offered for download, and uploaded to your library.

**What happened to CineGen Studio?**

The #/cinegen address now opens the Workbench.

**Can I undo AI edits?**

Yes. Every AI edit can be undone with Ctrl/Cmd+Z.

**How big can uploaded files be?**

Up to 50 MB for video, 10 MB for images and 10 MB for audio.

**Does my project save automatically?**

It autosaves in your browser. Use Export JSON for a backup file.

**Can I use the Workbench for Director or Video Agent output?**

Those studios keep their own editors and are not offered in the Workbench hand-off or picker. You can still upload a downloaded file from your computer.

## Tips

- Hover Motion thumbnails to see them animate.
- Use Fit to see the whole timeline.
- Use Hide track to check what is underneath.
- Use Export JSON before big experiments.
- Name your project at the top so exports are easy to find.
- Keep text on top tracks and footage underneath.
- Make AI edits one at a time so you can undo cleanly.
- Keep the tab open during export.

## Related studios

- **Timeline Editor**: Another editor with its own AI agent and chat modes. Move there when: When you want the full cut-and-export editor.
- **Library**: Your saved generations appear in the Workbench picker. Move there when: When you need to find or manage past generations.
- **Video Studio**: Creates AI video clips to edit here. Move there when: When you need new footage.
- **Image Studio**: Generate images from text or reference photos with 80+ AI models.
- **Audio Studio**: Generate music, speech and sound effects.
- **Animation Agent**: Describe an animation and the agent writes, previews and renders it as an MP4.
- **Motion Director**: Chat that plans a film from a prompt and your website using shot recipes, then lets you edit and export it.
- **Director**: AI agentic editor with 48 agents that analyse and edit an existing video through chat.
- **Content**: Your saved content: saved generations, uploads, PDFs and stock media.
