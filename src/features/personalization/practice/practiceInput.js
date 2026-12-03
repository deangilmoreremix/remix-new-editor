// practiceInput.js
//
// Turns the sidebar's state (what the visitor typed, the brand it found) plus a demo clip into the
// `PreviewInputProps` the personalization modal's own preview engine draws. Pure: no DOM, no React,
// so the same real composition that the modal and the free export use also powers the practice view.

import { buildPreviewInput } from '../shared/personalization/guided/buildPreviewInput';
import { applyLayoutPreset, createDefaultPreviewSettings } from '../shared/personalization/preview/presets';
import { settingsForAspect } from '../shared/personalization/preview/exportFormats';
import { closestAspectRatio } from '../shared/personalization/preview/fitSettingsToClip';
import { DEFAULT_PREVIEW_BRAND_COLORS } from '../shared/personalization/preview/types';

const HEX = /^#[0-9a-f]{6}$/i;

function logoAsset(url) {
  if (!url) return null;
  return { id: 'practice-logo', role: 'logo', name: 'Logo', url, isPrimary: true, createdAt: '' };
}

export function emptyAssets(logoUrl) {
  const primaryLogo = logoAsset(logoUrl);
  return {
    identities: [], primaryIdentity: null, logos: primaryLogo ? [primaryLogo] : [], primaryLogo,
    products: [], brandReferences: [], firstFrame: null, lastFrame: null, ctaGraphic: null,
    audio: [], savedReferences: [],
  };
}

/** Sidebar details -> the modal's client profile (all fields the composition reads). */
export function clientProfileFrom({ inputs = {}, website = '' } = {}) {
  const t = (v) => (typeof v === 'string' ? v.trim() : '');
  return {
    name: t(inputs.firstName),
    businessName: t(inputs.company),
    productService: t(inputs.role),
    offer: t(inputs.offer),
    callToAction: t(inputs.painPoint),
    website: t(website),
  };
}

/**
 * @param {{videoUrl:string, poster?:string, title?:string, width?:number, height?:number}} clip
 * @param {{inputs?:object, brand?:object, website?:string}} state
 * @param {{layout?:string}} [options]
 */
export function buildPracticeInput(clip, state, options = {}) {
  const brand = state.brand || {};
  let settings = createDefaultPreviewSettings({
    brandColors: {
      ...DEFAULT_PREVIEW_BRAND_COLORS,
      ...(HEX.test(brand.accent || '') ? { primary: brand.accent } : {}),
    },
  });
  if (options.layout) settings = applyLayoutPreset(settings, options.layout);
  // Keep the clip's own shape so a vertical demo is not cropped to 16:9.
  if (clip.width > 0 && clip.height > 0) settings = settingsForAspect(settings, closestAspectRatio(clip.width, clip.height));
  return buildPreviewInput({
    source: null,
    previewSettings: settings,
    previewVideo: { url: clip.videoUrl, poster: clip.poster || null, title: clip.title || 'Demo', kind: 'demo' },
    clientForm: clientProfileFrom(state),
    assets: emptyAssets(brand.logo),
  });
}
