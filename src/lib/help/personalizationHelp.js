// Hover help for the personalization modal, built from the feature inventory in features/personalization/help/modalFeatures.js.
// It is looked up before the shared studio copy (lib/help/studioHelp.js) for controls inside the modal ([data-pz-modal]), because the
// shared copy is written for the creation studios and gets some modal labels wrong ("Search by name and location" is not a list filter).
// Rows that already have a <Tip> in the layer editor (`tip` set) are left out: that tooltip is the one people see.

import { MODAL_FEATURES } from '../../features/personalization/help/modalFeatures.js';
import { helpKey } from './studioHelp.js';
import { TESTID_HELP } from '../../features/personalization/help/testidHelp.js';

export const PERSONALIZATION_HELP = Object.fromEntries(
  MODAL_FEATURES.filter((row) => !row.tip).map((row) => [helpKey(row.key), { name: row.label, summary: row.summary, what: row.what, shortcut: undefined }]),
);

const TIMING = {
  start: { name: 'Start time', summary: 'When this layer appears.', what: 'Drag to change it, or use the arrow keys for one frame at a time.' },
  end: { name: 'End time', summary: 'When this layer leaves.', what: 'Drag to change it, or use the arrow keys for one frame at a time.' },
  move: { name: 'Move on the timeline', summary: 'Slide the whole layer earlier or later.', what: 'Its length stays the same.' },
};

const IMAGE_PRESET = { name: 'Image style preset', summary: 'One-click look for this picture.', what: 'Sets shape, border, shadow and fit together. You can still change each one after.' };

/** Modal help entry for a control label, or null (the caller then falls back to the shared studio copy). */
export function resolvePersonalizationHelp(label) {
  const raw = String(label || '').trim();
  // "Tagline (optional)": helpKey leaves the unclosed "(optional" behind.
  const key = helpKey(raw).replace(/\s*\(optional$/, '');
  if (PERSONALIZATION_HELP[key]) return PERSONALIZATION_HELP[key];
  // "Browse all 137 designs": the count changes with the library.
  if (/^browse all \d+ designs$/.test(key)) return PERSONALIZATION_HELP['browse all designs'] || null;
  // Timeline handles carry the layer name: "Logo starts at 0.0 s", "Headline ends at 5.0 s", "Retime Logo on the timeline".
  if (/^image style preset: /.test(key)) return IMAGE_PRESET;
  if (/ starts at \d/.test(key)) return TIMING.start;
  if (/ ends at \d/.test(key)) return TIMING.end;
  if (/^retime .+ on the timeline$/.test(key)) return TIMING.move;
  // Position presets: "Move layer to Top left".
  if (/^move layer to /.test(key)) return { name: 'Position preset', summary: 'Snap this layer to a spot on the picture.', what: 'You can still drag it afterwards.' };
  // Labels that carry a name, time or colour at the end.
  if (/^use #?[0-9a-f]{3,8}$/.test(key) || /^use (rgb|hsl)/.test(key)) return { name: 'Colour swatch', summary: 'Use this colour.', what: 'Sets the colour field to this swatch.' };
  if (/^delete saved search /.test(key)) return { name: 'Delete saved search', summary: 'Remove this saved search.', what: 'Only the saved search is removed, not any businesses you already found.' };
  if (/^report a problem with /.test(key)) return { name: 'Looks wrong', summary: 'Flag this business as a bad match.', what: 'Pick a reason. It is hidden from your results, and you can undo it from the hidden bar.' };
  if (/^easing after the keyframe at /.test(key)) return { name: 'Easing', summary: 'How the motion eases after this keyframe.', what: 'Controls the speed curve to the next keyframe.' };
  if (/^delete the keyframe at /.test(key)) return { name: 'Delete keyframe', summary: 'Remove this keyframe.', what: 'The layer then glides between the keyframes that remain.' };
  return null;
}

/** Modal help entry for a control's data-testid (see features/personalization/help/testidHelp.js), or null. */
export function resolveHelpByTestId(testId) {
  const row = TESTID_HELP[String(testId || '')];
  return row ? { name: row[0], summary: row[1], what: row[2], shortcut: undefined } : null;
}
