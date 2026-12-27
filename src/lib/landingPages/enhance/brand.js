/**
 * Brand intelligence (VP-014, 023..031) — deterministic, runs in the browser, never calls a paid model.
 *
 *   rankTemplates(profile, templates, {objective})   which existing designs fit this business, with the reason
 *   rankLogoVariants(variants, mode)                 which logo reads best on a light or dark page
 *   pickPalette(colors, {mode})                      accent/background/text that pass contrast, from the site's colours
 *   mapFonts(names)                                  site fonts -> the licensed fonts this app already serves
 *   inferTone(texts)                                 a labelled heuristic guess at tone from the site's own words
 *   suggestTone(profile)                             the same guess from a profile's description, tagline, services and offers
 *   recommendTheme(profile, templates)               design + palette + font together, with an accessibility check
 *   brandKitFrom(profile)                            the reusable, private kit saved with the owner's profile
 *
 * No arbitrary CSS or font files are ever taken from a website: only hex colours and keys from fontChoices.js.
 */
import { FONT_OPTIONS } from '../puck/fontChoices.js';
import { contrastRatio, readableOn } from '../templates.js';
import { matchTemplates } from './templateMatch.js';
import { approvedProfileImages, KIT_IMAGE_LIMIT, cleanKitImages } from './profileImages.js';

