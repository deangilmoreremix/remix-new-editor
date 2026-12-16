/**
 * Licence handling for openly licensed media (Openverse, Wikimedia Commons).
 *
 * Not every Creative Commons file may be used in a paid product or changed. A file is offered for SmartVideo's
 * commercial, edited uses (cropped, resized, placed in a video or page) only when its licence is public domain, CC0,
 * CC BY or CC BY-SA. NonCommercial (NC) and NoDerivatives (ND) files, unknown licences and "non-free" files are
 * left out, and each kept file carries the attribution text and source link so they can be shown where required.
 */

const ALLOWED = new Set(['cc0', 'pdm', 'publicdomain', 'by', 'by-sa']);

/** "CC BY-SA 4.0", "cc-by-sa", "by-sa" → { code: 'by-sa', version: '4.0' }. Unknown input → { code: '', version: '' }. */
export function parseLicense(raw, rawVersion = '') {
  const text = String(raw || '').trim().toLowerCase().replace(/^cc[\s-]*/, '').replace(/_/g, '-');
  if (!text) return { code: '', version: '' };
  if (/^(0|zero)\b|cc0|public domain dedication|publicdomainzero/.test(String(raw || '').toLowerCase()) || text === '0') return { code: 'cc0', version: '1.0' };
  if (/^pdm\b|public domain mark|public domain|pd-|^pd\b|no known copyright|usgov|pd-usgov/.test(String(raw || '').toLowerCase())) return { code: 'pdm', version: '' };
  const m = /^(by(?:-nc)?(?:-nd|-sa)?)\b[\s-]*([\d.]+)?/.exec(text.replace(/\s+/g, '-'));
  if (!m) return { code: '', version: '' };
  return { code: m[1], version: String(rawVersion || m[2] || '') };
}

/** What a licence allows for SmartVideo: { commercialOk, modifyOk, attributionRequired, shareAlike, code, version }. */
export function licenseTerms(raw, rawVersion = '') {
  const { code, version } = parseLicense(raw, rawVersion);
  const nc = code.includes('-nc');
  const nd = code.includes('-nd');
  const known = ALLOWED.has(code) || /^by(-nc)?(-nd|-sa)?$/.test(code);
  return {
    code, version, known,
    commercialOk: known && !nc,
    modifyOk: known && !nd,
    attributionRequired: known && code.startsWith('by'),
    shareAlike: code.endsWith('-sa'),
  };
}

/** True when the file may be used (and edited) in SmartVideo's commercial outputs. */
export const usableCommercially = (terms) => !!(terms && terms.commercialOk && terms.modifyOk);

/** Plain text for the credit line: "Title by Creator, CC BY-SA 4.0 (licence link), via Provider". */
export function attributionText({ title, creator, license, licenseUrl, provider } = {}) {
  const t = String(title || 'Untitled').trim();
  const by = creator ? ` by ${String(creator).trim()}` : '';
  const lic = license ? `, ${license}${licenseUrl ? ` (${licenseUrl})` : ''}` : '';
  return `${t}${by}${lic}${provider ? `, via ${provider}` : ''}`.slice(0, 500);
}

/** Wikimedia gives the artist and credit as HTML; keep only the text. */
export function stripHtml(html) {
  return String(html || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim();
}

/** Only https links are passed on. */
export const httpsOnly = (u) => { try { const x = new URL(String(u || '')); return x.protocol === 'https:' ? x.toString() : ''; } catch { return ''; } };
