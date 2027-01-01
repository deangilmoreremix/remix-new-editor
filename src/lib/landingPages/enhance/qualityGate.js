/**
 * Publication quality gate (VP-042, 043, 044, 134).
 *
 *   checkPage(input)        data-level checks on the saved page: no browser needed, so the SERVER can run them too
 *   criticalIssues(issues)  the subset that blocks publishing (the server refuses these as well as the editor)
 *   auditDocument(doc, win) checks on the rendered page in a real viewport: overflow, clipping, alt text, labels,
 *                           heading order, link/button names, text contrast
 *
 * Severity: `critical` blocks publishing, everything else is advice the person can act on or ignore. The critical set
 * is deliberately small and verified against every shipped design so an existing page is never locked out by a rule
 * it could not have known about.
 */
import { sampleSections } from '../sampleContent.js';
import { PUBLIC_TOKEN_KEYS, contrastRatio, getTemplate, safeUrl } from '../templates.js';
import { componentsOf } from './profilePatch.js';
import { auditExtras } from './a11yAudit.js';
import { groupNearDuplicates } from './assetIntel.js';
import { publishable } from './businessProfile.js';
import { pageModelFromEditor, selfAuditRules } from '../../bizintel/audit/selfAuditRules.js';

export const SEVERITY = Object.freeze({ critical: 'critical', warning: 'warning', info: 'info' });
const OWN_TOKENS = new Set(['sender', 'brand', 'duration']);
const KNOWN_TOKENS = new Set([...PUBLIC_TOKEN_KEYS, ...OWN_TOKENS]);
const DANGEROUS = /^\s*(javascript|data|vbscript|file):/i;
const HEX6 = /^#[0-9a-f]{6}$/i;
const LINK_PROPS = /(^|[a-z])(url|href|link)$/i;

const issue = (severity, rule, message, extra = {}) => ({ severity, rule, message, ...extra });

/** All string values in a component's props with the prop name they were found under (nested arrays/objects included). */
function* strings(value, key = '', depth = 0) {
  if (depth > 6) return;
  if (typeof value === 'string') { yield [key, value]; return; }
  if (Array.isArray(value)) { for (const v of value) { if (v && typeof v === 'object' && typeof v.type === 'string' && v.props) continue; yield* strings(v, key, depth + 1); } return; }
  if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) yield* strings(v, k, depth + 1);
}

/**
 * Like `strings`, but a prop that holds JSON text (the interactive-video "cues" list is stored as one) is read as its inner strings.
 * Otherwise the "}}" that closes a nested object, e.g. {"action":{"type":"link"}}, looks like a broken {{token}} and blocks saving
 * a plain page that merely has cues. Text that is not valid JSON, and every other prop, is checked exactly as before.
 */
function* textsToCheck(props) {
  for (const [key, text] of strings(props)) {
    const t = text.trim();
    // Only the interactive-video cue list is stored as JSON text; ordinary visible text is always checked as written.
    if (key === 'cues' && t.length > 1 && (t[0] === '[' || t[0] === '{') && /[}\]]$/.test(t)) {
      let parsed;
      try { parsed = JSON.parse(t); } catch { parsed = undefined; }
      if (parsed && typeof parsed === 'object') { yield* strings(parsed, key); continue; }
    }
    yield [key, text];
  }
}

/**
 * Of the pictures taken from the owner's website (profile assets, which carry a `url`), only those that are actually ON the page
 * can hold up publishing or raise a rights warning: a rejected picture the owner simply left out is not a problem. Entries
 * without a `url` (already tied to a component by `path`) pass through unchanged. Each kept asset gets `path: "<componentId>#<prop>"`.
 */
export function importsOnPage(puck, imports) {
  const list = Array.isArray(imports) ? imports : [];
  if (!list.some((im) => im && typeof im.url === 'string')) return list;
  const holders = [...(puck?.root?.props ? [{ props: { ...puck.root.props, id: 'root' } }] : []), ...componentsOf(puck)];
  const out = [];
  list.forEach((im) => {
    if (!im || typeof im.url !== 'string') { out.push(im); return; }
    const urls = [im.url, im.previewUrl].filter((u) => typeof u === 'string' && u);
    for (const c of holders) {
      for (const [key, text] of strings(c.props)) {
        if (urls.some((u) => text.includes(u))) { out.push({ ...im, path: `${c.props.id}#${key}` }); return; }
      }
    }
  });
  return out;
}

/**
 * Quotes of the saved business profile that `publishable` does not release (not approved, or no explicit permission) and that appear word for
 * word in a text of the page. Only quotes of 10 or more characters count, so a short phrase the owner wrote himself is never mistaken for one.
 */
