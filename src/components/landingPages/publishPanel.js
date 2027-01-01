// "Search and sharing" box in the Video Pages studio (VP-106, 107, 108, 111, 114).
//   - search title and description, social card title / description / picture: stored in config.publish (sanitizePublish keeps them bounded)
//   - who can see it: "public", "unlisted" (anyone with the link, asked to stay out of search) or "private" (VP-111, only the owner). "private" is
//     offered ONLY when the server reports that the database refuses anonymous reads of a private page (migration
//     20261227010000_landing_pages_private_visibility.sql); before that the choice is not shown, so no page is ever promised privacy it does not have.
//   - link name (VP-105): /p/<name>, claimed by the server when the page is saved (migration 20261227000000_landing_page_slugs.sql); until that is
//     applied the typed name is kept in the settings and the panel says so.
//   - branded sharing pictures made in the browser: a 1200 x 630 social card (SVG or PNG) and a QR in the accent colour (SVG or PNG).
// Nothing is uploaded or hosted. The public page's link-preview tags are written by netlify/edge-functions/page-meta.js from the same settings.
import {
  sanitizePublish, buildMetadata, VISIBILITY, validateSlug, slugify, claimedSlug, publicPath, SLUG_PENDING_NOTE, SLUG_UNSAVED_NOTE,
} from '../../lib/landingPages/enhance/publishing.js';
import { brandColors, qrInk, recolorQr, shareCardSvg } from '../../lib/landingPages/enhance/shareAssets.js';
import { safeImageUrl } from '../../lib/landingPages/templates.js';
import { createTip } from '../../lib/landingPages/tip.js';

/** The visibility choices this studio offers when the database does NOT yet refuse private pages: `private` is left out on purpose (see the header). */
export const OFFERED_VISIBILITY = Object.freeze(VISIBILITY.filter((v) => v !== 'private'));
/** The choices to offer now. A page that is already private keeps its choice visible so the owner can see and change it. */
export const offeredVisibility = (caps, current) => (caps?.private || current === 'private' ? [...VISIBILITY] : [...OFFERED_VISIBILITY]);
export const PRIVATE_NOT_YET_NOTE = 'Hiding a page from people who have its link is not available yet.';
export const PRIVATE_LABEL = 'Only me (hidden from every visitor)';
export const NEEDS_HTTPS_NOTE = 'Needs a secure (https) link; available on your live site.';
export const VISIBILITY_LABEL = Object.freeze({ public: 'Public (may appear in search)', unlisted: 'Anyone with the link (asked to stay out of search)' });

const INPUT = 'w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-muted focus:outline-none focus:border-primary/50';
const BTN = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-xs font-bold text-white hover:border-primary/60 hover:text-primary disabled:opacity-50';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Pure: the next config.publish after one field changed. Unknown fields are dropped by sanitizePublish. */
export function withPublishField(config, field, value, { allowPrivate = false } = {}) {
  const cur = sanitizePublish(config?.publish);
  const next = { ...cur, [field]: value };
  // `private` is stored only when the caller says the database can hide it (allowPrivate, from the server's capabilities) or the page already is private.
  // The server refuses it again (409 PRIVATE_UNAVAILABLE) when it cannot be enforced.
  if (field === 'visibility' && !(allowPrivate ? VISIBILITY : OFFERED_VISIBILITY).includes(value)) next.visibility = cur.visibility === 'private' ? 'private' : 'public';
  return { ...(config || {}), publish: sanitizePublish(next) };
}

/** Pure: what a search result and a social card will show for this page (the public page uses the same function). */
export function previewMeta(page, origin = '') {
  return buildMetadata(page, { origin });
}

/** Pure: the card and the branded QR for a page, or empty strings when the page has no https link yet. */
export function sharingPictures(page, url, qrSvg) {
  const config = page?.config || {};
  const colors = brandColors(config);
  const meta = buildMetadata(page, {});
  const host = (() => { try { const u = new URL(url); return u.protocol === 'https:' ? `${u.host}${u.pathname}` : ''; } catch { return ''; } })();
  if (!host) return { card: '', qr: '', colors };
  const qr = qrSvg ? recolorQr(qrSvg, qrInk(colors.accent)) : '';
  const card = shareCardSvg({
    title: meta.openGraph.title || page?.title || 'Watch the video',
    business: config.brandKit?.name || config.businessName || '',
    line: meta.openGraph.description || '',
    host, colors, qrSvg: qr,
  });
  return { card, qr, colors };
}

