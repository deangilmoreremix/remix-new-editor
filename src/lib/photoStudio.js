// src/lib/photoStudio.js
// AI Photo Studio — 6 categories × 5 styles = 30 product-photography presets.
// Port of Open-Pomelli's photo-studio.ts and photo-styles.ts.

import { muapi } from './muapi.js';
import { generateId } from './brandStore.js';
import { PHOTO_CATEGORIES, ALL_PHOTO_PRESETS, findStyle, buildPhotoshootPrompt } from './photoStyles.js';
import { usableImageRefs } from './imageRefs.js';

export { PHOTO_CATEGORIES, ALL_PHOTO_PRESETS, findStyle, buildPhotoshootPrompt };

export async function generateProductPhoto({ productImageUrl, logoUrl, brand = null, category, style, direction = '', resolution = '2k', aspect }) {
  const found = findStyle(category, style) || ALL_PHOTO_PRESETS[0];
  const styleMeta = found.style;
  const categoryMeta = found.category;
  const prompt = buildPhotoshootPrompt(styleMeta, brand, direction);
  const aspectRatio = aspect || styleMeta.aspect;

  // The logo is a bonus reference: an SVG/ICO logo would make the edit model reject the whole job.
  const refs = [productImageUrl, ...usableImageRefs([logoUrl])];

  // nano-banana-2-edit with the product photo (and brand logo) as references.
  const imageUrl = await muapi.imageEdit2(prompt, refs, {
    aspectRatio,
    resolution: ['1k', '2k', '4k'].includes(resolution) ? resolution : '2k',
    outputFormat: 'png',
  });
  if (!imageUrl) throw new Error('Photo studio returned no image');

  return {
    id: generateId(),
    productImageUrl,
    category: categoryMeta.label,
    categoryId: categoryMeta.id,
    styleId: styleMeta.id,
    styleLabel: styleMeta.label,
    prompt,
    imageUrl,
    aspect: aspectRatio,
    resolution,
    createdAt: new Date().toISOString(),
  };
}
