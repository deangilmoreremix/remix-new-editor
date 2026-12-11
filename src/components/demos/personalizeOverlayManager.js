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

// Only the video frame of a demo TEMPLATE card (`.mmx-card`, built by createMediaFrame). Hero, feature and app cards,
// studio demo players and tours are not template cards, so they never match.
export const CARD_FRAME_SELECTOR = '.mmx-card .mmx-frame:not([data-no-personalize])';

/** The pop-out stage's own video frame (built by the rail, mounted on <body>): it shows the same clip full size, with the same overlays. */
export const STAGE_SELECTOR = '[data-pz-stage]';

/** Demo frames under `root`, minus any inside an opted-out card (before/after). */
/** The rail lives on the landing page's demo videos only: never in the studios, guides, modals or other pages. */
export const LANDING_SCOPE = '.landing-page';
export const inLandingScope = (frame) => !!frame.closest(LANDING_SCOPE);

export function eligibleFrames(root) {
  return [...root.querySelectorAll(CARD_FRAME_SELECTOR)].filter((f) => inLandingScope(f) && !f.closest('[data-no-personalize]'));
}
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
    // Brand-colour edge on the lower-third once a website colour is known.
    borderLeft: accent && HEX.test(accent) && box.kind === 'lower-third' ? `0.25em solid ${accent}` : '0',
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

export function createOverlayManager({ root = document, onSplit = null } = {}) {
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
    applyView(frame);
  }

  function buildDivider(frame) {
    const wrap = document.createElement('div');
    wrap.setAttribute('data-pz-divider', '');
    Object.assign(wrap.style, { position: 'absolute', zIndex: '9', pointerEvents: 'none' });
    const line = document.createElement('div');
    Object.assign(line.style, { position: 'absolute', top: '0', bottom: '0', left: '-1px', width: '2px', background: '#fff', boxShadow: '0 0 6px rgba(0,0,0,.5)' });
    const handle = document.createElement('div');
    handle.setAttribute('role', 'slider');
    handle.setAttribute('tabindex', '0');
    handle.setAttribute('aria-label', 'Before and after position');
    handle.setAttribute('aria-valuemin', '5');
    handle.setAttribute('aria-valuemax', '95');
    Object.assign(handle.style, { position: 'absolute', top: '50%', left: '-14px', width: '28px', height: '28px', marginTop: '-14px', borderRadius: '50%', background: 'rgba(0,0,0,.7)', border: '2px solid #fff', color: '#fff', font: '700 12px/24px system-ui', textAlign: 'center', cursor: 'ew-resize', pointerEvents: 'auto', touchAction: 'none' });
    handle.textContent = '↔';
    const tag = (text, side) => {
      const s = document.createElement('span');
      s.textContent = text;
      Object.assign(s.style, { position: 'absolute', top: 'calc(50% + 22px)', [side]: '10px', font: '700 9px/1 system-ui', letterSpacing: '.08em', textTransform: 'uppercase', color: '#fff', background: 'rgba(0,0,0,.65)', borderRadius: '5px', padding: '3px 5px', whiteSpace: 'nowrap' });
      return s;
    };
    wrap.append(line, tag('Original', 'right'), tag('Personalized', 'left'), handle);
    const move = (clientX) => {
      const layer = layerOf(frame);
      if (!layer || !onSplit) return;
      const rect = layer.getBoundingClientRect();
      if (rect.width > 0) onSplit(((clientX - rect.left) / rect.width) * 100);
    };
    handle.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); handle.setPointerCapture?.(e.pointerId); move(e.clientX); });
    handle.addEventListener('pointermove', (e) => { if (e.buttons === 1) move(e.clientX); });
    handle.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowLeft' ? -5 : e.key === 'ArrowRight' ? 5 : 0;
      if (step && onSplit) { e.preventDefault(); onSplit((state?.splitPos ?? 50) + step); }
      e.stopPropagation();
    });
    ['click', 'dblclick', 'mousedown', 'touchstart', 'keyup', 'keypress'].forEach((type) => handle.addEventListener(type, (e) => e.stopPropagation()));
    frame.appendChild(wrap);
    return wrap;
  }

  /** Before / After / Split for one frame (cheap: safe to call while dragging). */
  function applyView(frame) {
    const layer = layerOf(frame);
    if (!layer || !state) return;
    const view = state.view || 'after';
    const pos = state.splitPos ?? 50;
    layer.style.visibility = view === 'before' ? 'hidden' : 'visible';
    layer.style.clipPath = view === 'split' ? `inset(0 0 0 ${pos}%)` : 'none';
    let div = frame.querySelector(':scope > [data-pz-divider]');
    if (view !== 'split') { div?.remove(); return; }
    if (!div) div = buildDivider(frame);
    const left = parseFloat(layer.style.left) || 0;
    const width = parseFloat(layer.style.width) || 0;
    Object.assign(div.style, { left: `${left + (width * pos) / 100}px`, top: layer.style.top || '0px', height: layer.style.height || '100%' });
    div.querySelector('[role=slider]').setAttribute('aria-valuenow', String(pos));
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
    applyView(frame);
  }

  function track(frame) {
    if (frames.has(frame)) return;
    frames.add(frame);
    intersectionObs?.observe(frame);
    resizeObs?.observe(frame);
  }

  function scan() {
    eligibleFrames(root).forEach(track);
    (root.ownerDocument || root).querySelectorAll(STAGE_SELECTOR).forEach(track);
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
    const sameContent = state && next.inputs === state.inputs && next.brand === state.brand;
    state = next;
    // View / divider changes are cheap and must follow a drag immediately.
    if (sameContent) { for (const f of frames) if (visible.has(f)) applyView(f); return; }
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
    for (const f of frames) { layerOf(f)?.remove(); f.querySelector(':scope > [data-pz-divider]')?.remove(); }
    frames.clear();
  }

  return { start, update, stop, isActive: () => state !== null };
}
