// personalizeHandoff.js
//
// "Preview and approve" from a demo card's sidebar: opens the full personalization
// modal straight on step 4 (the advanced Before/After viewer, approve, render) for
// THIS card's video, with the details the visitor already typed. The render itself
// stays signed-in; opening the modal is free.

import { sanitizeInputs } from './personalizeLiveRecipes.js';
import { emptyAssets } from '../../features/personalization/practice/practiceInput.js';

/** Sidebar fields -> the modal's client profile. */
export function clientFromDetails({ inputs = {}, website = '', brand = null } = {}) {
  const v = sanitizeInputs(inputs);
  const client = {};
  if (v.firstName) client.name = v.firstName;
  if (v.company) client.businessName = v.company;
  // Role and the offer/message feed the editor's headline and offer layers (same mapping as the practice studio).
  if (v.title) client.productService = v.title;
  if (v.painPoint) { client.callToAction = v.painPoint; client.offer = v.painPoint; }
  if (website) client.website = website;
  // The colour picked in the sidebar becomes the editor's brand colour, so step 4 matches what the visitor already saw.
  if (/^#[0-9a-f]{6}$/i.test(brand?.accent || '')) client.brandColors = { primary: brand.accent };
  return client;
}

/** The discovered logo, as the editor's starting asset library (undefined when there is none). */
export function assetsFromDetails({ brand = null } = {}) {
  return brand?.logo ? emptyAssets(brand.logo) : undefined;
}

/** The card's demo record: the curated one by slug, else a minimal one read off the frame. */
export async function assetForFrame(frame) {
  const slug = frame.dataset.demoSlug || frame.dataset.mmxSlug || '';
  if (slug) {
    try {
      const { getDemoBySlug } = await import('../../data/minimaxH3Demos.js');
      const demo = getDemoBySlug(slug);
      if (demo) return { asset: demo, source: 'minimax' };
    } catch { /* fall back to what the frame shows */ }
  }
  const video = frame.querySelector('video');
  const card = frame.closest('.mmx-card');
  const title = card?.querySelector('h3')?.textContent?.trim() || video?.getAttribute('aria-label') || 'Demo';
  const videoSrc = video?.currentSrc || video?.getAttribute('src') || frame.querySelector('source')?.getAttribute('src') || '';
  const posterSrc = video?.getAttribute('poster') || frame.querySelector('img')?.getAttribute('src') || '';
  if (!videoSrc) return null;
  return { asset: { slug: slug || `card-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, title, videoSrc, posterSrc }, source: 'demo' };
}

/**
 * Demos outside the MiniMax catalog (the Seedance clips, cards read off the page) carry no length or
 * shape, so the editor would fall back to 5 seconds at 16:9: a 30-second clip came out cut short and
 * a tall one cropped. Read both from the clip itself: the card's own video when it is loaded, else
 * the file's metadata. Catalog demos keep their own values.
 */
/** How long Preview and approve waits for an unloaded clip's metadata before opening anyway. */
const CLIP_SHAPE_WAIT_MS = 4000;

export async function withClipShape(asset, video = null) {
  if (asset.duration > 0 && asset.aspectRatio) return asset;
  // Best effort: if the helper can't load or the file is slow, open the editor with what we have
  // rather than leave the button doing nothing.
  let readClipMetadata, closestAspectRatio;
  try {
    ({ readClipMetadata, closestAspectRatio } = await import('../../features/personalization/shared/personalization/preview/fitSettingsToClip'));
  } catch {
    return asset;
  }
  const loaded = video && video.readyState >= 1 && video.videoWidth > 0
    ? { durationSeconds: video.duration, width: video.videoWidth, height: video.videoHeight }
    : null;
  const meta = loaded || await readClipMetadata(asset.videoSrc, CLIP_SHAPE_WAIT_MS).catch(() => null);
  if (!meta) return asset;
  const next = { ...asset };
  if (!(next.duration > 0) && Number.isFinite(meta.durationSeconds) && meta.durationSeconds > 0) next.duration = meta.durationSeconds;
  if (!next.aspectRatio && meta.width > 0 && meta.height > 0) next.aspectRatio = closestAspectRatio(meta.width, meta.height);
  return next;
}

/**
 * @param {{previewSettings?: object}} [studio]  what the practice studio already built (its PersonalizationPreviewSettings).
 *   Seeds the modal's preview once, so the visitor's headline, trim, music and look carry over. The rail passes nothing and
 *   opens exactly as before. Resolves false when the modal could not be opened.
 *   `studio.isCancelled()` lets the studio say it was closed meanwhile; the modal is then never opened.
 */
export async function openPreviewAndApprove(frame, state, trigger = null, studio = null) {
  const cancelled = () => Boolean(studio?.isCancelled?.());
  const found = await assetForFrame(frame);
  if (!found || cancelled()) return false;
  const asset = await withClipShape(found.asset, frame.querySelector('video'));
  const { personalizeDemoAsset } = await import('./personalizeDemo.js');
  if (cancelled()) return false;
  const opened = await personalizeDemoAsset(asset, {
    source: found.source,
    trigger,
    access: 'anonymous',
    initialGuidedStep: 4,
    initialClient: clientFromDetails(state),
    initialAssets: assetsFromDetails(state),
    ...(studio?.previewSettings ? { initialPreviewSettings: studio.previewSettings, isCancelled: cancelled } : {}),
  });
  return opened !== false;
}
