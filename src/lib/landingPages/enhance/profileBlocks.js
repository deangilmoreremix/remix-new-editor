/**
 * Props of the two Puck sections that carry discovered, owner-approved facts which no older component can hold:
 *
 *   ProfileCards   cards with an optional picture, a title, a line of text, a short fact (price, date, rating) and a link.
 *                  `role` says what they show: products, services, team, events or ratings.
 *   ImageGallery   a grid of pictures with descriptions (alt text) and optional captions.
 *
 * `sanitizeProfileBlockProps` is the allow-list for both: only known keys survive, text is clipped and stripped of
 * markup and {{token}} / [[accent]] markers, links must be https (mailto: and tel: for contact links), pictures must be
 * https and free of characters that could leave an attribute or a CSS url(). `sanitizePuckBlocks` walks a Puck content
 * tree and applies it to every such section (sanitizePuck in templates.js calls it). Pure and idempotent.
 */
import { sanitizeVideoSlot } from './embedProviders.js';
import { ICON_KEYS } from '../siteIcons.js';

export const PROFILE_BLOCK_TYPES = Object.freeze(['ProfileCards', 'ImageGallery', 'FaqSection', 'ContactDetails']);
export const PROFILE_CARD_ROLES = Object.freeze(['products', 'services', 'team', 'events', 'ratings', 'offers', 'locations']);
export const PROFILE_BLOCK_LIMITS = Object.freeze({ cards: 12, images: 24, faqs: 20, contact: 20 });
export const GALLERY_LAYOUTS = Object.freeze(['grid', 'carousel', 'masonry']);
export const AUTO_KINDS = Object.freeze(['products', 'services', 'gallery', 'faqs', 'offers', 'contact']);   // sections the automatic fill may mark
export const AUTO_FILLED_KEY = 'autoFilled';          // props.autoFilled   = { kind, mode, ids, pin, limit, sig }   a products / services section filled from the approved profile (catalogItems.js)
export const AUTO_TEXT_KEY = 'autoFilledText';        // props.autoFilledText = { <prop>: { sig, cid } }            a description written from the approved profile (pageDescriptions.js)

const TAG = /<\/?[a-z!][^>]*>/gi;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/g;
const SCRIPTLIKE = /<(script|style|iframe|object|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;   // the element and what is inside it
const TOKENS = /\{\{[^}]*\}\}/g;                                  // {{firstname|there}} placeholders filled at view time
const MARKERS = /\{\{|\}\}|\[\[|\]\]/g;                       // what is left of a broken placeholder, and [[accent]] brackets

/** Plain, single-line text: no tags, no control characters, no token or accent markers. Never throws. */
export function plainText(v, n = 200) {
  let s = String(v ?? '');
  for (let i = 0; i < 3; i += 1) s = s.replace(SCRIPTLIKE, ' ').replace(TAG, ' ');   // repeated so "<scr<script>ipt>" cannot rebuild a tag
  return s.replace(CONTROL, ' ').replace(TOKENS, '').replace(MARKERS, '').replace(/\s+/g, ' ').trim().slice(0, n);
}

