// [remix] Help content for the Timeline Studio Editor. Not part of CineGen: this is the text behind the hover cards
// (name -> what it is -> how to use it). Entries are looked up by the control's label (title / aria-label / button text).

import { AREA_ENTRIES, AREA_CLIPS } from './entries';

export interface HelpEntry {
  /** Feature name shown as the card heading. */
  name: string;
  /** One line shown immediately. */
  summary: string;
  /** Full definition: what it does. */
  what: string;
  /** Step-by-step: how to use it. */
  how: string[];
  /** Keyboard shortcut, if there is one. */
  shortcut?: string;
  /** Id of a Timeline Editor demo clip (src/data/timelineClips.json, served from /timeline-demo/<id>.mp4) shown in the expanded card. */
  video?: string;
}

const e = (name: string, summary: string, what: string, how: string[], shortcut?: string): HelpEntry => ({ name, summary, what, how, shortcut });

/** Exact labels (lower-case, shortcut suffix removed). */
/** Structural elements without a text label, matched by CSS selector. */
export const SELECTOR_HELP: Array<[string, string | ((el: Element) => string)]> = [
  ['.timeline-bottom-bar__zoom-slider', (el) => (el.parentElement && el.parentElement.querySelectorAll('.timeline-bottom-bar__zoom-slider')[0] === el ? 'track height' : 'timeline zoom')],
  ['.clip-card', 'timeline clip'],
  ['.timeline-tabs__tab', 'timeline tab'],
  ['.timeline-editor__ruler-row', 'timeline ruler'],
  ['.track-row__label-text', 'track name'],
  ['.mp__asset-item', 'media pool item'],
  ['.library-panel .cc-resource-card', 'library item'],
  ['.pm-titlebar__title', 'project manager'],
];

