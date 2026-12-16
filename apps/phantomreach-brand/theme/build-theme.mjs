// Builds theme.css: the SmartVideo look (dark, lime accent, Inter) for the vendored Phantom Reach UI, WITHOUT editing the vendored sources.
// The gateway injects theme.css into every HTML page it forwards (gateway.mjs).
//
// Two layers:
//   1. Upstream's semantic tokens (shadcn-style CSS variables: --background, --primary, ...) are set to the SmartVideo values (src/styles/variables.css
//      in remix-new-editor: #050505 app, #0a0a0a panel, #141414 card, #27272a border, #d9ff00 primary, Inter).
//   2. Upstream also hard-codes light-theme Tailwind colors (bg-white, text-slate-600, bg-green-100 text-green-800 badges, ...) and a few hex values.
//      They are found by scanning the vendored sources and each is remapped, so none stays light on the dark page.
//
//   node build-theme.mjs           writes theme.css
//   node build-theme.mjs --check   fails if theme.css is out of date or a color class is not covered (after updating upstream, run without --check)
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, '..', '..', 'phantomreach', 'src');
const OUT = join(here, 'theme.css');

// --- SmartVideo palette (remix-new-editor src/styles/variables.css) ---
const P = {
  primary: '#d9ff00', primaryHover: '#c4e600',
  app: '#050505', panel: '#0a0a0a', card: '#141414', raised: '#1c1c1f',
  border: '#27272a', borderSoft: '#1f1f23',
  text: '#fafafa', textSecondary: '#a1a1aa', textMuted: '#8a8a93', textFaint: '#6b6b74',
};
// Chromatic families: the readable-on-dark text color (shade 400) and its rgb for tinted backgrounds/borders.
const FAMILY = {
  green: ['#4ade80', '74,222,128'], emerald: ['#34d399', '52,211,153'], red: ['#f87171', '248,113,113'], rose: ['#fb7185', '251,113,133'],
  yellow: ['#facc15', '250,204,21'], amber: ['#fbbf24', '251,191,36'], orange: ['#fb923c', '251,146,60'], blue: ['#60a5fa', '96,165,250'],
  sky: ['#38bdf8', '56,189,248'], cyan: ['#22d3ee', '34,211,238'], teal: ['#2dd4bf', '45,212,191'], pink: ['#f472b6', '244,114,182'],
  violet: [P.primary, '217,255,0'], purple: [P.primary, '217,255,0'], indigo: [P.primary, '217,255,0'], fuchsia: [P.primary, '217,255,0'], lime: ['#a3e635', '163,230,53'],
};
const NEUTRAL = new Set(['slate', 'gray', 'zinc', 'neutral', 'stone']);
const NEUTRAL_BG = { 50: '#0e0e10', 100: P.raised, 200: '#242428', 300: '#2f2f34' };
const NEUTRAL_TEXT = { 950: P.text, 900: P.text, 800: P.text, 700: '#e4e4e7', 600: '#b8b8c1', 500: P.textSecondary, 400: P.textMuted, 300: P.textFaint };
const NEUTRAL_BORDER = { 50: P.borderSoft, 100: P.borderSoft, 200: P.border, 300: '#3a3a40' };

const TYPES = ['bg', 'text', 'border', 'ring', 'fill', 'stroke', 'divide', 'placeholder', 'shadow', 'outline', 'from', 'via', 'to'];
const TOKEN = new RegExp(`(?<![\\w-])(${TYPES.join('|')})-(white|black|${[...NEUTRAL, ...Object.keys(FAMILY)].join('|')})(?:-(\\d{2,3}))?(?:/(\\d{1,3}))?(?![\\w-])`, 'g');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|jsx?|css)$/.test(name) && !/\.test\./.test(name)) out.push(p);
  }
  return out;
}
// The PDF/DOCX/PPTX renderers (src/lib/pdf, themes) draw their own documents; only the web UI is themed.
const files = [...walk(join(SRC, 'app')), ...walk(join(SRC, 'components'))];

const used = new Map(); // "bg-slate-50/50" -> [type, family, shade, alpha]
for (const f of files) {
  for (const m of readFileSync(f, 'utf8').matchAll(TOKEN)) used.set(m[0], [m[1], m[2], m[3] ? Number(m[3]) : null, m[4] ? Number(m[4]) : null]);
}