/** https link without characters that could end an attribute, a CSS url() or a script string. '' when unsafe. */
export function httpsLink(v) {
  const s = String(v ?? '').trim();
  return s.length <= 2048 && /^https:\/\/[^\s"'<>()\\`]+$/i.test(s) ? s : '';
}

/** https, mailto: or tel: (a contact link). */
export function contactLink(v) {
  const s = String(v ?? '').trim();
  if (httpsLink(s)) return s;
  return s.length <= 254 && (/^mailto:[^\s"'<>()\\`,;?]+@[^\s"'<>()\\`,;?]+$/i.test(s) || /^tel:\+?[0-9]{5,15}$/.test(s)) ? s : '';
}

const rec = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const list = (v) => (Array.isArray(v) ? v : []);
const isInstant = (v) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(String(v ?? '')) && Number.isFinite(Date.parse(String(v)));
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) && Number.isFinite(Date.parse(`${v}T00:00:00Z`));
const idOf = (v) => String(v ?? '').replace(/[^a-z0-9_-]/gi, '').slice(0, 60);
const hex = (v, n) => String(v ?? '').replace(/[^a-f0-9]/g, '').slice(0, n);

/** The `autoFilled` marker of an automatically filled section (products, services, gallery, faqs, offers), or null: only known keys, ids and terms cleaned and bounded. Idempotent. */
export function sanitizeAutoFilled(raw) {
  const m = rec(raw);
  if (!AUTO_KINDS.includes(m.kind) || typeof m.sig !== 'string' || !hex(m.sig, 20)) return null;
  const pin = list(m.pin).map((t) => plainText(t, 40)).filter((t) => t.length >= 2).filter((t, i, all) => all.indexOf(t) === i).slice(0, 5);
  const max = m.kind === 'gallery' ? PROFILE_BLOCK_LIMITS.images : m.kind === 'faqs' ? PROFILE_BLOCK_LIMITS.faqs : m.kind === 'contact' ? PROFILE_BLOCK_LIMITS.contact : PROFILE_BLOCK_LIMITS.cards;
  const limit = Math.max(1, Math.min(max, Math.round(Number(m.limit)) || 6));
  return { kind: m.kind, mode: m.mode === 'picked' ? 'picked' : 'auto', ids: list(m.ids).map(idOf).filter(Boolean).slice(0, max), pin, limit, sig: hex(m.sig, 20) };
}

/** The `autoFilledText` marker of a section's description props: { prop: { sig, cid, lim } } for up to 4 props; null when empty. */
export function sanitizeAutoText(raw) {
  const m = rec(raw); const out = {};
  Object.keys(m).slice(0, 4).forEach((k) => {
    const prop = String(k).replace(/[^a-zA-Z]/g, '').slice(0, 24); const v = rec(m[k]);
    if (prop && hex(v.sig, 20)) out[prop] = { sig: hex(v.sig, 20), cid: idOf(v.cid), ...(Number.isFinite(Number(v.lim)) && Number(v.lim) > 0 ? { lim: Math.min(600, Math.round(Number(v.lim))) } : {}) };
  });
  return Object.keys(out).length ? out : null;
}

function card(raw) {
  const c = rec(raw);
  return {
    image: httpsLink(c.image), imageAlt: plainText(c.imageAlt, 120), title: plainText(c.title, 100), text: plainText(c.text, 300),
    meta: plainText(c.meta, 80), url: contactLink(c.url), linkLabel: plainText(c.linkLabel, 40),
    ...(ICON_KEYS.includes(c.icon) ? { icon: c.icon } : {}),   // a card without a picture may carry an icon of the fixed set
    // An offer's own published window (see enhance/offerWindow.js): dates only, and an offer badge for a product or service card.
    ...(isDay(c.validFrom) ? { validFrom: c.validFrom } : {}), ...(isDay(c.validUntil) || isInstant(c.validUntil) ? { validUntil: c.validUntil } : {}), ...(plainText(c.offerMeta, 80) ? { offerMeta: plainText(c.offerMeta, 80) } : {}),
  };
}
const dim = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 16 && n <= 12000 ? n : 0; };
const image = (raw) => { const c = rec(raw); const w = dim(c.width); const h = dim(c.height); return { src: httpsLink(c.src), alt: plainText(c.alt, 160), caption: plainText(c.caption, 120), ...(w && h ? { width: w, height: h } : {}) }; };
const count = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(n, 9999) : 0; };

/** One question and its answer: plain text only (markup, tokens and control characters removed). */
const faq = (raw) => { const c = rec(raw); return { q: plainText(c.q, 200), a: plainText(c.a, 600) }; };

const CONTACT_ROW_KINDS = ['phone', 'email', 'address', 'hours', 'page', 'form', 'location', 'social'];
/** One row of a contact section: a known kind, plain text, an https / mailto: / tel: link. Fields are named so that none is a sender destination (profilePatch.SENDER_OWNED_KEY). */
const contactRow = (raw) => {
  const c = rec(raw);
  const kind = CONTACT_ROW_KINDS.includes(c.kind) ? c.kind : '';
  const enc = /^(?:[0-9a-f]{4}){3,120}$/.test(String(c.enc || '')) ? String(c.enc) : '';
  const dial = /^\+?\d{7,15}$/.test(String(c.dial || '')) ? String(c.dial) : '';
  return { kind, label: plainText(c.label, 100), text: plainText(c.text, 200), to: kind === 'social' || kind === 'page' || kind === 'form' ? httpsLink(c.to) : contactLink(c.to),
    ...(plainText(c.hours, 200) ? { hours: plainText(c.hours, 200) } : {}), ...(plainText(c.phoneText, 40) ? { phoneText: plainText(c.phoneText, 40) } : {}), ...(dial ? { dial } : {}),
    ...(plainText(c.note, 60) ? { note: plainText(c.note, 60) } : {}), ...(kind === 'email' && enc ? { enc } : {}) };
};

