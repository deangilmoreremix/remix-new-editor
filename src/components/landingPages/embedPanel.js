// "Embed on your website" panel (VP-110): layout (responsive or fixed), aspect ratio, width and frame title, with the snippet
// shown as text and a copy button. Nothing is sent anywhere; the snippet only points at the published page's own embed address.
import { createTip, labelledWithTip } from '../../lib/landingPages/tip.js';
import { EMBED_ASPECTS, EMBED_LAYOUTS, EMBED_LIMITS, embedSnippet, normalizeEmbed, embedHeight } from '../../lib/landingPages/embed.js';

const INPUT = 'w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-xs text-white focus:outline-none focus:border-primary/50';
const BTN = 'inline-flex min-h-[44px] items-center justify-center rounded-lg border border-white/15 px-3 py-2 text-xs font-bold text-white hover:border-primary/60 hover:text-primary';
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

/**
 * @param {{ getId: () => string, published?: () => boolean, copy: (text: string, what: string) => void, origin?: string }} io
 * @returns {HTMLDetailsElement}
 */
export function embedPanel({ getId, published = () => true, copy, origin }) {
  const root = el('details', 'rounded-xl border border-white/10 bg-white/5 text-xs text-secondary');
  root.dataset.embedPanel = '';
  const sum = el('summary', 'cursor-pointer px-3 py-2 font-bold flex items-center gap-1', 'Embed on your website');
  sum.appendChild(createTip('embedControls'));
  const body = el('div', 'flex flex-col gap-3 p-3 border-t border-white/10');
  root.append(sum, body);
  const state = { layout: 'responsive', aspect: '16:9', width: EMBED_LIMITS.defaultWidth, title: 'Video' };

  const layout = el('select', INPUT);
  EMBED_LAYOUTS.forEach((l) => { const o = el('option', '', l.label); o.value = l.value; layout.appendChild(o); });
  const aspect = el('select', INPUT);
  EMBED_ASPECTS.forEach((a) => { const o = el('option', '', a.label); o.value = a.value; aspect.appendChild(o); });
  const width = el('input', INPUT); width.type = 'number'; width.min = String(EMBED_LIMITS.minWidth); width.max = String(EMBED_LIMITS.maxWidth); width.value = String(state.width);
  const title = el('input', INPUT); title.maxLength = EMBED_LIMITS.titleMax; title.value = state.title; title.placeholder = 'Video';
  const code = el('textarea', `${INPUT} font-mono`); code.readOnly = true; code.rows = 4; code.setAttribute('aria-label', 'Embed code');
  const note = el('p', '');
  const copyBtn = el('button', BTN, 'Copy embed code'); copyBtn.type = 'button';

  const refresh = () => {
    Object.assign(state, { layout: layout.value, aspect: aspect.value, width: width.value, title: title.value });
    const o = normalizeEmbed(state);
    code.value = embedSnippet(getId(), o, origin);
    const h = embedHeight(o.width, o.ratio);
    note.textContent = o.layout === 'fixed'
      ? `Fixed: ${o.width} by ${h} pixels. On a screen narrower than ${o.width} pixels the page will scroll sideways, so use Responsive for pages that phones will see.`
      : `Responsive: fills the space it is placed in, never wider than ${o.width} pixels, keeping the ${o.aspect} shape (${o.width} by ${h} pixels at full size).`;
    width.closest('[data-embed-width]')?.classList.toggle('opacity-60', false);
    if (!published()) note.textContent += ' The page is still a draft, so the embed shows nothing until you publish it.';
  };
  [layout, aspect, width, title].forEach((n) => { n.addEventListener('input', refresh); n.addEventListener('change', refresh); });
  copyBtn.addEventListener('click', () => { refresh(); copy(code.value, 'Embed code'); });
  const wrap = (t, n, tip) => (tip ? labelledWithTip(t, n, tip, 'flex flex-col gap-1') : (() => { const w = el('label', 'flex flex-col gap-1'); w.append(el('span', '', t), n); return w; })());
  const widthWrap = wrap('Width in pixels (the maximum, for Responsive)', width);
  widthWrap.dataset.embedWidth = '';
  body.append(wrap('Layout', layout), wrap('Shape', aspect), widthWrap, wrap('Frame title (read aloud by screen readers)', title), note, code, copyBtn);
  root.refresh = refresh;
  root.addEventListener('toggle', refresh);
  refresh();
  return root;
}