const PROP = { bg: 'background-color', text: 'color', border: 'border-color', fill: 'fill', stroke: 'stroke', ring: '--tw-ring-color', shadow: '--tw-shadow-color', outline: 'outline-color', placeholder: 'color', divide: 'border-color' };
const esc = (t) => t.replace(/[/:.[\]#]/g, (c) => '\\' + c);
const rgba = (rgb, a) => `rgba(${rgb},${a})`;

/** The dark-theme value for one color utility, or null to leave it as it is (already fine on a dark page). */
function remap(type, family, shade, alpha) {
  const a = alpha == null ? null : alpha / 100;
  // Gradient stops: pale tints and white become the dark equivalents; neutral stops (the gray middle of a gauge bar) and 400+ colors stay.
  if (type === 'from' || type === 'via' || type === 'to') {
    if (family === 'white') return P.card;
    if (NEUTRAL.has(family) || family === 'black' || shade >= 400) return null;
    return rgba(FAMILY[family][1], (shade <= 50 ? 0.08 : shade <= 100 ? 0.14 : shade <= 200 ? 0.2 : 0.28) * (a ?? 1));
  }
  if (family === 'white' || family === 'black') {
    if (type !== 'bg' || family !== 'white') return null;
    if (a == null) return P.card;
    return a >= 0.5 ? rgba('20,20,20', a) : null; // a translucent white SURFACE becomes a translucent card; a faint white overlay (bg-white/10) stays
  }
  if (NEUTRAL.has(family)) {
    if (type === 'bg') { const v = NEUTRAL_BG[shade]; return v ? (a == null ? v : `color-mix(in srgb, ${v} ${a * 100}%, transparent)`) : null; }
    if (type === 'text') return NEUTRAL_TEXT[shade] ?? null;
    if (['border', 'divide', 'ring', 'outline'].includes(type)) return NEUTRAL_BORDER[shade] ?? null;
    if (type === 'placeholder') return NEUTRAL_TEXT[shade] ?? null;
    return null;
  }
  const [hex, rgb] = FAMILY[family];
  if (type === 'bg') { if (shade >= 400) return null; return rgba(rgb, ((shade <= 50 ? 0.08 : shade <= 100 ? 0.14 : shade <= 200 ? 0.2 : 0.28)) * (a ?? 1)); }
  if (type === 'text' || type === 'fill' || type === 'stroke' || type === 'placeholder') { if (shade <= 400) return null; return a == null ? hex : rgba(rgb, a); }
  if (['border', 'divide', 'ring', 'outline'].includes(type)) { if (shade >= 400) return null; return rgba(rgb, 0.3 * (a ?? 1)); }
  return null;
}

/** The same color fully transparent (a gradient fades to its own color, not to black). */
const clear = (v) => (v.startsWith('rgba(') ? v.replace(/,[^,)]+\)$/, ',0)') : `${v}00`);
const GRADIENT = {
  from: (v) => `--tw-gradient-from:${v} var(--tw-gradient-from-position);--tw-gradient-to:${clear(v)} var(--tw-gradient-to-position);--tw-gradient-stops:var(--tw-gradient-from),var(--tw-gradient-to)`,
  via: (v) => `--tw-gradient-to:${clear(v)} var(--tw-gradient-to-position);--tw-gradient-stops:var(--tw-gradient-from),${v} var(--tw-gradient-via-position),var(--tw-gradient-to)`,
  to: (v) => `--tw-gradient-to:${v} var(--tw-gradient-to-position)`,
};
const RANK = { from: 1, via: 2, to: 3 }; // the gradient rules go last, from then via then to, so a later rule never undoes an earlier one's stops
const rules = [];
const unhandled = [];
for (const [token, [type, family, shade, alpha]] of [...used].sort((x, y) => (RANK[x[1][0]] || 0) - (RANK[y[1][0]] || 0) || x[0].localeCompare(y[0]))) {
  const value = remap(type, family, shade, alpha);
  if (value == null) { if (!['white', 'black'].includes(family) && shade != null && shade >= 500 && type === 'text') unhandled.push(token); continue; }
  if (GRADIENT[type]) { rules.push(`.${esc(token)}{${GRADIENT[type](value).replace(/;/g, '!important;')}!important}`); continue; }
  const sel = type === 'divide' ? `.${esc(token)} > :not([hidden]) ~ :not([hidden])` : type === 'placeholder' ? `.${esc(token)}::placeholder` : `.${esc(token)}`;
  rules.push(`${sel}{${PROP[type]}:${value}!important}`);
}