/** The pieces of an answer: plain text, and every https address in it as a link (anything that is not a clean https address stays text). Pure. */
export function answerParts(text) {
  const s = plainText(text, 600);
  const out = [];
  s.split(/(https:\/\/[^\s"'<>()\\`]+)/gi).forEach((part, i) => {
    if (!part) return;
    if (i % 2 === 0) { out.push({ text: part }); return; }
    const url = part.replace(/[.,;:!?]+$/, ''); const tail = part.slice(url.length);
    if (httpsLink(url)) { out.push({ text: url, href: url }); if (tail) out.push({ text: tail }); } else out.push({ text: part });
  });
  return out.reduce((acc, x) => { const last = acc[acc.length - 1]; if (last && !last.href && !x.href) last.text += x.text; else acc.push({ ...x }); return acc; }, []);
}

/** The allow-listed props of a ProfileCards or ImageGallery section. */
export function sanitizeProfileBlockProps(type, props) {
  const p = rec(props);
  const base = { id: idOf(p.id), ...(p.showWhen && typeof p.showWhen === 'object' && !Array.isArray(p.showWhen) ? { showWhen: p.showWhen } : {}) };
  if (type === 'ProfileCards') {
    return {
      ...base,
      role: PROFILE_CARD_ROLES.includes(p.role) ? p.role : 'services',
      title: plainText(p.title, 120), text: plainText(p.text, 300),
      ...Object.fromEntries(['showImage', 'showPrice', 'showDescription', 'showLink'].filter((k) => p[k] === 'no' || p[k] === false).map((k) => [k, 'no'])),
      items: list(p.items).slice(0, PROFILE_BLOCK_LIMITS.cards).map(card).filter((c) => c.title || c.text || c.image),
      ...(count(p.total) ? { total: count(p.total) } : {}),
      ...(sanitizeAutoFilled(p.autoFilled) ? { autoFilled: sanitizeAutoFilled(p.autoFilled) } : {}),
      ...(sanitizeAutoText(p.autoFilledText) ? { autoFilledText: sanitizeAutoText(p.autoFilledText) } : {}),
    };
  }
  if (type === 'ImageGallery') {
    return {
      ...base,
      title: plainText(p.title, 120),
      images: list(p.images).slice(0, PROFILE_BLOCK_LIMITS.images).map(image).filter((i) => i.src),
      layout: GALLERY_LAYOUTS.includes(p.layout) ? p.layout : 'grid',
      lightbox: p.lightbox === 'no' || p.lightbox === false ? 'no' : 'yes',
      ...(count(p.total) ? { total: count(p.total) } : {}),
      ...(sanitizeAutoFilled(p.autoFilled) ? { autoFilled: sanitizeAutoFilled(p.autoFilled) } : {}),
    };
  }
  if (type === 'FaqSection') {
    return {
      ...base,
      title: plainText(p.title, 120),
      items: list(p.items).slice(0, 4 * PROFILE_BLOCK_LIMITS.faqs).map(faq).filter((f) => f.q && f.a).slice(0, PROFILE_BLOCK_LIMITS.faqs),
      ...(count(p.total) ? { total: count(p.total) } : {}),
      ...(sanitizeAutoFilled(p.autoFilled) ? { autoFilled: sanitizeAutoFilled(p.autoFilled) } : {}),
    };
  }
  if (type === 'ContactDetails') {
    return {
      ...base,
      title: plainText(p.title, 120), name: plainText(p.name, 120), protect: p.protect === 'yes' || p.protect === true ? 'yes' : 'no',
      items: list(p.items).slice(0, PROFILE_BLOCK_LIMITS.contact).map(contactRow).filter((r) => r.kind && (r.label || r.text || r.enc) && (!['social', 'page', 'form'].includes(r.kind) || r.to)),
      ...(count(p.total) ? { total: count(p.total) } : {}),
      ...(sanitizeAutoFilled(p.autoFilled) ? { autoFilled: sanitizeAutoFilled(p.autoFilled) } : {}),
    };
  }
  return p;
}

/** Sanitize every ProfileCards / ImageGallery in a Puck content list (also those nested in slots). Returns a new list. */
const cleanLogoAddress = (v) => { const t = String(v ?? '').trim(); return /^\{\{[^{}"'<>]{1,60}\}\}$/.test(t) || /^\/landing-art\/[a-z0-9/_-]+\.(webp|png|jpe?g)$/i.test(t) ? t : httpsLink(t); };

/**
 * Bounds for the savings calculator and the proposal acknowledgment. Their values are drawn as plain text (never as markup) and the data rules
 * (formula nodes, input ranges, the acknowledgment record) live in sales.js; this only caps size and type so a saved page cannot carry a huge payload.
 */
export function boundSalesBlockProps(type, props) {
  const p = { ...rec(props) };
  const str = (v, n) => String(v ?? '').replace(CONTROL_KEEP_NL, '').slice(0, n);
  if (type === 'CalculatorBlock') {
    p.title = str(p.title, 120); p.text = str(p.text, 400); p.resultLabel = str(p.resultLabel, 80); p.resultUnit = str(p.resultUnit, 12);
    p.decimals = Math.max(0, Math.min(2, Math.floor(Number(p.decimals)) || 0));
    p.expression = typeof p.expression === 'string' ? str(p.expression, 4000) : (p.expression && typeof p.expression === 'object' ? p.expression : '');
    p.assumptions = Array.isArray(p.assumptions) ? p.assumptions.slice(0, 5).map((x) => str(x, 160)) : str(p.assumptions, 900);
    p.inputs = list(p.inputs).slice(0, 6).map((i) => {
      const r = rec(i);
      return { key: str(r.key, 20).replace(/[^a-z0-9_]/gi, ''), label: str(r.label, 60), unit: str(r.unit, 12), min: Number.isFinite(Number(r.min)) ? Number(r.min) : 0, max: Number.isFinite(Number(r.max)) ? Number(r.max) : 100, step: Number(r.step) > 0 ? Number(r.step) : 1, default: Number.isFinite(Number(r.default)) ? Number(r.default) : 0 };
    });
  } else if (type === 'ProposalAcceptance') {
    p.title = str(p.title, 120); p.proposalText = str(p.proposalText, 8000); p.consentLabel = str(p.consentLabel, 200); p.buttonLabel = str(p.buttonLabel, 60); p.successText = str(p.successText, 300);
    p.version = Math.max(1, Math.min(999, Math.floor(Number(p.version)) || 1));
  }
  return p;
}
// eslint-disable-next-line no-control-regex
const CONTROL_KEEP_NL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const SALES_BLOCK_TYPES = ['CalculatorBlock', 'ProposalAcceptance'];

export function sanitizePuckBlocks(content) {
  return list(content).map((c) => {
    if (!c || typeof c !== 'object') return c;
    if (SALES_BLOCK_TYPES.includes(c.type)) return { ...c, props: boundSalesBlockProps(c.type, c.props) };
    if (PROFILE_BLOCK_TYPES.includes(c.type)) return { ...c, props: sanitizeProfileBlockProps(c.type, c.props) };
    const props = rec(c.props);
    let changed = false;
    const next = {};
    Object.entries(props).forEach(([k, v]) => {
      if (Array.isArray(v) && v.length && v.every((x) => x && typeof x.type === 'string' && x.props)) { next[k] = sanitizePuckBlocks(v); changed = true; }
      // The video slot may hold an embedded video (YouTube, Vimeo, Wistia): only its canonical address is ever kept; a provider address that is not a video is dropped.
      // A logo address (header, hero, footer) is a design token, one of the design's own pictures, or a plain https address; anything else is dropped here as well as at render time.
      else if (k === 'logo' && typeof v === 'string' && ['NavBar', 'Hero', 'Footer'].includes(c.type)) { next[k] = cleanLogoAddress(v); if (next[k] !== v) changed = true; }
      else if (k === 'slotVideo' && typeof v === 'string') { next[k] = sanitizeVideoSlot(v); if (next[k] !== v) changed = true; }
      else next[k] = v;
    });
    return changed ? { ...c, props: next } : c;
  });
}