export const HELP: Record<string, HelpEntry> = {
  // ── Edit tools (left rail) ───────────────────────────────────────────────
  'selection tool': e('Selection tool', 'Select, move and trim clips.',
    'The default tool. Click a clip to select it, drag it to move it along the timeline or to another track, and drag its left or right edge to trim it. Shift-click or drag a box to select several clips at once.',
    ['Click a clip to select it (its properties open in the inspector).', 'Drag the clip body to move it; drag an edge to trim in or out.', 'Press Delete to remove the selection.'], 'V'),
  'blade tool': e('Blade tool', 'Cut a clip in two.',
    'Splits a clip at the point you click, leaving two separate clips. Nothing is deleted, so you can still trim either half back out.',
    ['Choose the Blade tool (or press B).', 'Hover over a clip: a line shows where the cut will land.', 'Click to cut. Press V to go back to the Selection tool.'], 'B'),
  'ripple trim': e('Ripple trim', 'Trim a clip and close the gap automatically.',
    'Trimming a clip edge normally leaves a gap. With ripple trim, every clip after the edit shifts left or right so the timeline stays gap-free.',
    ['Choose Ripple trim (or press R).', 'Drag the edge of a clip.', 'Clips after it on the track move with the edge, keeping the sequence tight.'], 'R'),
  'roll trim': e('Roll trim', 'Move the cut point between two clips.',
    'Changes where one clip ends and the next begins without changing the total length of the timeline. One clip gets shorter while its neighbour gets longer by the same amount.',
    ['Choose Roll trim (or press N).', 'Drag the cut between two touching clips left or right.', 'The overall timeline length stays the same.'], 'N'),
  'slip': e('Slip', 'Change which part of a clip shows, without moving it.',
    'Keeps the clip in the same place and the same length, but shifts the footage inside it. Use it to pick a different moment of the shot while the edit stays put.',
    ['Choose Slip (or press Y).', 'Drag inside a clip left or right.', 'The clip keeps its position and duration; only the visible part of the source changes.'], 'Y'),
  'slide': e('Slide', 'Move a clip while its neighbours absorb the change.',
    'Moves a clip earlier or later on the timeline. The clip before it gets shorter or longer and the clip after it adjusts, so the overall length does not change.',
    ['Choose Slide (or press U).', 'Drag the clip left or right.', 'The neighbouring clips trim to fill the space; the footage inside the clip is unchanged.'], 'U'),
  'music tool': e('Music tool', 'Generate AI music for a stretch of the timeline.',
    'Drag across an audio track to mark where music should go. A placeholder appears; click it to open the music generator, choose genre, mood, style and tempo (or describe it), and generate a track that fits that length. Needs your MuAPI key in Settings.',
    ['Choose the Music tool.', 'Drag a range on an audio track.', 'Click "Click to Generate" on the placeholder, set genre/mood/style/tempo or write a prompt.', 'Turn on "Analyze Video" to base the music on the footage, then press Generate.']),
  'fill gap tool': e('Fill Gap tool', 'Generate AI footage to bridge a gap between two clips.',
    'Finds the empty space between two clips on a video track and creates a new clip that transitions from the last frame of the left clip to the first frame of the right clip. Needs your MuAPI key in Settings.',
    ['Choose the Fill Gap tool (or press G).', 'Hover over a gap on a video track: a "Fill Gap" tile appears.', 'Click the gap, then click "Generate AI Fill" on the placeholder.', 'Describe what should happen in the gap and press Generate.'], 'G'),
  'extend tool': e('Extend tool', 'Make a clip longer with AI-generated footage.',
    'Continues a clip past its last frame (or before its first frame) by generating new video that picks up from that frame, up to 10 seconds at a time. Needs your MuAPI key in Settings.',
    ['Choose the Extend tool (or press E).', 'Drag from the end (or start) of a clip into empty space.', 'Click "Generate Extension" on the placeholder.', 'Pick a model, describe what should happen next and press Generate.'], 'E'),
  'mask tool': e('Mask tool', 'Cut a subject out of a clip.',
    'Opens the clip in the source viewer with an on-device segmentation tool. Mark the subject with text, a click or a box, preview the mask on the current frame, then track it across the whole clip and insert the result on the timeline.',
    ['Choose the Mask tool (or press X) with a clip selected.', 'Pick Text, Click or Box and mark the subject.', 'Preview the mask on the current frame.', 'Press "Track Clip" to follow it through the clip, then "Insert Clip".'], 'X'),
  'sound effects library': e('Sound effects library', 'Browse and add ready-made sounds.',
    'Opens a searchable library of sound effects grouped by category. Preview any sound and add it to the timeline at the playhead.',
    ['Open the library and search or pick a category.', 'Press the play button on a sound to hear it.', 'Press Add to place it on an audio track at the playhead.']),
  'ai & stock media (pexels, pixabay)': e('AI & stock media', 'Generate AI media or add free stock footage and photos.',
    'Opens a browser with AI-generated videos and images first, then free Pexels and Pixabay videos and photos, organised into categories. Click a result to place it on the timeline at the playhead. AI generation needs your MuAPI key in Settings.',
    ['Open the browser and pick AI videos, AI images, or a Pexels / Pixabay tab.', 'Choose a group and category, or search (stock) or describe it (AI).', 'Click a card to add it at the playhead; for AI press Generate first.']),
  'ai and stock media': e('AI & stock media', 'Generate AI media or add free stock footage and photos.',
    'Opens a browser with AI-generated videos and images first, then free Pexels and Pixabay videos and photos, organised into categories. Click a result to place it on the timeline at the playhead. AI generation needs your MuAPI key in Settings.',
    ['Open the browser and pick AI videos, AI images, or a Pexels / Pixabay tab.', 'Choose a group and category, or search (stock) or describe it (AI).', 'Click a card to add it at the playhead; for AI press Generate first.']),
  'image quality': e('Image quality', 'Size of the AI image.', 'Standard is 1024 px on the long side; HD is 1536 px and Max is 2048 px. Larger images take a little longer.', ['Pick a size before pressing Generate.']),
  'video resolution': e('Video resolution', 'Resolution of the AI video.', '480p is fastest, 720p is the default and 1080p gives the sharpest result.', ['Pick a resolution before pressing Generate.']),
  'video length': e('Video length', 'Length of the AI video.', 'Choose 5, 8 or 10 seconds. Longer clips take longer to generate.', ['Pick a length before pressing Generate.']),
  'load more': e('Load more', 'Show more results.', 'Fetches the next page of Pexels or Pixabay results for the current search.', ['Press the button at the bottom of the results.']),
  'close media browser': e('Close media browser', 'Close the AI & stock media browser.', 'Hides the media browser without adding anything.', ['Press the button or Esc.']),
  'record a voice-over at the playhead': e('Record voice-over', 'Record your microphone straight onto the timeline.',
    'Records from your microphone and places the recording on an audio track starting at the playhead. Your browser will ask for microphone permission the first time.',
    ['Move the playhead to where the voice-over should start.', 'Press the microphone button and allow microphone access.', 'Speak, then press it again (it shows "Stop recording") to finish.']),
  'stop recording': e('Stop recording', 'Finish the voice-over and add it to the timeline.', 'Stops the microphone recording and places the audio clip on the timeline where you started.', ['Press the button again to stop.']),

  // ── Transport / viewer ───────────────────────────────────────────────────
  'play': e('Play', 'Play the timeline from the playhead.', 'Starts playback of the timeline at the current position.', ['Press the button or the Space bar.'], 'Space'),
  'pause': e('Pause', 'Pause playback.', 'Stops playback and leaves the playhead where it is.', ['Press the button or the Space bar again.'], 'Space'),
  'go to start': e('Go to start', 'Jump to the beginning of the timeline.', 'Moves the playhead to 00:00:00:00.', ['Press the button.']),
  'go to end': e('Go to end', 'Jump to the end of the timeline.', 'Moves the playhead to the end of the last clip.', ['Press the button.']),
  'step back': e('Step back', 'Move back one frame.', 'Moves the playhead back a single frame, useful for exact cuts.', ['Press the button, or use the Left arrow key.']),
  'step forward': e('Step forward', 'Move forward one frame.', 'Moves the playhead forward a single frame, useful for exact cuts.', ['Press the button, or use the Right arrow key.']),
  'dual viewer': e('Dual viewer', 'Show a source viewer next to the timeline viewer.', 'Splits the preview into two: the Clip Viewer (the raw source of whichever clip or asset you opened) and the Timeline Viewer (the edited result). Handy for choosing In and Out points and for the Mask tool.',
    ['Press the button, or double-click a clip or a media-pool item.', 'Press it again ("Single viewer") to return to one viewer.']),
  'single viewer': e('Single viewer', 'Show only the timeline viewer.', 'Hides the source viewer so the timeline preview uses the full width.', ['Press the button.']),
  'show inspector': e('Inspector', 'Open the properties panel for the selected clip.', 'The side panel with every setting of the selected clip: speed, opacity, volume, flip, position and scale, keyframes, transitions, effects, colour looks (LUTs), captions and more.',
    ['Select a clip on the timeline.', 'Press the button to show or hide the panel.', 'Change any value; the preview updates immediately.']),
  'hide inspector': e('Inspector', 'Close the properties panel.', 'Hides the side panel so the viewer is larger.', ['Press the button.']),

  // ── Media pool ───────────────────────────────────────────────────────────
  'import media files': e('Import media', 'Add video, audio or images to the project.', 'Opens a file picker. Imported files appear in the media pool and can be dragged onto the timeline. They stay in your browser; nothing is uploaded unless you use an AI tool that needs it.',
    ['Press the button and choose files (you can pick several).', 'Drag an asset from the media pool onto a track.']),
  'add video (upload, drag and drop, or link)': e('Add video', 'Bring in a customer\'s video.', 'Opens one place to add a video by choosing a file, dragging it in, or pasting a link to the video file. It lands in the media pool.',
    ['Press Add video.', 'Drop a file, click to browse, or paste a direct link (.mp4, .mov, .webm) and press Add link.', 'Drag the new asset from the media pool onto a track.']),
  'add video': e('Add video', 'Bring in a customer\'s video.', 'Opens one place to add a video by choosing a file, dragging it in, or pasting a link to the video file. It lands in the media pool.',
    ['Press Add video.', 'Drop a file, click to browse, or paste a direct link (.mp4, .mov, .webm) and press Add link.', 'Drag the new asset from the media pool onto a track.']),
  'new folder': e('New folder', 'Group assets in a folder.', 'Creates a folder in the media pool so large projects stay organised.', ['Press the button and name the folder.', 'Drag assets into it.']),
  'delete selected item': e('Delete from media pool', 'Remove the selected asset.', 'Removes the selected asset (or folder) from the media pool. Clips already on the timeline that use it are affected, so check before deleting.', ['Select an asset in the pool.', 'Press the button.']),
  'sort by': e('Sort', 'Choose how the media pool is ordered.', 'Orders assets by date, name or type.', ['Open the menu and choose a sort order.']),
  'thumbnail size': e('Thumbnail size', 'Make media-pool thumbnails bigger or smaller.', 'Slides the size of the thumbnails in the grid view.', ['Drag the slider.']),
  'grid view': e('Grid view', 'Show assets as thumbnails.', 'Displays the media pool as a grid of thumbnails.', ['Press the button.']),
  'list view': e('List view', 'Show assets as a list.', 'Displays the media pool as rows with name, type and duration.', ['Press the button.']),
  'compact': e('Compact / Full', 'Shrink or expand the media pool.', 'Toggles between a compact media pool and a full-height one.', ['Press the button.']),
  'search assets...': e('Search assets', 'Find a clip by name.', 'Filters the media pool as you type.', ['Click the box and type part of a name.']),
  'search landing pages': e('Search landing pages', 'Find a landing page design by name.', 'Filters the landing page designs in the Landing pages tab as you type, by name or description.', ['Click the box and type part of a name, like "navy" or "restaurant".', 'Click a design to open it with your video in it.']),

  // ── Timeline bar & tracks ────────────────────────────────────────────────
  'new timeline': e('New timeline', 'Add another timeline to the project.', 'Creates an empty timeline in a new tab. A project can hold several versions or sequences.', ['Press the + button next to the timeline name.', 'Switch between timelines with the tabs.']),
  'link audio': e('Link audio', 'Make a video and its audio move together.', 'Links the selected video clip to the selected audio clip, so dragging, trimming or deleting one carries the other.', ['Select the video, then Shift-click its audio.', 'Right-click and choose Link Audio (Ctrl or Cmd + L).'], 'Ctrl+L'),
  'unlink audio': e('Unlink audio', 'Let a video and its audio move separately.', 'Breaks the link between a video clip and its audio, so you can move or trim either one on its own.', ['Select the video, then Shift-click its audio.', 'Right-click and choose Unlink Audio (Ctrl or Cmd + L).'], 'Ctrl+L'),
  'snap': e('Snap', 'Make clips stick to edges and the playhead.', 'When on, clips and edits snap to nearby clip edges, markers and the playhead so things line up exactly. Turn it off for free placement.', ['Press the button to turn snapping on or off.'], 'S'),
  // ── Stage 1: source marks, insert / overwrite, groups, compound clips, speed ramps, shuttle ─────────────
  'mark in': e('Mark in', 'Set where the part you want starts.', 'Marks the start of the range of this source clip that Insert and Overwrite will use. Without marks the whole clip is used.', ['Open a clip from the media pool in the Clip Viewer.', 'Move to the first frame you want.', 'Press I or the button.'], 'I'),
  'mark out': e('Mark out', 'Set where the part you want ends.', 'Marks the end of the range of this source clip that Insert and Overwrite will use.', ['Move to the last frame you want.', 'Press O or the button.'], 'O'),
  'clear in and out': e('Clear marks', 'Forget the marked range.', 'Removes the in and out marks so the whole source clip is used again.', ['Press the button or Alt+X.'], 'Alt+X'),
  'insert at the playhead and ripple': e('Insert', 'Put the marked range in at the playhead and push the rest later.', 'Cuts the timeline at the playhead on every unlocked track, places the marked range there (with its audio) and moves everything after it later, so nothing is overwritten.', ['Mark in and out on a media-pool clip.', 'Move the timeline playhead to where it should go.', 'Press Insert or the comma key.'], ','),
  'overwrite at the playhead': e('Overwrite', 'Put the marked range in at the playhead, replacing what is there.', 'Places the marked range at the playhead and replaces whatever is underneath it on that track. Nothing moves and the timeline length does not change unless the new clip runs past the end.', ['Mark in and out on a media-pool clip.', 'Move the timeline playhead to where it should go.', 'Press Overwrite or the full stop key.'], '.'),
  // [remix] Stage 4: media tools (audio, scenes, media health)
  'media tools': e('Media tools', 'Master volume, meters, EQ, scene browser and media health.', 'Opens a panel with three tabs: Audio (master volume, stereo meters, a pitch shift and a 6-band EQ for the selected clip), Scenes (find cuts in a video, browse and search scenes, step frames) and Media health (browser support, missing media, proxies, running jobs).', ['Press Media tools at the bottom right.', 'Pick a tab.']),
  'close media tools': e('Close', 'Close the media tools panel.', 'Hides the panel. Running jobs keep going and can be cancelled from the Media health tab.', ['Press the cross.']),
  'master volume': e('Master volume', 'Overall loudness of everything you hear and export.', 'Multiplies every clip and track volume. It applies to playback and to the exported file (0 to 100%).', ['Drag the slider.']),
  'stereo level meters': e('Level meters', 'Left and right output level in dBFS.', 'Shows the peak level of the master output while the timeline plays. The white tick holds the recent peak. Keep peaks below 0 dBFS (red) to avoid clipping.', ['Press play and watch the bars.']),
  'pitch in semitones': e('Pitch (semitones)', 'Raise or lower the selected clip\'s pitch in half steps.', 'Shifts the sound up or down by whole semitones, from -12 to +12 (one octave each way), without changing how long it plays. +12 doubles the frequency, -12 halves it. Heard live in the preview and baked into the exported file.', ['Select a clip.', 'Drag the slider.', 'Press Reset pitch to go back to normal.']),
  'pitch fine tune in cents': e('Pitch (cents)', 'Fine-tune the pitch in hundredths of a semitone.', 'Adds -100 to +100 cents on top of the semitones, for example to match an instrument that is slightly out of tune. The duration does not change.', ['Select a clip.', 'Drag the slider.']),
  'narration text': e('Narration text', 'The words the local voice will speak.', 'Generated on this computer with the downloaded Kokoro model; long text is split into sentences. The result is a normal WAV audio file added to the media pool and to the timeline at the playhead.', ['Download the model once.', 'Type the narration.', 'Press Generate and add at playhead.']),
  'voice': e('Voice', 'Which Kokoro voice reads the narration.', 'American and British, female and male voices. Quality differs per voice; Heart and Bella are the best graded.', ['Pick a voice before generating.']),
  'spoken language': e('Spoken language', 'The language spoken in the clip.', 'Auto-detect works for most clips. Pick a language to make Whisper transcribe in it; English-only models accept English only.', ['Pick a language before Generate captions.']),
  'speech model': e('Speech model', 'Which downloaded Whisper model transcribes the clip.', 'Best installed picks the most accurate model you have downloaded. Models are managed in Media tools > Local AI, where each one shows its size and licence.', ['Download a model in Media tools > Local AI first.', 'Pick one here or leave it on best installed.']),
  'speech speed': e('Speech speed', 'How fast the voice speaks.', 'A factor from 0.5 (slow) to 1.5 (fast); 1 is natural.', ['Type a number.']),
  'music prompt': e('Music prompt', 'Describe the music to generate.', 'A short text such as "calm lo-fi piano with soft drums". Uses the MusicGen model, which is licensed for non-commercial use only and stays disabled until you confirm that.', ['Confirm non-commercial use and download the model.', 'Describe the music.', 'Set the length.']),
  'music length seconds': e('Music length', 'How many seconds of music to make.', 'Between 2 and 30 seconds. Longer takes proportionally longer to generate on this computer.', ['Type the length in seconds.']),
  'eq preset': e('EQ preset', 'Start the 6-band EQ from a preset.', 'Fills the six bands (low cut, low, low-mid, high-mid, high shelf, high cut) with a typical setting such as Voice clarity or De-mud. You can fine-tune every band afterwards.', ['Select a clip.', 'Pick a preset.', 'Adjust bands if needed.']),
  'video to scan': e('Video to scan', 'Choose the video to find scenes in.', 'Lists the videos of the media pool. Detect scenes scans the chosen one.', ['Pick a video.', 'Press Detect scenes.']),
  'lower finds more cuts': e('Sensitivity', 'How easily a change counts as a cut.', 'Lower values find more cuts (including softer ones), higher values only hard cuts.', ['Drag the slider before pressing Detect scenes.']),
  'search scenes': e('Search scenes', 'Find scenes by name, tag, time or length.', 'Type words to match names and tags, tag:word for tags only, a time such as 0:12 for the scene containing it, or >3 / <3 for scenes longer / shorter than that many seconds.', ['Type in the box.']),
  'index scenes for visual search': e('Index for visual search', 'Prepare scene thumbnails so you can search by what is in the picture.', 'Runs the downloaded CLIP model on each scene thumbnail on this device. After indexing, typing a description in the search box ranks scenes by visual match.', ['Download CLIP in Media tools > Local AI.', 'Press the button once per set of scenes.', 'Type a description in the search box.']),
  'caption scenes with local ai': e('Caption scenes', 'Write a short description of each scene.', 'Runs the downloaded small vision-language model on each scene thumbnail on this device; the sentence is saved with the scene and is searchable.', ['Download SmolVLM in Media tools > Local AI.', 'Press the button and wait; it can be cancelled.']),
  'cancel local ai task': e('Cancel', 'Stop the running local AI task.', 'Stops indexing or captioning right away; scenes already processed keep their results.', ['Press the button.']),
  'download model': e('Download model', 'Start downloading a local AI model.', 'Shows the model\'s size, source and licence first. Nothing is downloaded until you accept.', ['Press Download.', 'Read the licence and size.', 'Press Accept licence and download.']),
  'accept licence and download': e('Accept licence and download', 'Agree to the licence and download the model.', 'Downloads the model from its source into this browser\'s storage. You can cancel while it downloads and delete it afterwards.', ['Press the button.']),
  'cancel consent': e('Not now', 'Do not download the model.', 'Closes the licence prompt without downloading anything.', ['Press the button.']),
  'cancel model download': e('Cancel download', 'Stop downloading the model.', 'Stops the download and removes any partly downloaded files.', ['Press the button.']),
  'delete model': e('Delete model', 'Remove the downloaded model from this browser.', 'Frees the storage the model used. You will be asked to accept its licence again if you download it later.', ['Press the button.']),
  'cancel transcription': e('Cancel transcription', 'Stop generating captions.', 'Stops the on-device speech recognition right away; nothing is added to the clip.', ['Press the button while transcribing.']),
  'download progress': e('Download progress', 'How much of the model has downloaded.', 'Fills as the model files arrive from the source.', ['Watch the bar.']),
  'scene name': e('Scene name', 'Rename the scene.', 'The name is saved with the scene and is searchable.', ['Type a new name.']),
  'scene tags': e('Scene tags', 'Add searchable tags to the scene.', 'Comma separated words you can find again with the search box (tag:word).', ['Type tags separated by commas.']),
  'previous frame': e('Previous frame', 'Step back one frame.', 'Moves the frame inspector one frame back, using the clip\'s real frame rate.', ['Press the button.']),
  'next frame': e('Next frame', 'Step forward one frame.', 'Moves the frame inspector one frame forward, using the clip\'s real frame rate.', ['Press the button.']),
  'scrub scene': e('Scrub scene', 'Move through the scene.', 'Drag to look at any frame of the scene; the arrows step single frames.', ['Drag the slider.']),
  'clip tools': e('Clip tools', 'Group, nest and speed-ramp the selected clips.', 'A small toolbar for working with several clips at once: group them, nest them into one compound clip, or ramp the speed of a clip.', ['Select one or more clips on the timeline.', 'Use a button.']),
  'group selected clips': e('Group', 'Make the selected clips move and delete together.', 'Clips in a group are selected together, so moving or deleting one moves or deletes all of them. Cutting or trimming a clip does not affect the others.', ['Select two or more clips.', 'Press Group or Ctrl+G.'], 'Ctrl+G'),
  'ungroup': e('Ungroup', 'Release grouped clips.', 'Removes the group so the clips can be moved and deleted on their own again.', ['Select a grouped clip.', 'Press Ungroup or Ctrl+Shift+G.'], 'Ctrl+Shift+G'),
  'nest selected clips into a compound clip': e('Nest', 'Turn the selected clips into one compound clip.', 'Wraps the selected clips into a single clip on the timeline. It plays and exports exactly like the clips inside it, and Expand puts them back.', ['Select the clips.', 'Press Nest or Ctrl+Alt+G.'], 'Ctrl+Alt+G'),
  'expand a compound clip': e('Expand', 'Open a compound clip back into its clips.', 'Replaces the compound clip with the clips that were nested inside it, at the same times.', ['Select the compound clip.', 'Press Expand or Ctrl+Alt+Shift+G.'], 'Ctrl+Alt+Shift+G'),
  'speed ramp': e('Speed ramp', 'Change speed along a clip.', 'Cuts the selected clip into short pieces whose speeds follow a ramp (for example slow down, or slow dip), so playback and export both show the change. Undo restores the original clip.', ['Select a clip.', 'Choose a ramp from the list.']),
  'j k l shuttle': e('J K L shuttle', 'Play forward, backward and stop with the keyboard.', 'L plays forward (press again for 2x, 4x, 8x), J plays backward, K stops. Hold K and press J or L to step one frame. Backward and 8x are shown by moving the playhead, without sound.', ['Press L, J or K with the timeline focused.']),
  // ── Stage 11: speed curve, crash recovery ─────────────
  'speed curve': e('Speed curve', 'Draw the speed of a clip as a curve.', 'A graph of speed along the clip. Drag points up for faster and down for slower, double-click to add or remove points, and shape each segment with the curve editor. Apply cuts the clip into short pieces that follow the curve, so playback and export match. Undo restores the clip.', ['Select a clip.', 'Press Speed curve.', 'Shape the curve and press Apply curve.']),
  'close speed curve': e('Close', 'Close the speed curve.', 'Closes the speed curve window without changing the clip.', ['Press the button.']),
  'speed curve preset': e('Speed curve preset', 'Start from a ready-made curve.', 'Replaces the graph with a typical curve such as a slow-motion hero moment. You can keep editing it.', ['Pick a preset.']),
  'point speed': e('Point speed', 'Speed at the selected point.', 'The playback speed at the selected point of the curve (1 is normal, 0.5 half speed, 2 double).', ['Type a number between 0.1 and 8.']),
  'edit the easing between this point and the next': e('Segment curve', 'Shape the change between two points.', 'Opens the curve editor for the segment that starts at the selected point: presets, a draggable bezier or a spring.', ['Select a point.', 'Press Segment curve.']),
  'pieces': e('Pieces', 'How finely the curve is cut.', 'More pieces follow the curve more smoothly but make more clips on the timeline. The total duration is exact either way.', ['Drag the slider.']),
  'edit a speed curve for the selected clip (bezier easing per segment)': e('Speed curve', 'Draw the speed of a clip as a curve.', 'Opens the speed curve editor for the selected clip.', ['Select a clip.', 'Press the button.']),
  'recover unsaved changes': e('Recover unsaved changes', 'Bring back edits that were not saved.', 'The editor closed before the last edits reached the saved project. Recover applies them to the project (you can undo it), Discard throws them away.', ['Press Recover or Discard.']),
  'output format': e('Output format', 'Choose the file type of the export.', 'Video: MP4, MOV, MKV (H.264 with AAC) or WebM (VP9 with Opus). Audio only: WAV and FLAC (lossless), MP3, AAC or Ogg (Opus). Audio-only files contain the timeline sound mix. Formats this browser cannot write are greyed out.', ['Open the Export tab.', 'Pick a format.', 'Press Render.']),
  'lift the in-out range (delete it and leave a gap)': e('Lift', 'Delete the in-out range and leave a gap.', 'Removes everything between the timeline In and Out points on unlocked tracks. Clips after the range stay where they are. Undo restores it.', ['Set In and Out.', 'Press Lift.']),
  'extract the in-out range (delete it and close the gap)': e('Extract', 'Delete the in-out range and close the gap.', 'Removes everything between the timeline In and Out points on unlocked tracks and moves the later clips earlier by the length of the range. Markers inside the range are removed. Undo restores it.', ['Set In and Out.', 'Press Extract.']),
  // ── Stage 2: keyframes, curves, motion modifiers, Lottie ─────────────
  "clear this property's keyframes (keeps the value at the playhead)": e('Clear keyframes', 'Remove all keys of this property.', 'Deletes every keyframe of the property and keeps the value it has at the playhead as its fixed value.', ['Pick the clip.', 'Press the cross next to the property.']),
  'while on, changing a property records a keyframe at the playhead': e('Auto-key', 'Record keyframes while you edit.', 'With auto-key on, moving a property slider creates or updates a keyframe at the playhead instead of changing the fixed value. A property that already has keys always works this way.', ['Turn Auto-key on.', 'Move the playhead.', 'Change position, scale, rotation, opacity, crop or an effect value.']),
  'animate an effect parameter': e('Animate an effect parameter', 'Add keyframes to an effect slider.', 'Lists the sliders of the effects on this clip. Picking one adds a keyframe at the playhead so the value can change over time.', ['Add an effect to the clip first.', 'Choose the parameter.', 'Move the playhead and change its value.']),
  'shake seed': e('Shake seed', 'Pick a different shake pattern.', 'The shake motion is a fixed pattern for each seed, so the preview and the export move identically. A different number gives a different pattern.', ['Add a Shake motion.', 'Type another seed.']),
  'add motion modifier': e('Add motion', 'Add drift, sway, breathing, spin or shake.', 'Adds a procedural motion on top of the clip without changing its keyframes. It is calculated from the time, so the export matches the preview. Remove it any time to get the original back.', ['Choose a motion.', 'Set Intensity and Speed.', 'Turn it Off or press the cross to undo it.']),
  'curve editor': e('Curve editor', 'Shape how a keyframe eases into the next.', 'Shows the easing curve of the selected key. Pick a preset, drag the two handles to make a cubic-bezier curve, or use Spring for a bouncy settle.', ['Select a key in the dopesheet.', 'Press Curve.', 'Choose a preset, drag the handles, or set spring values.']),
  'close curve editor': e('Close curve editor', 'Hide the curve editor.', 'Closes the easing curve panel. The curve stays as set.', ['Press the cross.']),
  'easing preset': e('Easing preset', 'Choose a ready-made easing.', 'Linear, ease in, ease out, ease in-out, cubic versions, overshoot and hold. The curve applies between the selected key and the next.', ['Select a key.', 'Open Curve.', 'Pick a preset.']),
  'dopesheet': e('Dopesheet', 'See and move all keyframes of the clip.', 'One row per animated property with a diamond for each keyframe. Click a diamond to select it, drag to retime it, or click a row to move the playhead.', ['Press Dopesheet.', 'Click or drag a diamond.', 'Use Delete key to remove the selected one.']),
  'lottie speed': e('Lottie speed', 'Play the animation faster or slower.', 'Changes the playback rate of this Lottie sticker in the preview and in the export.', ['Select the Lottie sticker.', 'Move the Speed slider.']),
  'add marker': e('Add marker', 'Drop a flag at the playhead.', 'Places a marker on the ruler at the current position to remember a spot (a beat, a cut, a note).', ['Move the playhead.', 'Press the button or M.'], 'M'),
  'add one track': e('Add one track', 'Choose a single video or audio track to add.', 'Add Track adds a video and an audio track together. This menu adds just one of them.', ['Press the arrow and choose Video track or Audio track.']),
  'video track': e('Video track', 'Add one video track.', 'A new layer above the other video tracks. Clips, images and animations placed here appear over lower tracks.', ['Choose it from the arrow beside Add Track.']),
  'audio track': e('Audio track', 'Add one audio track.', 'A new lane for music, voice and sound effects. Audio tracks mix together.', ['Choose it from the arrow beside Add Track.']),
  'add track': e('Add track', 'Add a new video or audio track.', 'Adds another layer. Higher video tracks appear on top of lower ones; audio tracks mix together.', ['Press the button and choose video or audio.']),
  'lock track': e('Lock track', 'Protect a track from edits.', 'A locked track cannot be moved, trimmed or cut, so you cannot damage it by accident.', ['Press the lock icon on the track header. Press again to unlock.']),
  'mute': e('Mute track', 'Silence a track.', 'Turns the track’s audio (or hides it for video) without deleting anything.', ['Press M on the track header. Press again to restore.']),
  'solo': e('Solo track', 'Hear only this track.', 'Mutes every other track so you can focus on one.', ['Press S on the track header. Press again to restore everything.']),
  'remove': e('Remove', 'Delete this item.', 'Removes the track, switch or item this button belongs to.', ['Press the button. Use Undo if it was a mistake.']),
  'fit tracks to view': e('Fit tracks to view', 'Resize track height to fit the screen.', 'Adjusts the height of the tracks so all of them are visible without scrolling.', ['Press the button.']),
  'fit timeline to view': e('Fit timeline to view', 'Zoom the whole timeline into view.', 'Changes the horizontal zoom so the full length of the timeline fits on screen.', ['Press the button.']),
  'add an overlay at the playhead': e('Add overlay', 'Place a form, button or motion graphic over the video.', 'Overlays are interactive or graphic elements drawn on top of the picture: call-to-action buttons, lead forms, end screens, motion-graphics templates and more. They have their own lane under the ruler.',
    ['Move the playhead to where it should appear.', 'Press "+ Add" in the Overlays lane header and choose a card.', 'Edit its text and style in the inspector; drag it on the lane to time it.']),
  'add to timeline': e('Add to timeline', 'Open the window with everything you can add.', 'One window for animations, motion graphics, overlays and forms (lead form, call-to-action, text, stickers, lower thirds) and end screens with connect forms. Every card shows a preview and plays it when you hover.',
    ['Move the playhead to where it should appear.', 'Press "+ Add" in the Overlays lane header.', 'Pick a tab or use All and search, hover a card to preview it, then click the card or its + button.']),
  'add to timeline: animations, motion graphics, overlays, forms and end screens': e('Add to timeline', 'Open the window with everything you can add.', 'One window for animations, motion graphics, overlays and forms and end screens, each with a live preview.', ['Press the button, then click a card or its + to place it at the playhead.']),
  'open the add to timeline window: every animation, motion graphic, overlay, form and end screen with previews': e('Browse everything', 'Open the Add to timeline window.', 'Opens the larger window that lists every animation, motion graphic, overlay, form and end screen with playable previews and search.', ['Press the button, then click a card or its + to add it at the playhead.']),
  'search motion graphics': e('Search motion graphics', 'Filter the motion graphics.', 'Narrows the motion graphics to those whose name, description or category contains what you type.', ['Type a word and the list updates as you type.']),
  'motion graphics categories': e('Motion graphics categories', 'Browse motion graphics by kind.', 'Each chip shows one category with its count. All shows every motion graphic.', ['Press a chip to filter the list.']),
  'quality check': e('Quality check', 'Check the project before you render.', 'Reads the real timeline and every audio, picture and video file it uses, and lists raw {{placeholders}}, missing files, narration that overlaps or runs past the video, silent or clipped narration, estimated word timing and any paid AI service contacted. Listen and check compares what the voice actually says with the script (it asks before downloading the speech recogniser). Each problem has a button that fixes it.', ['Press the tick button in the Overlays lane header.', 'Read the failures first, then press the button next to a problem to fix it.', 'Press Listen and check on a narration clip to hear it checked against its script.']),
  'quality check: raw placeholders, missing files, narration timing and overlaps, paid services': e('Quality check', 'Check the project before you render.', 'Reads the real timeline and every audio, picture and video file it uses, and lists raw {{placeholders}}, missing files, narration that overlaps or runs past the video, silent or clipped narration, estimated word timing and any paid AI service contacted. Each problem has a button that fixes it.', ['Press the tick button in the Overlays lane header.', 'Read the failures first, then press the button next to a problem to fix it.']),
  'smart speech': e('Smart Speech', 'Make personalized speech.', 'Opens the Smart Speech window to turn text into a voiceover (with personalization tokens) and place it on an audio track at the playhead.', ['Press the microphone button in the Overlays lane header.', 'Write the line, choose a voice and add it.']),
  'preview as contact': e('Preview as', 'Choose whose details the preview shows.', 'Smart Text, Personalized Images and Studio designs are filled in for one contact at a time. Pick a contact from the Personalization Studio to see their name, company and picture on the video; "No contact" shows the {{tokens}} as chips. It only changes the preview: exports and links are made per contact in the Export tab.', ['Make contacts in the Personalize window (button on the Overlays lane).', 'Pick one here.']),
  'make all video ready': e('Make all Video Ready', "Clean up every contact's picture this video uses.", "Runs the image finder's cleanup (background removal, fixes and a quality check) on each contact's picture for the slots your Personalized Images use, one after the other, so every contact's video looks right. Each picture is a paid AI call on your own OpenAI key. Pictures that need a human look are listed afterwards.", ['Add a Personalized Image and make some contacts.', 'Press the button and let it run.', 'Open the Personalize window\'s image finder for any it could not finish.']),
  'preset name': e('Preset name', 'Name this overlay look.', 'The name shown for the saved preset in the Add to timeline window (My presets tab). Presets are kept in this browser and can be added to any project.', ['Type a short name, for example "Gold headline".', 'Press Enter or Save. Find it under Add to timeline, My presets.']),
  'smart speech: personalized speech': e('Smart Speech', 'Make personalized speech.', 'Opens the Smart Speech window to turn text into a voiceover and place it on an audio track at the playhead.', ['Press the button, write the line, choose a voice and add it.']),
  'template generator': e('Template Generator', 'Generate a templated video from a prompt.', 'Opens the Template Generator wizard, which builds a composition (clips, text and overlays) from your idea and your media.', ['Press the sparkle button in the Overlays lane header.', 'Follow the steps and confirm to apply it to the timeline.']),
  'template generator: generate a templated video from a prompt': e('Template Generator', 'Generate a templated video from a prompt.', 'Opens the Template Generator wizard, which builds a composition from your idea and your media.', ['Press the button and follow the steps.']),
  'personalization': e('Personalization', 'Personalize the video for each contact.', 'Opens the Personalization hub, where one video becomes many versions that use each contact\'s name, image or details.', ['Press the person button in the Overlays lane header.', 'Choose how to personalize and import your contacts.']),
  'personalization: personalize the video for each contact': e('Personalization', 'Personalize the video for each contact.', 'Opens the Personalization hub, where one video becomes many versions for your contacts.', ['Press the button and choose how to personalize.']),
  'remove clip': e('Remove clip', 'Take this clip off the timeline.', 'Deletes the clip from the timeline. The original file stays in the media pool, so you can drag it back in. Works for video, audio, images and generated placeholders.', ['Press the × on the clip (it shows on hover and while the clip is selected), or select it and press Delete.', 'Use Undo (Ctrl/Cmd + Z) to bring it back.']),
  'remove marker': e('Remove marker', 'Delete this marker.', 'Removes the marker flag from the ruler. It does not change any clips.', ['Press the × beside the flag, or right-click the marker and choose Remove.']),
  'remove overlay': e('Remove overlay', 'Take this overlay off the timeline.', 'Deletes the overlay (lead form, button, graphic, motion template or end screen) from the timeline and the video. Use Undo to bring it back.', ['Press the × on its block, or select it and press Delete.']),
  'remove caption': e('Remove caption', 'Delete this caption.', 'Removes this single caption line from the clip. The other captions are not affected. Use Undo to bring it back.', ['Press the × on the caption block, or select it and press Delete.']),
  'overlays: forms and buttons drawn over the video': e('Overlay lane', 'Timing for forms, buttons and graphics.', 'This lane shows every overlay as a block. Drag a block to change when it appears, drag its edges to change how long it stays, and click it to edit it.', ['Click a block to select it.', 'Drag to move, drag the edges to resize.']),

  // ── Library (left panel) ─────────────────────────────────────────────────
  'media': e('Media', 'Your imported and generated files.', 'Shows the media pool: the videos, audio and images in this project, ready to drag onto the timeline.', ['Press Media to go back to your files.']),
  'library': e('Library', 'Everything you can add besides your own media.', 'One place for animated graphics, effects, transitions, colour looks, overlays and forms (lead generator, buttons, text, stickers, end screens) and sound effects. Click an item to add or apply it.', ['Press Library, pick a category, optionally search.', 'Click an item: overlays, animations and sounds go in at the playhead; effects and looks apply to the selected clip; transitions go on the cut after the selected clip.']),
  'search the library': e('Search the library', 'Find anything you can add.', 'Searches animations, overlays, end screens, template videos, sounds, effects, looks and transitions at once and shows pictures of the matches, grouped by category. Press a category to search only inside it.', ['Click the box and type.', 'Click a result to open it in the big preview window; press its + to add it at the playhead.']),
  'library animations': e('Animations', 'Animated titles, lower thirds and call-outs.', 'Ready-made motion graphics. Adding one puts it on the Overlays lane at the playhead, and its text, colours and numbers can be edited in the panel on the right.', ['Open Animations and click one.', 'Edit its fields on the right; drag its block on the Overlays lane to retime it.']),
  'library effects': e('Effects', 'Visual effects for a clip.', 'Blur, glow, glitch, grain and more. Select a clip on the timeline first, then click an effect to add it; adjust its sliders in the inspector.', ['Select a clip.', 'Open Effects and click one.']),
  'library transitions': e('Transitions', 'Change how one clip becomes the next.', 'Wipes, dissolves, glitches and more. Select a clip that has another clip after it, then click a transition to put it on that cut. The two clips need spare footage at the cut.', ['Select the first clip of the cut.', 'Open Transitions and click one.']),
  'library looks': e('Looks', 'Colour grades (LUTs) for a clip.', 'Applies a colour look to the selected clip. Adjust its intensity in the inspector, or import your own .cube file there.', ['Select a clip.', 'Open Looks and click one.']),
  'library overlays': e('Overlays & forms', 'Lead forms, buttons, text, stickers, end screens.', 'Interactive and graphic elements drawn over the video: lead generator, list builder, call-to-action button, smart text, images, stickers, backgrounds, lower thirds, and end-screen and connect-form templates. Each goes on the Overlays lane at the playhead and has a × to remove it.', ['Open Overlays & forms and click one.', 'Edit it in the panel on the right.']),
  'library videos': e('Template videos', 'Ready-made AI video clips.', 'Opens the template video browser: hundreds of ready-made AI video clips by category (Sci-Fi, Food & Drink, Product reveals and more) with live previews. Clicking one adds it to a video track at the playhead as a normal clip with its audio.', ['Open Template videos and press Browse template videos.', 'Pick a category, then click a card.']),
  'start your video': e('Start your video', 'Three ways to begin a new project.', 'A blank project shows these big buttons: add your own video, start from a ready-made template video, or let the Template Generator build a first version for you. This screen goes away as soon as something is on the timeline.', ['Pick one of the three.', 'Then add animations, overlays and sounds from the Library on the left.']),
  'find a setting': e('Find a setting', 'Jump to a clip setting by name.', 'Type a word like speed, blur, captions or volume. Only the settings that match stay visible, and their groups open. Clear the box to see everything again.', ['Click the box and type.', 'Clear it to go back to the groups.']),
  'library sounds': e('Sounds', 'Sound effects.', 'A library of short sound effects. Preview with the play button and press Add to place one on an audio track at the playhead.', ['Open Sounds, press ▶ to listen, then Add.']),
  'library stock': e('Stock & AI media', 'Free stock and AI clips.', 'Opens the Stock & AI media browser: free Pexels and Pixabay photos and videos, or generate a clip with AI. Whatever you pick is added to the timeline with its real pictures.', ['Open Stock & AI media and press Open Stock & AI media.', 'Search, then click a result to add it at the playhead.']),
  'phone number to call': e('Phone number', 'The number the button calls.', 'The phone number a Call button or connect form will dial, with area code. You can change it later in the panel on the right.', ['Type the number, then press Add.']),
  'add sound to timeline': e('Add sound', 'Place this sound at the playhead.', 'Adds the sound effect to an audio track starting at the playhead.', ['Move the playhead, then press Add.']),
  'preview sound': e('Preview sound', 'Listen before you add it.', 'Plays or stops a preview of this sound.', ['Press the button.']),
  'animations': e('Animations', 'Add a ready-made animation over your video.', 'Browse 267 animations (lower thirds, titles, charts, scenes and more). Click one to place it at the playhead, then edit its text, colours and timing in the panel on the right.', ['Pick a group, optionally search, then click a card.']),
  'search animations': e('Search animations', 'Find an animation by name.', 'Filters the cards by name or description.', ['Type in the box; clear it to see everything again.']),
  'template videos': e('Template videos', 'Add a ready-made AI video clip to your timeline.', 'Browse ready-made AI video clips by category (cinematic, commercial, social, action, animation, fashion, VFX). Clicking one places it at the playhead as a normal video clip, with its audio, ready to trim, layer overlays over, or export.', ['Pick a category, then a subcategory.', 'Hover a card to see it play; click it to add it at the playhead.']),
  'template video categories': e('Template video categories', 'Browse the template videos by what they show.', 'Drama, Fantasy, Food & Drink, Chases, Music & Dance and more, each with a clip count that follows your other filters.', ['Click a category to show only its clips; choose All to see everything.']),
  'video type': e('Video type', 'Filter by the broad kind of clip.', 'Action, Animation, Cinema, Commercial, Fashion, Social or VFX. Works together with the category chips.', ['Choose a type; choose All types to see everything.']),
  'search template videos': e('Search template videos', 'Find a clip by name or category.', 'Filters the cards by name, category, subcategory or original title.', ['Type in the box; clear it to see everything again.']),
  'logo filter': e('Logo filter', 'Show clips with or without a visible logo.', 'Every template video is labeled No logo (reviewed: no visible logo, watermark or credit) or Has logo (a platform watermark, badge, caption credit or in-scene brand text is visible).', ['Choose No logo for clean footage you can use as-is.', 'Choose All clips to see everything.']),
  'clip length': e('Clip length', 'Only show clips of a certain length.', 'Filters the template videos by how long they are, from up to 10 seconds to over 30 seconds.', ['Choose a length range; choose Any length to see all clips.']),
  'collapse overlays': e('Collapse overlays', 'Shrink the Overlays track.', 'Shows every overlay as one compact row so the timeline has more room. Expand it again to see each overlay on its own row with its preview and text.', ['Press the arrow next to Overlays.']),
  'expand overlays': e('Expand overlays', 'Show each overlay on its own row.', 'Overlays that overlap in time are stacked on separate rows, and each block shows its preview or text.', ['Press the arrow next to Overlays.']),
  'drag to move': e('Move animation', 'Drag the animation to a new place in the picture.', 'Drag the Move handle on the video to reposition the selected animation. The Placement fields on the right show the same values.', ['Select the animation.', 'Drag the Move handle on the video.']),
  'drag to resize': e('Resize animation', 'Drag the corner to change its size.', 'Drag the small square at the corner of the selected animation to make it larger or smaller.', ['Select the animation.', 'Drag the corner square on the video.']),
  'left / right': e('Left / right', 'Move the animation sideways (percent of the picture).', 'Negative values move it left, positive values right.', ['Type a number, or drag the animation on the video.']),
  'up / down': e('Up / down', 'Move the animation up or down (percent of the picture).', 'Negative values move it up, positive values down.', ['Type a number, or drag the animation on the video.']),
  'size': e('Size', 'How big the animation is (percent).', '100 is its natural size in the frame; larger values enlarge it.', ['Type a number, or drag the corner square on the video.']),
  'library group': e('Animation group', 'Filter animations by what they are.', 'Groups animations by type: lower thirds, data and charts, titles and text, social, transitions and more. Everything shows them all.', ['Press a group to show only those animations; press Everything to see all.']),
  'library item': e('Library item', 'Click to apply it.', 'Effects and looks apply to the selected clip; transitions go on the cut after the selected clip. Hover it to see the effect play. You can also drag a card onto the timeline: animations, overlays and forms onto the Overlays row (or any track), sounds onto an audio track, effects and looks onto a clip, transitions onto a clip.', ['Select a clip, then click the card.', 'Or drag the card onto the timeline where you want it.']),

  // ── Project Manager ──────────────────────────────────────────────────────
  'new project': e('New project', 'Start an empty project.', 'Creates a new project and opens it in the editor. Projects are saved in your browser automatically.', ['Press the button, type a name and press Enter.']),
  'delete project': e('Delete project', 'Remove this project.', 'Deletes the project from this browser. Export a backup first if you may need it again; this cannot be undone.', ['Press the bin icon on the project card and confirm.']),

  // ── Header / shell ───────────────────────────────────────────────────────
  'back to projects': e('Projects', 'Return to the Project Manager.', 'Saves your work and goes back to the list of projects.', ['Press the home icon.']),
  'settings': e('Settings', 'Keys, preferences and defaults.', 'Where you add your MuAPI and OpenAI keys, and set project defaults such as resolution, frame rate and aspect ratio.', ['Press the gear icon.']),
  'assistant': e('Assistant', 'Ask the AI to help edit.', 'A chat assistant that can look at your project and make edits for you, such as trimming, reordering and adding titles. You approve changes. Needs your OpenAI key.', ['Open it and describe what you want.', 'Review the proposed change and accept or undo it.']),
  'voice director': e('Voice Director', 'Speak commands to the editor.', 'Hold a key and talk: the editor turns your speech into edits and navigation. Needs your OpenAI key and microphone permission.', ['Press ⌘/Ctrl + Shift + Space.', 'Say what you want, for example "cut here" or "go to the end".'], '⌘⇧Space'),
  'update api key': e('API keys', 'Add or change your provider keys.', 'Opens Settings so you can enter the key AI features use. Keys stay in your browser.', ['Press the button and paste your key.']),
  'elements': e('Elements', 'Reusable characters, locations, props and vehicles.', 'A library of subjects with reference images so they look the same in every shot.', ['Open the tab.', 'Press New Element and fill in the form.']),
  'spaces': e('Spaces', 'Node canvas for AI generation.', 'Build image, video and audio pipelines by connecting nodes. Press Space on the canvas to add a node.', ['Open the tab and press Space to add nodes.', 'Connect outputs to inputs and press Run.']),
  'director': e('Director', 'Turn a script into shots.', 'Paste or upload a script and it breaks it into scenes, a shot list and generated takes you can send to the timeline.', ['Open the tab and paste your script.', 'Follow the steps: Script, Look Bible, Breakdown, Shotlist, Generate.']),
  'edit': e('Edit', 'The timeline editor.', 'Where you arrange clips, trim, add effects and overlays.', ['Open the tab to edit your timeline.']),
  'llm': e('LLM', 'Chat with an assistant about your footage.', 'Ask questions about your clips, plan cuts, search transcripts and run editing skills. Needs your OpenAI key.', ['Open the tab and choose a mode (Ask, Search, Cut, Timeline).']),
  'export': e('Export', 'Render the timeline to a video file.', 'Choose quality, frame rate and aspect ratio, then render an MP4 you can download.', ['Open the tab.', 'Pick a preset, frame rate and aspect ratio.', 'Press Render.']),

  // ── Inspector & keyframes ────────────────────────────────────────────────
  'record the current values as a keyframe at the playhead': e('Add keyframe', 'Save this value at this moment.', 'A keyframe stores a property value at a point in time. Add one at two different times with different values and the editor animates between them.',
    ['Move the playhead.', 'Change the value you want to animate.', 'Press the diamond to record it; repeat at another time.']),
  'add a keyframe at the playhead': e('Add keyframe', 'Save this value at this moment.', 'Stores the property’s current value as a keyframe at the playhead.', ['Move the playhead, set the value, press the diamond.']),
  'update the keyframe at the playhead': e('Update keyframe', 'Change the saved value at this moment.', 'The playhead is on an existing keyframe; pressing this updates its value.', ['Change the value, then press the diamond.']),
  'clear all keyframes of this property (keeps the value at the playhead)': e('Clear keyframes', 'Stop animating this property.', 'Removes all keyframes of this property and keeps the value from the playhead position as a fixed value.', ['Press the button.']),
  'blend mode': e('Blend mode', 'How this clip mixes with the layer beneath.', 'Normal simply covers the layer below. Modes such as Screen, Multiply, Overlay or Add combine the colours for glow, shadow and light-leak looks.', ['Pick a mode from the list; the preview updates.']),
  'fill mode': e('Fill mode', 'How the clip fills the frame.', 'Contain shows the whole picture with bars if the shapes differ. Cover fills the frame and crops the edges.', ['Choose Contain or Cover.']),
  'fill the bars with a blurred copy of the clip': e('Blurred background', 'Fill the empty bars with a soft copy of the clip.', 'When the clip does not fill the frame, the bars are filled with a blurred, darkened copy of the same picture instead of black.', ['Turn it on when a clip shows black bars.']),
  'how pictures fill the frame (clips can override this)': e('Picture fit', 'Project-wide default for fitting pictures.', 'Contain keeps the whole picture visible; Cover fills the frame and crops. Individual clips can override it.', ['Choose Contain or Cover.']),
  'follow subject': e('Follow subject', 'Keep a moving subject in frame.', 'Tracks a person or object through the clip and moves and zooms the picture so the subject stays framed, handy when reframing wide footage to vertical.', ['Select the clip and turn it on.', 'Pick the subject if asked; the preview follows it.']),
  'effects library': e('Effects library', 'Browse visual effects, looks and transitions.', 'A catalogue of effects (blur, glow, glitch, colour grades and more), LUT looks and transitions you can apply to the selected clip or cut.', ['Open the library.', 'Click an effect to apply it to the selected clip.']),
  'add effect': e('Add effect', 'Apply a visual effect to the clip.', 'Adds an effect to the selected clip. Effects stack and can be reordered, switched off or adjusted with sliders.', ['Select a clip.', 'Press Add effect and choose one.', 'Adjust its sliders in the inspector.']),
  'lut': e('LUT (colour look)', 'Apply a colour grade.', 'A LUT remaps colours to give a cinematic look. Built-in looks are included, or import your own .cube file.', ['Choose a look from the list.', 'Use the intensity slider to blend it in.']),
  'import .cube lut': e('Import LUT', 'Use your own colour grade.', 'Loads a .cube lookup table from your computer and adds it to the list of looks.', ['Press the button and choose a .cube file.']),
  'transition type': e('Transition', 'How one clip changes into the next.', 'Choose a cut, fade or a shader transition (wipes, glitch, page curl and more) for the join between two clips.', ['Select the cut between two clips.', 'Pick a type and set its duration.']),
  'search transitions': e('Search transitions', 'Find a transition by name, category or tag.', 'Filters the picker below as you type: names, categories (Wipe, 3D, Distortion...) and tags such as "glitch" or "cube" all match.', ['Type a word.', 'Click a card to choose it.']),
  'direction': e('Direction', 'Which way the transition moves.', 'Sets the direction vector of shaders that have one (wipes and slides). The result is baked into the export.', ['Pick left, right, up or down.']),
  'new transition type': e('Transition', 'How one clip changes into the next.', 'Choose the style of transition used at this cut.', ['Pick a type from the list.']),
  'remove transition': e('Remove transition', 'Go back to a plain cut.', 'Deletes the transition at this cut.', ['Press the button.']),
  'layout': e('Layout', 'Arrange several clips on screen.', 'Presets that place the selected clips side by side, in a grid or picture-in-picture.', ['Select two or more clips on different video tracks.', 'Choose a layout.']),
  'zoom shape': e('Zoom', 'Animate a push-in or pull-out.', 'Adds a smooth zoom that scales about a focal point over the clip, in a chosen shape and strength.', ['Choose a zoom shape.', 'Adjust the focus point and strength.']),
  'caption style': e('Caption style', 'Look of the subtitles.', 'Sets the font, colours, outline and layout of the captions on this clip.', ['Choose a preset, then fine-tune the font and colours.']),
  'caption preset': e('Caption preset', 'One-click caption look.', 'A ready-made combination of font, colour, motion and position for captions.', ['Pick a preset.']),
  'caption font': e('Caption font', 'Typeface for captions.', 'Chooses the font used for the captions. You can import your own fonts.', ['Pick a font from the list.']),
  'caption motion': e('Caption motion', 'How captions appear.', 'Animates captions word by word or line by line (pop, slide, highlight and more).', ['Pick a motion.']),
  'caption language': e('Caption language', 'Language of the transcript.', 'The spoken language used to transcribe the clip.', ['Choose the language, then generate captions.']),
  'bilingual language': e('Translate captions', 'Show a second language.', 'Translates the captions and shows them under the original line. Needs your OpenAI key.', ['Pick a language.']),
  'captions: drag to move, drag edges to trim, shift-click to select several, delete, ctrl/cmd+c / v': e('Caption lane', 'Edit caption timing.', 'Each block is one caption. Drag to move it, drag an edge to change its length, Shift-click to select several, Delete to remove and Ctrl/Cmd+C / V to copy and paste.', ['Click a caption block and drag.']),
  'brand style': e('Brand style', 'Reuse a caption look.', 'Saves your caption styling as a named look you can apply to other clips.', ['Style the captions, then save it as a look.']),
  'delete a saved look': e('Delete saved look', 'Remove a saved style.', 'Deletes a look you saved earlier. It does not change clips that already use it.', ['Press the button next to the saved look.']),
  'keep these cameras together so switches can be revised later': e('Multicam group', 'Link angles of the same shoot.', 'Groups synchronised camera clips so you can switch between angles and change those switches later.', ['Select the camera clips.', 'Turn it on, then switch angles from the playhead.']),
  'switch to this camera from the playhead': e('Switch camera', 'Cut to this angle here.', 'From the playhead onward, show this camera instead of the current one.', ['Move the playhead to the cut.', 'Press the camera.']),
  'remove this switch': e('Remove switch', 'Undo a camera change.', 'Deletes the camera switch so the previous angle continues.', ['Press the button.']),
  'sync: move this camera 1 frame earlier': e('Nudge earlier', 'Fine-tune camera sync.', 'Moves this camera one frame earlier so it lines up with the others.', ['Press until the audio and picture match.']),
  'sync: move this camera 1 frame later': e('Nudge later', 'Fine-tune camera sync.', 'Moves this camera one frame later so it lines up with the others.', ['Press until the audio and picture match.']),
  'motion graphics templates': e('Motion graphics', 'Animated titles and graphics.', 'A browser of ready-made animated templates (titles, lower thirds, call-outs) with editable text and colours.', ['Open the browser and pick a template.', 'Edit its text in the inspector; it is added as an overlay.']),
  'clap audio tagging (genre, mood, instruments, usage). optional: downloads a model from hugging face the first time.': e('Audio tagging', 'Describe what a sound is.', 'Analyses the clip’s audio and tags the genre, mood and instruments. The first use downloads a small model to your browser.', ['Press the button and wait for the tags.']),
  'neural beat + downbeat tracker. optional: downloads an ≈83 mb model from hugging face the first time.': e('Beat tracking', 'Find the beats in music.', 'Detects beats and downbeats so you can cut to the rhythm. The first use downloads a model (about 83 MB).', ['Press the button, then use the beats as snap points.']),
  "uses openchatcut's silero voice-activity model, so speech is never marked as silence": e('Silence detection', 'Find quiet parts safely.', 'Marks pauses using a speech-detection model so speech is never cut by mistake. Use it to remove dead air.', ['Run the analysis, then review and delete the quiet sections.']),

  // ── Inspector (selected clip) ────────────────────────────────────────────
  'flip h': e('Flip horizontal', 'Mirror the picture left to right.', 'Flips the clip like a mirror. Useful to change the direction a subject faces or to fix selfie footage.', ['Select a clip and press the button; press again to undo it.']),
  'flip v': e('Flip vertical', 'Turn the picture upside down.', 'Flips the clip top to bottom.', ['Select a clip and press the button; press again to undo it.']),
  'rate': e('Speed', 'Play the clip faster or slower.', 'Changes the playback rate. Below 1× is slow motion, above 1× is fast. The clip gets shorter or longer on the timeline to match, and audio is stretched with it.', ['Drag the slider (or type a value).', 'Use Reset to return to normal speed.']),
  'level': e('Volume', 'How loud the clip is.', 'Sets the clip’s volume. 100% is the original level; drag higher to boost or lower to reduce. For fades, use keyframes.', ['Drag the slider.', 'Use the diamond to animate it over time.']),
  'in': e('In point', 'Where the clip starts in its source.', 'The first moment of the source file that plays. Raising it trims the start of the clip.', ['Drag the slider or type a time.']),
  'out': e('Out point', 'Where the clip ends in its source.', 'The last moment of the source file that plays. Lowering it trims the end of the clip.', ['Drag the slider or type a time.']),
  'opacity': e('Opacity', 'How see-through the clip is.', 'At 100% the clip is solid; lower values let the layers underneath show through. Animate it with keyframes for fades.', ['Drag the slider.', 'Add keyframes to fade in or out.']),
  'browse library…': e('Browse effects library', 'Open the full effects catalogue.', 'Opens the library of visual effects, looks and transitions with previews.', ['Press the button and click an effect to apply it.']),
  'generate captions': e('Generate captions', 'Create subtitles from the speech.', 'Transcribes the clip’s audio on your device and creates timed captions you can style and edit.', ['Select a clip with speech.', 'Press Generate captions and wait for the transcript.', 'Pick a caption style and edit any words that are wrong.']),
  'import .srt': e('Import SRT', 'Use subtitles you already have.', 'Loads a .srt subtitle file and turns it into captions for this clip.', ['Press the button and choose a .srt file.']),
  'position x': e('Position X', 'Move the clip left or right.', 'Offsets the picture horizontally inside the frame.', ['Drag the slider or type a value.', 'Use the diamond to animate movement.']),
  'position y': e('Position Y', 'Move the clip up or down.', 'Offsets the picture vertically inside the frame.', ['Drag the slider or type a value.']),
  'scale': e('Scale', 'Make the picture bigger or smaller.', 'Zooms the picture in or out around its centre. Above 100% crops the edges; below shows more of the frame behind it.', ['Drag the slider.', 'Animate it with keyframes for a push-in.']),
  'rotation': e('Rotation', 'Turn the picture.', 'Rotates the clip around its centre, in degrees.', ['Drag the slider or type an angle.']),
  'fit': e('Fit', 'How this clip fills the frame.', 'Contain shows the whole picture (with bars if the shapes differ). Cover fills the frame and crops the edges. This overrides the project default for this clip only.', ['Choose Contain or Cover.']),
  'crop left': e('Crop left', 'Trim the left edge of the picture.', 'Hides part of the picture from the left side, without changing the clip’s length.', ['Drag the slider.']),
  'crop right': e('Crop right', 'Trim the right edge of the picture.', 'Hides part of the picture from the right side.', ['Drag the slider.']),
  'crop top': e('Crop top', 'Trim the top edge of the picture.', 'Hides part of the picture from the top.', ['Drag the slider.']),
  'crop bottom': e('Crop bottom', 'Trim the bottom edge of the picture.', 'Hides part of the picture from the bottom.', ['Drag the slider.']),
  'reset': e('Reset', 'Put these values back to normal.', 'Returns this group of settings to their defaults. Keyframes you added are kept unless you clear them.', ['Press the button.']),
  '◇ add keyframe': e('Add keyframe', 'Save this value at this moment.', 'A keyframe stores a value at a point in time; two keyframes with different values make the editor animate between them.', ['Move the playhead, set the value, press the button; repeat at another time.']),
  'follow subject…': e('Follow subject', 'Keep a moving subject in frame.', 'Tracks a person or object through the clip and moves and zooms the picture so the subject stays framed.', ['Press the button and mark the subject on the frame.', 'Let it track; the preview follows the subject.']),
  'color scopes': e('Colour scopes', 'Check the clip’s colour and brightness.', 'Shows waveform, vectorscope and histogram views so you can judge exposure and colour objectively, and can suggest an automatic grade.', ['Press the button and read the graphs.', 'Use Auto-grade to apply the suggestion.']),
  'detect scenes': e('Detect scenes', 'Find the cuts inside a long clip.', 'Scans the clip for changes of shot and drops markers so you can split it into scenes.', ['Press the button and wait.', 'Use the markers with the Blade tool.']),
  'find quiet spans': e('Find quiet spans', 'Locate silent parts.', 'Finds stretches where the audio is quiet so you can remove dead air. Treats speech carefully; for safer results use the speech-aware option.', ['Press the button and review the spans.']),
  'find silences (speech-aware)': e('Find silences', 'Locate pauses without cutting speech.', 'Uses a speech-detection model so words are never marked as silence, then lets you remove the pauses.', ['Press the button and review the results.']),
  'normalize to -14 lufs': e('Normalise loudness', 'Match streaming loudness.', 'Adjusts the clip’s volume so it reads about −14 LUFS, a common target for online video, so it is not too quiet or too loud.', ['Press the button.']),
  'beat this (neural, optional)': e('Beat tracking', 'Find the beats in music.', 'Detects beats and downbeats so you can cut to the rhythm. The first use downloads a model.', ['Press the button, then use the beat markers as snap points.']),
  'tag audio (clap, optional)': e('Audio tagging', 'Describe what a sound is.', 'Analyses the audio and tags genre, mood and instruments. The first use downloads a model.', ['Press the button and wait for the tags.']),
  'beat markers': e('Beat markers', 'Drop markers on the beats.', 'Places a timeline marker on each detected beat so edits snap to the rhythm.', ['Run beat tracking first, then press the button.']),
  'translate captions': e('Translate captions', 'Show captions in another language.', 'Translates the captions into the chosen language. Needs your OpenAI key.', ['Pick a language, then press the button.']),
  'cancel': e('Cancel', 'Close without applying.', 'Closes this window and discards what you entered.', ['Press the button or Esc.']),
  'generate': e('Generate', 'Create the result with AI.', 'Sends your settings to the AI model and adds the result to your project. This uses your own provider key and may cost credits.', ['Fill in the options, then press Generate (or Ctrl/Cmd + Enter).']),
  'draft': e('Draft quality', 'Fast, smaller export.', '720p preview-quality render: quick to produce, good for checking the edit.', ['Pick it, then press Render.']),
  'standard': e('Standard quality', 'Everyday export.', '1080p render: the usual choice for sharing online.', ['Pick it, then press Render.']),
  'high quality': e('High quality', 'Largest, sharpest export.', '4K render: best quality, but it takes longer and makes a much bigger file, and may be limited by your browser’s memory.', ['Pick it, then press Render.']),
  'frame rate': e('Frame rate', 'Frames per second of the video.', '24 is cinematic, 30 is standard video, 60 is smooth motion. Match the footage where you can.', ['Choose a value from the list.']),
  'aspect ratio': e('Aspect ratio', 'Shape of the finished video.', '16:9 for YouTube and desktop, 9:16 for Reels/Shorts/TikTok, 1:1 for square posts and 4:5 for feeds.', ['Choose a ratio; the preview and export use it.']),
  'render': e('Render', 'Export the timeline to MP4.', 'Produces the finished video file from everything on the timeline, including effects, captions and overlays. Keep the tab open until it finishes.', ['Check the preset, frame rate and aspect ratio.', 'Press Render and wait for the download.']),

  // ── Generation popups (Music / Fill Gap / Extend) ────────────────────────
  'click to generate': e('Generate music', 'Open the music generator for this range.', 'Opens the music generator for the stretch of audio track you marked. Choose the style or describe the music, then generate.', ['Click it, set genre/mood/style/tempo or write a prompt.', 'Press Generate.']),
  'generate ai fill': e('Generate AI fill', 'Open the gap generator.', 'Opens the window where you describe what should happen in the gap between the two clips and create it with AI.', ['Click it, describe the gap, press Generate.']),
  'generate extension': e('Generate extension', 'Open the extension generator.', 'Opens the window where you describe how the clip should continue and create the extra footage with AI.', ['Click it, pick a model, describe what happens next, press Generate.']),
  'analyze video': e('Analyze video', 'Base the music on the footage.', 'When on, the AI looks at the video under the marked range and suggests music that fits its mood and pace. Needs your OpenAI key.', ['Switch it on before pressing Generate.']),
  'instrumental': e('Instrumental', 'Music without vocals.', 'When on, the music has no singing. Turn it off to allow vocals and lyrics.', ['Switch it on or off.']),
  'genre': e('Genre', 'Musical genre.', 'The style family of the music, such as cinematic, electronic, acoustic or hip-hop.', ['Open the list and pick one (optional).']),
  'mood': e('Mood', 'The feeling of the music.', 'The emotion you want, such as uplifting, tense, calm or dramatic.', ['Open the list and pick one (optional).']),
  'style': e('Style', 'How it is played and produced.', 'Further detail on the production style of the track.', ['Open the list and pick one (optional).']),
  'tempo': e('Tempo', 'How fast the music is.', 'Slow, medium or fast. It sets the pace so the music matches your cuts.', ['Open the list and pick one (optional).']),
  'cloud': e('Cloud model', 'Use a hosted AI model.', 'Runs the request on a hosted model with your provider key. More capable, but your text is sent to the provider.', ['Pick Cloud to use hosted models.']),
  'local': e('Local model', 'Use a model on your computer.', 'Runs on your own device. Private and free, but slower and less capable.', ['Pick Local to stay on-device.']),

  // ── Things you hover on the timeline itself ──────────────────────────────
  'timeline clip': e('Clip', 'A piece of media placed on a track.', 'Each block on a track is a clip: a stretch of a video, audio or image file. Its width is its duration. Selecting one opens its settings in the inspector.',
    ['Click to select; drag to move it; drag an edge to trim.', 'Double-click to open its source in the Clip Viewer.', 'Right-click for more options (copy, delete, link and so on).']),
  'timeline tab': e('Timeline tab', 'One timeline of this project.', 'A project can hold several timelines (for example a long cut and a short cut). Each tab is one of them.', ['Click a tab to switch to it.', 'Double-click to rename it; press + to add another.']),
  'timeline ruler': e('Timeline ruler', 'Click to move the playhead.', 'The time scale above the tracks. The playhead (the vertical line) shows the current moment; clicking or dragging on the ruler moves it.', ['Click or drag on the ruler to jump to a time.', 'Zoom with the sliders at the bottom.']),
  'track name': e('Track', 'A layer on the timeline.', 'V tracks hold video and images (higher tracks are drawn on top); A tracks hold audio. Use the buttons beside the name to lock, mute or solo the track.', ['Double-click the name to rename it.', 'Right-click for track options.']),
  'media pool item': e('Media item', 'A file in your project.', 'A video, audio file or image you imported or generated. Drag it onto a track to use it; double-click it to open it in the Clip Viewer.', ['Drag onto the timeline.', 'Double-click to preview it.', 'Right-click for options.']),
  'track height': e('Track height', 'Make the tracks taller or shorter.', 'Changes how tall each track is in the timeline, so clips show more or less detail.', ['Drag the slider.']),
  'timeline zoom': e('Timeline zoom', 'Zoom the timeline in or out.', 'Changes how much time fits across the screen. Zoom in for frame-accurate edits; zoom out to see the whole project.', ['Drag the slider, or use Fit timeline to view.']),

  // ── Mask / frame tools ───────────────────────────────────────────────────
  'box selection': e('Box select', 'Mark a subject with a rectangle.', 'Draw a box around the subject you want to cut out.', ['Drag a rectangle on the picture.']),
  'invert mask': e('Invert mask', 'Swap inside and outside.', 'Keeps everything except the selected subject.', ['Press the button.']),
  'transparent background': e('Transparent background', 'Preview the cut-out on a checkerboard.', 'Shows the masked result with a transparent background.', ['Press the button.']),
  'red overlay on source': e('Red overlay', 'Show the mask as a red tint.', 'Tints the selected area red on top of the source so you can see it.', ['Press the button.']),
  'white on black': e('White on black', 'Show the mask as a matte.', 'Shows the mask as a white shape on black, useful for checking the edge.', ['Press the button.']),
  'mask cutoff and edge settings': e('Mask edge', 'Soften or tighten the cut-out.', 'Adjusts the threshold and edge softness of the mask.', ['Drag the sliders and watch the preview.']),
  'on-device sam (runs in your browser)': e('On-device masking', 'Cut-outs made in your browser.', 'Uses a segmentation model that runs on your computer, so no footage is uploaded. The first run downloads the model.', ['Mark the subject and press Preview.']),
  'local sam 3 (on-device frame preview + clip tracking)': e('Local SAM 3', 'On-device preview and tracking.', 'Previews the mask on the current frame and tracks it across the clip, all in your browser.', ['Mark the subject, then Preview and Track Clip.']),
  'preview on the current frame, then track across the full clip': e('Preview and track', 'Check, then follow the subject.', 'Shows the mask on this frame first; when it looks right, tracks it through the whole clip.', ['Press Preview, then Track Clip.']),
  'preview or insert the current frame only': e('Current frame', 'Use a single frame.', 'Applies the preview or insert to just the frame you are on.', ['Press the button.']),
  'regenerate the current-frame preview': e('Refresh preview', 'Recompute the mask on this frame.', 'Runs the mask again on the frame you are viewing.', ['Press the button.']),
  'detect objects on the current frame automatically': e('Auto-detect', 'Find objects for you.', 'Detects the objects on this frame so you can pick one instead of drawing.', ['Press the button and pick an object.']),
  'text prompt': e('Text prompt', 'Describe the subject.', 'Type what to cut out, such as "person" or "car".', ['Type a word and press Preview.']),
  'generation prompt': e('Generation prompt', 'Describe what to create.', 'The text the AI uses to generate the new footage or image.', ['Write what you want to see.']),
  'iteration mode': e('Iteration mode', 'Refine step by step.', 'Controls whether new results build on the previous one or start fresh.', ['Pick a mode.']),
  'output type': e('Output type', 'What the tool produces.', 'Chooses the kind of result, such as an image or a video clip.', ['Pick a type.']),
  'model': e('Model', 'Which AI model to use.', 'Different models trade speed, quality and cost. The list shows the models available with your keys.', ['Open the list and pick one.']),
  'frame chat': e('Frame chat', 'Ask about or edit the current frame.', 'Opens a chat about the exact frame you are viewing, to describe it, remix it or send it to a generation.', ['Park the playhead on a clip.', 'Press Ctrl or Cmd + Shift + Space (there is no button).']),
  'open full timeline': e('Open full timeline', 'Go to the Edit tab.', 'Opens the complete timeline editor for this project.', ['Press the button.']),
  'open ai assistant': e('Assistant', 'Ask the AI to help.', 'Opens the AI assistant drawer.', ['Press the button.']),
  'open voice director': e('Voice Director', 'Speak commands to the editor.', 'Starts voice control. Needs microphone permission.', ['Press the button and speak.']),
  'open app settings': e('Settings', 'Keys and defaults.', 'Opens the application settings.', ['Press the button.']),
  'open retarget': e('Retarget', 'Follow up with the people who watched this video.', 'Opens Analytics > Retarget for the video that is open: suggestions based on what viewers watched and clicked, a map of which part of your video is about what, and a button that turns a suggestion into a follow-up video. The video must be published first.', ['Press the button.', 'Pick a suggestion and press Create follow-up.']),
  'retarget': e('Retarget', 'Follow up with the people who watched this video.', 'Opens Analytics > Retarget for the video that is open: suggestions based on what viewers watched and clicked, a map of which part of your video is about what, and a button that turns a suggestion into a follow-up video. The video must be published first.', ['Press the button.', 'Pick a suggestion and press Create follow-up.']),
  'open skill builder': e('Skill builder', 'Create reusable AI actions.', 'Lets you describe a repeatable editing task and save it as a skill the assistant can run.', ['Press the button and describe the skill.']),
  'new chat': e('New chat', 'Start a fresh conversation.', 'Clears the context so the assistant starts over.', ['Press the button.']),
  'clear conversation': e('Clear conversation', 'Erase this chat.', 'Deletes the messages in this conversation.', ['Press the button.']),
  'send message': e('Send', 'Send your message.', 'Sends what you typed to the assistant.', ['Press the button or Enter.']),
  'send': e('Send', 'Send your message.', 'Sends what you typed to the assistant.', ['Press the button or Enter.']),
  'collapse sidebar': e('Collapse sidebar', 'Hide the side list.', 'Collapses the side panel to give the main area more room.', ['Press the button.']),
  'type a prompt to enhance': e('Enhance prompt', 'Let AI improve your prompt.', 'Rewrites a short idea into a richer prompt.', ['Type a short prompt, then press Enhance.']),
  'undo': e('Undo', 'Reverse the last change.', 'Steps back through your edits. Redo brings them back.', ['Press the button or Ctrl/Cmd + Z.'], 'Ctrl/Cmd+Z'),
  'close': e('Close', 'Close this panel.', 'Closes the panel without applying anything.', ['Press the button or Esc.']),
  'close library': e('Close library', 'Close the effects library.', 'Hides the effects library.', ['Press the button.']),
  'close sound library': e('Close sound library', 'Close the sounds panel.', 'Hides the sound effects library.', ['Press the button.']),
  'close timeline': e('Close timeline', 'Hide the mini timeline.', 'Collapses the timeline preview at the bottom of Spaces.', ['Press the button.']),
  'search sounds': e('Search sounds', 'Find a sound effect.', 'Filters the sound library by name.', ['Type a word.']),
  'clear all': e('Clear all', 'Remove everything in this list.', 'Clears all items in the list. Use Undo if needed.', ['Press the button.']),
  'fill gap': e('Fill Gap', 'Generate footage for the empty space.', 'Creates AI video that bridges the gap between the clips on either side.', ['Click the tile on the gap, then Generate.']),
  'click to fill this gap': e('Fill this gap', 'Start filling the gap.', 'Creates a placeholder for AI footage in this gap.', ['Click it, then describe what should happen.']),
  'extend clip': e('Extend clip', 'Continue a clip with AI.', 'Generates extra footage that continues the clip.', ['Describe what happens next and press Generate.']),
  'click to select': e('Select', 'Select this item.', 'Selects the item so its settings open.', ['Click it.']),
  'playback mode: auto (original first, switch to proxy if needed)': e('Playback mode', 'Original files first, proxies if needed.', 'In Auto mode the editor plays your original files and automatically switches to lighter proxy copies if playback stutters.', ['Press to switch between Auto, Original and Proxy.']),
  'using proxy files for playback': e('Proxy playback', 'Lighter copies are playing.', 'Plays small proxy copies for smoother editing. Export still uses the originals.', ['Press to switch back to originals.']),
  'using original files for playback': e('Original playback', 'Full-quality files are playing.', 'Plays your original files. Switch to proxies if playback is choppy.', ['Press to use proxies.']),
  // [remix] Fix C: curves editor, path mask, corner pin
  'tone curve': e('Tone curve', 'Drag the curve to change brightness and colour.', 'The diagonal is the original picture. Pulling the curve up brightens those tones, pulling it down darkens them. The RGB tab changes all colours; R, G and B change one colour only.', ['Click the plot to add a point.', 'Drag a point to move it; double-click or Alt-click to remove it.']),
  'reset this channel to a straight line': e('Reset curve', 'Straighten the selected curve.', 'Removes every point of the selected channel (RGB, R, G or B) so it no longer changes the picture.', ['Choose a channel tab.', 'Press Reset.']),
  'reset the four corners to the frame\'s corners': e('Reset corners', 'Put the four corners back on the frame.', 'Returns the corner pin to the full, undistorted picture. Keyframes you added stay.', ['Press the button.']),
  'add a keyframe for all eight corner values at the playhead': e('Key corners', 'Save all four corners at this moment.', 'Adds a keyframe for every corner position at the playhead, so you can move the corners at another time and the picture animates between the two.', ['Move the playhead and press Key corners.', 'Move the playhead to another time and drag the corners.']),
  'pen: click on the preview to add points, drag to pull bezier handles': e('Pen tool', 'Draw the mask outline on the preview.', 'With the pen on, each click on the preview adds a point to the mask outline; dragging while you click pulls out smooth bezier handles. Fewer than three points means no mask.', ['Turn the pen on.', 'Click on the preview to add points.', 'Turn the pen off to move or delete points.']),
  'add a keyframe for every point at the playhead; then move the points at other times': e('Key points', 'Save every mask point at this moment.', 'Adds a keyframe for each point of the mask at the playhead. Move the points at another time and the mask outline animates between the two shapes.', ['Move the playhead and press Key points.', 'Move the playhead and drag points on the preview.']),
  // [remix] Demo-clip help: the Add to timeline cards, the overlay settings header, the Project Manager and the top tabs.
  'lower thirds': e('Lower Thirds', 'A name and title bar over your video.', 'Adds an animated name and title bar. Pick a template and style, type the name and the title, and set when it appears.', ['Click the card to place it at the playhead.', 'Type the name and the title in the settings panel.', 'Set its start and end seconds, then pick a style and an in and out animation.']),
  'lead generator': e('Lead Generator', 'An opt-in form inside the video.', 'Puts a sign-up form over the video that asks for names and emails. Pick a design, write the headline and button, and choose when it shows.', ['Click a design to place it at the playhead.', 'Write the headline, button text and success message on the Text tab.', 'Choose the form boxes on Fields, and when it shows (at its place, at the end, or on pause).']),
  'list builder': e('List Builder', 'An email gate at the start of the video.', 'Viewers fill in a short form before the video plays, so every viewer joins your list. A video has one list builder.', ['Click the card to add it at the start of the video.', 'Write the caption, the play button text and the success message.', 'Choose the form boxes, and turn on the skip button or an A/B test if you want them.']),
  'lower thirds settings': e('Lower Thirds settings', 'Edit this name and title bar.', 'Set the start and end seconds, pick a template, and type the name and the title. The Style tab changes the font and colours.', ['Type the name and the title.', 'Set the start and end seconds.', 'Open Style to change the font and colours.']),
  'lead generator settings': e('Lead Generator settings', 'Edit this opt-in form.', 'Text, Design, Styles, Fields, Pointer and Integrations tabs control what the form says, how it looks, what it asks for and the tracking pixels.', ['Write the headline and button on Text.', 'Choose the boxes on Fields.', 'Pick when it shows, then publish the video to collect real leads.']),
  'list builder settings': e('List Builder settings', 'Edit this email gate.', 'Text, Design, Styles, Fields, Pointer and Integrations tabs control the caption and button, the look, the required boxes and the tracking pixels.', ['Write the caption and the play button text on Text.', 'Choose the required boxes on Fields.', 'Publish the video so viewers fill it in before it plays.']),
  'project manager': e('Project Manager', 'All your Timeline Editor projects.', 'The list of your projects. Create one with New Project, give it a name, and open it to start editing.', ['Choose New Project.', 'Type a name and choose Create.', 'Open the project, then use the Edit tab to add your video.']),
  'leave the editor': e('Leave the editor', 'Go back to SmartVideo home.', 'Closes the Timeline Editor and returns to the SmartVideo home page. Your projects stay saved.', ['Press the red dot in the title bar.']),
  'watch demos': e('Watch demos', 'Short screen recordings of every feature.', 'Opens a window with one short demo clip per Timeline Editor feature: lower thirds, lead forms, list builders, captions, export and more.', ['Choose Demos in the top bar.', 'Pick a clip on the left to watch it.', 'Use the links at the bottom for the full guide and the lesson.']),
  'watch feature demos': e('Watch demos', 'Short screen recordings of every feature.', 'Opens a window with one short demo clip per Timeline Editor feature: lower thirds, lead forms, list builders, captions, export and more.', ['Choose Demos in the top bar.', 'Pick a clip on the left to watch it.', 'Use the links at the bottom for the full guide and the lesson.']),
  'publish': e('Publish', 'Share the video and collect leads.', 'Publish the video and share its link, see the leads from your forms, post to social networks, and email your contacts.', ['Open the tab.', 'Choose Publish video.', 'Use Share & Leads, Social, Contacts or Email.']),
  'analytics': e('Analytics', 'See how the published video performs.', 'Plays, watch time, clicks, audience and alerts for the published video.', ['Publish the video first.', 'Open the tab to see the numbers.']),
  // [remix] Fix G: pixel sort effect
  'pixel sort': e('Pixel Sort', 'Glitch-art streaks: sorts pixels along rows or columns.', 'Pixels whose brightness, hue or saturation falls between Threshold low and high are sorted along each row (or column). Length is how many passes run, i.e. how far a pixel can travel (up to 64); long lengths are slower to preview and export. Strength mixes the sorted picture with the original; Invert mask sorts the pixels outside the window instead.', ['Add the Pixel Sort effect to a clip.', 'Set Threshold low and high to choose which pixels are sorted.', 'Raise Length to lengthen the streaks.', 'Use Axis, Sort key and Ascending to change the look; keyframe Length to animate it.']),
};