export function unapprovedQuotesOnPage(puck, profile) {
  const all = Array.isArray(profile?.testimonials) ? profile.testimonials : [];
  if (!all.length) return [];
  const ok = new Set(publishable(profile).testimonials.map((t) => t.id));
  const norm = (v) => String(v || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const held = all.filter((t) => !ok.has(t.id) && norm(t.quote).length >= 10);
  if (!held.length) return [];
  const out = [];
  componentsOf(puck).forEach((c) => {
    const texts = [...strings(c.props)].map(([, v]) => norm(v));
    held.forEach((t) => { if (texts.some((x) => x.includes(norm(t.quote)))) out.push({ id: t.id, componentId: c.props?.id }); });
  });
  return out;
}

const titleOf = (c) => String(c.props?.title || c.props?.headline || c.props?.heading || c.type).replace(/\[\[|\]\]/g, '').slice(0, 50);

/**
 * @param {{ puck: object, page?: {video_url?:string, poster_url?:string, title?:string}, templateId?: string, imports?: object[], profile?: object | null, now?: number }} input
 * @returns {{ issues: object[], critical: object[], warnings: object[], ok: boolean }}
 */
export function checkPage({ puck, page = {}, templateId = '', imports = [], profile = null } = {}) {
  const issues = [];
  // A page made from a website (config.publish.samplesOk === false) must not reach the public with the design's made-up names/quotes or placeholder words until the owner says so (samplesOk true).
  const needsOwn = page?.samplesStrict === true || page?.config?.publish?.samplesOk === false;
  const sampleSeverity = needsOwn ? SEVERITY.critical : SEVERITY.warning;
  const comps = componentsOf(puck);
  if (!puck || !Array.isArray(puck.content) || !comps.length) {
    issues.push(issue(SEVERITY.critical, 'empty-page', 'The page has no sections.'));
    return finish(issues);
  }

  // ---- text: tokens, placeholders
  comps.forEach((c) => {
    for (const [key, text] of textsToCheck(c.props)) {
      const stripped = text.replace(/\{\{\s*[a-zA-Z0-9_]{1,40}\s*(?:\|[^}]{0,80})?\}\}/g, '');
      if (/\{\{|\}\}/.test(stripped)) issues.push(issue(SEVERITY.critical, 'broken-token', `“${titleOf(c)}” has a broken {{token}} in its “${key}” text; visitors would see the raw braces.`, { componentId: c.props.id, prop: key }));
      for (const m of text.matchAll(/\{\{\s*([a-zA-Z0-9_]{1,40})\s*(\|[^}]{0,80})?\}\}/g)) {
        const [, name, fb] = m;
        if (!KNOWN_TOKENS.has(name)) issues.push(issue(SEVERITY.warning, 'unknown-token', `“${titleOf(c)}” uses {{${name}}}, which is never filled in.`, { componentId: c.props.id, prop: key }));
        else if (fb === undefined && !OWN_TOKENS.has(name) && /^(firstname|lastname|company|role|city)$/.test(name)) issues.push(issue(SEVERITY.info, 'token-no-fallback', `“${titleOf(c)}” uses {{${name}}} with no fallback; visitors without a personal link see a gap.`, { componentId: c.props.id, prop: key }));
      }
      if (/lorem ipsum|your (video|logo|brand) goes here/i.test(text)) issues.push(issue(sampleSeverity, 'placeholder-text', `“${titleOf(c)}” still holds placeholder text.`, { componentId: c.props.id, prop: key }));
    }
  });

  // ---- links
  comps.forEach((c) => {
    for (const [key, v] of strings(c.props)) {
      if (!LINK_PROPS.test(key) || !v.trim()) continue;
      if (DANGEROUS.test(v)) issues.push(issue(SEVERITY.critical, 'dangerous-link', `“${titleOf(c)}” has a link that is not allowed (${v.slice(0, 20)}…).`, { componentId: c.props.id, prop: key }));
      else if (!/\{\{/.test(v) && !/^#/.test(v) && !safeUrl(v) && !/^\/[a-z0-9/_.-]*$/i.test(v)) issues.push(issue(SEVERITY.warning, 'bad-link', `“${titleOf(c)}” has a link that will not work: ${v.slice(0, 40)}`, { componentId: c.props.id, prop: key }));
    }
  });

  // ---- images
  comps.filter((c) => c.type === 'PageImage' && c.props.src).forEach((c) => {
    if (!String(c.props.alt || '').trim()) issues.push(issue(SEVERITY.warning, 'missing-alt', `Picture “${c.props.id}” has no description for screen readers.`, { componentId: c.props.id, prop: 'alt' }));
  });
  if (!page.video_url && !comps.some((c) => c.props?.slotImage || c.props?.photo)) issues.push(issue(SEVERITY.warning, 'missing-media', 'The page has no video or picture yet.'));

  // ---- colour
  const root = puck.root?.props || {};
  if (HEX6.test(root.text || '') && HEX6.test(root.background || '')) {
    const r = contrastRatio(root.text, root.background);
    if (r < 3) issues.push(issue(SEVERITY.critical, 'contrast', `Text and background colours are too close (${r.toFixed(1)}:1). Visitors cannot read the page.`, { componentId: 'root', prop: 'text' }));
    else if (r < 4.5) issues.push(issue(SEVERITY.warning, 'contrast', `Text contrast is ${r.toFixed(1)}:1; 4.5:1 is recommended.`, { componentId: 'root', prop: 'text' }));
  }
  if (HEX6.test(root.accent || '') && HEX6.test(root.background || '') && contrastRatio(root.accent, root.background) < 3) issues.push(issue(SEVERITY.warning, 'accent-contrast', 'The accent colour is hard to see on the page background.', { componentId: 'root', prop: 'accent' }));

  // ---- structure
  if (comps.filter((c) => c.type === 'Hero').length > 1) issues.push(issue(SEVERITY.warning, 'multiple-main-headings', 'More than one Hero section: screen-reader users get several main headings.'));

  // ---- SEO metadata and conversion basics: advice only (shared rules module, mirrored in the remix app)
  selfAuditRules(pageModelFromEditor({ editor: puck, page })).forEach((r) => issues.push(issue(r.level === 'warning' ? SEVERITY.warning : SEVERITY.info, r.id, r.message, { group: r.group, fix: r.fix })));

  // ---- forms and consent
  comps.forEach((c) => {
    const fields = c.props?.formFields || c.props?.fields;
    const hasEmail = Array.isArray(fields) && fields.some((f) => f?.type === 'email' || /mail/i.test(f?.key || ''));
    if (hasEmail && !String(c.props.privacy || '').trim() && c.props.showForm !== 'no') issues.push(issue(SEVERITY.info, 'form-consent', `The form in “${titleOf(c)}” collects email but shows no privacy or consent line.`, { componentId: c.props.id, prop: 'privacy' }));
  });

  // ---- sample content and unreviewed imports
  if (templateId) {
    const tpl = getTemplate(templateId);
    sampleSections(puck, (tpl.puckData || tpl.editorData), tpl.sampleTypes || []).forEach((s) => issues.push(issue(sampleSeverity, 'sample-content', `“${s.title || s.type}” still uses the design’s sample content (made-up names, numbers or quotes).`, { componentId: s.id })));
  }
  importsOnPage(puck, imports).forEach((im) => {
    if (im.rights === 'rejected') issues.push(issue(SEVERITY.critical, 'rejected-asset', 'A picture you rejected is still on the page.', { componentId: im.path?.split('#')[0] }));
    else if (im.rights !== 'owned' && im.rights !== 'licensed') issues.push(issue(SEVERITY.warning, 'unreviewed-rights', 'A picture or quote taken from a website has not been confirmed as yours to use.', { componentId: im.path?.split('#')[0] }));
  });
  // ---- customer quotes taken from the website: only those the owner approved AND confirmed permission for (businessProfile.publishable)
  unapprovedQuotesOnPage(puck, profile).forEach((q) => issues.push(issue(SEVERITY.critical, 'unconfirmed-quote', 'A customer quote taken from your website is on the page, but you have not confirmed you may use it. Confirm permission in the business profile, or remove the quote.', { componentId: q.componentId })));
  // ---- picture quality (only for pictures that carry measurements: width/height from the scan, hash from "Check pictures")
  const onPage = importsOnPage(puck, imports).filter((im) => im && im.type !== 'video');
  onPage.filter((im) => im.width > 0 && im.height > 0 && Math.max(im.width, im.height) < 480).forEach((im) => issues.push(issue(SEVERITY.warning, 'low-resolution', `A picture on the page is small (${im.width}x${im.height}) and may look blurry.`, { componentId: im.path?.split('#')[0] })));
  groupNearDuplicates(onPage.map((im) => ({ id: im.id || im.path, hash: im.hash }))).forEach((g) => issues.push(issue(SEVERITY.info, 'duplicate-picture', 'Two pictures on the page look the same. Use one, or swap one for a different picture.', { componentId: onPage.find((im) => (im.id || im.path) === g[1])?.path?.split('#')[0] })));
  return finish(issues);
}

function finish(issues) {
  const critical = issues.filter((i) => i.severity === SEVERITY.critical);
  return { issues, critical, warnings: issues.filter((i) => i.severity !== SEVERITY.critical), ok: critical.length === 0 };
}

export const criticalIssues = (issues) => (issues || []).filter((i) => i.severity === SEVERITY.critical);

// ---------------------------------------------------------------------------------------------------------------
// rendered-page audit (browser)

const parseRgb = (s) => { const m = /rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)(?:[ ,/]+([\d.]+))?/.exec(s || ''); return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null; };
const toHex = ({ r, g, b }) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;

function backgroundOf(el, win) {
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    const c = parseRgb(win.getComputedStyle(n).backgroundColor);
    if (c && c.a >= 0.99) return c;
    if (c && c.a > 0) return null;   // translucent layer: cannot decide, skip
  }
  return { r: 255, g: 255, b: 255, a: 1 };
}

