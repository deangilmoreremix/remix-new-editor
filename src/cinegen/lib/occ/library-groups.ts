// [remix] The shared category of a library animation (the same names the landing page and the Personalization modal use).
// One taxonomy file (src/data/libraryTaxonomy.json) decides it, so the three places cannot disagree. Items it does not list keep their old group.
import taxonomy from '../../../data/libraryTaxonomy.json';
import labels from '../../../data/libraryGroupLabels.json';

const T = taxonomy as Record<string, { group: string }>;
const L = labels as Record<string, string>;

/** Shared category label for a library item id (HyperFrames / Remotion ids as they are; motion graphics as `mg:<id>`), or undefined if unlisted. */
export function libraryGroupOf(id: string): string | undefined {
  const g = T[id]?.group;
  return g ? L[g] : undefined;
}

/** Shared categories in the order the landing page uses. */
export const LIBRARY_GROUP_ORDER: string[] = Object.values(L);