/** Labels that change with state: first match wins. */
const PATTERNS: Array<[RegExp, (m: RegExpMatchArray) => HelpEntry]> = [
  [/^background fill:/i, () => HELP['fill the bars with a blurred copy of the clip']],
  [/^auto-reframe/i, () => e('Auto-reframe', 'Re-crop wide footage for another shape.', 'Finds the subject and moves the crop so it stays in frame when you change to a taller or squarer aspect ratio.', ['Choose the target aspect ratio, then press the button.'])],
  [/^\+ add .* keyframe/i, () => HELP['add a keyframe at the playhead']],
  [/^translate captions/i, () => HELP['translate captions']],
  [/^tag audio/i, () => HELP['tag audio (clap, optional)']],
  [/^beat this/i, () => HELP['beat this (neural, optional)']],
  [/^find silences/i, () => HELP['find silences (speech-aware)']],
  [/^normalize to/i, () => HELP['normalize to -14 lufs']],
  [/^snap (on|off)$/i, () => HELP.snap],
  [/^lead generator: /i, () => HELP['lead generator']], // the design cards in the Add to timeline window
  [/^list builder: /i, () => HELP['list builder']],
  [/^playback mode:/i, () => HELP['playback mode: auto (original first, switch to proxy if needed)']],
  [/^gain\b/i, () => e('Clip gain', 'Volume level of the clip.', 'Shows the clip’s volume in decibels. Drag the line on the clip’s waveform up or down to change it.', ['Drag the gain line or knob on the clip.'])],
  [/^volume:/i, () => e('Track volume', 'Loudness of the whole track.', 'Sets the volume for every clip on this track.', ['Drag the volume control on the track header.'])],
  [/^model:/i, () => HELP.model],
  [/^vision failed|^vision ready|^vision /i, () => e('Visual index', 'Whether the AI has analysed this clip.', 'The AI looks at your footage to understand it so the assistant and search can find moments. It needs your OpenAI key; without one it shows "failed", which does not affect editing.', ['Add your OpenAI key in Settings to analyse your media.'])],
  [/^(enable|disable) /i, (m) => e(`${m[1][0].toUpperCase()}${m[1].slice(1)} effect`, 'Switch this effect on or off.', 'Turns the effect off without deleting it, so you can compare before and after.', ['Press the button.'])],
  [/^(add|update) keyframe/i, () => HELP['add a keyframe at the playhead']],
  [/^clear keyframes/i, () => HELP['clear all keyframes of this property (keeps the value at the playhead)']],
  [/^remove /i, () => HELP.remove],
  [/^(play|stop) /i, () => e('Preview sound', 'Listen before you add it.', 'Plays or stops the preview of this sound.', ['Press the button.'])],
];