const componentOf = (el) => el.closest?.('[data-puck-component]')?.getAttribute('data-puck-component') || '';
const nameOf = (el) => (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.textContent || el.getAttribute('title') || el.querySelector?.('img[alt]')?.getAttribute('alt') || '').trim();

/**
 * Audit a rendered document (the editor preview frame, or a viewport-sized test page). Needs real layout for the
 * overflow checks; with no layout engine (jsdom) those checks report nothing rather than guess.
 * @param {Document} doc @param {Window} [win]
 */
export function auditDocument(doc, win = doc.defaultView) {
  const issues = [];
  const add = (severity, rule, message, el) => issues.push(issue(severity, rule, message, { componentId: el ? componentOf(el) : '', selector: el ? (el.id ? `#${el.id}` : el.tagName.toLowerCase()) : '' }));
  const root = doc.documentElement;
  const vw = win?.innerWidth || root.clientWidth || 0;
  if (vw && root.scrollWidth > vw + 1) add(SEVERITY.warning, 'horizontal-overflow', `The page is wider than the screen (${root.scrollWidth}px in ${vw}px). Visitors would scroll sideways.`, null);
  doc.querySelectorAll('body *').forEach((el) => {
    if (!vw || !el.getBoundingClientRect) return;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && (r.right > vw + 2) && !['HTML', 'BODY'].includes(el.tagName) && win.getComputedStyle(el).position !== 'fixed') add(SEVERITY.warning, 'element-overflow', 'A section sticks out past the screen edge.', el);
  });
  doc.querySelectorAll('img').forEach((img) => {
    if (!img.hasAttribute('alt')) add(SEVERITY.warning, 'img-alt-missing', 'A picture has no alt attribute.', img);
    else if (img.complete === true && img.naturalWidth === 0 && img.getAttribute('src')) add(SEVERITY.warning, 'img-broken', 'A picture did not load.', img);
  });
  doc.querySelectorAll('a[href], button, [role="button"]').forEach((el) => { if (!nameOf(el)) add(SEVERITY.warning, 'no-accessible-name', 'A link or button has no readable name.', el); });
  doc.querySelectorAll('input:not([type=hidden]):not([type=submit]), textarea, select').forEach((el) => {
    const labelled = el.id && doc.querySelector(`label[for="${el.id}"]`) || el.closest('label') || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('placeholder') || el.getAttribute('title');
    if (!labelled) add(SEVERITY.warning, 'form-label', 'A form box has no label.', el);
  });
  let prev = 0;
  doc.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach((h) => {
    const lvl = Number(h.tagName[1]);
    if (prev && lvl > prev + 1) add(SEVERITY.info, 'heading-skip', `Heading jumps from level ${prev} to ${lvl}.`, h);
    prev = lvl;
  });
  if (doc.querySelectorAll('h1').length > 1) add(SEVERITY.warning, 'multiple-h1', 'There is more than one main heading.', doc.querySelector('h1'));
  doc.querySelectorAll('p, li, h1, h2, h3, a, button, span, label').forEach((el) => {
    if (!el.childNodes || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return;
    const cs = win.getComputedStyle(el);
    const fg = parseRgb(cs.color); const bg = backgroundOf(el, win);
    if (!fg || !bg || fg.a < 0.99) return;
    const size = parseFloat(cs.fontSize) || 16; const bold = Number(cs.fontWeight) >= 700;
    const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
    const ratio = contrastRatio(toHex(fg), toHex(bg));
    if (ratio < need) add(SEVERITY.warning, 'text-contrast', `Text is hard to read (${ratio.toFixed(1)}:1, needs ${need}:1).`, el);
  });
  auditExtras(doc, win, add);
  return finish(dedupe(issues));
}

function dedupe(list) {
  const seen = new Set();
  return list.filter((i) => { const k = `${i.rule}|${i.componentId}|${i.selector}|${i.message}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 80);
}

/** Merge the data-level and rendered-page results into one list for the publish dialog. */
export const mergeReports = (...reports) => finish(dedupe(reports.flatMap((r) => r?.issues || [])));
