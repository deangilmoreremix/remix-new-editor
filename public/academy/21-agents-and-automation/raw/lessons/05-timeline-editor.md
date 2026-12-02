# Cut and Export a Finished Video on a Multi-Track Timeline

> Assemble clips, music and voice-over on tracks, use AI to bridge gaps, and export an MP4 or an FCPXML file for a client.

**Track:** AI Agents & Automation  
**Time:** ~45 minutes  
**Prerequisites:** None

## The Problem

A client sent interview clips, AI b-roll, music and a voice-over, and wants a tight 60 second video tomorrow. The clips come from different studios and there is a jump in the middle. You need a browser editor that trims precisely and exports.

## The Concept

- Timeline Editor (#/timeline) is the full editor; the Edit tab has the media pool, viewers, tool sidebar and tracks.
- Tools: Blade (B) splits, Ripple Trim (R) closes gaps, Roll Trim (N) moves a cut, Slip (Y) and Slide (U) shift content.
- Fill Gap, Extend, Music and Mask are AI tools in the sidebar; they may need a provider key in Settings.
- Import media files from other studios first; there is no one-click send. Keep music and voice on separate tracks.
- Export renders the active timeline at Draft 720p, Standard 1080p or High Quality 4K; Export FCPXML needs relinking after import.

## Do It

### Step 1: Create a project

Open #/timeline and click New project, type a name in the Project name box and open it. Then switch to the Edit tab, where the media pool and tracks are.

* *Example:* Client interview cut
* *You should see:* The workspace opens on the Edit tab with an empty timeline.

### Step 2: Import clips and place them on tracks

Use Import media files to bring in your clips, music and voice-over, since other studios cannot send directly. Drag the interview to track one and turn Snap on (S).

* *Example:* interview.mp4, music.mp3, voice.wav
* *You should see:* Clips sit on tracks with no accidental gaps.

### Step 3: Cut and tighten with Blade and Ripple Trim

Use Blade (B) to cut mistakes, then Ripple Trim (R) to shorten clips while later clips close the gap. Roll Trim (N) moves a cut point without changing total length.

* *You should see:* Mistakes are gone and no holes remain between clips.

### Step 4: Bridge a jump with Fill Gap

Pick the Fill Gap tool (G) at the gap between two clips and describe what should happen; it uses the surrounding frames. Empty prompts are refused, and a provider key may be needed.

* *Example:* Slow push-in on the product on the desk, same lighting
* *You should see:* Generated footage fills the gap and plays naturally.

### Step 5: Balance audio on separate tracks

Put the voice-over on its own track and lower the music's volume in the clip properties. Use Solo and Mute on each track to check every layer alone.

* *You should see:* The voice is clear over the music on each Solo check.

### Step 6: Export the MP4

Open Export, choose a Preset, Frame Rate, aspect ratio and fit, then click Render. When it finishes click Open Export and save the file from the new tab.

* *Example:* Standard 1080p, 30 fps
* *You should see:* The progress shows a file size and an 'Open Export' button.

## Launch It

- Sell the finish: clients bring raw and AI clips, you deliver a clean edit priced per project with set revisions.
- Use timeline tabs to keep a short and a long cut in one project, and export each separately.
- Offer a Draft 720p render for approvals, then the final export and FCPXML for studios finishing elsewhere.

## Exercises

- Easy: Arrange three clips with Blade and Selection. Success: the timeline plays start to finish with no gaps.
- Medium: Add music and voice-over on separate tracks and export 1080p at 30 fps. Success: both layers are audible and the voice is clear.
- Hard: Make two versions in two timeline tabs, fix a jump with Fill Gap and export an MP4 and an FCPXML. Success: both export and the fill looks natural.

---

## Reference

## What it is

Timeline Editor (#/timeline) is the full non-linear editor. It opens on a Project Manager where you create or open a project, then shows a workspace with the top tabs Elements, Spaces, Director, Edit, LLM, Export and Leads. The Edit tab is the editor itself: a media pool, a source viewer and timeline viewer, a tool sidebar (Selection, Blade, Ripple Trim, Roll Trim, Slip, Slide, Music, Fill Gap, Extend, Mask), multiple tracks with mute, solo and lock, clip properties (transform, effects, transitions, zoom, captions), keyframes, markers, snapping and multiple timeline tabs. The Export tab renders the timeline to MP4 at Draft 720p, Standard 1080p or High Quality 4K, at 24, 30 or 60 fps, and can also export an FCPXML file for Final Cut Pro, Premiere and DaVinci Resolve. A classic, older version of the editor is still reachable at #/timeline-classic and has its own AI Assistant chat with Ask, Search, Cut and Timeline modes.

**Best for:** Creators and marketers who want to assemble clips, music, voice-over and AI-generated footage on a real multi-track timeline, trim precisely, and export a finished MP4 without leaving the browser.

## When to use it

- You have several clips, images, music or voice-over and want to arrange them on tracks in order.
- You need precise trimming (ripple, roll, slip, slide) or want to split a clip at the playhead with the Blade tool.
- You want to bridge a gap between two clips with AI footage (Fill Gap) or lengthen a clip (Extend).
- You want AI-made background music that fits your video (Music Tool).
- You want to mask or isolate an object in a clip (Mask Tool).
- You want to finish with a rendered MP4 at 720p, 1080p or 4K, or hand the edit to Final Cut Pro, Premiere or DaVinci Resolve as FCPXML.

## Key features

- Project Manager home screen with New project and Project name... field
- Top tabs: Elements, Spaces, Director, Edit, LLM, Export, Leads (plus Settings)
- Multi-track timeline with Add Track, track Mute / Solo / Lock buttons
- Tool sidebar: Selection (V), Blade (B), Ripple Trim (R), Roll Trim (N), Slip (Y), Slide (U), Music, Fill Gap, Extend (E), Mask (X)
- Source viewer and Timeline viewer with playback and frame stepping
- Snap toggle (S) and Add Marker (M) in the timeline tab bar
- Multiple timeline tabs inside one project (New Timeline, Close timeline)
- Fill Gap and Extend AI generation modals
- Music generation popup and a sound effects library
- Voice-over recording at the playhead
- Audio sync and batch sync, plus a proxy toggle for smoother playback on big projects
- Link / unlink audio from video (Ctrl or Cmd + L)
- Frame Chat on the clip under the playhead (Ctrl or Cmd + Shift + Space)
- Undo and redo (Ctrl or Cmd + Z, add Shift to redo)
- Export tab with preset, frame rate, aspect ratio, fit, bitrate, master quality and optional post-export check
- FCPXML export for Final Cut Pro, Premiere and DaVinci Resolve
- Leads tab to publish an interactive version and collect leads

## Modes

- **Selection Tool (V)**: Select, move and arrange clips. Use it for: Everyday arranging.
- **Blade Tool (B)**: Cut a clip at the cursor. Use it for: Remove a mistake or split a long shot.
- **Ripple Trim (R)**: Trim a clip edge and shift later clips to close the gap. Use it for: Shorten a clip without leaving a hole.
- **Roll Trim (N)**: Move the cut point between two neighbouring clips. Use it for: Adjust where one shot hands over to the next without changing total length.
- **Slip (Y)**: Change which part of a clip is shown without moving the clip. Use it for: Find a better moment inside the same slot.
- **Slide (U)**: Move a clip while its neighbours adjust. Use it for: Reorder timing between two clips.
- **Fill Gap**: AI creates footage to bridge a gap. Use it for: Hide a jump or missing moment.
- **Extend (E)**: AI adds footage before or after a clip. Use it for: Make a shot longer.
- **Mask (X)**: Segment an object with prompts. Use it for: Isolate a subject.
- **Classic chat: Ask / Search / Cut / Timeline**: Four modes of the AI Assistant in #/timeline-classic. Use it for: Q and A, finding moments, rough cuts, pacing advice.

## Every feature, one by one

### Project Manager

When you open #/timeline you land on a Project Manager titled TIMELINE STUDIO EDITOR. You create a project with the New project button, type a name in the Project name... box, and open it. The open project is remembered in the page address (a project parameter), and a Back to Projects button in the top bar returns you to the list.

**Why use it:** Keeps each edit separate so you can come back to it later.

**You need:** A project name.

**Watch out:** Projects from the earlier build are imported once automatically. The List view, Export and Import buttons at the bottom of the Project Manager are disabled in the code.

### Edit tab - media pool and viewers

The Edit tab has a collapsible media pool on the left for your imported or generated media, a source viewer for scrubbing a single clip, and a timeline viewer that plays the whole edit. You drag media from the pool onto tracks.

**Why use it:** This is where you actually build the cut.

**You need:** Imported or generated media (video, image, audio).

**Watch out:** Preview quality depends on your computer; use the proxy toggle (tooltips: Using proxy files for playback / Using original files for playback) if playback stutters.

### Tool sidebar and shortcuts

The sidebar offers Selection Tool (V), Blade Tool (B), Ripple Trim (R), Roll Trim (N), Slip (Y), Slide (U), Music Tool (M label), Fill Gap Tool, Extend Tool (E) and Mask Tool (X). The A key switches to a track-forward selection tool. Hovering a tool shows its name and shortcut as a tooltip.

**Why use it:** Different tools make different edits fast: Blade cuts, Ripple closes gaps while trimming, Roll moves the cut point between two clips, Slip changes which part of a clip shows without moving it, Slide moves a clip between its neighbours.

**You need:** A clip on the timeline.

**Watch out:** Shortcuts do not fire while you are typing in a text box, number field or dropdown. In the code, the M label on the Music Tool is shown but the keyboard handler for M is used for Add Marker; click the Music Tool icon to be sure. Fill Gap has no shortcut label in the sidebar, although the G key selects it.

### Tracks

Each track row has a header with Lock/Unlock, Mute/Unmute and Solo/Unsolo buttons and a name you can rename. Add Track at the bottom bar adds a track; buttons Fit tracks to view and Fit timeline to view adjust zoom. The video and audio areas can be resized, and double-clicking the divider resets the split to half and half.

**Why use it:** Layer b-roll over main footage, keep music and voice on separate audio tracks, and lock tracks you do not want to disturb.

**You need:** None.

**Watch out:** There is also a Delete empty tracks action in the editor code; exact menu wording is not confirmed.

### Clip right-click menu and linking audio

Right-clicking a clip shows a menu with cut, copy and paste (shown as X, C, V shortcuts), link or unlink audio (Ctrl or Cmd + L), a Delete action (Backspace), and Send Frame to Spaces. You can also select several clips with Shift or Cmd/Ctrl click.

**Why use it:** Quick editing without hunting through panels; linking audio keeps a video clip and its sound moving together.

**You need:** One or more selected clips.

**Watch out:** Ctrl or Cmd + L only works when the selection can be linked or unlinked.

### Clip properties panel

Selecting a clip opens a properties panel with sections for transform (position, scale and similar sliders), layout, effects, transitions, zoom, captions, multicam, analyze and fade In / Out. Opacity and volume can be keyframed on a keyframe track per clip.

**Why use it:** Fine control over how each clip looks and sounds.

**You need:** A selected clip.

**Watch out:** Which sections appear depends on the clip type (video, image, audio, captions).

### Snap and Markers

The bar above the tracks has a Snap button (tooltip Snap ON or Snap OFF with shortcut S) and a Marker button (Add Marker, shortcut M). Snap pulls clips to neighbouring edges and the playhead.

**Why use it:** Keeps clips aligned with no accidental gaps; markers flag beats or notes.

**You need:** None.

**Watch out:** None confirmed.

### Multiple timelines

Timeline tabs above the tracks let you keep several edits of one project. Click the plus button (New Timeline) to add one (named Timeline 2, Timeline 3, and so on), rename by editing the tab name, and close with the Close timeline button.

**Why use it:** Try alternative cuts, a short version and a long version, without duplicating the project.

**You need:** None.

**Watch out:** Each tab is its own timeline; export always renders the active timeline.

### Fill Gap

Fill Gap asks AI to generate footage that bridges a gap between two clips, using the surrounding frames for context. You type a prompt describing what should happen in the gap and generate. Ctrl or Cmd + Enter submits, Escape closes.

**Why use it:** Smooth a jump cut or cover a missing moment without re-shooting.

**You need:** A gap between two clips and a prompt.

**Watch out:** If the prompt is empty you see 'Enter a prompt describing what should happen in this gap'. The README says it uses Kling 3.0; a provider key may be needed in Settings.

### Extend

Extend lengthens a clip before or after using an AI video model, taking a reference frame from the source clip. You describe what the extension should show.

**Why use it:** Make a shot a little longer to cover narration or a transition.

**You need:** A clip and a prompt.

**Watch out:** Empty prompt gives 'Enter a prompt describing what the extension should show'. If no frame can be read you see 'Could not extract reference frame from source clip. Try scrubbing the clip first.' The README says it supports 9 video models.

### Music Tool and sound effects

The Music Tool opens a music generation popup with genre, mood, style and tempo presets and an instrumental option (per the project README). The sidebar also has a Sound effects library button and a voice-over recorder button (Record voice-over / Stop recording) that records at the playhead.

**Why use it:** Add a soundtrack, effects or narration without leaving the editor.

**You need:** Optional: a prompt or preset choices.

**Watch out:** Microphone permission is needed for voice-over. AI music needs a configured provider.

### Mask Tool

The Mask Tool (X) opens the source viewer mask tool, which can segment an object with text, click or box prompts and preview as red overlay, white-on-black or cutout (per the README).

**Why use it:** Isolate a subject for effects or replacement.

**You need:** A clip and a prompt, click or box.

**Watch out:** Needs an AI segmentation provider; availability is not confirmed from the page code.

### Frame Chat

Pressing Ctrl or Cmd + Shift + Space opens Frame Chat on the video or image clip under the playhead. If nothing editable is under the playhead it falls back to chat-only. A separate shortcut on the same keys is also registered by the workspace for Voice Director.

**Why use it:** Ask questions about, or edit, a single frame.

**You need:** A playhead over a video or image clip (optional).

**Watch out:** Two handlers listen to the same key combination in the code; which one you see first is not confirmed.

### Import media files

In the Edit tab's media pool, the import icon button has the tooltip 'Import media files'; double-clicking empty space in the media pool also opens the import dialog. It accepts mp4, mov, avi, mkv, webm, mxf, m4v, wav, mp3, aac, flac, ogg, m4a and common image types (jpg, jpeg, png, gif, bmp, tiff, webp).

**Why use it:** Bring clips, music and voice-overs you made in other studios into the timeline.

**You need:** Files you downloaded from the other studios.

**Watch out:** File size limits are not confirmed. There is no one-click send from the other studios into this Timeline, so download the file first.

### Export tab

Export (subtitle: Render your timeline as an MP4 video) has: Preset (Draft 720p, Standard 1080p, High Quality 4K), Frame Rate (24, 30 or 60 fps, default 30), Aspect ratio, a Contain (whole picture) or Cover (fill frame) fit, Video bitrate (Auto, Compact (smaller file), Recommended, High (larger file), Custom...), a Master quality (higher default bitrate) checkbox, and a checkbox to check the finished export (duration, size, black / frozen frames, silence, peak level). Click Render to start. Progress is checked every 2 seconds. When a render finishes, the progress area shows the file size and an 'Open Export' button: it opens the finished video in a new browser tab, and you save it from there with your browser's download or Save video as option.

**Why use it:** Produces the final deliverable.

**You need:** At least one clip on the timeline.

**Watch out:** Render is disabled with the tooltip 'Add clips to the timeline first' and the hint 'Add clips to the timeline in the Edit tab before exporting.' when the timeline is empty. Default preset is Standard and default frame rate 30.

### Export FCPXML

The Export FCPXML button downloads the active timeline as an .fcpxml file for Final Cut Pro, Premiere and DaVinci Resolve.

**Why use it:** Finish the edit in a desktop editor.

**You need:** A timeline with clips.

**Watch out:** The page says: Relink the media after import.

### Leads tab

The Leads tab (Publish & collect leads) lets you publish an interactive version of the video with forms and buttons and collect leads from it. The Export tab links to it.

**Why use it:** Turn a video into a lead capture page.

**You need:** A finished timeline.

**Watch out:** Detailed Leads steps were not reviewed in depth.

### Classic editor AI Assistant chat

The classic editor at #/timeline-classic has an AI Assistant panel with four modes: Ask (questions about the project), Search (find quotes and moments; answers include clickable timestamp buttons that move the playhead), Cut (rough cut or selects shown as a table with an Apply as new timeline tab button) and Timeline (pacing and edit suggestions, each with a Do it with AI Agent button). You can @mention a clip, use skill chips (Shot List, Rough Cut, Remove Dead Space, Selects & Highlights, B-Roll Planner, Prompt Writer, Editorial Brief, Delivery Prep), press Enter to send and Shift+Enter for a new line. A token counter is shown.

**Why use it:** Get editing ideas and rough cuts from the footage's own transcript and tags.

**You need:** A message; an OpenAI key.

**Watch out:** Uses your own OpenAI key. Without it you see: 'This uses your own OpenAI key. Add it in Settings -> API keys (OpenAI API Key).' If you are signed out you may see 'Sign in to use the AI assistant.'

## How to use it

1. Open #/timeline and create a project with New project.
2. Switch to the Edit tab.
3. Add media to the media pool and drag it to tracks.
4. Trim and split clips using the sidebar tools or shortcuts.
5. Add music, effects, transitions or AI-generated fills where needed.
6. Open Export, choose Preset, Frame Rate and Aspect ratio, then click Render.

## Inputs

- **Project name**: Name typed into the Project name... box when creating a project.
- **Media (video, image, audio)**: Files or generated assets placed in the media pool and dragged onto tracks.
- **Fill Gap / Extend prompt** (optional): A text description of what the generated footage should show.
- **Export Preset** (optional): Draft (720p), Standard (1080p) or High Quality (4K).
- **Frame Rate** (optional): 24 fps, 30 fps or 60 fps.
- **Aspect ratio and fit** (optional): The frame shape of the project, with Contain (whole picture) or Cover (fill frame). The README lists 16:9, 4:3, 21:9, 1:1 and 9:16.
- **Video bitrate** (optional): Auto, Compact (smaller file), Recommended, High (larger file) or Custom... with a number box in Mbps.

## What you get

- MP4 video
- FCPXML file
- Frame images saved from clips (via Spaces)
- AI-generated clips, music and masks inside the project

## Example workflows

### Quick social cut

1. Create a project and open the Edit tab.
2. Drop two or three clips on a video track.
3. Press B and click to cut off unwanted parts, then delete them.
4. Add a music track from the Music Tool.
5. In Export, set Aspect ratio to 9:16, Preset to Standard, Frame Rate to 30.
6. Click Render and download the MP4.

### Bridge a jump cut with AI

1. Place two clips with a small gap between them.
2. Choose the Fill Gap Tool.
3. Describe what should happen in the gap and generate.
4. Play through the join and keep or undo with Ctrl or Cmd + Z.

### Hand off to a desktop editor

1. Finish the rough cut in the Edit tab.
2. Open Export and click Export FCPXML.
3. Import the file into Final Cut Pro, Premiere or DaVinci Resolve.
4. Relink the media files.

### Rough cut with the classic AI chat

1. Open #/timeline-classic with a transcribed project.
2. Switch the chat to Cut mode.
3. Ask for a 30 second highlight cut.
4. Click Apply as new timeline tab and review the result.

## Use cases

### Promo video assembly

Combine product footage, voice-over and music.

1. Import footage.
2. Arrange on tracks.
3. Record voice-over at the playhead.
4. Export 1080p.

**Result:** A finished MP4.

### Alternative versions

Make a short and long cut in one project.

1. Build the long cut.
2. Click New Timeline.
3. Copy clips into it and trim.
4. Export each timeline separately.

**Result:** Two MP4 files.

## Limits to know about

- **Empty timeline cannot be rendered**: The Render button is disabled. Workaround: Add at least one clip in the Edit tab first.
- **AI chat needs an OpenAI key**: Chat returns an error asking for the key. Workaround: Add the OpenAI API Key in Settings -> API keys.
- **Heavy projects may play back slowly**: Stuttering preview. Workaround: Turn on the proxy toggle for playback.
- **FCPXML does not carry media**: Media appears offline in the other editor. Workaround: Relink the media after import.

## Troubleshooting

- **Shortcut M does not select the Music Tool** Why: M is used for Add Marker in the timeline. Fix: Click the Music Tool in the sidebar.
- **Render finished but I cannot find the file** Why: The finished job appears in the Export tab progress area. Fix: Open the Export tab and use the download link on the latest job.
- **Cmd or Ctrl + L does nothing** Why: No linkable or unlinkable audio is selected. Fix: Select a video clip and its audio together, or right-click for the menu.
- **Edit disappeared after leaving the page** Why: You may be in a different project or timeline tab. Fix: Go back via Back to Projects, reopen the project, and check the timeline tabs.

## FAQ

**What quality can I export?**

Draft is 720p, Standard is 1080p and High Quality is 4K, at 24, 30 or 60 frames per second. The defaults are Standard and 30 fps.

**What format does it export?**

The Export tab renders an MP4 video. You can also export an FCPXML file.

**What are the keyboard shortcuts?**

Space plays or pauses, Left and Right arrows step one frame, V Selection, A track-forward select, B Blade, R Ripple Trim, N Roll Trim, Y Slip, U Slide, G Fill Gap, E Extend, X Mask, S Snap, M Add Marker, Delete or Backspace removes selected clips, Ctrl or Cmd + Z undo, add Shift for redo, Ctrl or Cmd + L link or unlink audio.

**Do I need my own key for the AI chat?**

Yes. The AI Assistant in the classic editor uses your own OpenAI key, added in Settings -> API keys as OpenAI API Key.

**Where is the older editor?**

At #/timeline-classic. It has the AI Assistant chat with Ask, Search, Cut and Timeline modes, Insert and Overwrite modes and a Snap button.

**Can I undo?**

Yes, press Ctrl or Cmd + Z. Add Shift to redo.

**Can I work on several edits in one project?**

Yes, use the plus button (New Timeline) in the timeline tab bar.

## Tips

- Turn Snap on to avoid tiny accidental gaps.
- Use markers to note beats or places to fix.
- Use Draft preset for test exports and High Quality only for the final.
- Rename timeline tabs so you remember which cut is which.
- Use the proxy toggle on large projects.
- Lock tracks you are finished with.
- Keep music, voice and effects on separate audio tracks.
- Check the aspect ratio and fit before exporting vertical or square videos.
- Enable the post-export check to catch black frames or silence.

## Related studios

- **Video Render**: Finishing and re-export of existing videos Move there when: You have one finished video and only need a trailer cut, social resize or format variants.
- **Video Studio**: Source of clips Move there when: You need new clips generated from prompts.
- **Video Tools**: Upscale, extend, translate, clean up and enhance videos, plus Recast and Motion control.
- **Director**: AI agentic editor with 48 agents that analyse and edit an existing video through chat.
- **Audio Studio**: Source of voice and music Move there when: You want a standalone voice-over or track.
- **Workbench**: Edit your generations with motion cards, sound and AI chat on a multi-track timeline.
- **Personalizer**: Build a page on a canvas and personalize it per contact with tokens.
- **Library**: Where your assets live Move there when: You want to find saved videos to edit.
- **Video Analytics & Retarget**: Seeing who watched what you published Move there when: You have published a video and want its plays, alerts and follow-up suggestions.