const hsl = (h, s, l) => `${h} ${s}% ${l}%`;
const BASE = `/* GENERATED by build-theme.mjs from the vendored Phantom Reach sources. Do not edit; run: node apps/phantomreach-brand/theme/build-theme.mjs */
@import url("https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap");

/* 1. Upstream's semantic tokens, set to the SmartVideo values (upstream applies these to :root, and to .dark when present). */
:root, .dark {
  --background: ${hsl(0, 0, 2)};            /* ${P.app} */
  --foreground: ${hsl(0, 0, 98)};
  --card: ${hsl(0, 0, 8)};                  /* ${P.card} */
  --card-foreground: ${hsl(0, 0, 98)};
  --popover: ${hsl(0, 0, 8)};
  --popover-foreground: ${hsl(0, 0, 98)};
  --primary: ${hsl(68.9, 100, 50)};           /* ${P.primary} */
  --primary-foreground: ${hsl(0, 0, 2)};
  --secondary: ${hsl(240, 4, 14)};
  --secondary-foreground: ${hsl(0, 0, 98)};
  --muted: ${hsl(240, 4, 14)};
  --muted-foreground: ${hsl(240, 5, 65)};   /* ${P.textSecondary} */
  --accent: ${hsl(240, 4, 16)};
  --accent-foreground: ${hsl(0, 0, 98)};
  --destructive: ${hsl(0, 72, 51)};
  --destructive-foreground: ${hsl(0, 0, 98)};
  --border: ${hsl(240, 4, 16)};             /* ${P.border} */
  --input: ${hsl(240, 4, 16)};
  --ring: ${hsl(68.9, 100, 50)};
  --radius: 0.625rem;
  color-scheme: dark;
}
html, body { background-color: ${P.app} !important; color: ${P.text} !important; font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif !important; }
/* Next's built-in error pages (404) draw their own black-on-white text. */
.next-error-h1 { border-right-color: rgba(255,255,255,.25) !important; }
::selection { background: rgba(217,255,0,.28); color: #fff; }
:focus-visible { outline-color: ${P.primary}; }
* { scrollbar-color: #3a3a40 transparent; }
input, textarea, select { color: ${P.text}; }
input::placeholder, textarea::placeholder { color: ${P.textFaint}; opacity: 1; }
input[type="color"] { background: transparent; }

/* The sidebar (upstream's bg-sidebar has no definition, so it was transparent): the SmartVideo panel color, one step above the app. */
.bg-sidebar { background-color: ${P.panel} !important; }

/* 2. Hard-coded light-theme utilities found in the vendored sources, remapped for the dark page. */
`;

const EXTRA = `
/* 3. A few inline / arbitrary values: the purple report banner and the purple score ring. */
.bg-\\[\\#4d3399\\] { background-color: ${P.card} !important; background-image: linear-gradient(135deg, #1a1f06 0%, ${P.card} 55%) !important; }
.border-\\[\\#3e297a\\] { border-color: #3a4500 !important; }
[stroke="#8b5cf6"], [stroke="#7c3aed"] { stroke: ${P.primary} !important; }
[fill="#8b5cf6"], [fill="#7c3aed"] { fill: ${P.primary} !important; }
[style*="#d8b4fe"] { color: ${P.primary} !important; }

/* 4. Upstream's "Unlimited local use" badge (sidebar, bottom of the Runtime box). It is a leftover of the single-user desktop edition (999,999 credits);
      here there are no credits or plans, so it only misleads. Hides the badge and its divider, nothing else in the sidebar. */
.bg-sidebar div.mt-3:has(> span.bg-primary\\/15) { display: none !important; }
`;

const css = BASE + rules.join('\n') + '\n' + EXTRA;

if (process.argv.includes('--check')) {
  let ok = true;
  const current = (() => { try { return readFileSync(OUT, 'utf8'); } catch { return ''; } })();
  if (current !== css) { console.error('theme.css is out of date: run node apps/phantomreach-brand/theme/build-theme.mjs'); ok = false; }
  if (unhandled.length) { console.error('light text colors with no dark mapping:', unhandled.join(', ')); ok = false; }
  console.log(`${files.length} source files, ${used.size} color classes, ${rules.length} rules${ok ? ', theme.css is up to date' : ''}`);
  process.exit(ok ? 0 : 1);
}
writeFileSync(OUT, css);
console.log(`wrote theme.css: ${files.length} source files, ${used.size} color classes, ${rules.length} rules, ${css.length} bytes`);
if (unhandled.length) console.log('note: unmapped light text colors:', unhandled.join(', '));
