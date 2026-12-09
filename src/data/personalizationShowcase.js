// Curated demos for the "Try personalization" live-preview modal.
// Demo metadata stays in minimaxH3Demos.js (single source of truth); this file
// only says WHICH demos appear, in what order, and any hand-written overlay
// recipe. A demo without a recipe gets DEFAULT_RECIPE.

import { getDemoBySlug } from './minimaxH3Demos.js';

export const SHOWCASE_SLUGS = [
  'luxury-perfume-commercial',
  'ramen-bowl-ugc-taste-test',
  'luxury-skincare-storyboard-commercial',
  'strawberry-drink-transformation-commercial',
  'morning-lip-oil-ugc-testimonial',
  'emerald-bio-serum-product-film',
];

/** slug -> recipe. Box text uses the app's `{{token}}` syntax. */
export const SHOWCASE_RECIPES = {
  'luxury-perfume-commercial': {
    boxes: [
      { id: 'greeting', kind: 'lower-third', position: 'bottom-left', text: '{{d firstName "Hello"}}, your signature scent' },
      { id: 'badge', kind: 'badge', position: 'top-right', text: '{{up company}}', requires: 'company' },
      { id: 'cta', kind: 'cta', position: 'bottom-right', text: '{{painPoint}}', requires: 'painPoint' },
    ],
  },
};

/** Resolve curated slugs to `{ demo, recipe }`, skipping any that no longer exist. */
export function getShowcaseSlides(slugs = SHOWCASE_SLUGS) {
  const slides = [];
  for (const slug of slugs) {
    const demo = getDemoBySlug(slug);
    if (demo) slides.push({ demo, recipe: SHOWCASE_RECIPES[slug] || null });
  }
  return slides;
}
