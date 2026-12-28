// [remix] Hover help for the export area of the Timeline Editor. Keys are lower-case labels (see helpKey in ../help-content.ts); a control
// gets its card by carrying data-help="<key>" (or a title / aria-label equal to the key). CLIPS links a key to a demo clip id from
// src/data/timelineClips.json (checked by src/cinegen/__tests__/help-coverage.test.ts).
import type { HelpEntry } from '../help-content';
import { e } from './e';

export const ENTRIES: Record<string, HelpEntry> = {
  'export frame rate': e('Frame rate', 'Frames per second of the finished video.', '24 looks like film, 30 is the usual choice for web video and 60 is smoother for fast movement. Higher rates make bigger files and slower renders.', ['Open the list.', 'Choose 24, 30 or 60 fps.']),
  'export picture fit': e('Picture fit', 'How pictures fill the frame.', 'Contain shows the whole picture and may leave bars. Cover fills the frame and may crop the edges. Individual clips can override this.', ['Open the list.', 'Choose Contain or Cover.']),
  'export video bitrate': e('Video bitrate', 'How much data each second of video gets.', 'Auto picks for you. Compact makes smaller files, High keeps more detail but is larger, and Custom lets you type a number in Mbps. The result is shown next to the list.', ['Open the list and pick a level.', 'For Custom, type the Mbps.']),
  'export custom bitrate': e('Custom bitrate', 'Type the video bitrate in Mbps.', 'Sets exactly how many megabits per second the video gets. Higher is sharper and larger. Only shown when Custom is chosen.', ['Choose Custom.', 'Type a number.']),
  'export master quality': e('Master quality', 'Use a higher default bitrate.', 'Switches the default bitrate level for exports to a higher one, for a copy you will keep or edit further. Files get larger.', ['Tick the box.', 'Adjust the bitrate if you like.']),
  'export check finished file': e('Check the finished export', 'Test the file after it renders.', 'After rendering, the file is checked for its length, size, black or frozen frames, silence and peak sound level, and a report is shown under the render.', ['Leave it ticked, or untick to skip the check.']),
  'export render': e('Render', 'Make the video file.', 'Renders the timeline with the preset, format, frame rate, aspect ratio and bitrate chosen here. It is greyed out until the timeline has clips; hover it then to see why.', ['Choose your options.', 'Press Render.', 'Watch the progress below.']),
  'export fcpxml': e('Export FCPXML', 'Save the timeline for another editor.', 'Downloads a .fcpxml file you can open in Final Cut Pro, Premiere or DaVinci Resolve. The media is not inside it, so relink it after import.', ['Press the button.', 'Open the file in the other editor.', 'Relink the media.']),
  'export go to publish': e('Go to Publish', 'Open the Publish tab.', 'Takes you to the Publish tab to share an interactive version, post to social networks and collect leads.', ['Press Publish.']),
  'export cancel render': e('Cancel render', 'Stop the render in progress.', 'Stops the video that is being made. It shows while the job is waiting or rendering.', ['Press Cancel.']),
  'export custom width': e('Custom width', 'Frame width in pixels.', 'Sets the exact picture width of the video. Together with the height it replaces the aspect ratio. Between 16 and 7680; odd numbers are rounded to even because video encoders need that.', ['Pick Custom size in Aspect ratio.', 'Type the width.']),
  'export custom height': e('Custom height', 'Frame height in pixels.', 'Sets the exact picture height of the video. Between 16 and 7680; odd numbers are rounded to even.', ['Pick Custom size in Aspect ratio.', 'Type the height.']),
  'export fast audio path': e('Fast path', 'Keep the original picture, write only the new sound.', 'Shown when the picture is the original video untouched (no trim, effects, captions, text or other pictures). The video is copied as it is, without re-encoding, and only the new mixed sound is written. If anything about the picture changed, it says why and the full render is used.', ['Leave it ticked to use the fast path when it is offered.', 'Untick it to force the full render.']),
  'export captions srt': e('Captions (.srt)', 'Save the spoken lines as an SRT file.', 'Writes the captions of the timeline (spoken Smart Speech lines and captions on clips) as a SubRip file with the same times the render uses.', ['Press the button.']),
  'export captions vtt': e('Captions (.vtt)', 'Save the spoken lines as a WebVTT file.', 'Writes the same caption lines as a WebVTT file for web players.', ['Press the button.']),
  'export captions json': e('Captions (.json)', 'Save the captions with word times.', 'Writes the caption lines as JSON, including the time of each word where it is known.', ['Press the button.']),
  'export timing metadata': e('Timing metadata (.json)', 'Save where everything is placed.', 'Writes a JSON file listing every clip and spoken line with its start and end, track, and for narration the timing source and whether it was verified. It is the plan the preview plays and the render follows.', ['Press the button.']),
  'export retry render': e('Retry', 'Run the same render again.', 'Starts the render again with the same options after a render failed or was cancelled. It is a new run of the renderer, not the old result.', ['Press Retry.']),
  'export open export': e('Open export', 'Open the finished video.', 'Opens the rendered file. It appears when the render is complete.', ['Press Open Export.']),
};

export const CLIPS: Record<string, string> = {
  'export render': 'export-and-publish',
  'export frame rate': 'export-and-publish',
  'export video bitrate': 'export-format-fit-bitrate',
  'output format': 'export-format-fit-bitrate',
  'export picture fit': 'export-format-fit-bitrate',
  'export custom bitrate': 'export-format-fit-bitrate',
  'export fcpxml': 'export-fcpxml',
};
