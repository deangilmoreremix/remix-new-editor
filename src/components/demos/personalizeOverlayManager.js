// personalizeOverlayManager.js
//
// Draws the visitor's personalization on top of the demo videos that are
// already on the page. Pure DOM, no React, no network.
//
// Only demo TEMPLATE cards are personalized: the `.mmx-frame` video frame inside
// a `.mmx-card` (landing/sections/minimax/mediaFrame.js; every template section
// and DemoCard use it). Hero, tours, screen captures and anything marked
// `data-no-personalize` (before/after comparisons) are left alone. One
// absolutely positioned layer per frame is enough. Frames that mount lazily
// are picked up by a MutationObserver, and only frames near the viewport are
// rendered.
//
// The layer is sized to the video's *picture* (not the frame), so a letterboxed
// or vertical clip never gets text on the black bars.

import { resolveRecipe } from './personalizeLiveRecipes.js';
import { SHOWCASE_RECIPES } from '../../data/personalizationShowcase.js';

export const CARD_FRAME_SELECTOR = '.mmx-card:not([data-no-personalize]) .mmx-frame:not([data-no-personalize])';
const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Where the picture sits inside a frame for object-fit: contain.
 * Falls back to the whole frame when the video size is not known yet
 * (poster only) or the fit is `cover`.
 * @returns {{left:number,top:number,width:number,height:number}}
 */
export function computeContentBox(frameW, frameH, videoW, videoH, fit = 'contain') {
  const whole = { left: 0, top: 0, width: frameW, height: frameH };
  if (!(frameW > 0 && frameH > 0 && videoW > 0 && videoH > 0) || fit === 'cover') return whole;
  const scale = Math.min(frameW / videoW, frameH / videoH);
  const width = videoW * scale;
  const height = videoH * scale;
  return { left: (frameW - width) / 2, top: (frameH - height) / 2, width, height };
}

const POSITION_STYLE = {
  // Left-hand groups clear the 26px sidebar tab that sits on the frame's left edge.
  'top-left': { top: '4%', left: 'calc(3% + 28px)', alignItems: 'flex-start' },
  'top-right': { top: 'calc(4% + 30px)', right: '3%', alignItems: 'flex-end' },
  'bottom-left': { bottom: '5%', left: 'calc(3% + 28px)', alignItems: 'flex-start' },
  'bottom-right': { bottom: '5%', right: '3%', alignItems: 'flex-end' },
};

function boxElement(box, accent) {
  const el = document.createElement('span');
  el.textContent = box.text; // textContent only: visitor text is never parsed as HTML
  const tinted = accent && HEX.test(accent) && box.kind !== 'lower-third';
  Object.assign(el.style, {
    padding: '0.35em 0.7em',
    borderRadius: '0.4em',
    fontWeight: '600',
    lineHeight: '1.25',
    fontSize: 'clamp(9px, 3.4cqw, 18px)',
    maxWidth: '100%',
    boxShadow: '0 2px 10px rgba(0,0,0,.35)',
    whiteSpace: box.kind === 'badge' ? 'nowrap' : 'normal',
    overflowWrap: 'anywhere',
    background: tinted ? accent : box.kind === 'cta' ? '#d9ff00' : 'rgba(0,0,0,.72)',
    color: tinted || box.kind === 'cta' ? '#0b0b0b' : '#fff',
  });
  return el;
}

function logoElement(src) {
  const img = document.createElement('img');
  img.src = src;
  img.alt = '';
  img.referrerPolicy = 'no-referrer';
  Object.assign(img.style, {
    height: '2.4em', maxWidth: '7em', objectFit: 'contain', padding: '0.2em',
    borderRadius: '0.3em', background: 'rgba(255,255,255,.92)', fontSize: 'clamp(9px, 3.4cqw, 18px)',
  });
  return img;
}

