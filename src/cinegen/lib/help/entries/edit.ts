// [remix] Hover help for the edit area of the Timeline Editor. Keys are lower-case labels (see helpKey in ../help-content.ts); a control
// gets its card by carrying data-help="<key>" (or a title / aria-label equal to the key). CLIPS links a key to a demo clip id from
// src/data/timelineClips.json (checked by src/cinegen/__tests__/help-coverage.test.ts).
import type { HelpEntry } from '../help-content';
import { e } from './e';

export const ENTRIES: Record<string, HelpEntry> = {
  'edit media rename field': e('Rename field', 'Type the new name.', 'Appears in place of the name while you rename. Enter saves it, Escape cancels, and clicking away also saves.', ['Type the name.', 'Press Enter to save or Esc to cancel.']),
  'edit media go up': e('Go up', 'Open the parent folder.', 'Leaves the current folder and shows the one above it.', ['Click the back arrow.']),
  'edit media clear search': e('Clear search', 'Empty the search box.', 'Removes your search text so all assets show again.', ['Click the X.']),
  'edit media open viewer': e('Open in Viewer', 'Preview this file in the source viewer.', 'Loads the asset into the viewer so you can watch it and mark in and out points.', ['Right-click an asset.', 'Choose Open in Viewer.']),
  'edit media view transcription': e('View Transcription', 'Read the transcript of this file.', 'Opens the saved transcript text with its language and timing. Only shown for files that have been transcribed.', ['Right-click a transcribed asset.', 'Choose View Transcription.']),
  'edit media menu rename': e('Rename', 'Give this item a new name.', 'Turns the name into a text box so you can edit it.', ['Right-click the item.', 'Choose Rename.', 'Type and press Enter.']),
  'edit media move root': e('Move to Root', 'Take this asset out of its folder.', 'Moves the asset back to the top level of the media pool.', ['Right-click the asset.', 'Choose Move to Root.']),
  'edit media synced timeline': e('Create Timeline with Synced Audio', 'Match video files with separate audio files.', 'Opens a dialog that pairs each selected video with an audio file and builds a new timeline with them in sync. Needs both video and audio selected.', ['Select videos and audio files.', 'Right-click and choose this.', 'Check the pairs and create the timeline.']),
  'edit media folder open': e('Open folder', 'Show what is inside this folder.', 'Opens the folder in the media pool.', ['Right-click a folder.', 'Choose Open.']),
  'edit media folder delete': e('Delete Folder', 'Remove this folder.', 'Deletes the folder from the media pool. If you are inside it you are taken back to the top.', ['Right-click a folder.', 'Choose Delete Folder.']),
  'edit media timeline open': e('Open Timeline', 'Switch to this timeline.', 'Makes this timeline the one you are editing.', ['Right-click a timeline.', 'Choose Open Timeline.']),
  'edit media timeline delete': e('Delete Timeline', 'Remove this timeline.', 'Asks you to confirm, then permanently removes the timeline and all its clips. Not offered when it is your only timeline.', ['Right-click a timeline.', 'Choose Delete Timeline.', 'Confirm.']),
  'edit media sort name': e('Sort by Name', 'Order assets by name.', 'Sorts the media pool alphabetically.', ['Right-click the empty area.', 'Choose Sort by Name.']),
  'edit media sort date': e('Sort by Date', 'Order assets by date.', 'Sorts the media pool by when files were added.', ['Right-click the empty area.', 'Choose Sort by Date.']),
  'edit media sort type': e('Sort by Type', 'Group assets by kind.', 'Sorts the media pool by file type, such as video, audio and image.', ['Right-click the empty area.', 'Choose Sort by Type.']),
  'edit media close dialog': e('Close', 'Close this window.', 'Closes the message without changing anything.', ['Click the X.']),
  'edit media transcript sentences': e('Sentences', 'Show the transcript line by line.', 'Switches to sentence-length segments with their times.', ['Click Sentences.']),
  'edit media transcript words': e('Words', 'Show the transcript word by word.', 'Switches to single words with their times.', ['Click Words.']),
  'edit media confirm delete': e('Delete', 'Permanently delete the timeline.', 'Removes the timeline and all of its clips. This cannot be undone.', ['Read the message.', 'Click Delete to confirm, or Cancel.']),
  'edit sync close': e('Close', 'Close the sync window.', 'Closes it without syncing.', ['Click the X.']),
  'edit batch sync audio pick': e('Matched audio', 'Change which audio goes with this video.', 'Each video is paired with an audio file automatically. Pick a different one here if the match is wrong.', ['Open the list.', 'Choose an audio file.']),
  'edit batch sync unmatched': e('Unmatched files', 'Files that found no partner.', 'Lists videos and audio with no match. Unmatched audio is added unlinked.', ['Click to open the list.']),
  'edit batch sync name': e('Timeline name', 'Name the new timeline.', 'The timeline made from the synced pairs gets this name.', ['Type a name.']),
  'edit sync scratch replace': e('Replace scratch audio', 'Swap the camera sound for the good audio.', 'The audio recorded with the video is removed from the result and the synced audio is used.', ['Click Replace.']),
  'edit sync scratch keep': e('Keep scratch audio muted', 'Keep the camera sound but silent.', 'The audio recorded with the video stays on the timeline, muted, so you can still use it as a guide.', ['Click Keep (muted).']),
  'edit batch sync create': e('Create timeline', 'Build the synced timeline.', 'Makes a new timeline with each video and its matched audio lined up. Disabled while matching or when no pairs were found.', ['Check the pairs.', 'Click the create button.']),
  'edit sync audio pick': e('Audio file', 'Choose the audio to sync to.', 'Pick the separate recording that belongs with this video.', ['Open the list.', 'Choose an audio file.']),
  'edit sync nudge': e('Fine offset', 'Shift the audio a tiny amount.', 'Moves the synced audio earlier or later by 1 or 10 milliseconds to line it up exactly.', ['Click a nudge button.', 'Listen and repeat if needed.']),
  'edit sync nudge reset': e('Reset offset', 'Remove your fine adjustment.', 'Sets the nudge back to zero and uses the offset that was found.', ['Click Reset.']),
  'edit sync apply': e('Sync', 'Apply the sync.', 'Moves the audio to line up with the video using the offset shown. Disabled until a match has been found.', ['Wait for the match.', 'Click Sync.']),
  'edit mask use cloud': e('Use Cloud Instead', 'Mask using the online service instead.', 'Shown when the picture only exists online. Switches the masking tool to the cloud version so you do not have to save the file first.', ['Click Use Cloud Instead.']),
  'edit mask dismiss error': e('Dismiss', 'Close the error message.', 'Hides the message so you can try again.', ['Click Dismiss.']),
  'edit mask mode add': e('Add or remove', 'Choose whether clicks add to or remove from the mask.', 'Add grows the mask over what you click. Remove takes the area out of the mask.', ['Choose Add or Remove.', 'Click on the picture.']),
  'edit mask text prompt': e('Describe what to mask', 'Type the object you want selected.', 'Describe it in a few words and the mask is made for it.', ['Type a word or short phrase.', 'Press Enter.']),
  'edit mask prompts badge': e('Prompts', 'See what you have asked for.', 'Opens the list of clicks, boxes and words used so far.', ['Click the badge.']),
  'edit mask objects badge': e('Detected objects', 'See the objects the tool found.', 'Opens a list of the objects found automatically. Pick one to mask it.', ['Click the badge.', 'Choose an object.']),
  'edit mask object all': e('All objects', 'Mask every detected object.', 'Selects all the objects the tool found at once.', ['Click All.']),
  'edit mask scrub': e('Video position', 'Scrub through the clip.', 'Drag to move to another frame while you work on the mask.', ['Drag the slider.']),
  'edit mask view source': e('Source view', 'Show the original video.', 'Switches the preview to the unmasked picture.', ['Click Src.']),
  'edit mask view mask': e('Mask view', 'Show the masked result.', 'Switches the preview to the masked video. Disabled until a mask exists.', ['Click Mask.']),
  'edit mask cutoff': e('Mask cutoff', 'How sure the tool must be to include an area.', 'Higher values keep only clear matches; lower values include more.', ['Drag the slider.']),
  'edit mask edge blur': e('Edge blur', 'Blur the edge of the mask.', 'Softens the edge of the cut-out. Measured in pixels.', ['Drag the slider.']),
  'edit mask edge feather': e('Edge feather', 'Fade the edge of the mask.', 'Spreads the edge into a gentle fade. Measured in pixels.', ['Drag the slider.']),
};

export const CLIPS: Record<string, string> = {
};
