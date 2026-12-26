// "Search and sharing" box in the Video Pages studio (VP-106, 107, 108, 111, 114).
//   - search title and description, social card title / description / picture: stored in config.publish (sanitizePublish keeps them bounded)
//   - who can see it: "public" or "unlisted" (anyone with the link, asked to stay out of search). "private" is NOT offered: hiding a page from
//     people who hold its link needs the database to refuse it (a migration), which this change does not apply.
//   - branded sharing pictures made in the browser: a 1200 x 630 social card (SVG or PNG) and a QR in the accent colour (SVG or PNG).
// Nothing is uploaded or hosted. The public page's link-preview tags are written by netlify/edge-functions/page-meta.js from the same settings.
import { sanitizePublish, buildMetadata, VISIBILITY } from '../../lib/landingPages/enhance/publishing.js';
import { brandColors, qrInk, recolorQr, shareCardSvg } from '../../lib/landingPages/enhance/shareAssets.js';
import { safeImageUrl } from '../../lib/landingPages/templates.js';
import { createTip } from '../../lib/landingPages/tip.js';

/** The visibility choices this studio offers. `private` is left out on purpose (see the header). */
export const OFFERED_VISIBILITY = Object.freeze(VISIBILITY.filter((v) => v !== 'private'));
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
export function withPublishField(config, field, value) {
  const cur = sanitizePublish(config?.publish);
  const next = { ...cur, [field]: value };
  if (field === 'visibility' && !OFFERED_VISIBILITY.includes(value)) next.visibility = cur.visibility === 'private' ? 'private' : 'public';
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
export function publishPanel({ getPage, onChange, getTitle = () => '', pageUrl, makeQr }) {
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
    return i;
  };
  const seo = text('seoTitle', 'Search title', 70);
  const desc = text('metaDescription', 'Search description', 160, true);
  const ogt = text('ogTitle', 'Social card title', 70);
  const ogd = text('ogDescription', 'Social card description', 200, true);
  const ogi = el('input', INPUT); ogi.type = 'url'; ogi.placeholder = 'https://... picture link'; ogi.setAttribute('aria-label', 'Social card picture (https link)'); ogi.dataset.publishField = 'ogImage';
  const ogiErr = el('span', 'text-red-300'); ogiErr.setAttribute('role', 'alert');
  ogi.addEventListener('change', () => {
    const v = ogi.value.trim();
    if (v && !safeImageUrl(v)) { ogiErr.textContent = 'Use an https picture link.'; return; }
    ogiErr.textContent = '';
    onChange(withPublishField(getPage().config, 'ogImage', v)); drawPreview();
  });
  const vis = el('select', INPUT); vis.setAttribute('aria-label', 'Who can see it'); vis.dataset.publishField = 'visibility';
  OFFERED_VISIBILITY.forEach((v) => { const o = el('option', '', VISIBILITY_LABEL[v]); o.value = v; vis.append(o); });
  vis.addEventListener('change', () => { onChange(withPublishField(getPage().config, 'visibility', vis.value)); drawPreview(); });

  const visLabel = field('Who can see it', vis, 'Unlisted is not private: anyone who has the link can open it. Hiding a page from people with the link is not available yet.');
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
    field('Social card picture', ogi), ogiErr, visLabel, preview, pics,
  );

  let qrSeq = 0;
  function drawPreview() {
    const page = getPage();
    const pub = sanitizePublish(page.config?.publish);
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
    const url = published ? pageUrl(page.id) : '';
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
    seo.value = pub.seoTitle; desc.value = pub.metaDescription; ogt.value = pub.ogTitle; ogd.value = pub.ogDescription; ogi.value = pub.ogImage;
    vis.value = OFFERED_VISIBILITY.includes(pub.visibility) ? pub.visibility : 'public';
    drawPreview();
  };
  box.refresh();
  return box;
}
