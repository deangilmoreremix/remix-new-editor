import type { HelpEntries } from '../types';

/** Timeline toolbar, transport, track headers and preview controls. */
export const TIMELINE_HELP: HelpEntries = {
  'selection mode': {
    what: 'The default tool: select, move and trim clips.',
    how: 'Click a clip to select it, drag it to move it, or drag its edges to trim. Shortcut V.',
  },
  'trim mode': {
    what: 'Trims a clip edge and pulls the following clips along so no gap is left.',
    how: 'Choose it, then drag a clip edge. Shortcut N.',
  },
  'slip mode': {
    what: 'Changes which part of the source a clip shows, without moving the clip or changing its length.',
    how: 'Choose it, then drag inside the clip. Shortcut U.',
  },
  'rate stretch': {
    what: 'Changes a clip\u2019s speed by dragging its edge, keeping the same source range.',
    how: 'Choose it, then drag either edge of the clip. Dragging out slows it down.',
  },
  'blade mode': {
    what: 'Cuts a clip in two at the point you click.',
    how: 'Choose it and click a clip where you want the cut. Shortcut B.',
  },
  'pen mode': {
    what: 'Draws keyframes on the selected clip, for example for volume or opacity.',
    how: 'Select a clip, choose it, and click on the clip to add a keyframe. Shortcut P.',
  },
  'split the selected clip': {
    what: 'Cuts the selected clip at the playhead.',
    how: 'Move the playhead to the cut point, select the clip and click it. Shortcut C.',
  },
  'snapping': {
    what: 'Makes clips and the playhead snap to edges and markers while you drag.',
    how: 'Click to turn it on or off. Shortcut S.',
  },
  'record voiceover': {
    what: 'Records from your microphone straight onto an audio track.',
    how: 'Move the playhead where it should start, click it, allow microphone access and speak. Click again to stop.',
  },
  'speed$': {
    what: 'Sets the preview playback speed. It does not change the exported video.',
    how: 'Open it and choose a speed.',
  },
  'play (': {
    what: 'Plays or pauses the timeline from the playhead.',
    how: 'Click it, or press Space.',
  },
  'zoom out timeline': { what: 'Shows more of the timeline at once.', how: 'Click it, or drag the zoom slider left.' },
  'zoom in timeline': { what: 'Shows a shorter stretch of the timeline in more detail.', how: 'Click it, or drag the zoom slider right.' },
  'zoom timeline': { what: 'Sets how much of the timeline is visible.', how: 'Drag the slider.' },
  'fit to view': { what: 'Zooms so the whole timeline fits on screen.', how: 'Click it. Shortcut Shift+Z.' },
  'timeline frame rate': {
    what: 'Sets the frames per second of this timeline and of the export.',
    how: 'Open it and choose 24, 25, 30, 50 or 60. Match your footage where possible.',
  },
  'aspect ratio': {
    what: 'Sets the shape of the video, for example landscape, square or portrait.',
    how: 'Open it and choose a ratio. Clips keep their framing and you can reposition them in Properties.',
  },
  'fullscreen preview': { what: 'Shows the preview full screen.', how: 'Click it. Press Escape to leave.' },
  'hide track': { what: 'Hides this track from the preview and the export.', how: 'Click the eye. Click again to show it.' },
  'mute track': { what: 'Silences this track in the preview and the export.', how: 'Click the speaker. Click again to unmute.' },
  'lock track': {
    what: 'Protects this track from moving, trimming, deleting or dropping clips onto it.',
    how: 'Click the lock. Click again to unlock.',
  },
  'auto-ducking': {
    what: 'Lowers music or other follower tracks automatically while speech plays on the anchor track.',
    how: 'Turn it on for the track, then assign roles: speech as the anchor and music as the follower.',
  },
  'keep at least one video track': {
    what: 'The last video track cannot be deleted.',
    how: 'Add another video track first if you want to remove this one.',
  },
  'new track': {
    what: 'Adds a new video, audio or caption track.',
    how: 'Open it and choose the track type.',
  },
  'sequence cycle detected': {
    what: 'A sequence contains itself, which cannot be rendered.',
    how: 'Open the sequence and remove the nested copy of itself.',
  },
};
