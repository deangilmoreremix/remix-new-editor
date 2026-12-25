/**
 * Small "i" help button for one Video Pages control (vanilla DOM, no library).
 * Opens on mouse hover, keyboard focus and tap; closes on Escape, blur, the mouse leaving, or a tap elsewhere.
 * The bubble is fixed to the viewport and clamped inside it, so it never widens the page (no horizontal scroll at 390 px).
 * The button is a 44 x 44 px target with negative margins, so it takes no extra room. No animation is used.
 */
import { VP_TIPS } from './tooltipCopy.js';

const BTN_CLASS = 'inline-flex items-center justify-center rounded-full text-white/50 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';
let seq = 0;
let closeActive = null;

/**
 * @param {string} id key of VP_TIPS
 * @returns {HTMLElement|null} the wrapper (a span holding the button), or null for an unknown id
 */
export function createTip(id) {
  const tip = VP_TIPS[id];
  if (!tip) return null;
  const uid = `vp-tip-${id}-${++seq}`;
  const wrap = document.createElement('span');
  wrap.className = 'relative inline-flex align-middle';
  wrap.dataset.vpTip = id;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = BTN_CLASS;
  btn.setAttribute('aria-label', `Help: ${tip.label}`);
  btn.setAttribute('aria-expanded', 'false');
  Object.assign(btn.style, { width: '44px', height: '44px', margin: '-14px -14px -14px -10px' });
  // The "i" is drawn as an SVG, so the control adds no text to its parent (labels and headings keep their own text).
  const NS = 'http://www.w3.org/2000/svg';
  const dot = document.createElementNS(NS, 'svg');
  dot.setAttribute('viewBox', '0 0 16 16'); dot.setAttribute('width', '16'); dot.setAttribute('height', '16'); dot.setAttribute('aria-hidden', 'true'); dot.setAttribute('focusable', 'false');
  const ring = document.createElementNS(NS, 'circle'); ring.setAttribute('cx', '8'); ring.setAttribute('cy', '8'); ring.setAttribute('r', '7'); ring.setAttribute('fill', 'none'); ring.setAttribute('stroke', 'currentColor'); ring.setAttribute('stroke-width', '1.4');
  const stem = document.createElementNS(NS, 'path'); stem.setAttribute('d', 'M8 7v4.2M8 4.6v.2'); stem.setAttribute('fill', 'none'); stem.setAttribute('stroke', 'currentColor'); stem.setAttribute('stroke-width', '1.6'); stem.setAttribute('stroke-linecap', 'round');
  dot.append(ring, stem);
  btn.appendChild(dot);
  wrap.appendChild(btn);

  let bubble = null;
  const place = () => {
    if (!bubble) return;
    const r = btn.getBoundingClientRect();
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const width = Math.min(288, vw - 16);
    const left = Math.max(8, Math.min(r.left + r.width / 2 - width / 2, vw - width - 8));
    const h = bubble.offsetHeight || 0;
    const below = r.bottom + 4;
    const top = below + h > window.innerHeight - 8 && r.top - h - 4 > 8 ? r.top - h - 4 : below;
    Object.assign(bubble.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, visibility: 'visible' });
  };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const onDown = (e) => { const t = e.target; if (!btn.contains(t) && !(bubble && bubble.contains(t))) close(); };
  function close() {
    if (!bubble) return;
    bubble.remove(); bubble = null;
    btn.removeAttribute('aria-describedby'); btn.setAttribute('aria-expanded', 'false');
    document.removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', onDown, true);
    window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place);
    if (closeActive === close) closeActive = null;
  }
  function open() {
    if (bubble) return;
    if (closeActive) closeActive();
    bubble = document.createElement('span');
    bubble.id = uid; bubble.setAttribute('role', 'tooltip'); bubble.dataset.testid = 'vp-tip';
    bubble.textContent = tip.text;
    bubble.className = 'rounded-lg border border-white/15 bg-black px-3 py-2 text-xs font-normal normal-case leading-snug tracking-normal text-white shadow-lg';
    Object.assign(bubble.style, { position: 'fixed', zIndex: '100000', left: '0px', top: '0px', width: '288px', visibility: 'hidden', textAlign: 'left', whiteSpace: 'normal' });
    document.body.appendChild(bubble);
    btn.setAttribute('aria-describedby', uid); btn.setAttribute('aria-expanded', 'true');
    place();
    document.addEventListener('keydown', onKey, true); document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('scroll', place, true); window.addEventListener('resize', place);
    closeActive = close;
  }
  wrap.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') open(); });
  wrap.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') close(); });
  btn.addEventListener('focus', open);
  btn.addEventListener('blur', close);
  btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); open(); });
  return wrap;
}

/** Puts a tip button after `host` (inside it), and returns `host`. An unknown id leaves the host as it was. */
export function withTip(host, id) {
  const t = createTip(id);
  if (t && host) host.appendChild(t);
  return host;
}

/**
 * A caption with a tip next to it, kept OUT of the control's own <label> so the control's accessible name stays what it was.
 * Returns the wrapper `div` (class `cls`) holding: a row with a <label for> caption and the tip, then `input`.
 */
export function labelledWithTip(captionText, input, tipId, cls) {
  const w = document.createElement('div'); w.className = cls;
  if (!input.id) input.id = `vp-f-${++seq}`;
  const row = document.createElement('div'); row.className = 'flex items-center gap-1';
  const lab = document.createElement('label'); lab.htmlFor = input.id; lab.textContent = captionText;
  row.append(lab, createTip(tipId));
  w.append(row, input);
  return w;
}
