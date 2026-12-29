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

Timeline Editor (#/timeline) is the full non-linear editor. It opens on a Project Manager where you create or open a project. It then shows a workspace with the top tabs Elements, Spaces, Director, Edit, LLM, Export, Publish and Analytics, plus a Settings page.

The Edit tab is the editor itself. It has a media pool, a Clip Viewer and a Timeline Viewer shown side by side, and a tool sidebar (Selection, Blade, Ripple Trim, Roll Trim, Slip, Slide, Music, Fill Gap, Extend, Mask). It also has multiple tracks with mute, solo and lock, and clip properties (transform, effects, transitions, zoom, captions). Keyframes, markers, snapping and multiple timeline tabs are included too. Windows such as Add to timeline, Add media to timeline and Fill Gap open over the whole editor area.

The Export tab renders the timeline to MP4 at Draft 720p, Standard 1080p or High Quality 4K, at 24, 30 or 60 fps. It can also export an FCPXML file for Final Cut Pro, Premiere and DaVinci Resolve.

The Publish tab (the tab that used to be called Leads) has Share & Leads, Social, Contacts and Email. Social opens the Publish to social window with its Studio tools. The Analytics tab shows plays, audience, Retarget and alerts for what you published. The older classic editor page is no longer reachable, and #/timeline-classic now opens this editor.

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
- Top tabs: Elements, Spaces, Director, Edit, LLM, Export, Publish (was Leads) and Analytics (plus Settings)
- Multi-track timeline with Add Track, track Mute / Solo / Lock buttons
- Tool sidebar: Selection (V), Blade (B), Ripple Trim (R), Roll Trim (N), Slip (Y), Slide (U), Music, Fill Gap, Extend (E), Mask (X)
- Clip Viewer and Timeline Viewer side by side (dual viewer is on by default; the button in the Timeline Viewer header switches to a single viewer), with playback and frame stepping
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
- Publish tab, Share & Leads section: publish an interactive version, get a link and collect leads
- Elements tab: characters, locations, props and vehicles with folders, continuity looks and character voices.
- Spaces sidebar and Canvas: node graph with node palette, Workflows, Models and History panels.
- Spaces Studio composer and feed: Video or Image output, Frames / References / Edit video, Versions, Liked filter.
- Spaces Sets: import splat scans, save camera angles, stand-ins, Send this angle and Shape Shot.
- Director tab: Script, Breakdown, Shotlist, Storyboard and Generate with Look Bible and Auto-sync.
- LLM tab Copilot: chat that proposes cuts with Paper Edit, Visual Preview and Create Timeline.
- Skill Builder: built-in and custom Copilot skills, Import SKILL.md.
- Assistant drawer and Voice Director available on every tab.
- Publish tab sections Social, Contacts and Email beside Share & Leads.
- Analytics tab with Analytics, Audience, Retarget and Alerts views.
- Settings page: API keys, ElevenLabs, preferences and new-timeline defaults.
- Library with Animations, Effects, Looks, Overlays & forms, Sounds, Stock & AI media, Template videos and Transitions.
- Advanced clip tools: Sync Audio, Follow subject, Speed curve, color scopes and personalization.
- Add to timeline window and Library cards: click a card or its + button to add it at the playhead; Pause, Skip and Loop cards show a caption instead of a picture.
- Animations library: verified animations, components and scene templates (including Decision Tree and NYT Graph) with category, type and aspect filters.
- Publish > Social: choose a video from Your exports, Media pool or Template videos and open the Publish to social window (Write, Thumbnail, Destinations, Review & Publish).
- Social window Studio tabs: Preview, Platforms, Optimize, Media, Batch and Plan.
- Social window Media tab: reframe, trim, compress, subtitles, on-device Captions: generate & burn in, Audio adjustment, Animated text and image Background removal.
- Social window Batch tab: prepare many files in several shapes at once, with progress, cancel and retry.
- Social window Plan tab: schedule, drafts, calendar and Automatic publishing (with a custom YouTube thumbnail when it has a public link).
- Retarget status on the Publish card, a scene hint for videos with fewer than two scenes, and Turn on Retarget for videos you already published.
- Alerts bell in full screen: the Timeline runs full screen, which hides the top bar, so a small bell sits next to the Menu tab in the top-left corner. It shows your unread count and opens the notification center (alerts, filters, quiet hours and device settings). Click Menu to bring the top bar and its own bell back.

## Modes

- **Selection Tool (V)**: Select, move and arrange clips. Use it for: Everyday arranging.
- **Blade Tool (B)**: Cut a clip at the cursor. Use it for: Remove a mistake or split a long shot.
- **Ripple Trim (R)**: Trim a clip edge and shift later clips to close the gap. Use it for: Shorten a clip without leaving a hole.
- **Roll Trim (N)**: Move the cut point between two neighboring clips. Use it for: Adjust where one shot hands over to the next without changing total length.
- **Slip (Y)**: Change which part of a clip is shown without moving the clip. Use it for: Find a better moment inside the same slot.
- **Slide (U)**: Move a clip while its neighbors adjust. Use it for: Reorder timing between two clips.
- **Fill Gap**: AI creates footage to bridge a gap. Use it for: Hide a jump or missing moment.
- **Extend (E)**: AI adds footage before or after a clip. Use it for: Make a shot longer.
- **Mask (X)**: Segment an object with prompts. Use it for: Isolate a subject.

## Every feature, one by one

### Project Manager

When you open #/timeline you land on a Project Manager titled TIMELINE STUDIO EDITOR. You create a project with the New project button, type a name in the Project name... box, and open it. The open project is remembered in the page address (a project parameter), and a Back to Projects button in the top bar returns you to the list.

**Why use it:** Keeps each edit separate so you can come back to it later.

**You need:** A project name.

**Watch out:** Projects from the earlier build are imported once automatically. The List view, Export and Import buttons at the bottom of the Project Manager are disabled in the code.

### Edit tab - media pool and viewers

The Edit tab has a collapsible media pool on the left for your imported or generated media. It also has a 'Clip Viewer' for scrubbing a single clip and a 'Timeline Viewer' that plays the whole edit. Both viewers are shown side by side by default (dual viewer).

The button in the Timeline Viewer header (tooltip 'Single viewer' or 'Dual viewer') switches between one viewer and two. On a phone-sized screen (under 768 px wide), the editor starts with a single viewer. You drag media from the pool onto tracks. Windows opened from the editor cover the whole editor area, including the banner above it. Examples are Add to timeline, Add media to timeline, Fill Gap and Extend.

**Why use it:** This is where you actually build the cut.

**You need:** Imported or generated media (video, image, audio).

**Watch out:** Preview quality depends on your computer; use the proxy toggle (tooltips: Using proxy files for playback / Using original files for playback) if playback stutters. The viewer choice is part of the editor layout, so use the header button if you prefer a single viewer.

### Tool sidebar and shortcuts

The sidebar offers Selection Tool (V), Blade Tool (B), Ripple Trim (R), Roll Trim (N), Slip (Y), Slide (U), Music Tool (M label), Fill Gap Tool, Extend Tool (E) and Mask Tool (X). The A key switches to a track-forward selection tool. Hovering a tool shows its name and shortcut as a tooltip.

**Why use it:** Different tools make different edits fast. Blade cuts. Ripple closes gaps while trimming. Roll moves the cut point between two clips. Slip changes which part of a clip shows without moving it. Slide moves a clip between its neighbors.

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

The bar above the tracks has a Snap button and a Marker button (Add Marker, shortcut M). With Snap on, clips you drag click into place against neighboring clip edges and the playhead; turn it off to place a clip freely. Marker adds a flag on the ruler at the playhead (or press M); drag a marker to move it, and remove it with its x.

**Why use it:** Keeps clips aligned with no accidental gaps; markers flag beats or notes.

**You need:** None.

**Watch out:** Click the Snap button to toggle it (the S in its tooltip is not a working shortcut). Markers have no names.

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

Frame Chat has no button: put the playhead on a video or image clip and press Ctrl or Cmd + Shift + Space. A window opens with that frame on the left, drawing tools to point at something, and a chat box on the right ('Ask anything, or describe a change…'). Ask a question about the frame or describe a change you want. With nothing editable under the playhead it opens as a chat only.

**Why use it:** Ask questions about, or edit, a single frame.

**You need:** A playhead over a video or image clip (optional).

**Watch out:** Needs your own OpenAI key to answer. The same key combination also opens Voice Director; close that with its X (or Esc) to keep Frame Chat on screen.

### Import media files

In the Edit tab's media pool, the import icon button has the tooltip 'Import media files'; double-clicking empty space in the media pool also opens the import dialog. It accepts mp4, mov, avi, mkv, webm, mxf, m4v, wav, mp3, aac, flac, ogg, m4a and common image types (jpg, jpeg, png, gif, bmp, tiff, webp).

**Why use it:** Bring clips, music and voice-overs you made in other studios into the timeline.

**You need:** Files you downloaded from the other studios.

**Watch out:** File size limits are not confirmed. There is no one-click send from the other studios into this Timeline, so download the file first.

### Export tab

Export (subtitle: Render your timeline as an MP4 video) has the following options. Preset offers Draft 720p, Standard 1080p and High Quality 4K. Frame Rate offers 24, 30 or 60 fps, with a default of 30. There is also an Aspect ratio setting and a fit option, Contain (whole picture) or Cover (fill frame).

Video bitrate offers Auto, Compact (smaller file), Recommended, High (larger file) and Custom.... A Master quality (higher default bitrate) checkbox is also available. Another checkbox checks the finished export for duration, size, black or frozen frames, silence and peak level.

Click Render to start. Progress is checked every 2 seconds. When a render finishes, the progress area shows the file size and an 'Open Export' button. The button opens the finished video in a new browser tab. You save it from there with your browser's download or Save video as option.

**Why use it:** Produces the final deliverable.

**You need:** At least one clip on the timeline.

**Watch out:** Render is disabled with the tooltip 'Add clips to the timeline first' and the hint 'Add clips to the timeline in the Edit tab before exporting.' when the timeline is empty. Default preset is Standard and default frame rate 30.

### Export FCPXML

The Export FCPXML button downloads the active timeline as an .fcpxml file. You can use it in Final Cut Pro, Premiere and DaVinci Resolve.

**Why use it:** Finish the edit in a desktop editor.

**You need:** A timeline with clips.

**Watch out:** The page says: Relink the media after import.

### Publish tab: Share & Leads

The tab that was called Leads is now labeled Publish. Its first section, 'Share & Leads', lets you publish the video and get a link. You can add a campaign name to make a tracked link, and each lead then shows where it came from in the Source column. You can also enter your business name and video name for the link. Or you can set your own domain (such as videos.yourbusiness.com) and press Save domain.

'Preview as viewer' shows the published page, and 'Open Retarget' jumps to Analytics. A video with no form is 'Plain video'. To collect leads, add a List Builder or Lead Generator from the Elements tab.

The leads table can be searched and filtered by status and date range. It can be sorted by lead score and downloaded with 'Download CSV'. Each lead has a status, tags and a private note. A 'Personal links' card is also there. Until you publish, the page shows sample data.

The Publish card also tells you about Retarget. If the timeline has fewer than two video clips, a note says Retarget needs at least two scenes. After publishing, it says 'Retarget is on for this video: follow-up suggestions appear once viewers watch it.' with an 'Open Retarget' button. If you are signed out, it says Retarget needs an account. If the connection failed, it says 'This video was published, but Retarget could not be connected to it yet.'

**Why use it:** Turn a video into a lead capture page.

**You need:** A finished timeline.

**Watch out:** Needs the video to be published first ('Publish this video to start collecting leads.'). After changes you must republish ('Republish to preview and share the link.'). The other Publish sections are Social, Contacts and Email.

### Elements tab (production library)

The Elements tab ('Your creative library') holds the characters, locations, props and vehicles of your film. The filter buttons are All, Characters, Locations, Props and Vehicles, plus List Builder and Lead Generator. These last two are web forms you can place in the video. '+ New' on them adds the form at the start of the timeline and opens it in Edit.

A folder bar creates, renames and deletes folders, and the right-click menu has 'Move to folder'. Drag over the grid to select several cards. Delete or Backspace removes them after a confirmation, and Escape clears the selection.

'New Element' opens a four-step window. Step 01 is Creative brief (production name, department, casting or design brief). Step 02 is Build reference. You can Generate from the brief, Guide with images, or Use my images, with a provider and image model choice and 'Regenerate with notes'. Step 03 is Continuity looks. 'Add scripted look' covers Wardrobe, Condition, Time / Scene or Custom states, with 'Make default' and 'Remove'. Step 04 is Approve element.

Characters also get a 'Character voice' box ('How does this character sound?') with sample dialogue, a voice design language and an ElevenLabs voice you can create or choose.

**Why use it:** Keep one recognizable identity per character, place or object so Spaces and Director reuse it consistently.

**You need:** A name and a description; images are optional for the 'Use my images' route.

**Watch out:** The default look is the one Director uses; Spaces can pick any look. The empty state reads 'Add your first element to get started'. Which generation providers are available depends on the keys set in Settings.

### Spaces tab: sidebar and Canvas

The Spaces tab ('Explore & generate') holds your generation workspaces. The left sidebar lists your spaces, with 'New space' and Open, Rename and Delete in a right-click menu. It has three tool panels. Workflows holds saved workflows, with Load into New Space, Rename and Delete. Models lets you search models. History is the third panel. A space has a switch Canvas / Studio / Sets.

Canvas is a node graph. Open the node palette, search it, and filter by All, OpenAI or MuAPI. Then pick from the groups UTILITY, TEXT / LLM, IMAGE, IMAGE EDIT, VIDEO, 3D and AUDIO. The arrow keys, Enter and Esc work in the palette. Nodes include models, prompts, music prompts, elements, file picker, groups, storyboarder, shot board, trim and asset outputs. You connect them by dragging between the dots.

A Settings button opens API Keys (fal.ai, OpenAI, kie.ai, RunPod), RunPod endpoints, CineGen Pod and Preferences. There is a Search panel ('Find nodes...') and a timeline strip with a preview at the bottom.

**Why use it:** Build repeatable chains such as prompt, image, video, then send results to the timeline.

**You need:** Provider keys for the models you use.

**Watch out:** Generation costs credits on your provider. A touch guide appears on touch screens (tap, drag, pinch, press and hold).

### Spaces: Studio composer and feed

In Studio view, the 'Generate in Studio' composer has an output type of Video or Image, a Preset, a model picker ('Search models...'), model-specific controls and a Versions counter (fewer / more versions). For video, 'Video guidance' offers Frames, References and, on models that support it, Edit video. Each model only enables the modes it can use.

Attach an image, video or audio reference with the paperclip, or type an @name to pull in an Element. References come from Elements or from your device.

Below the composer, the 'Space feed' lists your generations. It has filters All, Video, Image and Liked, card sizes S, M and L, and a List or Grid layout. Each result can be liked, downloaded, opened in a viewer or trimmed. Its prompt and settings can also be loaded back into the composer. Failed generations say 'This generation never started.'

**Why use it:** A simple prompt box and gallery for making and reviewing clips and images without building a node graph.

**You need:** A prompt and a provider key.

**Watch out:** Which modes and controls appear depends on the chosen model. 'Send to Studio' from the Canvas moves selected media or prompts here.

### Spaces: Sets (3D location scans)

The Sets view is for locations captured as splat scans. 'Import scan' adds one ('Start with a location: Import a splat scan, frame an angle, and send the shot to Studio.').

Opening a set shows a 3D viewer. You move through the scan with a navigation mode switch and rotation rings, set the lens (focal length and sensor size), and save camera angles. Further panels are Stand-ins, Floor, Scan and Detail. Stand-ins let you place and move people-sized placeholders, with Smaller and Larger. Floor offers auto-detect floor, pick floor and calibrate room scale with a known camera height. Scan offers go to start, save starting view, up axis and meters per scan unit. Detail covers scan filtering. There is also an Overhead map of cameras, marks and stand-ins.

'Send this angle' turns the framed view into a new image. You choose either 'Current view' only or 'Scene references' (background, composition, depth and stand-ins). You also choose a destination and a model, and you can add an optional prompt to improve image quality. A 'Shape Shot' dialog (with a Set picker) is also available.

**Why use it:** Keep the same room or location across many shots.

**You need:** A splat scan file.

**Watch out:** Large scans load slowly and need a capable browser; a scan that looks too small may need scale calibration.

### Director tab: Script to Generate

The Director tab ('Plan your film') walks a project through five sub-tabs: Script, Breakdown, Shotlist, Storyboard and Generate. An 'Auto-sync' switch re-runs the breakdown and shotlist after edits.

A new project starts with 'Start your script'. The options are New Screenplay, New Beat Sheet (no dialogue), Upload (.fdx, .fountain, .txt or .md), or telling the assistant your idea. Chips such as 'Short film about...' and 'Help me brainstorm...' help you start. The Script Assistant can 'Draft it' (changes appear as a diff you accept or decline) or 'Brainstorm first'.

Breakdown lists scenes and their assets. Shotlist is a board per scene with Scene event, Physical action, Style prefix, per-shot actions and 'Queue for Generate'. A shotlist can be brought in with 'Import from Claude' or a .json file. Storyboard turns each numbered multishot into a frame ('Start storyboard', 'Reference lock', Shot prompt, 'Needs retry', 'Outdated').

Generate lists clips in a rail. There you edit Prompt, Subject, Action, Location and Camera, set Seconds, and generate takes. A Look Bible (genre, film references, look notes) and a spend card (requests, tokens, spend) support the film.

**Why use it:** Plan a short film or video from words to generated shots in one place.

**You need:** A script, beat sheet or idea; Elements for characters and locations help.

**Watch out:** Uses the AI models and providers set up in Settings. 'Importing replaces existing clips, takes, and storyboard frames only in the scenes listed above.'

### LLM tab (Copilot)

The LLM tab ('Your AI workspace') is a chat Copilot that knows your project. Clips, transcripts, visual summaries and timelines are counted on its start page. You pick a model, type in 'Ask anything', or start from suggested prompts. A cloud model needs your OpenAI key ('Add your OpenAI key in Settings to use chat.'). Depending on the deployment, the tab can offer other backends. These are a local Ollama model ('Local Runtime') and the Claude, Codex or Gemini command-line tools.

The Copilot can propose cuts. Each plan shows its timeline name and summary with three views: Paper Edit, Visual Preview and Raw Plan. Buttons such as 'Create Timeline' (or create a combined timeline from several parts), 'Open in Edit' and 'Open Combined' follow.

Several things can steer the result. These are an editorial brief with Piece Type, Audience, Tone and Pacing, a Reference Timeline, and personas. The personas are Documentary Editor, Brand Storyteller, Interview Producer, Promo / Trailer Editor and Social Shortform Editor. The sidebar keeps chat history ('Delete chat'). A tab indicator shows when Copilot is thinking or a response is ready. The Skills button opens the Skill Builder.

**Why use it:** Ask questions about your footage and get rough cuts, selects and shot lists as timelines.

**You need:** A model key (or a local model) and project media.

**Watch out:** Quality depends on the project being analyzed (transcripts and visual summaries). The older classic editor and its Ask, Search, Cut and Timeline chat are no longer reachable.

### Skill Builder

On the LLM tab, the 'Skills' button opens the Skill Builder. It shows a list of built-in skills and your own. The built-in skills are shot-list, storyboard, shot-list-video, editorial-brief, rough-cut, remove-dead-space, prompt-writer, selects-highlights, b-roll-planner, delivery-prep and character-look-bible.

'New skill' lets you describe what it should do ('What should this skill do?') and have a draft written. You can edit its Description and Instructions, 'Import SKILL.md', mark it Active, 'Use in chat' or Delete it. A saved skill appears in your skills list as 'Skill saved to your skills list.'

**Why use it:** Reuse a step-by-step way of working with Copilot, such as shot lists or delivery prep.

**You need:** A description or a SKILL.md file.

**Watch out:** Built-in skills are marked Built-in.

### Assistant and Voice Director

Two buttons at the top right work on any tab. 'Assistant' (chat icon) opens a drawer titled 'Ask or assign a task'. It is for questions about this project, shot notes, coverage or what to do next. It has a model picker, 'New chat' and the placeholder 'Ask about anything on your canvas...'. It uses the same LLM list as Director.

'Voice Director' (microphone, shortcut Cmd/Ctrl+Shift+Space) opens a spoken conversation ('Talk through the scene'). You brainstorm out loud, and nothing changes until you say 'execute it' or 'apply that'. Changing the voice starts a new conversation, and 'End conversation' stops it.

**Why use it:** Get help or talk through a scene without leaving the page you are on.

**You need:** An OpenAI key and, for Voice Director, microphone permission.

**Watch out:** Without a key Voice Director says 'Add an OpenAI API key in Settings, then try Voice Director again.' The same shortcut also opens Frame Chat; see that feature.

### Publish tab: Social, Contacts and Email

Besides Share & Leads, the Publish tab has three more sections, which are remembered between visits.

Social ('Publish to social networks', 'Choose a video. You pick the networks, caption and thumbnail on the next screen.') lists videos from three sources: Your exports, Media pool and Template videos. It has a 'Search videos...' box, an Aspect ratio filter (16:9 landscape, 9:16 portrait, 1:1 square) and 'Show more'. A video that is only on your computer shows a 'Will upload' badge. Clicking a video opens the Publish to social window (see 'Publish to social window').

Contacts keeps a list of people you collect or add. It has a search box, 'Came from' and Company columns, 'Import CSV' and 'Download CSV', and a remove button.

Email ('Email your contacts') connects MailerLite with an API token and lets you choose a group. You can then email your contacts a link to the video.

**Why use it:** Get the video out and keep the people who respond.

**You need:** A rendered or imported video for Social; a published video link and a MailerLite token for Email.

**Watch out:** Social says your own video is not there until you render it in the Export tab, then it shows under 'Your exports'. Email says 'Your video is not published yet. Publish it in Share & Leads and its link fills in here, or paste any https link.' Publishing to social networks needs a MuAPI key (see 'Publish to social window').

### Publish to social window

Clicking a video in Publish > Social opens the 'Publish to social' window. The header lists the networks that accept that media. It is a four-step flow shown at the top: Write (caption and title), Thumbnail (make or pick a cover picture), Destinations (choose connected accounts) and Review & Publish. It has Back, Continue and a Step N of 4 counter.

The networks are YouTube, Instagram, TikTok, Facebook, LinkedIn, Pinterest, Threads and X. YouTube and TikTok take video only.

Beside the steps, a Studio panel has six tabs: Preview, Platforms (look-alike previews per network), Optimize, Media, Batch and Plan. Optimize shows Pre-publish checks (with a red count of errors on the tab) and Hashtags. Hashtag suggestions come from your own text and fixed niche lists, not live trends. Optimize also offers 'Rewrite, translate, summarize' using your browser's built-in AI when it has one, and Saved captions & templates. Your work is autosaved as a draft in this browser while you edit.

**Why use it:** Post one video to several networks from the editor, with checks and previews before you press Publish.

**You need:** A video, a MuAPI key in the API keys settings, and at least one connected account.

**Watch out:** Without a key it says 'No API key detected. Add your MuAPI key in Settings to use Social Publishing.' Only the basics (account, media and text) are sent for networks MuAPI documents only briefly. Drafts live in this browser only and are not synced across devices. Rewrite and translate only work in browsers with built-in AI (Chrome or Edge, experimental).

### Social window: Media tab (reframe, trim, compress, subtitles)

The Media tab of the Studio panel prepares the file before posting. The 'Media library' takes dropped, pasted or browsed images and videos (JPG, PNG, WebP, GIF, MP4, MOV, WebM). They stay on your device until you publish. 'Use' makes one the post media.

'Reframe' resizes to a platform shape. It offers Aspect ratio, Fit mode (Fill (crop) or Fit (letterbox)), and Horizontal and Vertical sliders for what to keep. 'Trim & thumbnail frame' sets Start and End. It has preset lengths, 'Trim to Ns' and 'Use frame at Ns as thumbnail'. 'Compress' has a Quality choice and shows the size before and after.

'Subtitles' imports .srt or .vtt. It lets you edit cues, shift all times, pick a position and export SRT or VTT. Results appear under 'Prepared files' with 'Use as post media' and 'Download'.

**Why use it:** Get the right shape, length and file size for each network without leaving the window.

**You need:** An image or video; videos need a browser with WebCodecs for editing.

**Watch out:** Edits make a new file and never change your original. A video hosted on another site may not be editable because of browser rules (CORS); download it and drop the file in. Only one media file can be posted per post.

### Social window: Captions, generate & burn in

Under the Media tab for a video, 'Captions: generate & burn in' writes captions on your device. Pick a Speech model (Accurate, Fast or Best accuracy, each showing its download size) and a Spoken language (or Detect language). Then press 'Generate captions'. The speech model is downloaded once and only after you agree.

The captions fill the Subtitles list, where you can edit them. Pick a Caption style (for example Word highlight, Classic subtitles, Boxed words, Karaoke or Minimal). Then press 'Burn captions into video' to make a new video with the captions in the picture. It shows progress and a Cancel button, and then the video appears under Prepared files.

**Why use it:** Make a silent-friendly video with captions without sending the audio to a server.

**You need:** A video with speech.

**Watch out:** It runs on your device and is faster with WebGPU. Without WebCodecs the browser records the video in real time, which takes as long as the video. If the caption tools cannot load it says so and offers 'Try again'. 'Burn captions into video' needs captions first.

### Social window: Audio adjustment

For a video, the 'Audio' section works on your device with Web Audio. It offers volume, fades, an equalizer and a compressor. Press 'Read audio' to see the waveform with the Peak and average level.

Then use the Volume, Low, Mid, High, Fade in and Fade out sliders. You also get a High-pass filter (Off, 80, 120 or 200 Hz) and a Compressor checkbox with a Threshold slider. A Preset menu offers Flat (no change), Clearer voice, Fuller music and Boost quiet audio. 'Play preview' plays the result, 'Download audio (WAV)' saves the sound and 'Apply to video' makes a new video with the adjusted audio.

**Why use it:** Fix quiet or boomy sound before posting.

**You need:** A video with sound.

**Watch out:** The high-pass filter reduces rumble; it is not AI noise removal. The live preview does not include fades, which are applied on download or apply. 'Apply to video' needs WebCodecs. A browser without Web Audio shows 'This browser has no Web Audio'.

### Social window: Animated text

The 'Animated text' section adds titles that move. Type the Text, pick an Animation (Fade, Slide up, Scale, Pop, Typewriter, Bounce or Reveal), a Position (Top, Middle or Bottom), Start and End seconds, a color and a size. 'Replay preview' shows it; 'Add to video' puts it in the list, and 'Burn text into video' renders a new video with every text in the list.

**Why use it:** Add a hook or call to action to a clip without opening a full editor.

**You need:** A video and the text.

**Watch out:** Rendering needs WebCodecs; without it the preview still works. Cancel stops a render.

### Social window: Background removal

The 'Background removal' section is for pictures. 'Remove background' runs on your device (nothing is uploaded) and makes a transparent PNG. After that, 'Put on colour' (choose a Background color) or 'Put on picture...' puts the cut-out on a new background. The image model is downloaded once, only after you agree.

**Why use it:** Make a clean product or profile image for a post.

**You need:** An image.

**Watch out:** It does not work on video here: for a video it says to cut out a still frame or use the Timeline editor's background removal. It needs WebGPU or WebAssembly in the browser.

### Social window: Batch tab

The Batch tab prepares many files at once. Drop or browse images and videos under 'Files'. Tick the shapes you want under 'Shapes & quality' (or press 'Match my destinations'), choose Fit and Quality, and press 'Prepare N files'.

The tab shows files x shapes = jobs and a memory limit. Then it shows a progress list with a state for each job. It offers Cancel for one job, 'Cancel all', 'Retry N not finished', 'Download all (N)' and 'Clear'. Each finished file has Download and 'Use as post media'. Images are prepared in background workers when the browser supports them, so the page stays responsive. Videos are done one at a time.

**Why use it:** Prepare a whole set of posts in all the sizes you need in one go.

**You need:** Images or videos.

**Watch out:** Files stay on your device. A post still carries one media file, so you pick one result as the post media. Without OffscreenCanvas workers the images run on the main page and the page may feel slower.

### Social window: Plan tab, automatic publishing and YouTube thumbnails

The Plan tab has 'Plan this post' (Date & time and Time zone) and 'Automatic publishing'. It also has 'Drafts', which are saved automatically, with Duplicate, Duplicate to platform, Delete, Bulk schedule and Clone campaign +7d. Other parts are a 'Calendar' (day, week or month, where you can drag a post to another day), a 'Publishing queue' and 'Notifications' ('Enable notifications'). Saving a draft only reminds you at the planned time.

For 'Automatic publishing', you sign in, tick the consent box and press 'Turn on'. SmartVideo then keeps your MuAPI key encrypted on the server, so that 'Publish automatically at the time above' posts even if your browser is closed. 'Turn off & delete my key' removes the key and cancels waiting jobs. 'Publishing history' lists each job with Cancel, Retry or 'Schedule again'.

If you chose a custom YouTube thumbnail, an automatic post sets it after the video is live. This works only when the thumbnail has a public link. A thumbnail that exists only on your device is left out with a note ('The YouTube thumbnail is only on this device, so it is not applied to the automatic post. Set it in YouTube Studio.'). A thumbnail that fails does not make the post fail. The drafts keep saving while you are offline ('Offline — drafts keep saving locally; publishing needs a connection').

**Why use it:** Line up posts in advance and have them published for you.

**You need:** An account, your MuAPI key in the API keys settings, a future date and time.

**Watch out:** The post is sent exactly as prepared when you schedule it; to change it, cancel and schedule again. The history shows no views or reach. Whether the app sends a push alert when it is closed was not confirmed: the window says its alerts only fire while the app is open. YouTube thumbnails must be JPEG or PNG under 2 MB and need a verified channel, and the history does not report whether the thumbnail was set.

### Caption Studio window

Caption Studio is the free on-device captions window opened by the Captions buttons in the studios. It is not a button inside this editor's tabs. A finished Timeline export is listed in its 'Your videos' for as long as the page is open.

In Caption Studio you generate captions with a speech model in your browser. You fix words by clicking a word to jump to it or double-clicking to fix its spelling. You also pick a caption look.

Newer controls include a Weight menu and a 'Weight motion' menu (None, Light > bold (spoken word) or Bold > light (spoken word)), so the spoken word changes weight. There are 'Frame' buttons (Back one frame, Forward one frame), and the , and . keys or the arrow keys also step. An 'Original' and 'Captioned' switch appears once a render exists. A step strip shows Read audio, Speech model, Transcribe and Finish while transcribing. It shows Prepare, Render and Finalize while rendering.

**Why use it:** Add burned-in captions to a finished video without credits.

**You need:** A video.

**Watch out:** Frame stepping assumes 30 fps. The window also has a light color scheme, but no screen in this app was found to turn it on. This editor's own clip captions section is a separate feature.

### Analytics tab and Retarget

The Analytics tab ('Plays, audience & alerts') shows what happened after you published. It has four views. Analytics shows plays, watch time, retention, buttons and forms. Audience is the second view. Retarget shows retarget suggestions. Alerts lets you choose which alerts you get, browser push and quiet hours for your whole account. A Retarget button in the header opens the Retarget view from any tab.

Before a video is published or measured, a labeled sample is shown. 'Open Publish & Leads' takes you to publishing. When you are signed in, an overview of all your published videos sits at the top. It has 'Add a video from elsewhere', where you upload a file or paste a direct video link, with optional sections. It also has 'Videos without Retarget', where 'Turn on Retarget' connects a video you published earlier. Links to video pages such as YouTube or Vimeo are refused with 'That is a video page, not a video file.' Details are in the Video Analytics & Retarget guide.

**Why use it:** See who watched and decide what to send next.

**You need:** A published video; an account for Audience, Retarget and Alerts.

**Watch out:** Without an account you only see Analytics ('Audience, Retarget and Alerts need an account'). If the data cannot load it says 'Analytics is not available for this project yet'.

### Settings page

The gear button at the top right opens app Settings. Press it again to return. Sections include API Keys (fal.ai, OpenAI, kie.ai, RunPod and others), ElevenLabs, and Preferences.

Preferences cover the default transcription engine ('On your device (Whisper)' or a cloud option), Auto visual indexing and 'Analyze new imports automatically'. They also cover Background Vision Model, Cut Vision Model, Max Concurrent Vision Jobs and 'Reduce animations'. Defaults for new timelines can be set for Resolution (HD, Full HD, 2K, 4K), Frame Rate and Aspect Ratio. A RunPod area can create a GPU pod. It shows the steps: validate accounts, create GPU pod, download models, load models and ready.

**Why use it:** Add the keys the AI features need and set defaults once.

**You need:** Your own provider keys.

**Watch out:** GPU pod setup is only for people with a RunPod account.

### Library and Add to timeline browsers

In the Edit tab's left panel, a 'Library' tab sits beside 'Media'. Its categories are Animations, Effects, Looks, Overlays & forms, Sounds, Stock & AI media, Template videos and Transitions. There is one search box ('Search animations, templates, videos, sounds...'). A button opens the full 'Add to timeline' window with previews. Its tabs are All, Animations, Motion graphics, Overlays & forms, End screens & connect forms, Template videos, Landing pages, Personalized layouts and My presets. Some tabs only show when that feature is available.

Hover a card to play its preview. Clicking a card puts it at the playhead. So does the + button at the bottom right of the card (tooltip 'Add to the timeline'). The Pause, Skip and Loop cards under Overlays & forms draw nothing in the editor, so they show a caption instead of a picture. The captions are 'Pauses the video here', 'Skips this section' and 'Repeats this section'. Overlays & forms includes Lead Generator and List Builder designs and end screens.

Stock & AI media opens the 'Add media to timeline' window. Its header tabs are Pexels videos, Pexels images, Pixabay videos and Pixabay images. AI videos and AI images are the first two pills, and AI is the default. There are also category pills with topic refinements, and a search box. For AI, you describe the clip or picture. Then you pick aspect ratio, length, resolution or quality and press Generate. Picking a result adds it at the playhead.

The Sound library has a 'Search sounds...' box. Template videos can be filtered by aspect ratio, type, clip length and logo. A new empty timeline shows 'Start your video' with three options: Add your video, Pick a template video, or Make a video for me.

**Why use it:** Add ready-made animations, stock footage, sounds and AI clips without leaving the timeline.

**You need:** None for stock; a provider key for AI generation.

**Watch out:** Stock footage comes from Pexels and Pixabay. Anything you make in Spaces, Studio or Director also appears in Stock & AI media. Pause, Skip and Loop only act on the published link, not in the editor preview.

### Animations library (HyperFrames)

The Animations category of the Library (and the Animations tab of the Add to timeline window) opens 'Choose an animation'. It is a library of ready-made animated blocks, components and scene templates. The count is shown as 'N animations'.

You can filter by group (Lower thirds, Titles & text, Social & UI, Data & charts, Code, Transitions, Backgrounds & effects, plus Scenes, Primitives, Compositions and more). You can also filter by Type (Animation, Component, Scene template) and by aspect ratio (16:9 landscape, 9:16 portrait, 1:1 square). Or you can search with 'Search animations...'. Each card shows its length, shape and a 'slower export' note when it renders slowly. The 'Auto-play previews' checkbox turns scrolling previews on or off. Clicking a card adds the animation to the overlay lane at the playhead and selects it, so you can edit its fields.

Recent additions include two scene templates, Decision Tree (animated flowchart) and NYT Graph (editorial data chart). They also include eight blocks: AI Answer Rank, AI Chat Reveal, App Showcase, Beat Freeze Cut, Dolly Zoom (Vertigo Shot), Code Scroll To Line, Gooey Split and Share-Sheet Carousel.

**Why use it:** Add polished animated titles, charts, UI mock-ups and camera moves without building them by hand.

**You need:** A clip position on the timeline; no key.

**Watch out:** Only animations that were checked against their original are listed. In NYT Graph the chart numbers are fixed sample data, and in Code Scroll To Line the code body and in App Showcase the calendar and labels cannot be edited. Gooey Split has no editable text. The library entry can be switched off in a browser for testing; saved animations keep playing.

### Advanced clip tools

Several tools open as dialogs from the Edit tab. The clip right-click menu has 'Sync Audio'. There you choose Video (source) and Audio (target), plus optional scratch audio. The media pool has a batch version that matches videos to audio files ('Keep (muted)', Replace).

In the clip properties, the Zoom section has 'Follow subject'. You drag a box around a subject, set Minimum confidence and Zoom amount, and then press 'Apply follow zoom'. It can also pin the subject to the center. Speed ramps open a 'Speed curve' editor with presets, points and 'Apply curve'. The Effects section has a color scopes toggle and a plugin pack library ('Install from URL'). Keyframe easing opens a curve editor.

For personalized videos, 'Preview as' picks a contact. The Personalization panel offers 'Add at playhead', 'Check contacts' and 'Make all Video Ready'.

**Why use it:** Fine control for syncing sound, following subjects, retiming and personalizing.

**You need:** Clips on the timeline.

**Watch out:** Follow subject only works on video clips. 'Make all Video Ready' uses your OpenAI key. Exact menu placement of each tool was not verified.

### AI Assistant chat

The Assistant is a chat drawer inside the Timeline Editor. Click the chat-bubble button in the top bar (Open AI assistant) to open it. Then type in the box that says 'Ask about anything on your canvas…' and press Cmd or Ctrl + Enter, or the send button. It can look at your project and propose edits such as trimming, reordering and adding titles. You approve or undo each change.

**Why use it:** Get editing help in plain words without hunting through panels.

**You need:** A message; an OpenAI key.

**Watch out:** Uses your own OpenAI key. Until you add it in Settings the send button stays disabled and the drawer tells you to add your OpenAI key.

### Lower thirds

A Lower Thirds overlay puts a name and title bar over your video. Add it from the Add to timeline window (Overlays & forms, then Lower Thirds) or the Add button on the overlay lane. In its settings panel, set the Start and End seconds, pick a template (such as Classic Bar or Split Bar), and type the Name and the Title. Use the Style tab for the font and colors. You can also choose an in and out animation. Animated titles and lower thirds are also in the Library under Animations.

**Why use it:** Introduce a speaker or label a scene without cutting away from the video.

**You need:** A name and a title. Personalization tokens can be inserted into both.

**Watch out:** It shows only between its Start and End times.

### Lead generator

A Lead Generator overlay puts an opt-in form inside the video. Pick one of the form designs in the Add to timeline window (Overlays & forms). Then edit it in its settings panel.

The panel has these parts. Text covers the headline, sub-title, button text and the message after the form is sent. Design is a preview. Styles covers colors and fonts. Fields offers up to five form boxes. Pointer is another part. Integrations takes Facebook Pixel, Google Analytics 4 and TikTok Pixel IDs. Google Tag Manager is not supported, because a container can run any script on the shared site. A Tag Manager ID you saved earlier is ignored.

Start and End set when it appears. A trigger setting lets it show at its place on the timeline, at the end of the video or when the viewer pauses. Leads collected from a published video are listed under Form Leads.

**Why use it:** Collect names and emails from people while they watch, without sending them to another page.

**You need:** A headline, the button text and the fields you want to ask for.

**Watch out:** In the editor you see a preview; collecting real leads needs the video to be published.

### List builder

A List Builder overlay is an email gate at the very start of the video. Viewers fill in the form before the video plays. Add it from Overlays & forms in the Add to timeline window.

Its settings panel has Text (the caption above the boxes, the play button text and the success message), Design, Styles, Fields (the form boxes, required), Pointer and Integrations. Options include requiring viewers to fill it out before the video plays, a skip button, a consent checkbox and an A/B test with a second version of the caption and button.

**Why use it:** Grow an email list: every viewer joins before they watch.

**You need:** The caption, the button text and which fields to require (an email box at minimum).

**Watch out:** It sits at the start of the timeline and a video has one list builder.

### Captions

In the Clip properties panel (open it with Show inspector), the Captions group creates and styles captions for the selected clip. Choose the spoken language and the speech model, import an SRT file, edit the text of each cue, pick a caption preset and style, translate an SRT, and export the captions as SRT or VTT. The captions appear on their own Captions lane on the timeline.

**Why use it:** Make the video watchable with the sound off and accessible to more people.

**You need:** A clip with speech to transcribe, or an SRT file to import.

**Watch out:** Automatic transcription needs a speech model (in the cloud or on your device), which may need a key or a model download. Importing an SRT needs neither.

### Overlays and interactive add-ons

Besides lower thirds, lead forms and list builders, the Add to timeline window offers several more items. These are a call-to-action button (click to call), Smart Text, Text Mask, Image, Personalized Image, Stickers, a Wrapper (background) and Studio Design.

It also offers the interactive add-ons Pause, Skip, Loop, Hotspot and Choose your path. Each one opens a settings panel with Start and End times and its own fields. Examples are the button text, the pause message, or the question and its choices.

**Why use it:** Make the video interactive and guide viewers to act.

**You need:** The text, link or choices for each add-on.

**Watch out:** Some add-ons, such as Pause and Choose your path, change how the published video plays; they are previewed, not enforced, in the editor.

### Library

The Library tab on the left holds Animations (titles, lower thirds and call-outs), Effects, Transitions, Looks (color LUTs), Overlays and forms, Template videos, Sounds and Stock and AI media. Clicking a category opens the Add to timeline window on it: hover a card to preview it and click it to place it at the playhead.

**Why use it:** Add polish quickly from ready-made animations, effects, looks and sounds.

**You need:** None. Search is optional.

**Watch out:** Template videos and stock media need an internet connection, and AI generation needs a MuAPI key.

### Alerts bell in full screen

The Timeline editor opens full screen, so the app's top bar, and the alerts bell in it, are hidden. A small bell now sits beside the Menu tab in the top-left corner (after it on a phone). It shows how many alerts are unread and opens the same notification center as the top bar's bell.

From there you can read, archive and filter alerts, and open Settings for toasts, sound, vibration and do-not-disturb. The bell appears only while you are signed in and while the top bar is hidden; with the top bar showing, use its own bell.

**Why use it:** See new leads, hot prospects and finished jobs without leaving the editor.

**You need:** None. Sign in to see it.

**Watch out:** It is hidden while you are signed out. Other full screen studios show the same bell.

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

### Rough cut with the LLM tab Copilot

1. Open the LLM tab in a project whose media has been analyzed.
2. Ask for a 30 second highlight cut.
3. Look at the plan in Paper Edit or Visual Preview.
4. Press Create Timeline, then Open in Edit to review the result.

### Post a finished video to social networks

1. Render the timeline in the Export tab.
2. Open the Publish tab and choose Social.
3. Click the video under Your exports.
4. Optionally use the Media tab to burn in captions or adjust the audio.
5. Go through Write, Thumbnail and Destinations, then press Publish on Review & Publish.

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

Space plays or pauses. The Left and Right arrows step one frame. The tool keys are V for Selection, A for track-forward select, B for Blade, R for Ripple Trim and N for Roll Trim. Y is Slip, U is Slide, G is Fill Gap, E is Extend and X is Mask. S turns on Snap and M adds a marker. Delete or Backspace removes selected clips. Ctrl or Cmd + Z is undo, and adding Shift gives redo. Ctrl or Cmd + L links or unlinks audio.

**Do I need my own key for the AI chat?**

Yes. The AI chat in the LLM tab uses your own OpenAI key, added in Settings -> API keys as OpenAI API Key, unless you use a local model.

**Is the older editor still available?**

No. #/timeline-classic now opens this editor. Its AI chat is replaced by the LLM tab (Copilot).

**Can I undo?**

Yes, press Ctrl or Cmd + Z. Add Shift to redo.

**Can I work on several edits in one project?**

Yes, use the plus button (New Timeline) in the timeline tab bar.

**Where do I post my video to social networks?**

Open the Publish tab, choose Social, pick a video (render it in the Export tab first so it shows under Your exports) and the Publish to social window opens. You need a MuAPI key in the API keys settings and a connected account.

**Can I add captions or change the sound before posting?**

Yes, in the Publish to social window open the Media tab: 'Captions: generate & burn in' and 'Audio' run on your device, and 'Animated text' adds moving titles. Picture background removal is there too, but not for video.

**Why are there two viewers in the Edit tab?**

The Clip Viewer shows the clip you picked and the Timeline Viewer plays the whole edit. Dual viewer is on by default; use the button in the Timeline Viewer header to switch to a single viewer.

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
- **Personalizer**: Make a video for each business in four guided steps, with help on every control.
- **Library**: Where your assets live Move there when: You want to find saved videos to edit.
- **Video Analytics & Retarget**: Seeing who watched what you published Move there when: You have published a video and want its plays, alerts and follow-up suggestions.
