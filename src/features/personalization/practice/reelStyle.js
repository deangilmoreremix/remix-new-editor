// reelStyle.js
//
// The same recipe the before/after personalization reels use (OpenHiggsBolt video/personalized-gallery
// buildInput.ts), so the practice studio offers every feature kind the reels advertise, built the same way:
// designs take turns on a timeline (fractions of the video) so they never sit on top of each other.
// Pure: settings in, settings out. The design catalog registers when the composition module loads.

import { addDesignTemplate, applyDesignTemplate, createLayer } from '../shared/personalization/preview/presets';
import { presetStyle, IMAGE_PRESETS, IMAGE_PRESET_ORDER } from '../shared/personalization/preview/imagePresets';
import { captionPreset, scriptToCues, ALL_CAPTION_PRESETS } from '../shared/personalization/preview/captions';
import recipes from '../../../data/personalizedReelRecipes.json';
import { getRemotionDesignTemplate, listRemotionDesignTemplatesByCategory } from '../shared/personalization/templates/registry';

/** The reels' timeline windows, as fractions of the video (end card takes the last 20%). */
export const WINDOWS = {
  transition: [0, 0.1],
  logo: [0.08, 0.34],
  lowerThird: [0.1, 0.34],
  headline: [0.34, 0.58],
  captions: [0.36, 0.58],
  photo: [0.58, 0.8],
  promo: [0.58, 0.8],
  cornerLogo: [0.34, 0.8],
  effect: [0, 0.8],
};

const PROMO_ON_LEFT = new Set(['rve-animated-list']);
const PROMO_PLACE = {
  'promo-cta': { x: 0.75, y: 0.52, scale: 0.56 },
  'rve-notification-pop': { x: 0.66, y: 0.28, scale: 0.66 },
};
const EFFECT_OPACITY = 0.5;

/** One picker per feature kind the reels showcase. `category` is the design catalog category. */
export const STYLE_KINDS = [
  { key: 'scene', label: 'Opening scene', category: 'full-scene' },
  { key: 'transition', label: 'Transition', category: 'transition' },
  { key: 'logo', label: 'Logo animation', category: 'logo-reveal' },
  { key: 'lowerThird', label: 'Lower third', category: 'lower-third' },
  { key: 'headline', label: 'Animated headline', category: 'animated-headline' },
  { key: 'promo', label: 'Promo or call to action', category: 'promo-cta' },
  { key: 'effect', label: 'Background effect', category: 'visual-effect' },
];

// Designs that draw an opaque full-frame card or no business content are left out, as in the reels.
const SKIP = new Set(['scramble-text']);

/**
 * Designs offered for a kind: everything in the catalog category, plus every design the reels use for that kind
 * (the reels pick some designs from neighbouring categories, e.g. a scene from the headline family). Labels come
 * from the registry, so a new design shows up with no code change.
 */
export function designChoices(kind) {
  const spec = STYLE_KINDS.find((k) => k.key === kind);
  if (!spec) return [];
  const ok = (d) => d && !SKIP.has(d.id) && d.capabilities?.browserExport !== false && d.previewCompatible !== false;
  const ids = new Set([
    ...listRemotionDesignTemplatesByCategory(spec.category).map((d) => d.id),
    ...recipes.map((r) => r[kind]).filter(Boolean),
  ]);
  return [...ids].map(getRemotionDesignTemplate).filter(ok).map((d) => ({ id: d.id, label: d.name }));
}

export const IMAGE_STYLE_CHOICES = IMAGE_PRESET_ORDER.map((id) => ({ id, label: IMAGE_PRESETS[id].label }));
export const CAPTION_CHOICES = ALL_CAPTION_PRESETS.map((p) => ({ id: p.id, label: p.label }));

export const EMPTY_STYLE = {
  scene: null, transition: null, logo: null, lowerThird: null, headline: null, promo: null, effect: null,
  image: null, captions: null,
};

/** True when the visitor picked at least one reel feature. */
export const hasStyle = (style) => !!style && Object.values(style).some(Boolean);

const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : d);

