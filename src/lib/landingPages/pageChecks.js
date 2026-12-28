/**
 * Pre-publish quality checks for a Video Page (the editor's editor data), run before anything goes live.
 *
 * Static and instant: nothing is fetched, so a link is checked for being a safe shape and for pointing at a section that exists,
 * not for answering. A "broken media" check that needs the network is a separate, opt-in step (see `checkMediaReachable`).
 *
 *   errors   stop the publish button until fixed or confirmed (unsafe link, empty required form field, missing page anchor)
 *   warnings are worth fixing but do not block (missing alt text, low contrast, a long headline, a token with no fallback)
 *
 * Every issue names the section so the editor can scroll to it.
 */
import { PUBLIC_TOKEN_KEYS } from './templates.js';
import { contrastRatio } from './businessPage.js';
import { pageModelFromEditor, selfAuditRules } from '../bizintel/audit/selfAuditRules.js';

const HEX = /^#[0-9a-f]{6}$/i;
const TOKEN = /\{\{\s*([a-z0-9_]+)\s*(?:\|([^}]*))?\}\}/gi;
const SAFE_LINK = /^(https:\/\/[^\s"'<>]+|mailto:[^\s"'<>]+|tel:[+\d()\-.\s]+|#[a-z0-9_-]*|)$/i;
const IMAGE_KEYS = ['src', 'photo', 'logo', 'image', 'avatar', 'slotImage', 'cover'];
const LINK_KEYS = ['url', 'url2', 'buttonUrl', 'button2Url', 'loginUrl', 'ctaUrl', 'afterSubmitUrl'];

/** Every component in the page, including the ones inside a Grid. */
// A component is { type, props:{...} }. A form field is { key, label, type:'text' }: it also has a `type`, but no `props`.
const isComponent = (x) => !!x && typeof x === 'object' && typeof x.type === 'string' && !!x.props && typeof x.props === 'object';

export function walk(content, fn, path = []) {
  (content || []).forEach((c, i) => {
    if (!isComponent(c)) return;
    fn(c, [...path, `${c.type}${c.props?.id ? `#${c.props.id}` : `[${i}]`}`]);
    for (const v of Object.values(c.props || {})) if (Array.isArray(v) && v.some(isComponent)) walk(v, fn, [...path, c.type]);
  });
}

const strings = (props) => { const out = []; const rec = (v, key) => { if (typeof v === 'string') out.push([key, v]); else if (Array.isArray(v)) v.forEach((x) => rec(x, key)); else if (v && typeof v === 'object' && !isComponent(v)) Object.entries(v).forEach(([k, x]) => rec(x, k)); }; Object.entries(props || {}).forEach(([k, v]) => rec(v, k)); return out; };

/**
 * @param {{root?:{props?:object}, content?:object[]}} data  page editor data
 * @param {{knownTokens?:string[]}} [o]
 * @returns {{issues:{severity:'error'|'warning', code:string, section:string, message:string}[], errors:number, warnings:number, ok:boolean}}
 */
export function prePublishChecks(data, o = {}) {
  const issues = [];
  const add = (severity, code, path, message) => issues.push({ severity, code, section: path.join(' > '), message });
  const content = data?.content || [];
  const tokens = new Set([...(PUBLIC_TOKEN_KEYS || []), ...(o.knownTokens || []), 'sender']);
  // Only ids the page really renders: the hero (#top, #video, and #lead with its form), the contact band (#contact), the
  // outreach actions (#lead) and any heading with a link name (anchor).
  const anchors = new Set();
  walk(content, (c) => {
    const p = c.props || {};
    if (c.type === 'Hero') { anchors.add('top'); anchors.add('video'); if (p.showForm === 'yes') anchors.add('lead'); }
    if (c.type === 'ContactBand') anchors.add('contact');
    if (c.type === 'OutreachActions') anchors.add('lead');
    if (typeof p.anchor === 'string' && /^[a-z0-9_-]{1,40}$/i.test(p.anchor.trim())) anchors.add(p.anchor.trim());
  });
  let images = 0;

  walk(content, (c, path) => {
    const p = c.props || {};
    // ----- links: only safe shapes, and #anchors must exist -----
    const links = [...LINK_KEYS.map((k) => [k, p[k]]), ...(Array.isArray(p.links) ? p.links.map((l) => ['url', l?.url]) : []), ...(Array.isArray(p.buttons) ? p.buttons.map((b) => ['url', b?.url]) : []), ...(Array.isArray(p.social) ? p.social.map((s) => ['url', s?.url]) : [])];
    for (const [, u] of links) {
      if (typeof u !== 'string') continue;
      if (!SAFE_LINK.test(u.trim())) add('error', 'unsafe-link', path, `The link "${u.slice(0, 60)}" is not a web (https), mailto: or tel: link.`);
      else if (u.startsWith('#') && u.length > 1 && !anchors.has(u.slice(1))) add('error', 'missing-anchor', path, `The link ${u} points at a section this page does not have.`);
    }
    // ----- pictures: https, with a description for screen readers -----
    for (const k of IMAGE_KEYS) {
      const v = p[k];
      if (typeof v === 'string' && v.trim()) {
        images += 1;
        if (!/^https:\/\//i.test(v) && !v.startsWith('/') && !v.startsWith('{{')) add('error', 'unsafe-image', path, `The picture "${v.slice(0, 60)}" is not an https link.`);
      }
    }
    if (c.type === 'PageImage' && p.src && !String(p.alt || '').trim()) add('warning', 'missing-alt', path, 'This picture has no description for screen readers.');
    if (c.type === 'NavBar' && p.logo && !String(p.logoAlt || '').trim()) add('warning', 'missing-alt', path, 'The logo has no description for screen readers.');
    if (c.type === 'Showcase' && p.image && !String(p.imageAlt || '').trim()) add('warning', 'missing-alt', path, 'The picture has no description for screen readers.');
    if (c.type === 'Hero' && (p.slotVideo || p.slotImage) && !String(p.viewerAlt || '').trim()) add('warning', 'missing-alt', path, 'The video has no description for screen readers.');
    if (c.type === 'QuoteCard') (p.quotes || []).forEach((q) => { if (q?.avatar && !String(q.avatarAlt || '').trim()) add('warning', 'missing-alt', path, 'A testimonial photo has no description for screen readers.'); });
    if (c.type === 'Hero' && !p.slotVideo && !p.slotImage && !p.photo) add('warning', 'no-media', path, 'The hero has no video or picture yet.');
    // ----- forms: a labelled, reachable form -----
    if (c.type === 'ContactBand' || (c.type === 'Hero' && p.showForm === 'yes')) {
      const fields = p.fields || p.formFields || [];
      if (!fields.length) add('error', 'empty-form', path, 'The form has no fields.');
      fields.forEach((f) => { if (!String(f?.label || '').trim()) add('error', 'unlabelled-field', path, `The form field "${f?.key || '?'}" has no label.`); });
      if (fields.length && !fields.some((f) => f?.type === 'email' || f?.type === 'tel')) add('warning', 'no-contact-field', path, 'The form has no email or phone box, so you could not reply.');
    }
    // ----- empty content, long text, tokens -----
    if (c.type === 'Grid' && !(p.items || []).length) add('warning', 'empty-section', path, 'This row has no cards.');
    for (const [key, text] of strings(p)) {
      if ((key === 'headline' || key === 'title') && text.length > 90) add('warning', 'long-text', path, `The ${key} is ${text.length} characters and may wrap badly on a phone.`);
      if ((key === 'label' || key === 'ctaLabel' || key === 'submitLabel') && text.length > 28) add('warning', 'long-text', path, `The button text "${text.slice(0, 30)}…" is long for a small screen.`);
      if (!/\{\{/.test(text)) continue;
      for (const m of text.matchAll(TOKEN)) {
        const [, k, fallback] = m;
        if (!tokens.has(k.toLowerCase())) add('warning', 'unknown-token', path, `{{${k}}} is not a known personal detail, so it will show nothing.`);
        else if (fallback === undefined) add('warning', 'token-no-fallback', path, `{{${k}}} has no fallback, so a visitor without it sees a gap. Use {{${k}|there}}.`);
      }
      if ((text.match(/\{\{/g) || []).length !== (text.match(/\}\}/g) || []).length) add('error', 'broken-token', path, 'A {{personal detail}} is missing a closing }}.');
    }
  });

  // ----- SEO metadata and conversion basics (shared rules module, mirrored in the OpenHiggsBolt quality gate) -----
  // Metadata rules need the saved page (`o.page`); without it only the conversion rules run. Advice only, never an error.
  selfAuditRules(pageModelFromEditor({ editor: data, page: o.page || {} })).filter((h) => h.group === 'conversion' || o.page).forEach((h) => add('warning', h.id, ['Page'], `${h.message} ${h.fix}`));

  // ----- colour contrast of the page itself -----
  const r = data?.root?.props || {};
  const bg = HEX.test(r.background) ? r.background : '#ffffff';
  const tx = HEX.test(r.text) ? r.text : '#0f172a';
  const body = contrastRatio(tx, bg);
  if (body && body < 4.5) add('warning', 'low-contrast', ['Page'], `Text on the page background has contrast ${body.toFixed(1)}:1; 4.5:1 or more is easier to read.`);
  if (HEX.test(r.accent)) {
    const accent = contrastRatio(r.accent, bg);
    if (accent < 3) add('warning', 'low-contrast', ['Page'], `The accent colour has contrast ${accent.toFixed(1)}:1 against the background, so accent text and borders are faint.`);
  }
  if (images > 14) add('warning', 'many-images', ['Page'], `The page has ${images} pictures; many large pictures slow it down on a phone.`);
  if (content.length > 24) add('warning', 'long-page', ['Page'], `The page has ${content.length} sections, which is long. Consider splitting it.`);
  if (!content.some((c) => c.type === 'ContactBand' || (c.type === 'Hero' && c.props?.showForm === 'yes'))) add('warning', 'no-form', ['Page'], 'The page has no form, so it cannot collect leads.');

  const errors = issues.filter((i) => i.severity === 'error').length;
  return { issues, errors, warnings: issues.length - errors, ok: errors === 0 };
}

/**
 * Opt-in network check: does each https picture or video answer? Uses HEAD with a short timeout; a site that blocks HEAD or
 * cross-origin requests reports "unknown", never "broken". Run from the browser on demand, not on every edit.
 */
export async function checkMediaReachable(urls, { fetchImpl = globalThis.fetch, timeoutMs = 6000 } = {}) {
  const out = [];
  for (const url of [...new Set(urls)].filter((u) => /^https:\/\//i.test(u)).slice(0, 30)) {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
      const res = await fetchImpl(url, { method: 'HEAD', mode: 'no-cors', signal: ctl.signal }); clearTimeout(t);
      out.push({ url, status: res?.type === 'opaque' ? 'unknown' : res.ok ? 'ok' : 'broken' });
    } catch (err) { out.push({ url, status: err?.name === 'AbortError' ? 'slow' : 'unknown' }); }
  }
  return out;
}
