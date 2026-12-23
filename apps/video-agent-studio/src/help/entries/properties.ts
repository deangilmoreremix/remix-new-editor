import type { HelpEntries } from '../types';

/** Clip Properties panel (right side) and the preview overlays that edit the same values. */
const SPEEDS: ReadonlyArray<readonly [string, string]> = [
  ['0.25\u00D7', 'quarter speed, a very slow motion'], ['0.5\u00D7', 'half speed'], ['0.75\u00D7', 'three quarters speed'],
  ['1\u00D7', 'normal speed'], ['1.25\u00D7', 'a little faster'], ['1.5\u00D7', 'one and a half times faster'],
  ['2\u00D7', 'twice as fast'], ['4\u00D7', 'four times as fast'],
];

const speedEntries: HelpEntries = Object.fromEntries(SPEEDS.map(([label, meaning]) => [
  `${label.toLowerCase()}$`,
  { what: `Plays this clip at ${meaning}.`, how: 'Select the clip, then click the preset. Use Reset Speed to go back to normal.' },
]));

export const PROPERTIES_HELP: HelpEntries = {
  ...speedEntries,
  'scale$': { what: 'Makes the selected clip larger or smaller, keeping its proportions.', how: 'Drag the slider, or click the number and type a value. 100% is the original size.' },
  'horizontal scale$': { what: 'Stretches the clip wider or narrower only.', how: 'Drag the slider or type a value. Leave Scale alone to keep proportions.' },
  'vertical scale$': { what: 'Stretches the clip taller or shorter only.', how: 'Drag the slider or type a value.' },
  'horizontal$': { what: 'Moves the clip left or right in the frame.', how: 'Drag the slider or type a value. 0% is centred.' },
  'vertical$': { what: 'Moves the clip up or down in the frame.', how: 'Drag the slider or type a value. 0% is centred.' },
  'rotation$': { what: 'Rotates the clip around its centre.', how: 'Drag the slider or type an angle in degrees.' },
  'opacity$': { what: 'Sets how see-through the clip is. 100% is fully visible.', how: 'Drag the slider or type a value. Add keyframes to fade it over time.' },
  'corner radius$': { what: 'Rounds the corners of the clip.', how: 'Drag the slider or type a value in pixels.' },
  'crop left$': { what: 'Hides the left part of the clip.', how: 'Drag the slider, or drag the left edge handle in the preview.' },
  'crop right$': { what: 'Hides the right part of the clip.', how: 'Drag the slider, or drag the right edge handle in the preview.' },
  'crop top$': { what: 'Hides the top part of the clip.', how: 'Drag the slider, or drag the top edge handle in the preview.' },
  'crop bottom$': { what: 'Hides the bottom part of the clip.', how: 'Drag the slider, or drag the bottom edge handle in the preview.' },
  'fade in$': { what: 'Fades the clip in from nothing at its start.', how: 'Drag the slider or type a value. A larger value gives a slower fade.' },
  'fade out$': { what: 'Fades the clip out to nothing at its end.', how: 'Drag the slider or type a value. A larger value gives a slower fade.' },
  'enter an exact': { what: 'Lets you type a precise number for this property instead of dragging.', how: 'Click it, type the value and press Enter.' },
  'reset the entire group': { what: 'Puts every property in this group back to its default.', how: 'Click it. Keyframes you added for them are kept unless you delete them.' },
  'reset ': { what: 'Puts this property back to its default value.', how: 'Click it.' },
  'add a keyframe at the playhead': { what: 'Stores this property\u2019s current value at the playhead, so it can change over time.', how: 'Move the playhead, set the value you want, then click it. Add a second keyframe at another time.' },
  'delete the keyframe at the playhead': { what: 'Removes the keyframe at the playhead.', how: 'Move the playhead onto a keyframe and click it.' },
  'no earlier keyframe': { what: 'Jumps to the previous keyframe. It is disabled because there is none before the playhead.', how: 'Add a keyframe earlier on the timeline to enable it.' },
  'no later keyframe': { what: 'Jumps to the next keyframe. It is disabled because there is none after the playhead.', how: 'Add a keyframe later on the timeline to enable it.' },
  'previous keyframe': { what: 'Moves the playhead to the previous keyframe.', how: 'Click it.' },
  'next keyframe': { what: 'Moves the playhead to the next keyframe.', how: 'Click it.' },
  'collapse properties': { what: 'Folds the Properties panel away to give the preview more room.', how: 'Click it. Select a clip and open the panel again when you need it.' },
  'rotate clip': { what: 'Rotates the clip with a handle in the preview.', how: 'Drag the handle. Hold Shift to snap to steps.' },
  'scale clip proportionally': { what: 'Resizes the clip from a corner handle, keeping its proportions.', how: 'Drag a corner handle in the preview.' },
  'crop top edge': { what: 'Crops the top of the clip.', how: 'Drag the handle inward to cover the top.' },
  'crop bottom edge': { what: 'Crops the bottom of the clip.', how: 'Drag the handle inward to cover the bottom.' },
  'crop left edge': { what: 'Crops the left of the clip.', how: 'Drag the handle inward to cover the left side.' },
  'crop right edge': { what: 'Crops the right of the clip.', how: 'Drag the handle inward to cover the right side.' },
  'high quality': { what: 'Chooses how sharp the preview is. High quality shows the original media and may use more memory.', how: 'Click it to switch between preview qualities. The export is not affected.' },
  'toggle title/action safe-area': { what: 'Shows guides for the area where titles and action stay visible on most screens and platforms.', how: 'Click it to show or hide the guides. They help when framing vertical video.' },
};

export const INSPECTOR_TABS_HELP: HelpEntries = {
  'basic$': { what: 'Position, size, rotation, opacity and crop for the selected clip.', how: 'Select a clip on the timeline, then adjust the sliders or type exact values.' },
  'video$': { what: 'Video settings for the selected clip, such as colour, effects and speed.', how: 'Select a video clip, then change a setting. Add keyframes to animate it.' },
  'audio$': { what: 'Audio settings for the selected clip, such as volume, fades and clean-up.', how: 'Select a clip with sound, then drag the volume or choose an audio tool.' },
  'animation$': { what: 'Motion for the selected clip: speed, fades, zoom curves and transitions.', how: 'Select a clip and pick a preset, or add keyframes for exact control.' },
  'zoom curve': { what: 'Chooses the motion curve of an automatic zoom on this clip, such as a punch-in or a slow push.', how: 'Open it and pick a curve. Choose None to remove the zoom.' },
  'transition type': { what: 'Sets how this clip comes in from the previous clip on the same track, for example a dissolve or wipe.', how: 'Open it and pick a type. Choose None to remove it. Place two clips next to each other first.' },
};