/**
 * @param {object} settings  PersonalizationPreviewSettings (durationInFrames and fps already final)
 * @param {object} style     { scene, transition, logo, lowerThird, headline, promo, effect, image, captions }
 * @param {object} ctx       { businessName, headline, offer, cta, tagline, phone, website, logoUrl, photoUrl }
 */
export function applyReelStyle(settings, style, ctx) {
  if (!hasStyle(style)) return settings;
  const L = settings.durationInFrames;
  const fps = settings.fps || 30;
  const at = (f) => Math.round(f * L);
  const win = (w) => ({ startFrame: at(w[0]), endFrame: at(w[1]) - 1 });
  const design = { ...ctx, productUrl: ctx.photoUrl || undefined, serviceUrl: ctx.photoUrl || undefined };
  let out = settings;

  if (ctx.logoUrl && (style.logo || style.scene || style.transition)) {
    // The layout may already carry a logo layer: reuse it for the corner window instead of drawing a second copy.
    const corner = { x: 0.08, y: 0.08, scale: 0.13, imageUrl: ctx.logoUrl, ...win(WINDOWS.cornerLogo) };
    const hasLogo = out.layers.some((l) => l.kind === 'logo');
    out = { ...out, layers: hasLogo ? out.layers.map((l) => (l.kind === 'logo' ? { ...l, ...corner } : l)) : [...out.layers, createLayer('logo', corner)] };
  }
  if (style.image && ctx.photoUrl) {
    const onLeft = !PROMO_ON_LEFT.has(style.promo);
    out = {
      ...out,
      layers: [...out.layers, createLayer('productImage', {
        x: onLeft ? 0.24 : 0.76, y: 0.44, scale: 0.3, imageUrl: ctx.photoUrl,
        imageStyle: presetStyle(style.image, out.aspectRatio || '16:9', false), animation: 'pop', ...win(WINDOWS.photo),
      })],
    };
  }

  const timed = [
    [style.effect, WINDOWS.effect, 'effect'],
    [style.transition, WINDOWS.transition, 'transition'],
    [style.logo, WINDOWS.logo, 'logo'],
    [style.lowerThird, WINDOWS.lowerThird, 'lowerThird'],
    [style.headline, WINDOWS.headline, 'headline'],
    [style.promo, WINDOWS.promo, 'promo'],
  ];
  for (const [id, w, kind] of timed) {
    if (!id) continue;
    const before = out.layers.length;
    out = addDesignTemplate(out, id, design);
    if (out.layers.length === before) continue; // unknown or already added
    const layer = out.layers[out.layers.length - 1];
    const placed = {
      ...layer, ...win(w), animationDelay: 0,
      ...(kind === 'promo' ? PROMO_PLACE[id] || {} : {}),
      ...(kind === 'effect' ? { opacity: EFFECT_OPACITY } : {}),
    };
    out = { ...out, layers: [...out.layers.slice(0, -1), placed] };
  }
  if (style.scene) out = applyDesignTemplate(out, style.scene, design, 'intro');

  if (style.captions) {
    const colors = out.brandColors || {};
    const cs = captionPreset(style.captions, { primary: hex(colors.primary, '#29d3f2'), accent: hex(colors.accent, '#facc15'), text: '#ffffff' });
    const line = [ctx.offer, ctx.businessName ? `at ${ctx.businessName}` : ''].filter(Boolean).join(' ').trim() || ctx.headline || '';
    if (cs && line) {
      const [s0, s1] = WINDOWS.captions;
      const t0 = (s0 * L) / fps;
      const cues = scriptToCues(`${line}.`, ((s1 - s0) * L) / fps, 5).map((c) => ({ ...c, start: c.start + t0, end: c.end + t0 }));
      out = { ...out, captions: { enabled: true, cues, style: cs } };
    }
  }
  return out;
}

/** The 32 reels' recipes (design ids), generated from OpenHiggsBolt video/personalized-gallery/src/reels.ts. */
export const REEL_RECIPES = recipes;

/** The studio style a reel used, so "Start from a reel" reproduces it. `look` is returned separately. */
export function styleFromRecipe(recipe) {
  const { id: _id, look, ...style } = recipe;
  return { style: { ...EMPTY_STYLE, ...style }, look };
}