const SHORTCUT = /\s*\(([^)]{1,16})\)\s*$/;

/** Normalise a control label for lookup. */
export function helpKey(label: string): { key: string; shortcut?: string } {
  const raw = label.trim();
  const m = raw.match(SHORTCUT);
  const base = (m && !/\s/.test(m[1].trim()) ? raw.replace(SHORTCUT, '') : raw).trim();
  return { key: base.toLowerCase().replace(/\s+/g, ' ').replace(/(\u2026|\.\.\.)$/, '').trim(), shortcut: m && !/\s/.test(m[1].trim()) ? m[1].trim() : undefined };
}

/** Help for a control label, or null if there is none. */
// [remix] Entries added per area (see ./entries); a key already written above wins.
for (const [k, v] of Object.entries(AREA_ENTRIES)) if (!HELP[k]) HELP[k] = v;

/**
 * Which demo clip each help card shows (control label -> clip id from src/data/timelineClips.json).
 * Applied below, so the entries themselves stay plain text; src/test/timelineClips.test.js checks every id exists.
 */
export const HELP_CLIPS: Record<string, string> = {
  'add to timeline': 'overlays-and-addons',
  'add to timeline: animations, motion graphics, overlays, forms and end screens': 'overlays-and-addons',
  'add an overlay at the playhead': 'overlays-and-addons',
  'library overlays': 'overlays-and-addons',
  'library animations': 'library',
  'animations': 'library',
  'motion graphics templates': 'library',
  'library sounds': 'library',
  'library stock': 'library',
  'blade tool': 'timeline-basics',
  'ripple trim': 'trim-and-slip-tools',
  'roll trim': 'trim-and-slip-tools',
  'slip': 'trim-and-slip-tools',
  'slide': 'trim-and-slip-tools',
  'nest selected clips into a compound clip': 'trim-and-slip-tools',
  'link audio': 'clip-menu-and-linking',
  'unlink audio': 'clip-menu-and-linking',
  'snap': 'snap-and-markers',
  'add marker': 'snap-and-markers',
  'new timeline': 'multiple-timelines',
  'frame chat': 'frame-chat-and-assistant',
  'assistant': 'frame-chat-and-assistant',
  'open ai assistant': 'frame-chat-and-assistant',
  'fill gap tool': 'editing-tools-and-ai',
  'fill gap': 'editing-tools-and-ai',
  'extend tool': 'trim-and-slip-tools',
  'extend clip': 'trim-and-slip-tools',
  'mask tool': 'editing-tools-and-ai',
  'music tool': 'trim-and-slip-tools',
  'sound effects library': 'editing-tools-and-ai',
  'ai & stock media (pexels, pixabay)': 'editing-tools-and-ai',
  'ai and stock media': 'editing-tools-and-ai',
  'show inspector': 'clip-properties',
  'caption style': 'clip-properties',
  'caption preset': 'clip-properties',
  'caption font': 'clip-properties',
  'caption motion': 'clip-properties',
  'caption language': 'clip-properties',
  'generate captions': 'clip-properties',
  'translate captions': 'clip-properties',
  'captions: drag to move, drag edges to trim, shift-click to select several, delete, ctrl/cmd+c / v': 'clip-properties',
  'export': 'export-and-publish',
  'lower thirds': 'lower-thirds',
  'lower thirds settings': 'lower-thirds',
  'lead generator': 'lead-generator',
  'lead generator settings': 'lead-generator',
  'list builder': 'list-builder',
  'list builder settings': 'list-builder',
  'new project': 'project-and-media',
  'project manager': 'project-and-media',
  'elements': 'workspace-tabs',
  'spaces': 'workspace-tabs',
  'director': 'workspace-tabs',
  'llm': 'workspace-tabs',
  'publish': 'export-and-publish',
  'analytics': 'export-and-publish',
};
Object.assign(HELP_CLIPS, AREA_CLIPS);
for (const [label, clip] of Object.entries(HELP_CLIPS)) {
  if (HELP[label]) HELP[label].video = clip;
}

export function resolveHelp(label: string | null | undefined): HelpEntry | null {
  if (!label) return null;
  const { key, shortcut } = helpKey(label);
  const hit = HELP[key];
  if (hit) return shortcut && !hit.shortcut ? { ...hit, shortcut } : hit;
  const base = shortcut ? label.trim().replace(SHORTCUT, '').trim() : label.trim();
  for (const [re, fn] of PATTERNS) {
    const m = base.match(re);
    if (m) {
      const found = fn(m);
      return shortcut && !found.shortcut ? { ...found, shortcut } : found;
    }
  }
  return null;
}

// Keys are looked up without a trailing ellipsis, so store them that way too.
for (const k of Object.keys(HELP)) {
  const n = k.replace(/(\u2026|\.\.\.)$/, '').trim();
  if (n !== k && !HELP[n]) HELP[n] = HELP[k];
}

/** Help for an element that has no text label, by its CSS class. */
export function resolveHelpForElement(el: Element): HelpEntry | null {
  for (const [sel, key] of SELECTOR_HELP) {
    if (el.matches(sel)) return HELP[typeof key === 'function' ? key(el) : key] ?? null;
  }
  return null;
}
