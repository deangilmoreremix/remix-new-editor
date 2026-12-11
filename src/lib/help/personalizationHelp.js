// Hover help for the personalization modal, built from the feature inventory in features/personalization/help/modalFeatures.js.
// It is looked up before the shared studio copy (lib/help/studioHelp.js) for controls inside the modal ([data-pz-modal]), because the
// shared copy is written for the creation studios and gets some modal labels wrong ("Search by name and location" is not a list filter).
// Rows that already have a <Tip> in the layer editor (`tip` set) are left out: that tooltip is the one people see.

import { MODAL_FEATURES } from '../../features/personalization/help/modalFeatures.js';
import { helpKey } from './studioHelp.js';

export const PERSONALIZATION_HELP = Object.fromEntries(
  MODAL_FEATURES.filter((row) => !row.tip).map((row) => [helpKey(row.key), { name: row.label, summary: row.summary, what: row.what, shortcut: undefined }]),
);

/** Modal help entry for a control label, or null (the caller then falls back to the shared studio copy). */
export function resolvePersonalizationHelp(label) {
  const raw = String(label || '').trim();
  const key = helpKey(raw);
  if (PERSONALIZATION_HELP[key]) return PERSONALIZATION_HELP[key];
  // "Browse all 137 designs": the count changes with the library.
  if (/^browse all \d+ designs$/.test(key)) return PERSONALIZATION_HELP['browse all designs'] || null;
  return null;
}