const SUPPORTED_FONTS = new Set(FONT_OPTIONS.map((o) => o.value).filter(Boolean));
const clip = (v, n = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const HEX6 = /^#[0-9a-f]{6}$/i;

// ---------------------------------------------------------------------------------------------------------------
// template matching

const OBJECTIVES = Object.freeze({
  leads: { blocks: ['ContactBand', 'Hero'], label: 'capture leads' },
  bookings: { blocks: ['ContactBand', 'CtaBar'], label: 'get bookings' },
  awareness: { blocks: ['Showcase', 'FeaturesCard'], label: 'introduce the business' },
  sales: { blocks: ['Grid', 'CtaBar', 'FeaturesCard'], label: 'sell products' },
});
export const OBJECTIVE_KEYS = Object.freeze(Object.keys(OBJECTIVES));

/**
 * Rank the existing designs for this business (hierarchical industry matching lives in templateMatch.js). Deterministic:
 * same input, same order (ties broken by template id). Each result says why, warns about missing pictures, and the person
 * can always pick another one.
 * @returns {{id:string,name:string,score:number,reasons:string[],warnings:string[],missing:string[],fit:string,group:string}[]}
 */
export function rankTemplates(profile, templates, { objective = 'leads', industry = '', tone = '' } = {}) {
  return matchTemplates(profile, templates, { objective, industry, tone: tone || profile?.brand?.tone?.tone || (typeof profile?.brand?.tone === 'string' ? profile.brand.tone : '') });
}

// ---------------------------------------------------------------------------------------------------------------
// logos

/**
 * variant: { id, url, hasTransparency?, meanLuminance? (0 dark .. 1 light, measured in the browser), width?, height? }
 * On a light page prefer a logo that is dark (or has a transparent background); on a dark page prefer a light one.
 * Without measurements the order is unchanged and `measured:false` tells the UI to ask the person.
 */
export function rankLogoVariants(variants, mode = 'light') {
  const list = (variants || []).filter((v) => v && v.url);
  return list.map((v, i) => {
    const measured = typeof v.meanLuminance === 'number';
    let score = 0;
    if (v.hasTransparency) score += 2;
    if (measured) score += mode === 'dark' ? v.meanLuminance * 3 : (1 - v.meanLuminance) * 3;
    if ((v.width || 0) >= 200) score += 1;
    return { ...v, measured, score, order: i };
  }).sort((a, b) => b.score - a.score || a.order - b.order);
}

// ---------------------------------------------------------------------------------------------------------------
// colours

/**
 * Pick an accent (and, optionally, page colours) from the site's colours that stay readable. Returns the chosen values
 * plus the contrast numbers so the UI can show them and offer undo. Never returns a value that fails 3:1 against the
 * background; falls back to the current accent when no site colour qualifies.
 */
export function pickPalette(colors, { mode = 'light', current = {} } = {}) {
  const bg = HEX6.test(current.background || '') ? current.background : (mode === 'dark' ? '#0b0f19' : '#ffffff');
  const text = HEX6.test(current.text || '') ? current.text : readableOn(bg);
  const list = (colors || []).filter((c) => HEX6.test(c)).map((c) => c.toLowerCase());
  const accent = list.find((c) => contrastRatio(c, bg) >= 3) || (HEX6.test(current.accent || '') ? current.accent : '#2563eb');
  const usedSite = list.includes(accent);
  return {
    accent, background: bg, text, usedSiteColour: usedSite,
    contrast: { accentOnBackground: Number(contrastRatio(accent, bg).toFixed(2)), textOnBackground: Number(contrastRatio(text, bg).toFixed(2)) },
    skipped: list.filter((c) => contrastRatio(c, bg) < 3),
  };
}

const mixHex = (hex, target, t) => {
  const c = (h, i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  const part = (i) => Math.round(c(hex, i) + (c(target, i) - c(hex, i)) * t).toString(16).padStart(2, '0');
  return `#${part(0)}${part(1)}${part(2)}`;
};

/**
 * VP-025: the page accent from the APPROVED site colours, reliably. The brand's primary (first) colour is used as is when it reads on the page background,
 * else it is darkened (or lightened on a dark page) in small steps until it does, so the brand hue is kept instead of being dropped for the design's default;
 * a later colour is used only when the primary cannot be made to read. `adjusted` says so, and `from` keeps the original for the review screen. Never throws.
 * The accent is also used as TEXT (links, big numbers, highlighted headline words), so it must reach the 4.5:1 of normal text, not only the 3:1 of large type.
 */
export const ACCENT_MIN = 4.5;
export function planBrandColours(colors, rootProps = {}) {
  const bg = HEX6.test(rootProps?.background || '') ? rootProps.background : '#ffffff';
  const list = [...new Set((colors || []).filter((c) => typeof c === 'string' && HEX6.test(c)).map((c) => c.toLowerCase()))];
  if (!list.length) return { accent: '', from: '', adjusted: false, background: bg, contrast: 0 };
  // The brand's primary colour (the first) is kept: as is when it already reads, else darkened (or lightened on a dark page) in small steps until it does.
  const dark = contrastRatio('#000000', bg) > contrastRatio('#ffffff', bg) ? false : true;   // dark page -> lighten, light page -> darken
  const target = dark ? '#ffffff' : '#000000';
  const fit = (hex) => {
    if (contrastRatio(hex, bg) >= ACCENT_MIN) return { accent: hex, from: hex, adjusted: false, background: bg, contrast: Number(contrastRatio(hex, bg).toFixed(2)) };
    for (let i = 1; i <= 20; i += 1) {
      const c = mixHex(hex, target, i / 20);
      if (contrastRatio(c, bg) >= ACCENT_MIN) return { accent: c, from: hex, adjusted: true, background: bg, contrast: Number(contrastRatio(c, bg).toFixed(2)) };
    }
    return null;
  };
  for (const hex of list) { const r = fit(hex); if (r) return r; }   // the primary first; a later colour only when the primary cannot be made to read
  return { accent: '', from: list[0], adjusted: false, background: bg, contrast: 0 };
}

// ---------------------------------------------------------------------------------------------------------------
// fonts

const FONT_ALIASES = { helvetica: 'inter', arial: 'inter', 'helvetica neue': 'inter', roboto: 'inter', 'open sans': 'work-sans', lato: 'dm-sans', 'proxima nova': 'montserrat', gotham: 'montserrat', raleway: 'montserrat', 'source sans pro': 'inter', 'segoe ui': 'inter', 'times new roman': 'lora', georgia: 'lora', garamond: 'cormorant', 'playfair display': 'playfair', 'dm sans': 'dm-sans', 'plus jakarta sans': 'plus-jakarta', 'work sans': 'work-sans', 'space grotesk': 'space-grotesk', 'archivo black': 'archivo-black', 'bebas neue': 'bebas', 'dm serif display': 'dm-serif' };
// More well-known fonts that are not served here, mapped to the closest served look (same idea as the Video Outreach thumbnail font table,
// kept to this editor's own FONT_OPTIONS keys). The existing table above wins when a name appears in both.
const MORE_FONT_ALIASES = { 'nunito sans': 'nunito', quicksand: 'nunito', 'varela round': 'nunito', avenir: 'nunito', 'avenir next': 'nunito', futura: 'outfit', 'futura pt': 'outfit', 'century gothic': 'outfit', circular: 'dm-sans', 'circular std': 'dm-sans', 'gill sans': 'lexend', verdana: 'work-sans', tahoma: 'work-sans', 'trebuchet ms': 'work-sans', calibri: 'figtree', cabin: 'figtree', mulish: 'figtree', rubik: 'figtree', karla: 'work-sans', barlow: 'work-sans', 'ibm plex sans': 'work-sans', 'source sans 3': 'work-sans', 'sf pro': 'inter', 'sf pro display': 'inter', 'system ui': 'inter', 'noto sans': 'inter', merriweather: 'lora', 'pt serif': 'lora', cambria: 'lora', 'libre baskerville': 'lora', baskerville: 'newsreader', palatino: 'newsreader', 'eb garamond': 'newsreader', didot: 'playfair', bodoni: 'playfair', 'bodoni mt': 'playfair', 'cormorant garamond': 'cormorant', 'abril fatface': 'dm-serif', impact: 'anton', oswald: 'anton', 'league gothic': 'bebas', 'comic sans ms': 'fredoka', pacifico: 'caveat', 'dancing script': 'caveat', lobster: 'caveat', 'courier new': 'space-grotesk', consolas: 'space-grotesk', menlo: 'space-grotesk' };
const norm = (s) => String(s || '').toLowerCase().replace(/["']/g, '').replace(/[-_]+/g, ' ').replace(/\s+(variable|regular|bold|light|medium|semibold)\b/g, '').trim();

/** Map website font names to fonts this app already serves. Unknown fonts are reported, never loaded from the site. */
export function mapFonts(names) {
  const mapped = []; const unmatched = [];
  (names || []).map(norm).filter(Boolean).forEach((n) => {
    const direct = [...SUPPORTED_FONTS].find((k) => k.replace(/-/g, ' ') === n);
    const key = direct || FONT_ALIASES[n] || MORE_FONT_ALIASES[n] || (n.includes('serif') && !n.includes('sans') ? 'lora' : '');
    if (key && SUPPORTED_FONTS.has(key)) { if (!mapped.some((m) => m.key === key)) mapped.push({ key, from: n, exact: !!direct }); } else unmatched.push(n);
  });
  return { mapped, unmatched: [...new Set(unmatched)] };
}

// ---------------------------------------------------------------------------------------------------------------
// tone (heuristic, labelled as inferred)

const TONES = [
  ['friendly', /\b(welcome|friendly|family|neighbou?r|love|happy|community|together|we[’']re here)\b/gi],
  ['professional', /\b(professional|certified|licensed|expert|experience|trusted|quality|reliable|compliance)\b/gi],
  ['premium', /\b(luxury|premium|exclusive|bespoke|signature|curated|elegant|fine)\b/gi],
  ['energetic', /\b(fast|now|today|boost|power|transform|ultimate|best|save)\b/gi],
  ['calm', /\b(relax|calm|gentle|care|wellness|peace|restore|nurture)\b/gi],
];
/** A heuristic guess from the site's own words. Always `kind: 'inferred'`; says how many words it counted. */
export function inferTone(texts) {
  const blob = (Array.isArray(texts) ? texts : [texts]).map((t) => String(t ?? '')).join(' ').slice(0, 20000);
  const counts = TONES.map(([tone, re]) => ({ tone, hits: (blob.match(re) || []).length })).sort((a, b) => b.hits - a.hits);
  const top = counts[0];
  if (!top || top.hits < 2) return { tone: '', kind: 'inferred', evidence: 0, note: 'Not enough text on the site to suggest a tone.' };
  return { tone: top.tone, kind: 'inferred', evidence: top.hits, note: `Guessed from ${top.hits} matching words on your site. Change it if it is wrong.` };
}

/** inferTone over the words a business used about itself (description, tagline, services, products, offers). Labelled `inferred`. */
export function suggestTone(profile) {
  const biz = profile?.business || {};
  const texts = [biz.description?.value, biz.tagline?.value, biz.industry?.value];
  ['services', 'products', 'offers'].forEach((c) => (profile?.[c] || []).forEach((i) => texts.push(i.name, i.description)));
  return inferTone(texts.filter(Boolean));
}

/** Writing hints for each tone, shown beside the AI writer or used by hand. */
export const TONE_GUIDE = Object.freeze({ friendly: 'Short, warm sentences. Use "you" and "we".', professional: 'Plain, precise wording. Lead with experience and credentials.', premium: 'Fewer words. Calm confidence. Avoid exclamation marks.', energetic: 'Active verbs and clear next steps. Keep sentences short.', calm: 'Reassuring, unhurried wording. Focus on comfort and care.' });

// ---------------------------------------------------------------------------------------------------------------
// theme recommendation and brand kit

/** Design + palette + font in one suggestion, with the accessibility numbers. Always overridable. */
export function recommendTheme(profile, templates, { objective = 'leads', mode = 'light' } = {}) {
  const ranked = rankTemplates(profile, templates, { objective });
  const palette = pickPalette(profile?.brand?.colors, { mode });
  const fonts = mapFonts(profile?.brand?.fonts);
  const ok = palette.contrast.accentOnBackground >= 3 && palette.contrast.textOnBackground >= 4.5;
  return { template: ranked[0] || null, alternatives: ranked.slice(1, 4), palette, font: fonts.mapped[0]?.key || '', accessible: ok, notes: [...(palette.skipped.length ? [`${palette.skipped.length} site colour(s) were skipped because they are hard to read on this page.`] : []), ...(fonts.unmatched.length ? [`No licensed match for: ${fonts.unmatched.join(', ')}.`] : [])] };
}

/** The reusable brand kit kept with the owner's private profile (no contacts, no secrets). */
export function brandKitFrom(profile, { tone } = {}) {
  const logo = (profile?.assets || []).find((a) => a.id === profile?.brand?.logoId);
  return {
    version: 1,
    name: clip(profile?.business?.name?.value, 120),
    website: profile?.website || '',
    colors: (profile?.brand?.colors || []).filter((c) => HEX6.test(c) && !(profile?.brand?.rejectedColors || []).map((x) => String(x).toLowerCase()).includes(c.toLowerCase())).slice(0, 8),
    fonts: mapFonts(profile?.brand?.fonts).mapped.map((m) => m.key).slice(0, 2),
    logoUrl: logo && !logo.rejected ? logo.url : '',
    tagline: clip(profile?.business?.tagline?.value, 160),
    tone: tone || profile?.brand?.tone || null,
    // VP-027: the reusable picture set of this business: approved, rights-cleared pictures only (approvedProfileImages), kept with the kit.
    images: approvedProfileImages(profile).filter((i) => i.category !== 'logo').slice(0, KIT_IMAGE_LIMIT).map(({ url, alt, name, category }) => ({ url, alt, name, category })),
    sourceProfileRevision: profile?.revision || 0,
  };
}

const ROOT_LABEL = { accent: 'accent colour', secondary: 'secondary colour', headingFont: 'heading font', bodyFont: 'body font', text: 'text colour' };
const sameVal = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();

/**
 * What a brand kit would put on a page's root (accent, secondary, fonts, and a readable text colour), and what it must leave alone.
 * `applied` is what the kit last wrote (kept in the kit as `applied`): a value the owner has changed since is theirs and is `kept`, never
 * overwritten, unless `force` lists it. Without `applied` (first time) nothing counts as hand-made. Pure.
 * @returns {{props:object, applied:object, changed:string[], kept:string[]}}
 */
export function planBrandRoot(rootProps, kit, { applied = null, force = [] } = {}) {
  const cur = { ...(rootProps || {}) };
  const next = { ...cur };
  const changed = []; const kept = []; const wrote = { ...(applied || {}) };
  const set = (key, value) => {
    if (!value) return;
    const mine = applied && applied[key] !== undefined;
    const manual = mine && cur[key] && !sameVal(cur[key], applied[key]) && !sameVal(cur[key], value);
    if (manual && !force.includes(key)) { kept.push(key); return; }
    if (!sameVal(cur[key], value)) changed.push(key);
    next[key] = value; wrote[key] = value;
  };
  const acc = planBrandColours(kit?.colors, cur);
  set('accent', acc.accent);
  // The secondary colour: the next site colour that is not the accent, kept readable the same way.
  const rest = (kit?.colors || []).filter((c) => !sameVal(c, acc.from) && !sameVal(c, acc.accent));
  const sec = rest.length ? planBrandColours(rest, cur).accent : '';
  set('secondary', sec);
  set('headingFont', kit?.fonts?.[0] && SUPPORTED_FONTS.has(kit.fonts[0]) ? kit.fonts[0] : '');
  set('bodyFont', kit?.fonts?.[1] && SUPPORTED_FONTS.has(kit.fonts[1]) ? kit.fonts[1] : '');
  // Page text must stay readable on the page background (4.5:1); a text colour that does not read is replaced by the best of black and white.
  const bg = HEX6.test(next.background || '') ? next.background : '#ffffff';
  const txt = HEX6.test(next.text || '') ? next.text : '#0f172a';
  if (contrastRatio(txt, bg) < 4.5) { const fix = readableOn(bg); if (fix && !(applied && cur.text && !sameVal(cur.text, applied.text) && applied.text !== undefined)) { next.text = fix; changed.push('text'); wrote.text = fix; } }
  return { props: next, applied: wrote, changed, kept, labels: ROOT_LABEL };
}

/** Apply a brand kit to a page's root props (accent, secondary, fonts); returns a new root-props object. Hand-made values recorded against `opts.applied` are kept. */
export function applyBrandKitToRoot(rootProps, kit, opts = {}) {
  return planBrandRoot(rootProps, kit, opts).props;
}
