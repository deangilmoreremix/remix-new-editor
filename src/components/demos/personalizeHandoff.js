// personalizeHandoff.js
//
// "Preview and approve" from a demo card's sidebar: opens the full personalization
// modal straight on step 4 (the advanced Before/After viewer, approve, render) for
// THIS card's video, with the details the visitor already typed. The render itself
// stays signed-in; opening the modal is free.

import { sanitizeInputs } from './personalizeLiveRecipes.js';

/** Sidebar fields -> the modal's client profile. */
export function clientFromDetails({ inputs = {}, website = '' } = {}) {
  const v = sanitizeInputs(inputs);
  const client = {};
  if (v.firstName) client.name = v.firstName;
  if (v.company) client.businessName = v.company;
  if (v.painPoint) client.callToAction = v.painPoint;
  if (website) client.website = website;
  return client;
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
  const title = card?.querySelector('h3')?.textContent?.trim() || video?.getAttribute('aria-label') || frame.dataset.pzTitle || 'Demo';
  const videoSrc = video?.currentSrc || video?.getAttribute('src') || frame.querySelector('source')?.getAttribute('src') || frame.dataset.pzSrc || '';
  const posterSrc = video?.getAttribute('poster') || frame.dataset.pzPoster || frame.querySelector('img')?.getAttribute('src') || '';
  if (!videoSrc) return null;
  return { asset: { slug: slug || `card-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, title, videoSrc, posterSrc }, source: 'demo' };
}

export async function openPreviewAndApprove(frame, state, trigger = null) {
  const found = await assetForFrame(frame);
  if (!found) return false;
  const { personalizeDemoAsset } = await import('./personalizeDemo.js');
  await personalizeDemoAsset(found.asset, {
    source: found.source,
    trigger,
    access: 'anonymous',
    initialGuidedStep: 4,
    initialClient: clientFromDetails(state),
  });
  return true;
}
