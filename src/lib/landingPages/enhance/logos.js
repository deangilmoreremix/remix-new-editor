/**
 * VP-023 Automatic Logo Import and VP-024 Logo Variations: the pure parts. A logo reaches a page only when the owner approved the picture AND cleared its rights
 * (approvedView / publishable); everything here reads that approved view.
 *
 *   logoCandidates(view)                       the discovered logo pictures (header, footer, site icon, apple-touch icon, share image, structured data, uploads)
 *   classifyLogo(asset)                        primary | light on dark | dark on light | icon | wordmark, with the reasons (owner's choice > measured pixels > file name > worker hint)
 *   previewChecks(asset, backgrounds)          contrast of the logo on a light, a dark and the brand-colour background, estimated from its measured brightness
 *   suggestSlots(candidates, opts)             the best logo for each slot with the reason ("header on light", "hero on dark", footer, favicon, share image)
 *   slotTreatment(slot, asset, bg)             size limits and a backing chip when the logo and the background would not contrast
 *   planLogos(view, puck, opts)                what the page's logo fields would hold (header NavBar, hero, footer, design logo fields), one entry per slot
 *   applyLogos / undoLogos / refreshLogos      write them, undo, and "Refresh from approved profile" that leaves a hand-edited slot alone
 *   sanitizeSvg(text)                          a safe copy of an SVG (no script, foreignObject, event handlers, external references)
 *   oneColourPixels / renderOneColour          the optional, explicit "make a one-colour version" (client-side canvas, free)
 *   sanitizeLogoSlots(raw)                     the slot assignments as stored with the profile
 *
 * A page shows a logo ONLY through an <img>; an SVG is never put inline. A page without an approved logo shows the business name as styled text, never a broken image.
 * Unreadable pictures (a site that does not allow other sites to read it) are reported as unreadable and never guessed. Pure; no network, no model.
 */
import { plainText, httpsLink } from './profileBlocks.js';
import { rankLogoVariants } from './brand.js';
import { contrastRatio, readableOn } from '../templates.js';
import { hashId } from './businessProfile.js';
import { svgBitmap, loadImageCors } from './assetIntel.js';

export const LOGO_ROLES = Object.freeze(['primary', 'light_on_dark', 'dark_on_light', 'icon', 'wordmark']);
export const LOGO_ROLE_LABEL = Object.freeze({ primary: 'Primary logo', light_on_dark: 'Light logo, for dark backgrounds', dark_on_light: 'Dark logo, for light backgrounds', icon: 'Icon or square mark', wordmark: 'Wordmark (wide, name only)' });
export const LOGO_SLOTS = Object.freeze(['header', 'hero', 'footer', 'favicon', 'share']);
export const LOGO_SLOT_LABEL = Object.freeze({ header: 'Header (on a light page)', hero: 'Hero (on dark)', footer: 'Footer', favicon: 'Browser tab icon', share: 'Share image' });
export const LOGO_SOURCES = Object.freeze(['header', 'footer', 'favicon', 'apple-touch', 'og', 'jsonld', 'page', 'upload', 'generated']);
export const LOGO_SOURCE_LABEL = Object.freeze({ header: 'site header', footer: 'site footer', favicon: 'site icon', 'apple-touch': 'apple-touch icon', og: 'share image (og:image)', jsonld: 'structured data', page: 'a page of the site', upload: 'uploaded by you', generated: 'made from your logo' });
/** The page areas a logo can go in: tallest it may be, widest it may be (the picture is never stretched; it keeps its own shape inside these). */
export const SLOT_LIMITS = Object.freeze({ header: { maxH: 44, maxW: 200 }, hero: { maxH: 72, maxW: 280 }, footer: { maxH: 40, maxW: 180 }, favicon: { maxH: 64, maxW: 64 }, share: { maxH: 630, maxW: 1200 } });
export const LOGO_MIN_SIDE = 48;   // smaller than this and a logo looks blurry in the header
const PUCK_SLOTS = Object.freeze({ header: 'NavBar', hero: 'Hero', footer: 'Footer' });
export const LOGO_PROPS = Object.freeze(['logo', 'logoAlt', 'logoW', 'logoH', 'logoMax', 'logoMaxW', 'logoBacking', 'logoMode']);
export const LOGO_AUTO_KEY = 'logoAuto';   // props.logoAuto = { id, sig } on a NavBar / Hero / Footer whose logo was filled from the approved profile

const list = (v) => (Array.isArray(v) ? v : []);
const rec = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const clone = (v) => JSON.parse(JSON.stringify(v ?? null));
const HEX6 = /^#[0-9a-f]{6}$/i;
const dim = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 1 && n <= 12000 ? n : 0; };

/** The address a logo is shown from: the owner's own copy when they kept one, else the discovered address. */
export const logoUrlOf = (a) => httpsLink(a?.localUrl) || httpsLink(a?.url);

/** Where on the site a logo was found, from what the scan recorded: its own note, else words in the address and the text around it. */
export function sourceOf(a) {
  if (LOGO_SOURCES.includes(a?.logoSource)) return a.logoSource;
  if (a?.generated) return 'generated';
  if (a?.provenance?.method === 'upload' || a?.provenance?.method === 'manual') return 'upload';
  const words = `${a?.url || ''} ${a?.context || ''} ${a?.alt || ''}`.toLowerCase();
  if (/apple[-_ ]?touch/.test(words)) return 'apple-touch';
  if (/opengraph|og:image|og-image|twitter:image/.test(words)) return 'og';
  if (a?.subtype === 'favicon' || /favicon|site[-_ ]?icon/.test(words)) return 'favicon';
  if (/json-?ld|structured/.test(a?.provenance?.method || '')) return 'jsonld';
  if (/footer/.test(words)) return 'footer';
  if (/header|nav|masthead/.test(words)) return 'header';
  return 'page';
}