function download(blob, name) {
  const href = URL.createObjectURL(blob);
  const a = el('a'); a.href = href; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
const downloadSvg = (svg, name) => download(new Blob([svg], { type: 'image/svg+xml' }), name);

/** Draw an SVG string to a PNG blob through a canvas (the SVG holds no pictures, so the canvas stays clean). Resolves null when the browser cannot. */
export function svgToPngBlob(svg, w, h, background = '') {
  return new Promise((resolve) => {
    const img = new Image();
    const href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, w, h); }
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(href);
      c.toBlob((blob) => resolve(blob || null), 'image/png');
    };
    img.onerror = () => { URL.revokeObjectURL(href); resolve(null); };
    img.src = href;
  });
}
const downloadPng = (svg, w, h, name, background = '') => { void svgToPngBlob(svg, w, h, background).then((b) => { if (b) download(b, name); }); };

/**
 * @param {{ getPage: () => object, onChange: (config: object) => void, getTitle?: () => string, pageUrl: (id: string) => string, makeQr?: (url: string) => Promise<string> }} o
 * @returns {HTMLElement & { refresh: () => void }}
 */
export function publishPanel({ getPage, onChange, getTitle = () => '', pageUrl, makeQr, getCaps = () => ({}), origin = () => globalThis.location?.origin || '' }) {
  const box = el('details', 'rounded-lg border border-white/10 p-3 text-xs');
  box.dataset.publishPanel = '';
  const sum = el('summary', 'cursor-pointer min-h-[44px] flex items-center font-bold text-white', 'Search and sharing');
  const inner = el('div', 'mt-2 flex flex-col gap-3');
  box.append(sum, inner);

  const field = (label, control, hint) => {
    const w = el('label', 'flex flex-col gap-1');
    w.append(el('span', 'font-bold text-white', label), control);
    if (hint) w.append(el('span', 'text-secondary', hint));
    return w;
  };
  const text = (key, label, max, area = false) => {
    const i = el(area ? 'textarea' : 'input', INPUT); if (area) i.rows = 2; else i.type = 'text';
    i.maxLength = max; i.setAttribute('aria-label', label); i.dataset.publishField = key;
    i.addEventListener('input', () => { onChange(withPublishField(getPage().config, key, i.value)); drawPreview(); });
    i.addEventListener('change', () => { i.value = sanitizePublish(getPage().config?.publish)[key]; });   // leaving the box: show the cleaned value that was stored
    return i;
  };
  const seo = text('seoTitle', 'Search title', 70);
  const desc = text('metaDescription', 'Search description', 160, true);
  const ogt = text('ogTitle', 'Social card title', 70);
  const ogd = text('ogDescription', 'Social card description', 200, true);
  const ogi = el('input', INPUT); ogi.type = 'url'; ogi.placeholder = 'https://... picture link'; ogi.setAttribute('aria-label', 'Social card picture (https link)'); ogi.dataset.publishField = 'ogImage';
  const ogiErr = el('span', 'text-red-300');
  ogi.addEventListener('change', () => {
    const v = ogi.value.trim();
    if (v && !safeImageUrl(v)) { ogiErr.textContent = 'Use an https picture link.'; ogiErr.setAttribute('role', 'alert'); return; }
    ogiErr.textContent = ''; ogiErr.removeAttribute('role');
    onChange(withPublishField(getPage().config, 'ogImage', v)); drawPreview();
  });
  const vis = el('select', INPUT); vis.setAttribute('aria-label', 'Who can see it'); vis.dataset.publishField = 'visibility';
  const drawVisOptions = () => {
    const cur = sanitizePublish(getPage().config?.publish).visibility;
    vis.replaceChildren();
    offeredVisibility(getCaps(), cur).forEach((v) => { const o = el('option', '', v === 'private' ? PRIVATE_LABEL : VISIBILITY_LABEL[v]); o.value = v; vis.append(o); });
    vis.value = cur;
  };
  vis.addEventListener('change', () => { setMsg(visErr, ''); onChange(withPublishField(getPage().config, 'visibility', vis.value, { allowPrivate: !!getCaps().private })); drawPreview(); });
  // role="alert" only while there is a message, so an empty error line is not announced (or counted) as an alert
  const setMsg = (node, msg) => { node.textContent = msg; if (msg) node.setAttribute('role', 'alert'); else node.removeAttribute('role'); };
  const visErr = el('span', 'text-red-300'); visErr.dataset.publishError = 'visibility';
  const visHint = el('span', 'text-secondary');
  const visLabel = field('Who can see it', vis);
  visLabel.append(visHint, visErr);
  visLabel.firstChild.append(createTip('publishVisibility') || '');

  // Link name (VP-105)
  const slugIn = el('input', INPUT); slugIn.type = 'text'; slugIn.maxLength = 60; slugIn.placeholder = 'joes-pizza'; slugIn.setAttribute('aria-label', 'Link name'); slugIn.dataset.publishField = 'slug';
  slugIn.autocapitalize = 'none'; slugIn.spellcheck = false;
  const slugMsg = el('span', 'text-secondary'); slugMsg.dataset.slugStatus = ''; slugMsg.setAttribute('role', 'status');
  const slugErr = el('span', 'text-red-300'); slugErr.dataset.publishError = 'slug';
  const slugSuggest = el('button', BTN, 'Suggest one from the title'); slugSuggest.type = 'button'; slugSuggest.dataset.slugSuggest = '';
  slugSuggest.addEventListener('click', () => { slugIn.value = slugify(getTitle() || getPage().title || ''); slugIn.dispatchEvent(new Event('input')); });
  slugIn.addEventListener('input', () => {
    setMsg(slugErr, '');
    const v = slugIn.value.trim();
    const check = v ? validateSlug(v) : { ok: true, slug: '' };
    if (!check.ok) { setMsg(slugErr, check.error); drawSlug(); return; }
    onChange(withPublishField(getPage().config, 'slug', check.slug)); drawPreview();
  });
  const slugLabel = field('Link name', slugIn);
  slugLabel.firstChild.append(createTip('publishSlug') || '');
  slugLabel.append(slugMsg, slugErr, slugSuggest);
  function drawSlug() {
    const page = getPage();
    const typed = sanitizePublish(page.config?.publish).slug;
    const claimed = claimedSlug(page);
    const base = origin();
    if (typed && claimed === typed) slugMsg.textContent = `Your link: ${base}${publicPath(page)}`;
    else if (typed && getCaps().slugs) slugMsg.textContent = `${SLUG_UNSAVED_NOTE} It will read ${base}/p/${typed}.`;
    else if (typed) slugMsg.textContent = SLUG_PENDING_NOTE;
    else slugMsg.textContent = `Without a name the link is ${base}/p/${page.id}.`;
  }
  const counts = el('p', 'text-secondary');
  const preview = el('div', 'rounded-lg border border-white/10 p-2 flex flex-col gap-1'); preview.dataset.metaPreview = '';
  const pTitle = el('p', 'text-sky-300 text-sm'); pTitle.dataset.metaTitle = '';
  const pDesc = el('p', 'text-secondary'); pDesc.dataset.metaDescription = '';
  const pRobots = el('p', 'text-secondary');
  preview.append(el('p', 'font-bold text-white', 'How it will read'), pTitle, pDesc, pRobots);

  const pics = el('div', 'rounded-lg border border-white/10 p-2 flex flex-col gap-2'); pics.dataset.shareAssets = '';
  const picsHead = el('p', 'font-bold text-white', 'Branded sharing pictures '); picsHead.append(createTip('publishShareCard') || '');
  const cardHost = el('div', 'bg-white w-full max-w-sm overflow-hidden'); cardHost.setAttribute('role', 'img'); cardHost.setAttribute('aria-label', 'Social card preview');
  const picNote = el('p', 'text-secondary');
  const picBtns = el('div', 'flex flex-wrap gap-2');
  const mkBtn = (label, run) => { const b = el('button', BTN, label); b.type = 'button'; b.addEventListener('click', run); picBtns.append(b); return b; };
  let assets = { card: '', qr: '' };
  const fileBase = () => (getTitle() || getPage().title || 'page').replace(/[^\w-]+/g, '-').slice(0, 40) || 'page';
  const bCardPng = mkBtn('Social card (PNG)', () => downloadPng(assets.card, 1200, 630, `${fileBase()}-social-card.png`));
  const bCardSvg = mkBtn('Social card (SVG)', () => downloadSvg(assets.card, `${fileBase()}-social-card.svg`));
  const bQrSvg = mkBtn('Branded QR (SVG)', () => downloadSvg(assets.qr, `${fileBase()}-qr-branded.svg`));
  const bQrPng = mkBtn('Branded QR (PNG)', () => downloadPng(assets.qr, 1024, 1024, `${fileBase()}-qr-branded.png`, '#ffffff'));
  pics.append(picsHead, cardHost, picNote, picBtns);

  inner.append(
    field('Search title', seo), field('Search description', desc), counts, field('Social card title', ogt), field('Social card description', ogd),
    field('Social card picture', ogi), ogiErr, slugLabel, visLabel, preview, pics,
  );

  let qrSeq = 0;
  function drawPreview() {
    const page = getPage();
    const pub = sanitizePublish(page.config?.publish);
    visHint.textContent = pub.visibility === 'private' ? 'Only you can see this page. Visitors get "page not found"; you still see it in the editor.'
      : (getCaps().private ? 'Unlisted is not private: anyone who has the link can open it. Choose "Only me" to hide it from every visitor.' : `Unlisted is not private: anyone who has the link can open it. ${PRIVATE_NOT_YET_NOTE}`);
    drawSlug();
    counts.textContent = `Search title ${pub.seoTitle.length}/70, description ${pub.metaDescription.length}/160. Left empty, the page title and sub-headline are used.`;
    const meta = previewMeta({ ...page, title: getTitle() || page.title }, '');
    pTitle.textContent = meta.title;
    pDesc.textContent = meta.description || 'No description yet.';
    pRobots.textContent = meta.robots.index === false ? 'Search engines are asked to skip this page.' : '';
    drawPictures();
  }
  function drawPictures() {
    const page = getPage();
    const published = !!page.published;
    const url = published ? pageUrl(page.id, page) : '';
    const my = ++qrSeq;
    const finish = (qrSvg) => {
      if (my !== qrSeq) return;
      assets = sharingPictures({ ...page, title: getTitle() || page.title }, url, qrSvg);
      cardHost.innerHTML = assets.card; // built by shareCardSvg: escaped text, validated colours, no scripts or pictures
      cardHost.hidden = !assets.card;
      [bCardPng, bCardSvg].forEach((b) => { b.disabled = !assets.card; });
      [bQrSvg, bQrPng].forEach((b) => { b.disabled = !assets.qr; });
      picNote.textContent = assets.card
        ? `Made from this page's colours, title and link (accent ${assets.colors.accent}). Download them; nothing is uploaded or hosted. The social picture setting above still takes an https link.`
        : (published ? NEEDS_HTTPS_NOTE : 'Publish the page first: the picture and QR carry its link.');
    };
    if (!url || !makeQr) { finish(''); return; }
    Promise.resolve().then(() => makeQr(url)).then(finish, () => finish(''));
  }

  box.refresh = () => {
    const pub = sanitizePublish(getPage().config?.publish);
    // A box the owner is typing in keeps its raw text (trailing and doubled spaces) while it still matches what is stored; the cleaned value replaces it on blur.
    const setText = (inp, key, v) => {
      const typing = globalThis.document?.activeElement === inp;
      if (typing && sanitizePublish({ [key]: inp.value })[key] === v) return;
      inp.value = v;
    };
    setText(seo, 'seoTitle', pub.seoTitle); setText(desc, 'metaDescription', pub.metaDescription); setText(ogt, 'ogTitle', pub.ogTitle); setText(ogd, 'ogDescription', pub.ogDescription); ogi.value = pub.ogImage;
    slugIn.value = pub.slug;
    drawVisOptions();
    drawPreview();
  };
  /** Show a server refusal next to the field it belongs to ('slug' | 'visibility'). Returns false when the field has no place in this panel. */
  box.showError = (fieldName, message) => {
    const target = fieldName === 'slug' ? slugErr : fieldName === 'visibility' ? visErr : null;
    if (!target) return false;
    setMsg(target, String(message || ''));
    box.open = true;
    return true;
  };
  box.refresh();
  return box;
}
