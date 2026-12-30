// A clip can say which of the contact's own values it needs (`requires: ['firstname']`). When the contact has no such value the clip is
// left out, so a viewer never sees a raw {{token}}, an empty strap or an invented name. With no contact (the editor preview) nothing is
// left out, so the editor can still show the clip as a chip. Used by the Remotion composition (export, preview) and the DOM overlays.
import { resolveToken } from '../../../components/personalize/tokenSchema.js';

/** true when `clip` needs a value that `profile` does not have. */
export function missingRequired(clip, profile) {
  const need = Array.isArray(clip?.requires) ? clip.requires : [];
  if (!need.length || !profile) return false;
  return need.some((key) => {
    const v = resolveToken(profile, key);
    return v === null || v === undefined || !String(v).trim();
  });
}
