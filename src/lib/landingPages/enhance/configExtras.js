/**
 * The additive keys of a page's config for the Video Pages enhancements. `sanitizeConfig` merges the result, so these
 * round trip through every save/load while any other unknown key is still dropped.
 *
 *   imports       what was taken from the owner's website, with its rights status (https assets only)
 *   businessProfile  the owner's reviewed business profile (facts, approvals, picture rights, quote permissions); PRIVATE:
 *                 never part of what a visitor receives (sanitizeSavedProfile)
 *   publish       slug, SEO, schedule, visibility (sanitizePublish)
 *   experiments   up to 3 A/B tests: id, goal, 2-4 weighted arms (the first is the page as it is; the others may change words)
 *   packages      up to 4 priced plans (sanitizePackages)
 *   calculator    the savings calculator (sanitizeCalculator), or null
 *   afterSubmit   what happens after a form is sent (sanitizeAfterSubmit)
 *   qualification extra qualification questions and the owner's scoring rules
 *   brandKit      colours, fonts, logo and tagline kept with the page
 *   interactive   timed cues, branching graph and playlist for the video
 *
 * Nothing here is evaluated or fetched. Every key is bounded; unknown input gives the safe default.
 */
import { safeImageUrl } from '../templates.js';
import { sanitizePublish } from './publishing.js';
import { sanitizePackages, sanitizeCalculator, sanitizeAfterSubmit } from './sales.js';
import { normalizeFields, QUALIFICATION_PRESETS, SHOW_OPS } from './formRules.js';
import { sanitizeCues, validateBranching, sanitizePlaylist } from './interactive.js';
import { sanitizeSavedProfile } from './savedProfile.js';
import { sanitizeArmChanges } from './experiments.js';

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const list = (v) => (Array.isArray(v) ? v : []);
const https = (v) => { const s = clip(v, 2048); return /^https:\/\/[^\s"'<>()\\]+$/i.test(s) ? s : ''; };
const HEX6 = /^#[0-9a-f]{6}$/i;

export const EXTRAS_LIMITS = Object.freeze({ importsBytes: 20000, imports: 60, experiments: 3, rules: 20 });
export const RIGHTS_VALUES = Object.freeze(['unreviewed', 'owned', 'licensed', 'third_party', 'rejected']);
const FACT_METHODS = Object.freeze(['unknown', 'image-context', 'meta', 'jsonld', 'text', 'manual', 'ai']);

/** A profile fact keeps only value, sourceUrl, method and confidence. */
function fact(raw) {
  const r = obj(raw);
  const value = typeof r.value === 'string' ? clip(r.value, 300) : '';
  if (!value) return null;
  const c = Number(r.confidence);
  return { value, sourceUrl: https(r.sourceUrl), method: FACT_METHODS.includes(r.method) ? r.method : 'unknown', confidence: r.confidence !== null && r.confidence !== undefined && r.confidence !== '' && Number.isFinite(c) ? Math.max(0, Math.min(1, c)) : null };
}

/** Imported pictures and quotes. Assets must be https; anything else is dropped. Total size is capped. */
function sanitizeImports(raw) {
  const out = [];
  list(raw).slice(0, EXTRAS_LIMITS.imports).forEach((i) => {
    const r = obj(i);
    const url = https(r.url);
    const f = fact(r.fact);
    if (!url && !f) return;
    const path = clip(r.path, 120);
    const item = { path, type: ['image', 'video', 'quote', 'text'].includes(r.type) ? r.type : (url ? 'image' : 'text'), rights: RIGHTS_VALUES.includes(r.rights) ? r.rights : 'unreviewed', ...(url ? { url } : {}), ...(f ? { fact: f } : {}) };
    out.push(item);
  });
  while (out.length && JSON.stringify(out).length > EXTRAS_LIMITS.importsBytes) out.pop();
  return out;
}

function sanitizeExperiments(raw) {
  const seen = new Set();
  return list(raw).slice(0, EXTRAS_LIMITS.experiments * 2).map((e, i) => {
    const r = obj(e);
    const id = clip(r.id, 30).replace(/[^A-Za-z0-9_-]/g, '') || `exp${i + 1}`;
    const armSeen = new Set();
    const arms = list(r.arms).slice(0, 8).map((a, j) => {
      const aid = clip(a?.id, 30).replace(/[^A-Za-z0-9_-]/g, '') || `arm${j + 1}`;
      const weight = Math.max(1, Math.min(100, Math.round(Number(a?.weight)) || 50));
      // The first arm is the page as it is; the others may carry the words they change (headline, sub headline, button text, video).
      const changes = j === 0 ? {} : sanitizeArmChanges(a?.changes);
      return { id: aid, label: clip(a?.label, 60), weight, ...(Object.keys(changes).length ? { changes } : {}) };
    }).filter((a) => !armSeen.has(a.id) && armSeen.add(a.id)).slice(0, 4);
    if (arms.length < 2 || seen.has(id)) return null;
    seen.add(id);
    return { id, name: clip(r.name, 80), goal: ['lead', 'play', 'complete', 'cta'].includes(r.goal) ? r.goal : 'lead', status: ['draft', 'running', 'stopped'].includes(r.status) ? r.status : 'draft', arms };
  }).filter(Boolean).slice(0, EXTRAS_LIMITS.experiments);
}

function sanitizeQualification(raw) {
  const r = obj(raw);
  const presets = [...new Set(list(r.presets).filter((p) => Object.prototype.hasOwnProperty.call(QUALIFICATION_PRESETS, p)))];
  const rules = list(r.rules).slice(0, EXTRAS_LIMITS.rules).map((x, i) => {
    const key = clip(x?.key, 40).replace(/[^a-z0-9_]/gi, '').toLowerCase();
    if (!key || !SHOW_OPS.includes(x?.op)) return null;
    const value = Array.isArray(x.value) ? x.value.map((v) => clip(v, 60)).slice(0, 12) : clip(x.value, 60);
    return { id: clip(x.id, 30).replace(/[^A-Za-z0-9_-]/g, '') || `rule${i + 1}`, key, op: x.op, value, points: Math.max(-100, Math.min(100, Math.round(Number(x.points)) || 0)), reason: clip(x.reason, 120) };
  }).filter(Boolean);
  return { presets, fields: normalizeFields(r.fields), rules };
}

function sanitizeBrandKit(raw) {
  const r = obj(raw);
  if (!Object.keys(r).length) return null;
  const kit = {
    version: 1,
    name: clip(r.name, 120),
    website: https(r.website),
    colors: list(r.colors).filter((c) => HEX6.test(String(c))).map((c) => String(c).toLowerCase()).slice(0, 8),
    fonts: list(r.fonts).map((f) => clip(f, 40).replace(/[^a-z0-9-]/gi, '')).filter(Boolean).slice(0, 2),
    logoUrl: safeImageUrl(r.logoUrl),
    tagline: clip(r.tagline, 160),
    tone: typeof r.tone === 'string' ? clip(r.tone, 40) : null,
    sourceProfileRevision: Math.max(0, Math.floor(Number(r.sourceProfileRevision)) || 0),
  };
  // What the brand last wrote on the page's root (so a colour or font the owner changed since is never overwritten): hex colours and font keys only.
  const ap = obj(r.applied); const applied = {};
  ['accent', 'secondary', 'text'].forEach((k) => { if (HEX6.test(String(ap[k] || ''))) applied[k] = String(ap[k]).toLowerCase(); });
  ['headingFont', 'bodyFont'].forEach((k) => { const v = clip(ap[k], 40).replace(/[^a-z0-9-]/gi, ''); if (v) applied[k] = v; });
  if (Object.keys(applied).length) kit.applied = applied;
  return kit.name || kit.colors.length || kit.logoUrl || kit.tagline ? kit : null;
}

function sanitizeInteractive(raw) {
  const r = obj(raw);
  const branching = r.branching ? validateBranching(r.branching) : { valid: false, graph: null };
  return { cues: sanitizeCues(r.cues), branching: branching.valid ? branching.graph : null, playlist: sanitizePlaylist(r.playlist) };
}

const profileRevisionOf = (c) => Math.min(1_000_000, Math.max(0, Math.floor(Number(c.profileRevision)) || 0));

/** Only the additive keys. Merge into the sanitized config; it never reads or returns any other key. */
export function sanitizeExtras(input) {
  const c = obj(input);
  // Older pages sent the profile as config.imports.profile (an object, which the asset list below used to drop): still accepted.
  const rawProfile = 'businessProfile' in c ? c.businessProfile : (!Array.isArray(c.imports) ? obj(c.imports).profile : undefined);
  const profile = sanitizeSavedProfile(rawProfile);
  const revision = Math.max(profileRevisionOf(c), profile?.revision || 0);
  return {
    imports: sanitizeImports(c.imports),
    publish: sanitizePublish(c.publish),
    experiments: sanitizeExperiments(c.experiments),
    packages: sanitizePackages(c.packages),
    calculator: sanitizeCalculator(c.calculator),
    afterSubmit: sanitizeAfterSubmit(c.afterSubmit),
    qualification: sanitizeQualification(c.qualification),
    brandKit: sanitizeBrandKit(c.brandKit),
    interactive: sanitizeInteractive(c.interactive),
    // The saved business-profile revision (goes up with every edit or refresh). Contact variants are approved against it.
    ...(profile ? { businessProfile: profile } : {}),
    ...(revision ? { profileRevision: revision } : {}),
  };
}