export function createOverlayManager({ root = document } = {}) {
  let state = null; // { inputs, brand } while active, null when off
  let mutationObs = null;
  let intersectionObs = null;
  let resizeObs = null;
  let scanTimer = 0; // DOM scan for new frames
  let renderTimer = 0; // debounced re-render after input
  const frames = new Set();
  const visible = new WeakSet();

  const layerOf = (frame) => frame.querySelector(':scope > [data-pz-overlay]');

  function layout(frame, layer) {
    const video = frame.querySelector('video');
    const fit = video ? getComputedStyle(video).objectFit : 'contain';
    const box = computeContentBox(frame.clientWidth, frame.clientHeight, video?.videoWidth, video?.videoHeight, fit);
    Object.assign(layer.style, {
      left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`,
    });
  }

  function render(frame) {
    if (!state) return;
    let layer = layerOf(frame);
    if (!layer) {
      if (getComputedStyle(frame).position === 'static') frame.style.position = 'relative';
      layer = document.createElement('div');
      layer.setAttribute('data-pz-overlay', '');
      layer.setAttribute('aria-hidden', 'true');
      Object.assign(layer.style, { position: 'absolute', pointerEvents: 'none', zIndex: '8', containerType: 'inline-size', overflow: 'hidden' });
      frame.appendChild(layer);
      const video = frame.querySelector('video');
      if (video) video.addEventListener('loadedmetadata', () => layout(frame, layer), { once: true });
    }
    layout(frame, layer);
    // createMediaFrame tags its frame with data-mmx-slug; other factories may set data-demo-slug.
    const slug = frame.dataset.demoSlug || frame.dataset.mmxSlug;
    const boxes = resolveRecipe(SHOWCASE_RECIPES[slug] || null, state.inputs);
    layer.replaceChildren();
    const byPosition = new Map();
    for (const b of boxes) byPosition.set(b.position, [...(byPosition.get(b.position) || []), b]);
    if (state.brand?.logo && !byPosition.has('top-left')) byPosition.set('top-left', []);
    for (const [position, items] of byPosition) {
      const group = document.createElement('div');
      Object.assign(group.style, { position: 'absolute', display: 'flex', flexDirection: 'column', gap: '0.4em', maxWidth: '42%' }, POSITION_STYLE[position] || POSITION_STYLE['bottom-left']);
      if (position === 'top-left' && state.brand?.logo) group.appendChild(logoElement(state.brand.logo));
      items.forEach((b) => group.appendChild(boxElement(b, state.brand?.accent)));
      layer.appendChild(group);
    }
  }

  function track(frame) {
    if (frames.has(frame)) return;
    frames.add(frame);
    intersectionObs?.observe(frame);
    resizeObs?.observe(frame);
  }

  function scan() {
    root.querySelectorAll(CARD_FRAME_SELECTOR).forEach(track);
    for (const f of [...frames]) if (!f.isConnected) { frames.delete(f); intersectionObs?.unobserve(f); resizeObs?.unobserve(f); }
  }

  function renderVisible() {
    for (const f of frames) if (visible.has(f)) render(f);
  }

  function start(next) {
    state = next;
    if (!mutationObs) {
      intersectionObs = new IntersectionObserver((entries) => {
        for (const e of entries) {
          if (e.isIntersecting) { visible.add(e.target); render(e.target); } else visible.delete(e.target);
        }
      }, { rootMargin: '150px' });
      resizeObs = typeof window.ResizeObserver === 'function'
        ? new window.ResizeObserver((entries) => entries.forEach((e) => { const l = layerOf(e.target); if (l) layout(e.target, l); }))
        : null;
      mutationObs = new MutationObserver(() => { clearTimeout(scanTimer); scanTimer = setTimeout(scan, 100); });
      mutationObs.observe(root.body || root, { childList: true, subtree: true });
    }
    scan();
    renderVisible();
  }

  /** Re-render with new input (call on every keystroke; debounced). */
  function update(next) {
    state = next;
    clearTimeout(renderTimer);
    renderTimer = setTimeout(renderVisible, 120);
  }

  function stop() {
    state = null;
    clearTimeout(scanTimer);
    clearTimeout(renderTimer);
    mutationObs?.disconnect();
    intersectionObs?.disconnect();
    resizeObs?.disconnect();
    mutationObs = intersectionObs = resizeObs = null;
    for (const f of frames) layerOf(f)?.remove();
    frames.clear();
  }

  return { start, update, stop, isActive: () => state !== null };
}