/** The logo pictures of a profile or of its approved view, newest classification first. `approvedOnly` keeps just those a page may show. */
export function logoCandidates(profile, { approvedOnly = false } = {}) {
  const chosen = profile?.brand?.logoId;
  return list(profile?.assets).filter((a) => a && a.type !== 'video' && (a.category === 'logo' || a.isSiteLogo === true || a.id === chosen || a.generated))
    .filter((a) => !approvedOnly || (a.approved && !a.rejected && !a.broken && ['owned', 'licensed'].includes(a.rights)))
    .filter((a) => httpsLink(a.url) || httpsLink(a.localUrl));
}

const WORDS = (a) => `${String(a?.url || '').split(/[?#]/)[0].split('/').pop()} ${a?.alt || ''}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
const has = (re, a) => re.test(WORDS(a));
const lumOf = (a) => (typeof a?.meanLuminance === 'number' ? a.meanLuminance : null);

/**
 * What a logo is for. The owner's own choice (`logoRole`) wins, then what was measured in the browser (brightness and shape), then the words in its file name, then the
 * scan's hint. Each answer carries the reasons and whether it was measured, so the owner can see why and overrule it.
 * @returns {{role:string, by:'owner'|'measured'|'name'|'hint'|'guess', reasons:string[], aspect:number, minSide:number, warnings:string[]}}
 */
export function classifyLogo(a) {
  const w = dim(a?.width); const h = dim(a?.height);
  const aspect = w && h ? Math.round((w / h) * 100) / 100 : 0;
  const minSide = w && h ? Math.min(w, h) : 0;
  const lum = lumOf(a); const clear = a?.hasTransparency === true;
  const reasons = []; const warnings = [];
  let role = ''; let by = 'guess';
  const set = (r, b, why) => { if (!role) { role = r; by = b; if (why) reasons.push(why); } };
  if (LOGO_ROLES.includes(a?.logoRole)) set(a.logoRole, 'owner', 'You chose this.');
  if (!role && lum != null) {
    if (aspect && aspect >= 0.8 && aspect <= 1.25 && minSide && minSide <= 640 && !(a?.logoSource === 'header')) { set('icon', 'measured', `square shape (${w}×${h})`); }
    else if (clear && lum >= 0.72) set('light_on_dark', 'measured', `light colours on a see-through background (brightness ${Math.round(lum * 100)}%)`);
    else if (clear && lum <= 0.4) set('dark_on_light', 'measured', `dark colours on a see-through background (brightness ${Math.round(lum * 100)}%)`);
    else if (aspect >= 3) set('wordmark', 'measured', `very wide (${w}×${h})`);
  }
  if (!role && has(/\b(white|light|reversed|inverse|negative|knockout|on dark)\b/, a)) set('light_on_dark', 'name', 'its file name says it is the light version');
  if (!role && has(/\b(dark|black|positive|on light)\b/, a)) set('dark_on_light', 'name', 'its file name says it is the dark version');
  if (!role && (has(/\b(icon|mark|symbol|monogram|emblem|favicon|touch|glyph)\b/, a) || a?.subtype === 'icon' || a?.subtype === 'favicon')) set('icon', 'name', 'its file name or the scan says it is an icon');
  if (!role && (has(/\b(wordmark|lockup|horizontal|wide)\b/, a) || a?.subtype === 'horizontal')) set('wordmark', 'name', 'its file name or the scan says it is a wide wordmark');
  if (!role && aspect) { if (aspect >= 0.8 && aspect <= 1.25) set('icon', 'guess', `square shape (${w}×${h})`); else if (aspect >= 3) set('wordmark', 'guess', `very wide (${w}×${h})`); }
  if (!role) set('primary', 'guess', 'no sign it is a special version');
  if (minSide && minSide < LOGO_MIN_SIDE) warnings.push(`Small (${w}×${h}): it will look blurry. Use it only if the website offers nothing larger.`);
  if (aspect && (aspect > 6 || aspect < 0.2)) warnings.push(`Odd shape (${w}×${h}): it is shown at its own shape, never stretched, so it may look very thin.`);
  if (a?.type === 'video') warnings.push('This is a video, not a logo.');
  if (sourceOf(a) === 'og' && aspect && aspect > 1.4) warnings.push('A share image is often a photo with the logo in it, not the logo alone.');
  return { role, by, reasons, aspect, minSide, warnings };
}

/** Is the picture an SVG (by address)? */
export const isSvgUrl = (u) => /\.svg(?:[?#]|$)/i.test(String(u || ''));

const greyHex = (lum) => { const v = Math.max(0, Math.min(255, Math.round((Number(lum) || 0) * 255))); const h = v.toString(16).padStart(2, '0'); return `#${h}${h}${h}`; };
const lightness = (hex) => { const n = parseInt(String(hex).slice(1), 16); return ((((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000) / 255; };

/** The backgrounds a logo is previewed on: a light one, a dark one and the brand colour (when the owner has one). */
export function previewBackgrounds(brandColour) {
  const out = [{ id: 'light', label: 'Light background', hex: '#ffffff' }, { id: 'dark', label: 'Dark background', hex: '#0f172a' }];
  if (HEX6.test(brandColour || '')) out.push({ id: 'brand', label: 'Your brand colour', hex: brandColour.toLowerCase() });
  return out;
}

/**
 * How a logo reads on each background, estimated from its measured average brightness (a see-through logo is its ink colour on the background; a logo with its own
 * background is a block). `ok:null` means "not measured" (the picture could not be read): nothing is guessed.
 * @returns {{id:string, label:string, hex:string, ratio:number|null, ok:boolean|null, boxed:boolean, note:string}[]}
 */
export function previewChecks(a, backgrounds = previewBackgrounds()) {
  const lum = lumOf(a); const clear = a?.hasTransparency === true;
  return backgrounds.map((b) => {
    if (lum == null) return { ...b, ratio: null, ok: null, boxed: false, note: 'Not measured: this picture could not be read by this browser, so the contrast is not known.' };
    const ratio = Math.round(contrastRatio(greyHex(lum), b.hex) * 100) / 100;
    if (clear) return { ...b, ratio, ok: ratio >= 3, boxed: false, note: ratio >= 3 ? `Reads well (${ratio}:1, estimated from its average brightness).` : `Hard to read (${ratio}:1). A backing chip would be added.` };
    const diff = Math.abs(lightness(greyHex(lum)) - lightness(b.hex));
    return { ...b, ratio, ok: diff <= 0.5, boxed: true, note: diff <= 0.5 ? 'It has its own background and sits in a box that suits this background.' : 'It has its own background, which shows as a box on this background. A backing chip frames it.' };
  });
}

const fitsHeader = (c) => c.role !== 'icon' && c.source !== 'favicon' && c.source !== 'apple-touch' && c.source !== 'og';

/**
 * The best logo for each slot, with the reason. Never invents one: a slot with nothing suitable says why and stays empty.
 * @param {object[]} assets  approved logo pictures (measured fields `hasTransparency`, `meanLuminance`, `width`, `height` are used when present)
 * @param {{brandColour?:string}} [opts]
 * @returns {Record<string,{assetId:string, reason:string, alternatives:string[]}|{assetId:'', reason:string, alternatives:string[]}>}
 */
export function suggestSlots(assets, { brandColour } = {}) {
  const items = list(assets).map((a) => { const c = classifyLogo(a); return { a, ...c, source: sourceOf(a) }; });
  const rank = (pool, mode) => rankLogoVariants(pool.map((c) => ({ ...c.a, url: c.a.url || c.a.localUrl })), mode).map((r) => items.find((c) => c.a.id === r.id)).filter(Boolean);
  const out = {};
  const none = (reason) => ({ assetId: '', reason, alternatives: [] });
  const wide = items.filter(fitsHeader);
  // header (on a light page): dark ink or see-through, not a light-on-dark version, a real header logo before a footer one
  const lightPool = wide.filter((c) => c.role !== 'light_on_dark');
  const header = rank(lightPool.length ? lightPool : wide, 'light').sort((x, y) => (Number(y.source === 'header') - Number(x.source === 'header')) || 0)[0];
  out.header = header ? { assetId: header.a.id, reason: `${LOGO_ROLE_LABEL[header.role]}${header.reasons[0] ? `: ${header.reasons[0]}` : ''}${header.source === 'header' ? '; found in the site header' : ''}.`, alternatives: wide.filter((c) => c !== header).map((c) => c.a.id).slice(0, 4) } : none('No logo suited to a light page was found.');
  // hero (on dark): a light-on-dark version when there is one; otherwise the primary logo, which will sit on a backing chip
  const lightVersion = wide.find((c) => c.role === 'light_on_dark');
  const heroPick = lightVersion || rank(wide, 'dark')[0];
  out.hero = heroPick ? { assetId: heroPick.a.id, reason: lightVersion ? `${LOGO_ROLE_LABEL.light_on_dark}${lightVersion.reasons[0] ? `: ${lightVersion.reasons[0]}` : ''}.` : 'No light version was found, so this logo is used with a backing chip so it stays readable on dark. Nothing was recoloured.', alternatives: wide.filter((c) => c !== heroPick).map((c) => c.a.id).slice(0, 4) } : none('No logo was found for a dark hero.');
  // footer: the footer logo of the site when there is one, else the header choice
  const foot = wide.find((c) => c.source === 'footer') || header;
  out.footer = foot ? { assetId: foot.a.id, reason: foot.source === 'footer' ? 'The logo found in the site footer.' : 'The same logo as the header.', alternatives: [] } : none('No footer logo was found.');
  // favicon: an icon or a square picture, never a wide wordmark
  const icon = items.find((c) => c.role === 'icon' && c.source === 'favicon') || items.find((c) => c.role === 'icon') || items.find((c) => c.aspect >= 0.8 && c.aspect <= 1.25);
  out.favicon = icon ? { assetId: icon.a.id, reason: icon.role === 'icon' ? 'A square icon.' : `A square picture (${dim(icon.a.width)}×${dim(icon.a.height)}).`, alternatives: items.filter((c) => c !== icon && c.aspect >= 0.8 && c.aspect <= 1.25).map((c) => c.a.id).slice(0, 3) } : none('No square icon was found. A wide logo would be cut or squashed in a browser tab.');
  // share image: the site's own share image when it has a shape that suits a link preview, else nothing (a small logo makes a poor preview)
  const share = items.find((c) => c.source === 'og' && c.aspect >= 1.4 && c.aspect <= 2.4 && c.minSide >= 200);
  out.share = share ? { assetId: share.a.id, reason: 'The site\u2019s own share image, wide enough for a link preview.', alternatives: [] } : none('No picture of a good shape and size for a link preview was found. Pick one yourself if you want one.');
  void brandColour;
  return out;
}

/**
 * Size limits and a backing chip for one logo in one slot on a background.
 * @returns {{maxH:number, maxW:number, backing:''|'light'|'dark', mode:'name'|'logo', warnings:string[], reasons:string[]}}
 */
export function slotTreatment(slot, a, bg = '#ffffff') {
  const lim = SLOT_LIMITS[slot] || SLOT_LIMITS.header;
  const warnings = []; const reasons = [];
  const lum = lumOf(a); const clear = a?.hasTransparency === true;
  let backing = '';
  if (lum == null) warnings.push('This picture could not be measured (its website does not allow it), so no backing is added. Check how it looks on the page.');
  else {
    const bgLight = lightness(HEX6.test(bg) ? bg : '#ffffff');
    if (clear) {
      if (contrastRatio(greyHex(lum), HEX6.test(bg) ? bg : '#ffffff') < 3) { backing = bgLight > 0.5 ? 'dark' : 'light'; reasons.push(`its colours are close to the background, so it sits on a ${backing} chip`); }
    } else if (Math.abs(lum - bgLight) > 0.5) { backing = lum > 0.5 ? 'light' : 'dark'; reasons.push(`it has its own ${backing} background, framed by a chip so it does not look like a stray box`); }
  }
  const c = classifyLogo(a);
  return { maxH: lim.maxH, maxW: lim.maxW, backing, mode: c.role === 'wordmark' || (c.aspect >= 2.2 && slot === 'header') ? 'logo' : 'name', warnings: [...warnings, ...c.warnings], reasons };
}

// ---------------------------------------------------------------------------------------------------------------
// the stored assignments

/** `brand.logoSlots`: which approved logo picture goes in which slot. Only known slots, only plain ids. Idempotent. */
export function sanitizeLogoSlots(raw) {
  const r = rec(raw); const out = {};
  LOGO_SLOTS.forEach((s) => { const id = String(r[s] ?? '').replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, 80); if (id) out[s] = id; });
  return out;
}

const pageBackground = (puck) => (HEX6.test(puck?.root?.props?.background || '') ? puck.root.props.background : '#ffffff');
const footerBackground = (puck) => pageBackground(puck);

/** The slot -> asset the page will use: the owner's assignments, else (header and footer only) the suggestion, else the profile's chosen logo. Hero is only ever the owner's choice. */
export function chooseSlots(view, { brandColour } = {}) {
  const assets = logoCandidates(view, { approvedOnly: true });
  const owner = sanitizeLogoSlots(view?.brand?.logoSlots);
  const ids = new Set(assets.map((a) => a.id));
  const sug = suggestSlots(assets, { brandColour });
  const chosenId = ids.has(view?.brand?.logoId) ? view.brand.logoId : '';
  const out = {};
  LOGO_SLOTS.forEach((slot) => {
    if (owner[slot] && ids.has(owner[slot])) { const a = assets.find((x) => x.id === owner[slot]); out[slot] = { assetId: owner[slot], by: 'owner', reason: `You assigned it${a ? `: ${LOGO_ROLE_LABEL[classifyLogo(a).role]}` : ''}.` }; return; }
    if (slot === 'hero' || slot === 'favicon' || slot === 'share') return;   // never filled without the owner's say
    const pick = (chosenId && slot === 'header') ? { assetId: chosenId, reason: sug.header?.assetId === chosenId ? `Your chosen logo. ${sug.header.reason}` : 'Your chosen logo.' } : sug[slot];
    if (pick?.assetId && ids.has(pick.assetId)) out[slot] = { assetId: pick.assetId, by: 'suggestion', reason: pick.reason };
  });
  return out;
}

/** A logo value that belongs to the design, not to the owner: a {{companylogo}} placeholder or the design's own sample picture. */
export const designOwnedLogo = (v) => /^\{\{.*\}\}$/.test(String(v || '').trim()) || /^\/landing-art\//.test(String(v || '').trim());
const logoSig = (props) => { const t = LOGO_PROPS.map((k) => `${k}=${props?.[k] ?? ''}`).join('|'); return hashId(t); };

/**
 * What each page logo field would hold.
 * @returns {{slot:string, type:string, id:string|null, assetId:string, props:object, by:string, reason:string, warnings:string[], url:string}[]}
 */
export function planLogos(view, puck, { brandColour } = {}) {
  const name = plainText(view?.business?.name?.value ?? view?.business?.name, 120);
  const assets = logoCandidates(view, { approvedOnly: true });
  const byId = new Map(assets.map((a) => [a.id, a]));
  const chosen = chooseSlots(view, { brandColour });
  const comps = [];
  const walk = (l) => list(l).forEach((c) => { if (c && typeof c.type === 'string') { comps.push(c); Object.values(c.props || {}).forEach((v) => { if (Array.isArray(v) && v.length && v.every((x) => x && typeof x.type === 'string' && x.props)) walk(v); }); } });
  walk(puck?.content);
  const out = [];
  ['header', 'hero', 'footer'].forEach((slot) => {
    const pick = chosen[slot]; const a = pick && byId.get(pick.assetId);
    if (!a) return;
    const holder = comps.find((c) => c.type === PUCK_SLOTS[slot]);
    if (!holder) return;
    const url = logoUrlOf(a);
    if (!url) return;
    const t = slotTreatment(slot, a, slot === 'hero' ? (HEX6.test(holder.props?.backgroundColor || '') ? holder.props.backgroundColor : pageBackground(puck)) : slot === 'footer' ? footerBackground(puck) : pageBackground(puck));
    const w = dim(a.width); const h = dim(a.height);
    const props = { logo: url, logoAlt: name || 'Logo', ...(w && h ? { logoW: w, logoH: h } : {}), logoMax: t.maxH, logoMaxW: t.maxW, ...(t.backing ? { logoBacking: t.backing } : { logoBacking: '' }), logoMode: slot === 'header' ? t.mode : 'name' };
    out.push({ slot, type: holder.type, id: holder.props?.id || null, assetId: a.id, props, marker: { id: a.id, sig: logoSig(props) }, by: pick.by, reason: pick.reason, warnings: [...t.warnings, ...(a.rights === 'unreviewed' ? ['Confirm you may use this logo before publishing.'] : [])], url, treatment: t });
  });
  return out;
}

const sameProps = (cur, next) => LOGO_PROPS.every((k) => String(cur?.[k] ?? '') === String(next?.[k] ?? ''));
const findIn = (puck, id) => { let hit = null; const walk = (l) => list(l).forEach((c) => { if (hit || !c || typeof c.type !== 'string') return; if (c.props?.id === id) { hit = c; return; } Object.values(c.props || {}).forEach((v) => { if (Array.isArray(v) && v.length && v.every((x) => x && typeof x.type === 'string' && x.props)) walk(v); }); }); walk(puck?.content); return hit; };

/** A picture slot the owner changed by hand: a logo is there, and it is not what the automatic fill wrote. */
function editedByHand(props) {
  const m = rec(props?.[LOGO_AUTO_KEY]);
  const had = String(props?.logo || '').trim();
  if (!had) return false;                                      // empty: free to fill
  if (!m.sig) return !designOwnedLogo(had);                    // a logo nobody filled automatically (a typed address) is the owner's; a {{companylogo}} token or the design's sample picture is the design's own
  return m.sig !== logoSig(props);
}

/**
 * Write the planned logos into the page. A field the owner filled by hand is kept unless `confirmIds` names it.
 * @returns {{data:object, applied:object[], kept:object[], changes:object[]}}
 */
export function applyLogos(puck, view, { confirmIds = [], brandColour, only } = {}) {
  const plan = planLogos(view, puck, { brandColour }).filter((p) => !only || only.includes(p.slot));
  const data = clone(puck);
  const out = { data, applied: [], kept: [], changes: [] };
  plan.forEach((p) => {
    const h = findIn(data, p.id); if (!h) return;
    if (editedByHand(h.props) && !confirmIds.includes(p.id)) { out.kept.push({ id: p.id, slot: p.slot, label: `${LOGO_SLOT_LABEL[p.slot]} logo`, why: 'You put a logo here yourself; it was left as it is.' }); return; }
    if (sameProps(h.props, p.props) && h.props[LOGO_AUTO_KEY]?.id === p.assetId) return;
    const old = { props: Object.fromEntries(LOGO_PROPS.map((k) => [k, h.props[k]])), marker: clone(h.props[LOGO_AUTO_KEY]) };
    LOGO_PROPS.forEach((k) => { if (k in p.props && p.props[k] !== '' && p.props[k] != null) h.props[k] = p.props[k]; else delete h.props[k]; });
    h.props[LOGO_AUTO_KEY] = { id: p.assetId, sig: logoSig(h.props) };
    out.applied.push({ id: p.id, slot: p.slot, assetId: p.assetId, label: `${LOGO_SLOT_LABEL[p.slot]} logo` });
    out.changes.push({ kind: 'logo', slot: p.slot, id: p.id, old, sig: h.props[LOGO_AUTO_KEY].sig, label: `${LOGO_SLOT_LABEL[p.slot]} logo`, shown: 1, total: 1, names: [] });
  });
  return out;
}

/** Undo one logo change; a slot edited since is left alone. */
export function undoLogos(puck, change) {
  if (!change || change.kind !== 'logo') return { data: puck, restored: false };
  const h0 = findIn(puck, change.id);
  if (!h0 || logoSig(h0.props) !== change.sig) return { data: puck, restored: false };
  const data = clone(puck); const h = findIn(data, change.id);
  LOGO_PROPS.forEach((k) => { if (change.old?.props?.[k] === undefined) delete h.props[k]; else h.props[k] = change.old.props[k]; });
  if (change.old?.marker) h.props[LOGO_AUTO_KEY] = change.old.marker; else delete h.props[LOGO_AUTO_KEY];
  return { data, restored: true };
}

/**
 * "Refresh from approved profile" for logos: every NavBar / Hero / Footer still carrying the automatic marker is rewritten from what is approved NOW; a logo the owner
 * changed by hand is kept unless named in `confirmIds`; a logo that is no longer approved is taken away and the business name shows as text again.
 */
export function refreshLogos(puck, view, { confirmIds = [], brandColour } = {}) {
  const out = { refreshed: [], kept: [], unchanged: [], emptied: [], changes: [] };
  let cur = puck;
  const marked = []; const walk = (l) => list(l).forEach((c) => { if (c && typeof c.type === 'string') { if (rec(c.props)[LOGO_AUTO_KEY]?.sig) marked.push(c); } }); walk(puck?.content);
  const plan = planLogos(view, puck, { brandColour });
  marked.forEach((c) => {
    const id = c.props.id; const slot = Object.keys(PUCK_SLOTS).find((s) => PUCK_SLOTS[s] === c.type) || 'header';
    const label = `${LOGO_SLOT_LABEL[slot]} logo`;
    const now0 = findIn(cur, id); if (!now0) return;
    if (editedByHand(now0.props) && !confirmIds.includes(id)) { out.kept.push({ id, kind: 'logo', label, why: 'You changed this logo by hand; it was left as it is.' }); return; }
    const next = plan.find((p) => p.id === id);
    const data = clone(cur); const h = findIn(data, id);
    const old = { props: Object.fromEntries(LOGO_PROPS.map((k) => [k, h.props[k]])), marker: clone(h.props[LOGO_AUTO_KEY]) };
    if (!next) {
      LOGO_PROPS.forEach((k) => { delete h.props[k]; }); delete h.props[LOGO_AUTO_KEY];
      cur = data;
      out.emptied.push({ id, kind: 'logo', label, why: 'No approved logo is left for this place, so the business name shows as text. Approve a logo again to bring it back.' });
      out.changes.push({ kind: 'logo', slot, id, old, sig: logoSig(h.props), label, shown: 0, total: 0, names: [], removed: true });
      return;
    }
    if (sameProps(now0.props, next.props) && now0.props[LOGO_AUTO_KEY]?.id === next.assetId) { out.unchanged.push({ id, kind: 'logo', label }); return; }
    LOGO_PROPS.forEach((k) => { if (k in next.props && next.props[k] !== '' && next.props[k] != null) h.props[k] = next.props[k]; else delete h.props[k]; });
    h.props[LOGO_AUTO_KEY] = { id: next.assetId, sig: logoSig(h.props) };
    cur = data;
    out.refreshed.push({ id, kind: 'logo', label, shown: 1, total: 1, names: [] });
    out.changes.push({ kind: 'logo', slot, id, old, sig: h.props[LOGO_AUTO_KEY].sig, label, shown: 1, total: 1, names: [] });
  });
  return { puck: cur, ...out };
}

/** The publish settings a logo may fill: the browser tab icon and the share image, only from the owner's own assignment and only into an empty field. */
export function planPublishLogos(view, publish = {}) {
  const assets = logoCandidates(view, { approvedOnly: true });
  const owner = sanitizeLogoSlots(view?.brand?.logoSlots);
  const out = [];
  [['favicon', 'favicon', 'Browser tab icon'], ['share', 'ogImage', 'Share image']].forEach(([slot, key, label]) => {
    const a = assets.find((x) => x.id === owner[slot]); const url = a ? logoUrlOf(a) : '';
    if (!url) return;
    if (String(publish?.[key] || '').trim() && publish[key] !== url) { out.push({ slot, key, label, url, state: 'kept', why: `${label} already holds an address you set; it was left as it is.` }); return; }
    if (publish?.[key] !== url) out.push({ slot, key, label, url, state: 'apply' });
  });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// SVG: a safe copy (only used when the owner keeps a copy; a page never inlines an SVG)

const SVG_OK = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath', 'mask', 'title', 'desc', 'text', 'tspan', 'symbol', 'use', 'pattern', 'lineargradient']);
const ATTR_OK = /^(?:[a-z][a-z0-9-]*|xlink:href|xml:space)$/i;
/**
 * A copy of an SVG with only drawing elements and attributes: scripts, foreignObject, <image>, <a>, <style>, event handlers, external references (href that is not
 * "#id"), javascript:, data: and url(...) to another place are removed. Returns { ok:false } when nothing drawable is left.
 */
export function sanitizeSvg(text) {
  const src = String(text ?? '').slice(0, 2_000_000);
  const removed = new Set();
  let s = src.replace(/<\?[\s\S]*?\?>/g, '').replace(/<!DOCTYPE[\s\S]*?>/gi, () => { removed.add('doctype'); return ''; }).replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, () => { removed.add('cdata'); return ''; });
  for (const el of ['script', 'foreignObject', 'style', 'image', 'iframe', 'object', 'embed', 'a', 'animate', 'set', 'animateTransform', 'animateMotion', 'handler', 'listener', 'audio', 'video', 'canvas']) {
    const re = new RegExp(`<${el}\\b[^>]*?(?:/>|>[\\s\\S]*?</${el}\\s*>)`, 'gi');
    if (re.test(s)) { removed.add(el); s = s.replace(re, ''); }
  }
  s = s.replace(/<(\/?)([a-zA-Z][\w:.-]*)((?:\s+[^<>]*?)?)(\/?)>/g, (m, close, name, attrs, self) => {
    const tag = name.toLowerCase();
    if (!SVG_OK.has(tag)) { removed.add(tag); return ''; }
    if (close) return `</${tag === 'lineargradient' ? 'linearGradient' : tag === 'radialgradient' ? 'radialGradient' : tag === 'clippath' ? 'clipPath' : tag}>`;
    const kept = [];
    const re = /([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
    let a; const str = String(attrs || '');
    while ((a = re.exec(str))) {
      const key = a[1]; const v = a[2] ?? a[3] ?? a[4] ?? '';
      const k = key.toLowerCase();
      if (!ATTR_OK.test(key) || /^on/i.test(k) || k === 'style' && /(url\s*\(|expression|@import|javascript:|behavior|-moz-binding)/i.test(v)) { removed.add(`attr:${k}`); continue; }
      if ((k === 'href' || k === 'xlink:href') && !/^#[A-Za-z][\w:.-]*$/.test(v.trim())) { removed.add(`attr:${k}`); continue; }
      if (/javascript:|data:|vbscript:/i.test(v) && k !== 'd') { removed.add(`attr:${k}`); continue; }
      if (/url\s*\(\s*(?!#)/i.test(v)) { removed.add(`attr:${k}`); continue; }
      kept.push(`${key}="${v.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/gi, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}"`);
    }
    const out = tag === 'lineargradient' ? 'linearGradient' : tag === 'radialgradient' ? 'radialGradient' : tag === 'clippath' ? 'clipPath' : tag;
    if (tag === 'svg' && !kept.some((x) => /^xmlns=/i.test(x))) kept.unshift('xmlns="http://www.w3.org/2000/svg"');
    return `<${out}${kept.length ? ` ${kept.join(' ')}` : ''}${self ? '/' : ''}>`;
  });
  s = s.replace(/<(?![/a-zA-Z])/g, '&lt;');
  const drawable = /<(path|rect|circle|ellipse|line|polyline|polygon|text|use)\b/i.test(s) && /<svg\b/i.test(s);
  return { ok: drawable && /<\/svg\s*>/i.test(s), svg: drawable ? s.trim() : '', removed: [...removed].sort() };
}

// ---------------------------------------------------------------------------------------------------------------
// the explicit "make a one-colour version"

/** RGBA pixels with every visible pixel set to one colour and its own see-through amount kept. Only meaningful for a logo with a see-through background. */
export function oneColourPixels(rgba, hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
  if (!m || !rgba) return null;
  const n = parseInt(m[1], 16); const r = (n >> 16) & 255; const g = (n >> 8) & 255; const b = n & 255;
  const out = new Uint8ClampedArray(rgba.length);
  for (let i = 0; i + 3 < rgba.length; i += 4) { out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = rgba[i + 3]; }
  return out;
}

/** The colour a one-colour version is made in, chosen by the owner or the readable colour on a background. */
export const oneColourFor = (bg) => (HEX6.test(bg || '') ? readableOn(bg) : '#ffffff');

/**
 * Browser: draw the logo and re-colour it (a new PNG of the owner's own logo, named as generated). Needs a picture the browser may read; otherwise
 * { ok:false, reason }. Nothing is uploaded here; the caller shows the preview and only keeps it when the owner says so.
 * @param {Blob|string} source @param {string} hex
 */
export async function renderOneColour(source, hex, { win = globalThis.window, doc = globalThis.document, fetchImpl = globalThis.fetch, maxEdge = 1024 } = {}) {
  try {
    if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return { ok: false, reason: 'colour' };
    let blob = source; let bmp = null;
    if (typeof source === 'string') {
      if (!/^https:\/\/[^\s"'<>()\\]+$/i.test(source)) return { ok: false, reason: 'blocked' };
      try { const res = await fetchImpl(source, { mode: 'cors', credentials: 'omit' }); if (!res.ok) return { ok: false, reason: 'error' }; blob = await res.blob(); } catch {
        bmp = await loadImageCors(source, { doc });   // fetch is not allowed to other websites here; an image with the permission request is, when the website allows it
        if (!bmp) return { ok: false, reason: 'cors' };
      }
    }
    if (!bmp && (!win || typeof win.createImageBitmap !== 'function')) return { ok: false, reason: 'unsupported' };
    if (!bmp) try { bmp = await win.createImageBitmap(blob); } catch { bmp = await svgBitmap(blob, win, doc); if (!bmp) return { ok: false, reason: 'unsupported' }; }
    const k = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height, 1));
    const w = Math.max(1, Math.round(bmp.width * k)); const h = Math.max(1, Math.round(bmp.height * k));
    const canvas = Object.assign(doc.createElement('canvas'), { width: w, height: h });
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { ok: false, reason: 'unsupported' };
    ctx.drawImage(bmp, 0, 0, w, h);
    const img = ctx.getImageData(0, 0, w, h);
    let clear = 0; for (let i = 3; i < img.data.length; i += 4) if (img.data[i] < 250) clear += 1;
    if (clear / (w * h) < 0.02) return { ok: false, reason: 'opaque' };   // a logo with its own background cannot be recoloured honestly
    const px = oneColourPixels(img.data, hex);
    ctx.putImageData(new win.ImageData(px, w, h), 0, 0);
    bmp.close?.();
    const out = await new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
    if (!out) return { ok: false, reason: 'error' };
    return { ok: true, blob: out, dataUrl: canvas.toDataURL('image/png'), width: w, height: h, colour: hex.toLowerCase() };
  } catch { return { ok: false, reason: 'error' }; }
}

export const ONE_COLOUR_REASON = Object.freeze({
  cors: 'The website does not allow other sites to read this picture, so it cannot be recoloured here. Upload the logo file yourself instead.',
  opaque: 'This logo has its own background, so a one-colour version would be a solid block. Use a logo with a see-through background.',
  unsupported: 'This browser cannot read this kind of picture.', blocked: 'Only pictures at a secure (https) address can be used.', colour: 'Choose a colour first.', error: 'The picture could not be read.',
});

/** A new picture entry for the profile, made from the owner's logo. Marked `generated` so every screen says so. */
export function generatedLogoAsset({ from, url, colour, width, height, name }) {
  const u = httpsLink(url);
  if (!u || !from) return null;
  return { id: `a-gen-${hashId(`${from.id}|${colour}|${u}`)}`, key: u, url: u, previewUrl: u, type: 'image', category: 'logo', isSiteLogo: false, alt: plainText(`${name || 'Logo'} in one colour`, 160), context: '', width: dim(width), height: dim(height), sourcePage: '', rights: from.rights, approved: true, rejected: false, broken: false,
    generated: { from: String(from.id).slice(0, 80), kind: 'one-colour', colour: String(colour).toLowerCase() }, logoRole: colour && lightness(colour) > 0.5 ? 'light_on_dark' : 'dark_on_light', hasTransparency: true, meanLuminance: Math.round(lightness(colour) * 1000) / 1000,
    provenance: { sourceUrl: '', method: 'generated', kind: 'observed', observedAt: new Date().toISOString() } };
}


/** A logo the owner uploaded: approved and owned by definition (they chose to add their own file). */
export function uploadedLogoAsset({ url, name, width, height } = {}) {
  const u = httpsLink(url);
  if (!u) return null;
  return { id: `a-up-${hashId(u)}`, key: u, url: u, previewUrl: u, type: 'image', category: 'logo', isSiteLogo: true, alt: plainText(name ? String(name).replace(/\.[a-z0-9]+$/i, '') : 'Logo', 160), context: 'your own upload', width: dim(width), height: dim(height),
    sourcePage: '', rights: 'owned', approved: true, rejected: false, broken: false, logoSource: 'upload',
    provenance: { sourceUrl: '', method: 'upload', kind: 'observed', observedAt: new Date().toISOString() } };
}

/**
 * Carry the owner's logo choices from one copy of a profile (the approved one the picker edits) to another (the reviewed one), so approving again does not lose them:
 * slot assignments, the chosen logo, each logo picture's role / kept copy / measurements, and the uploaded or generated logos (removed there when removed here).
 */
export function mergeLogoEdits(prev, next) {
  if (!prev || !next) return prev;
  const FIELDS = ['logoRole', 'localUrl', 'hasTransparency', 'meanLuminance', 'width', 'height'];
  const nextById = new Map(list(next.assets).map((a) => [a.id, a]));
  const own = (a) => !!a?.generated || a?.logoSource === 'upload';
  const kept = list(prev.assets).filter((a) => !own(a) || nextById.has(a.id)).map((a) => {
    const n = nextById.get(a.id); if (!n || a.category !== 'logo' && !a.isSiteLogo) return a;
    const patch = {}; FIELDS.forEach((k) => { if (n[k] !== undefined && n[k] !== '') patch[k] = n[k]; else delete a[k]; });
    return { ...a, ...patch };
  });
  const ids = new Set(kept.map((a) => a.id));
  const added = list(next.assets).filter((a) => own(a) && !ids.has(a.id));
  const brand = { ...rec(prev.brand) };
  const slots = sanitizeLogoSlots(next.brand?.logoSlots);
  if (Object.keys(slots).length) brand.logoSlots = slots; else delete brand.logoSlots;
  if (next.brand?.logoId) brand.logoId = next.brand.logoId; else if (!list(next.assets).some((a) => a.id === brand.logoId)) delete brand.logoId;
  return { ...prev, brand, assets: [...kept, ...added] };
}

/**
 * The bytes of a logo to keep as the owner's own copy. An SVG is returned as cleaned text (see sanitizeSvg); a picture is returned as it came. When the page may not
 * read it with fetch, a picture that its website lets other sites read is drawn on a canvas and kept as a PNG (an SVG then becomes a PNG too, said in `note`).
 * @returns {Promise<{ok:true, blob:Blob, ext:string, note?:string}|{ok:false, reason:'cors'|'unsafe'|'error'|'blocked'}>}
 */
export async function copyLogoBlob(url, { win = globalThis.window, doc = globalThis.document, fetchImpl = globalThis.fetch } = {}) {
  try {
    const u = httpsLink(url);
    if (!u) return { ok: false, reason: 'blocked' };
    let blob = null;
    try { const res = await fetchImpl(u, { mode: 'cors', credentials: 'omit' }); if (!res.ok) return { ok: false, reason: 'error' }; blob = await res.blob(); } catch { blob = null; }
    if (blob) {
      if (isSvgUrl(u) || /svg/i.test(blob.type || '')) {
        const safe = sanitizeSvg(await blob.text());
        if (!safe.ok) return { ok: false, reason: 'unsafe' };
        return { ok: true, blob: new Blob([safe.svg], { type: 'image/svg+xml' }), ext: 'svg' };
      }
      const ext = /png/i.test(blob.type) ? 'png' : /webp/i.test(blob.type) ? 'webp' : /gif/i.test(blob.type) ? 'gif' : 'jpg';
      return { ok: true, blob, ext };
    }
    const img = await loadImageCors(u, { doc });
    if (!img) return { ok: false, reason: 'cors' };
    const k = Math.min(1, 1600 / Math.max(img.width, img.height, 1));
    const canvas = Object.assign(doc.createElement('canvas'), { width: Math.max(1, Math.round(img.width * k)), height: Math.max(1, Math.round(img.height * k)) });
    const ctx = canvas.getContext('2d'); if (!ctx) return { ok: false, reason: 'error' };
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const out = await new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
    if (!out) return { ok: false, reason: 'error' };
    return { ok: true, blob: out, ext: 'png', note: isSvgUrl(u) ? 'Kept as a PNG picture (the website only lets this browser draw it, not read its file).' : '' };
  } catch { return { ok: false, reason: 'error' }; }
}
