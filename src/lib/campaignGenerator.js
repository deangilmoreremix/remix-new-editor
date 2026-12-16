// src/lib/campaignGenerator.js
// Campaign generation — 6 goals → 4 on-brand concepts with platform-specific assets.
// Port of Open-Pomelli's campaign-generator.ts and asset-generator.ts.

import { muapi } from './muapi.js';
import { generateId } from './brandStore.js';
import { PLATFORMS } from './platforms.js';
import { CAMPAIGN_GOALS, buildConceptsPrompt, buildCopyPrompt, buildImagePrompt, parseJSON, truncateToWordCap, goalLabel, normalizeConcepts, normalizeCopy } from './campaignPrompts.js';
import { defaultLayout } from './layout.js';
import { usableImageRefs } from './imageRefs.js';

export { CAMPAIGN_GOALS, buildConceptsPrompt, buildCopyPrompt, buildImagePrompt, parseJSON, truncateToWordCap, goalLabel, normalizeConcepts, normalizeCopy };

export async function generateCampaignConcepts(brand, goal, direction = '') {
  const raw = await muapi.text(buildConceptsPrompt(brand, goal, direction));
  return normalizeConcepts(raw);
}

/**
 * The logo (when it is a raster image) is passed as a reference so the creative stays on-brand. An SVG/ICO logo, or a
 * reference the model rejects, never blocks the asset: it falls back to plain text-to-image.
 */
async function renderImage(brand, platformMeta, imagePrompt) {
  const refs = usableImageRefs([brand.logoUrl]);
  if (refs.length > 0) {
    try {
      const url = await muapi.imageEdit(imagePrompt, refs, platformMeta.aspect);
      if (url) return url;
    } catch (e) {
      console.warn('[campaignGenerator] logo-referenced image failed, retrying without the logo:', e?.message || e);
    }
  }
  return muapi.image(imagePrompt, platformMeta.aspect);
}

/** New background for an existing asset ("Swap image"), or a text-free one for the canvas editor ("Clean background"). */
export async function regenerateImage(brand, concept, platform, headline, opts = {}) {
  const platformMeta = PLATFORMS.find((p) => p.id === platform) || PLATFORMS[0];
  const imagePrompt = buildImagePrompt(brand, concept, { platform: platformMeta.id }, headline, opts);
  return renderImage(brand, platformMeta, imagePrompt);
}

export async function generateAssetForConcept(brand, concept, platform, opts = {}) {
  const platformMeta = PLATFORMS.find((p) => p.id === platform) || PLATFORMS[0];

  const copyRaw = await muapi.text(buildCopyPrompt(brand, concept, { platform: platformMeta.id }));
  const { headline, body, cta } = normalizeCopy(copyRaw, platformMeta.id);

  // The copy is laid over the picture by the canvas editor, so the picture itself carries no text.
  const imageUrl = await renderImage(
    brand,
    platformMeta,
    buildImagePrompt(brand, concept, { platform: platformMeta.id }, headline, { noText: opts.noText ?? true }),
  );

  const fontFamily = (brand.fonts || []).find((f) => f && !/^-/.test(f) && !/^system-ui$/i.test(f));
  return {
    id: generateId(),
    campaignId: null,
    platform: platformMeta.id,
    format: platformMeta.label,
    imageUrl: imageUrl || '',
    headline,
    body,
    cta,
    layout: defaultLayout(headline, body, cta, fontFamily ? `${fontFamily}, system-ui, sans-serif` : 'system-ui, sans-serif'),
    // Which concept/platform made this asset, so the editor can regenerate its image.
    variants: { conceptIndex: concept.index ?? 0, platformId: platformMeta.id },
    createdAt: new Date().toISOString(),
  };
}
