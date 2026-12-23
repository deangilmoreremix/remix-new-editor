// SmartSales AI (upstream: Décroche) — AI sales-call rehearsal with a hidden brief and a graded debrief.
//
// Hosts the vendored app (apps/decroche, AGPL-3.0) in an iframe on its own origin, plus two SmartVideo-native surfaces that need no
// backend: the sales academy (22 modules) and the industry practice library (25 verticals).
//
// There is NO sign-in page. Everyone sees the studio:
//   - Visitors and people who have not bought it get a locked preview of the real call screen. Any action in it opens the shared
//     UpgradePrompt, which signs them in with their SmartVideo (Clerk) account and lets them buy. The academy and the practice
//     library stay readable (discovery), but starting a practice call asks for the plan.
//   - Buyers see the preview for the few seconds it takes to fetch their sign-in and wake the pod, then their own workspace replaces
//     it. netlify/functions/smartsales-session.js makes the real check (Clerk session, `smartsalesai` entitlement, verified email)
//     and returns a URL carrying a 60-second signed token; the pod redeems it once and signs them in to their own tenant.
//   - Deep links from Lead Finder, the personalization modal and Video Outreach arrive as `#/smartsales?intent=…&source=…` and are
//     forwarded to the app as query params, so the app can prepare the right practice call.
import { watchSmartSalesHelp } from '../lib/help/smartSalesHelp.js';
import { mountStudioChrome } from '../lib/studioChrome.js';
import { createEditorBanner, demoteBannerHeading } from '../lib/thumbnails.js';
import { parseLocation } from '../lib/routeUrl.js';
import { SmartSalesAcademy } from './SmartSalesAcademy.js';
import { SmartSalesPracticeLibrary } from './SmartSalesPracticeLibrary.js';
import { installSmartSalesKeySync, removeSmartSalesKey, maskKey } from '../lib/smartsalesKeySync.js';
import { apiKeyManager } from '../lib/apiKeyManager.js';
import { peekBriefing } from '../lib/smartsales/briefing.ts';
import { HOSTED_GROUPS, HOSTED_VIEWS, hostedUrl } from '../lib/smartsales/hostedRoutes.ts';
import './SmartSales/smartsales-theme.css';

// Sidebar icons (Lucide, ISC licence), the same set the OpenHiggsBolt studio uses, drawn as inline SVG so the page needs no icon package.
const TAB_ICONS = {
  free: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
  local: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2"/>',
  practice: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>',
  academy: '<path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>',
  library: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
  dashboard: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="m19 9-5 5-4-4-3 3"/>',
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
};
const tabIcon = (id) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${TAB_ICONS[id] || ''}</svg>`;

// The preview needs nothing from Clerk and the page follows Clerk when it arrives, so the first paint does not wait for it.
export const opensBeforeClerk = true;

export const SMARTSALES_FEATURE = 'smartsalesai';
// SmartSales AI is its own product: SmartVideo full access does not include it.
export const SMARTSALES_UPGRADE = {
  feature: 'SmartSales AI',
  title: 'Unlock SmartSales AI',
  pitch:
    'Rehearse real sales calls out loud against an AI buyer who has a hidden brief — budget, decision maker, the objection they will not volunteer — then get graded on your own scorecard. SmartSales AI is sold on its own, separate from SmartVideo full access: pick the SmartSales AI plan below. The academy and the industry practice library are free to read.',
};
const SESSION_ENDPOINT = '/.netlify/functions/smartsales-session';
const DEFAULT_ORIGIN = 'https://smartsales.smartvid.app';
const PREVIEW_LINE = 'Preview — unlock SmartSales AI to practise calls';
const OPENING_LINE = 'Opening your SmartSales AI workspace…';
// Server answers that mean "this person has not bought it (or is not signed in)": show the locked preview.
const LOCKED_ERRORS = new Set(['signed_out', 'not_signed_in', 'not_entitled']);
const ERROR_LINES = {
  email_not_verified: 'Confirm your email address in your SmartVideo account to open your workspace.',
  not_configured: 'SmartSales AI is not set up on this site yet.',
};
const GENERIC_ERROR = 'Could not open your SmartSales AI workspace.';

/** The app's origin, from the build-time pin. The per-request value comes back from the session endpoint. */
export function smartsalesOrigin() {
  const raw = (import.meta.env?.VITE_SMARTSALES_URL || DEFAULT_ORIGIN).trim();
  try {
    return new URL(raw).origin;
  } catch {
    return DEFAULT_ORIGIN;
  }
}

/**
 * What the browser can tell about access from Clerk alone: 'signed_out', 'locked' (signed in, not bought), 'buyer', or 'unknown'
 * (a Clerk too old to answer checkAuthorization: ask the server). The server decides in the end.
 */
export function smartsalesAccess(clerk) {
  if (!clerk?.user || !clerk?.session) return 'signed_out';
  if (clerk.user.publicMetadata?.legacy_access === true) return 'buyer';
  if (typeof clerk.session.checkAuthorization !== 'function') return 'unknown';
  try {
    return clerk.session.checkAuthorization({ feature: SMARTSALES_FEATURE }) === true ? 'buyer' : 'locked';
  } catch {
    return 'locked';
  }
}
const isLocked = (access) => access === 'signed_out' || access === 'locked';

/** Asks the server for a signed sign-in URL. Resolves to { url } or { error } (a server error code, or something unexpected). */
async function requestSignInUrl(clerk) {
  if (!clerk?.user || !clerk?.session) return { error: 'signed_out' };
  try {
    const token = await clerk.session.getToken();
    const res = await fetch(SESSION_ENDPOINT, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    const body = await res.json().catch(() => ({}));
    if (res.ok && typeof body.url === 'string') return { url: body.url };
    return { error: body.error || `http_${res.status}` };
  } catch {
    return { error: 'network' };
  }
}

/** The practice context a deep link carries into the app. Only known keys, only non-empty strings (ids may be numbers). */
// `playbookId` and `dealValue` carry a scenario of the 40-scenario registry (src/data/smartsales/salesScenarios.js); `scenarioId` stays the pod's own id.
const CONTEXT_KEYS = ['source', 'businessId', 'businessName', 'videoId', 'industryId', 'objectionId', 'difficulty', 'lessonId', 'scenarioId', 'playbookId', 'dealValue'];
export function practiceContext(params = {}) {
  const out = {};
  for (const key of CONTEXT_KEYS) {
    const raw = params?.[key];
    // Deep links give strings; the dashboard hands the app's numeric scenario id. Both are carried.
    const value = typeof raw === 'number' && Number.isFinite(raw) ? String(raw) : raw;
    if (typeof value === 'string' && value.trim()) out[key] = value.trim().slice(0, 200);
  }
  return out;
}
export function withContext(baseUrl, context = {}) {
  const url = new URL(baseUrl);
  for (const [key, value] of Object.entries(context)) url.searchParams.set(key, value);
  return url.toString();
}

// ---- Styles ---------------------------------------------------------------------------------------------------------------------------
const STYLE = `
.ssai{position:absolute;inset:0;display:flex;flex-direction:column;background:#050505;color:#fafafa;font-family:Inter,system-ui,sans-serif;font-size:14px;overflow:hidden}
@layer base{.ssai button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;padding:0;text-align:left}}
.ssai :focus-visible{outline:2px solid #d9ff00;outline-offset:2px}
.ssai-tabs{display:flex;gap:4px;padding:8px 14px;background:#050505;border-bottom:1px solid #27272a;flex:none;overflow-x:auto}
.ssai-tab{display:flex;align-items:center;gap:12px;padding:7px 12px;border-radius:12px;color:#a1a1aa;white-space:nowrap;font-size:15px;text-align:left}
.ssai-tab svg{flex:none;width:18px;height:18px}
.ssai-manage{display:none;padding:24px 12px 4px;color:#8a8a94;font-size:14px}
.ssai-tab:hover{background:#141414}
.ssai-tab[aria-selected="true"]{background:#141414;color:#fafafa;font-weight:600;}
.ssai-panel{flex:1;min-height:0;display:none;flex-direction:column}
.ssai-panel[data-active="true"]{display:flex}
/* Each panel scrolls on its own (the root no longer grows with its content), and the plain views get the page padding the React ones bring. */
.ssai-panel{overflow-y:auto}
#ssai-panel-academy,#ssai-panel-library{padding:16px 20px}
.ssai-bar{display:flex;align-items:center;gap:10px;padding:7px 14px;border-bottom:1px solid #27272a;background:#050505;font-size:12.5px;color:#8a8a94;flex:none;flex-wrap:wrap}
.ssai-bar [data-smartsales-status]{flex:1;min-width:0}
.ssai-act{padding:4px 11px;border:1px solid #d9ff00;border-radius:8px;color:#d9ff00;font-weight:600;font-size:12.5px}
.ssai-act:disabled{opacity:.5;cursor:default}
.ssai-act[aria-pressed="true"]{background:#141414}
/* One sidebar: with the hosted app open it brings its own original one, so the studio's can step aside (Full workspace). */
.ssai[data-workspace="true"] .ssai-side{display:none}
.ssai-screens{position:relative}
.ssai-screens summary{list-style:none;cursor:pointer}
.ssai-screens summary::-webkit-details-marker{display:none}
.ssai-screens-menu{position:absolute;left:0;top:calc(100% + 4px);z-index:30;width:224px;max-width:calc(100vw - 32px);max-height:70vh;overflow-y:auto;background:#0a0a0a;border:1px solid #27272a;border-radius:10px;padding:8px}
@media (min-width:640px){.ssai-screens-menu{left:auto;right:0}}
.ssai-screens-menu p{margin:6px 8px 2px;font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:#8a8a94;font-weight:600}
.ssai-screens-menu button{display:block;width:100%;padding:5px 8px;border-radius:6px;color:#a1a1aa;font-size:12.5px}
.ssai-screens-menu button:hover,.ssai-screens-menu button[aria-current="page"]{background:#141414;color:#fafafa}
.ssai-spin{width:10px;height:10px;border:2px solid #52525b;border-top-color:#d9ff00;border-radius:50%;animation:ssai-spin .9s linear infinite}
@media (prefers-reduced-motion: reduce){.ssai-spin{animation:none;border-top-color:#d9ff00}}
@keyframes ssai-spin{to{transform:rotate(360deg)}}
.ssai-stage{flex:1;min-height:0;position:relative;background:#050505}
.ssai iframe{position:absolute;inset:0;width:100%;height:100%;border:0;background:#050505;display:block}
.ssai-pv{position:absolute;inset:0;display:flex;overflow:auto}
.ssai-pv-plain{display:none;margin:auto;max-width:420px;padding:24px;text-align:center;color:#a1a1aa}
.ssai-pv-side{width:210px;flex:none;border-right:1px solid #27272a;padding:14px;display:none;flex-direction:column;gap:10px;background:#050505}
@media (min-width:900px){.ssai-pv-side{display:flex}}
.ssai-pv-brand{display:flex;align-items:center;gap:9px;font-weight:700;font-size:15px}
.ssai-logo{width:26px;height:26px;border-radius:7px;background:#10172a;color:#ffffff;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:800}
.ssai-nav{display:flex;flex-direction:column;gap:2px;margin-top:6px}
.ssai-nav span{padding:6px 8px;border-radius:7px;color:#8a8a94;font-size:13px}
.ssai-nav span.on{background:#141414;color:#fafafa;font-weight:600}
.ssai-pv-main{flex:1;min-width:0;padding:18px 20px;display:flex;flex-direction:column;gap:14px}
.ssai-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
.ssai-head h1{margin:0;font-size:20px;font-weight:700}
.ssai-head p{margin:4px 0 0;color:#8a8a94;font-size:13px}
.ssai-primary{border:1px solid #d9ff00;background:transparent;color:#d9ff00;border-radius:8px;padding:8px 14px;font-weight:600;white-space:nowrap;font-size:13px}
.ssai-grid{display:grid;grid-template-columns:1fr;gap:12px}
@media (min-width:820px){.ssai-grid{grid-template-columns:1.4fr 1fr}}
.ssai-card{border:1px solid #27272a;border-radius:14px;padding:14px;background:#141414}
.ssai-card h2{margin:0 0 8px;font-size:13px;font-weight:600;color:#8a8a94;text-transform:uppercase;letter-spacing:.04em}
.ssai-who{display:flex;align-items:center;gap:10px;margin-bottom:10px}
.ssai-av{width:38px;height:38px;border-radius:50%;background:#27272a;display:inline-flex;align-items:center;justify-content:center;font-weight:700;color:#a1a1aa}
.ssai-who small{display:block;color:#8a8a94;font-size:12px}
.ssai-wave{display:flex;align-items:flex-end;gap:3px;height:26px;margin:8px 0}
.ssai-wave i{width:3px;border-radius:2px;background:#52525b}
.ssai-timer{font-variant-numeric:tabular-nums;color:#d9ff00;font-weight:700}
.ssai-obj{display:flex;gap:8px;align-items:flex-start;padding:5px 0;color:#a1a1aa;font-size:13px}
.ssai-obj i{width:14px;height:14px;border:1px solid #52525b;border-radius:4px;flex:none;margin-top:2px}
.ssai-score{display:flex;align-items:baseline;gap:8px}
.ssai-score b{font-size:34px;line-height:1}
.ssai-score span{color:#8a8a94;font-size:12px}
.ssai-crit{display:flex;justify-content:space-between;gap:8px;padding:5px 0;border-top:1px solid #141414;font-size:12.5px;color:#a1a1aa}
.ssai-crit em{color:#8a8a94;font-style:normal}
.ssai-note{color:#8a8a94;font-size:11.5px;margin-top:auto;padding-top:10px}
.ssai-key{display:none;align-items:center;gap:10px;flex-wrap:wrap;padding:7px 14px;border-bottom:1px solid #27272a;background:rgba(217,255,0,.06);color:#d9ff00;font-size:12.5px}
.ssai-key[data-show="1"]{display:flex}
.ssai-key span{flex:1;min-width:180px;color:#a1a1aa}
.ssai-key button{flex:none;padding:4px 11px;border:1px solid #d9ff00;border-radius:8px;color:#d9ff00;font-weight:600;font-size:12.5px}
.ssai-key button:hover{background:rgba(217,255,0,.12)}

.ssai-side{flex:none;display:flex;flex-direction:column;background:#050505;border-bottom:1px solid #27272a}
/* On a phone the studio's floating Menu and bell buttons sit over the top-left, so start below them. */
.ssai-brand{display:flex;align-items:center;gap:12px;padding:56px 16px 4px}
.ssai-brand b{display:block;font-family:'Space Grotesk',Inter,system-ui,sans-serif;font-size:18px;letter-spacing:-.02em}
.ssai-brand small{display:none;color:#8a8a94;font-size:14px}
.ssai-side .ssai-tabs{border-bottom:0;padding:6px 12px 8px}
@media (min-width:768px){
.ssai{flex-direction:row}
.ssai-side{width:256px;border-bottom:0;border-right:1px solid #27272a;overflow-y:auto}
.ssai-brand{padding:32px 24px 24px}
.ssai-brand small{display:block}
.ssai-manage{display:block}
.ssai-side .ssai-tabs{flex-direction:column;gap:2px;overflow-x:visible;padding:0 12px}
.ssai-panel{min-width:0}
}
`;

function styleOnce() {
  if (typeof document === 'undefined' || document.getElementById('ssai-style')) return;
  const style = document.createElement('style');
  style.id = 'ssai-style';
  style.textContent = STYLE;
  document.head.appendChild(style);
}

function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

// ---- The locked preview: a static copy of the real call screen, with sample data and the app's own section names ----------------
function buildPreview() {
  const root = el('div', 'ssai-pv');
  root.setAttribute('data-smartsales-preview', '');

  const side = el('div', 'ssai-pv-side');
  const brand = el('div', 'ssai-pv-brand');
  brand.append(el('span', 'ssai-logo', 'SS'), el('span', '', 'SmartSales AI'));
  const nav = el('div', 'ssai-nav');
  for (const [label, on] of [['New call', true], ['Progress', false], ['Library', false], ['Team', false], ['Settings', false]]) {
    nav.append(el('span', on ? 'on' : '', label));
  }
  const note = el('p', 'ssai-note', 'Practice data is simulated. Scores are training evaluations, not performance reviews.');
  side.append(brand, nav, note);

  const main = el('div', 'ssai-pv-main');
  const head = el('div', 'ssai-head');
  const htxt = el('div');
  htxt.append(el('h1', '', 'Practice call'), el('p', '', 'Cold call · price request · 6 minutes left'));
  const primary = el('button', 'ssai-primary', 'Start call');
  primary.type = 'button';
  primary.setAttribute('data-preview-action', 'unlock');
  head.append(htxt, primary);

  const grid = el('div', 'ssai-grid');

  const call = el('div', 'ssai-card');
  call.append(el('h2', '', 'On the phone'));
  const who = el('div', 'ssai-who');
  who.append(el('span', 'ssai-av', 'MC'), el('span', '', ''));
  who.lastChild.append(el('strong', '', 'Maya Chen'), el('small', '', 'Operations director · Northwind Dental · she called you'));
  const wave = el('div', 'ssai-wave');
  for (let i = 0; i < 26; i++) {
    const bar = el('i');
    bar.style.height = `${8 + ((i * 7) % 18)}px`;
    wave.append(bar);
  }
  const timer = el('div', 'ssai-timer', '04:12');
  const objectives = el('div');
  objectives.append(el('h2', '', 'Objectives'));
  for (const [text, done] of [
    ['Find who signs off the budget', false],
    ['Get the real cost of their no-shows', true],
    ['Agree a next step with a date', false],
  ]) {
    const row = el('div', 'ssai-obj');
    const box = el('i');
    if (done) box.style.background = '#d9ff00';
    row.append(box, el('span', '', text));
    objectives.append(row);
  }
  call.append(who, wave, timer, objectives);

  const debrief = el('div', 'ssai-card');
  debrief.append(el('h2', '', 'Debrief'));
  const score = el('div', 'ssai-score');
  score.append(el('b', '', '68'), el('span', '', '/ 100 · training evaluation'));
  debrief.append(score);
  for (const [label, value] of [['Discovery', '72'], ['Listening', '64'], ['Objection handling', '58'], ['Closing', '61']]) {
    const row = el('div', 'ssai-crit');
    row.append(el('span', '', label), el('em', '', value));
    debrief.append(row);
  }
  debrief.append(el('p', 'ssai-note', 'Hidden brief revealed: budget €4k–6k, the practice manager decides, the real objection is a bad past agency.'));

  grid.append(call, debrief);
  main.append(head, grid);
  // The sample call above is only the teaser shown to someone who has not unlocked SmartSales AI. A customer who has it, while the hosted app is
  // starting or after it failed, sees a plain message instead: no sample person, scores or budget.
  const plain = el('div', 'ssai-pv-plain');
  plain.setAttribute('data-preview-plain', '');
  const plainText = el('p', '', '');
  const plainRetry = el('button', 'ssai-primary', 'Retry');
  plainRetry.type = 'button';
  plainRetry.setAttribute('data-preview-action', 'retry');
  plain.append(plainText, plainRetry);
  root.append(side, main, plain);

  root.setMode = (mode, line) => {
    root.dataset.mode = mode;
    root.style.pointerEvents = mode === 'opening' ? 'none' : '';
    const teaser = mode === 'locked';
    side.style.display = teaser ? '' : 'none';
    main.style.display = teaser ? '' : 'none';
    plain.style.display = teaser ? 'none' : 'block';
    plainText.textContent = line || (mode === 'error' ? GENERIC_ERROR : OPENING_LINE);
    plainRetry.hidden = mode !== 'error';
    primary.textContent = 'Start call';
    primary.setAttribute('data-preview-action', 'unlock');
  };
  root.setMode('locked');
  return root;
}

// ---- The page -------------------------------------------------------------------------------------------------------------------------
export function SmartSalesPage() {
  styleOnce();
  const container = document.createElement('div');
  container.className = 'w-full h-full flex flex-col overflow-hidden bg-app-bg';
  mountStudioChrome(container, { currentRoute: 'smartsales' });
  container.appendChild(demoteBannerHeading(createEditorBanner('smartsales', 'SmartSales AI', 'Rehearse the call, then get graded')));

  // ---- Tabs ----
  // free / local / dashboard / settings are the browser-only panels (React, mounted on first use; no key, no hosted server).
  // `practice` is Advanced AI: the hosted app, started only when the customer opens it.
  const tabs = [
    { id: 'free', label: 'Free Practice' },
    { id: 'local', label: 'Local AI' },
    { id: 'practice', label: 'Advanced AI' },
    { id: 'academy', label: 'Academy' },
    { id: 'library', label: 'Library' },
    { id: 'dashboard', label: 'Progress' },
    { id: 'settings', label: 'Settings' },
  ];
  const LOCAL_TABS = new Set(['free', 'local', 'dashboard', 'settings']);
  // Left sidebar from tablet width up (a strip on a phone): the brand mark and the tab list.
  const side = el('aside', 'ssai-side');
  const brand = el('div', 'ssai-brand');
  brand.setAttribute('aria-hidden', 'true');
  brand.innerHTML = '<svg viewBox="0 0 64 64" width="36" height="36" focusable="false"><rect x="0.5" y="0.5" width="63" height="63" rx="15" fill="#10172a"/><g transform="translate(30 37.5) rotate(-32) scale(0.94) translate(-32 -33)" fill="#fff"><path d="M16.5 31.5C20 21 44 21 47.5 31.5" fill="none" stroke="#fff" stroke-width="6.4" stroke-linecap="round"/><rect x="9" y="29" width="15" height="10.5" rx="4.2"/><rect x="40" y="29" width="15" height="10.5" rx="4.2"/></g><path d="M47 15.5 53.5 10.5" stroke="#d9ff00" stroke-width="4.6" stroke-linecap="round"/></svg><span><b>SmartSales AI</b><small>Sales call practice</small></span>';
  const tabBar = el('div', 'ssai-tabs');
  tabBar.setAttribute('role', 'tablist');
  tabBar.setAttribute('aria-label', 'SmartSales AI sections');
  const panels = {};
  const tabButtons = {};

  const root = el('div', 'ssai ss-theme');
  root.style.position = 'relative';
  // Fill the page. The hosted app's frame is absolutely positioned, so without this the root shrinks to its tab bar and status line.
  root.style.flexGrow = '1';
  root.style.flexShrink = '1';
  root.style.flexBasis = '0';
  root.style.minHeight = '0';
  const stopHelp = watchSmartSalesHelp(root);

  let activeTab = 'free';
  let workspaceOn = false;
  // What the Settings tab shows about the Advanced AI key. Only the masked form ever reaches a panel, never the key itself.
  let keyState = { status: 'unknown', mask: null, saved: Boolean(maskKey(apiKeyManager.getOpenAIKey())), busy: '', message: '' };
  let pendingHosted = '';
  let workspaceTouched = false; // once the customer picks, never override it
  let frameLoaded = false;
  // The studio sidebar steps aside only while the hosted app is open and its tab is showing.
  const syncWorkspace = () => {
    const live = frameLoaded && !!iframe;
    root.dataset.workspace = String(live && workspaceOn && activeTab === 'practice');
    workspaceBtn.hidden = !live;
    screens.hidden = !live;
    workspaceBtn.textContent = workspaceOn ? 'Show studio menu' : 'Full workspace';
    workspaceBtn.setAttribute('aria-pressed', String(workspaceOn));
  };
  const showTab = (id) => {
    if (!panels[id]) return;
    activeTab = id;
    syncWorkspace();
    if (LOCAL_TABS.has(id)) ensureLocal(id);
    // The Progress panel stays mounted while hidden: have it read again, so a call finished a moment ago is there (and one just deleted is gone).
    if (id === 'dashboard') localPanels.dashboard?.handle?.update({ shown: Date.now() });
    // Lazy backend: the hosted app (and its pod) is only woken when the customer opens the Advanced AI tab.
    if (id === 'practice' && started && !iframe && !inFlight && !isLocked(smartsalesAccess(clerkNow()))) start();
    for (const t of tabs) {
      tabButtons[t.id].setAttribute('aria-selected', String(t.id === id));
      tabButtons[t.id].tabIndex = t.id === id ? 0 : -1;
      panels[t.id].dataset.active = String(t.id === id);
      panels[t.id].hidden = t.id !== id;
    }
  };
  tabs.forEach((t, index) => {
    if (t.id === 'settings') {
      const manage = el('p', 'ssai-manage', 'Manage');
      manage.setAttribute('aria-hidden', 'true');
      tabBar.append(manage);
    }
    const button = el('button', 'ssai-tab');
    button.insertAdjacentHTML('afterbegin', tabIcon(t.id));
    button.append(el('span', '', t.label));
    button.type = 'button';
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', `ssai-panel-${t.id}`);
    button.id = `ssai-tab-${t.id}`;
    button.addEventListener('click', () => showTab(t.id));
    button.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const next = tabs[(index + step + tabs.length) % tabs.length];
      showTab(next.id);
      tabButtons[next.id].focus();
    });
    tabButtons[t.id] = button;
    tabBar.append(button);
  });

  const makePanel = (id) => {
    const panel = el('div', 'ssai-panel');
    panel.id = `ssai-panel-${id}`;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', `ssai-tab-${id}`);
    panels[id] = panel;
    return panel;
  };

  // ---- Practice panel: status bar + stage (preview or the app's iframe) ----
  const practice = makePanel('practice');
  const bar = el('div', 'ssai-bar');
  const spin = el('span', 'ssai-spin');
  spin.hidden = true;
  spin.setAttribute('aria-hidden', 'true');
  const status = el('span', '', PREVIEW_LINE);
  status.setAttribute('data-smartsales-status', '');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const retry = el('button', 'ssai-act', 'Retry');
  retry.type = 'button';
  retry.hidden = true;
  retry.setAttribute('data-smartsales-retry', '');
  const fullscreen = el('button', 'ssai-act', 'Fullscreen');
  fullscreen.setAttribute('aria-pressed', 'false');
  const onFullscreenChange = () => {
    const on = document.fullscreenElement === root;
    fullscreen.textContent = on ? 'Exit fullscreen' : 'Fullscreen';
    fullscreen.setAttribute('aria-pressed', String(on));
  };
  fullscreen.type = 'button';
  fullscreen.setAttribute('data-smartsales-fullscreen', '');
  const workspaceBtn = el('button', 'ssai-act', 'Full workspace');
  workspaceBtn.type = 'button';
  workspaceBtn.setAttribute('aria-pressed', 'false');
  workspaceBtn.setAttribute('data-smartsales-workspace', '');
  workspaceBtn.hidden = true;
  const screens = el('details', 'ssai-screens');
  screens.setAttribute('data-smartsales-screens', '');
  screens.hidden = true;
  const screensSummary = el('summary', 'ssai-act', 'All screens');
  const screensMenu = el('div', 'ssai-screens-menu');
  screensMenu.setAttribute('role', 'group');
  screensMenu.setAttribute('aria-label', 'SmartSales AI screens');
  for (const g of HOSTED_GROUPS) {
    const label = el('p', '', g.label);
    screensMenu.append(label);
    for (const v of HOSTED_VIEWS.filter((x) => x.group === g.id)) {
      const b = el('button', '', v.label);
      b.type = 'button';
      b.title = v.help + (v.manager ? ' Needs a manager account in your workspace.' : '');
      b.setAttribute('data-hosted-view', v.id);
      b.addEventListener('click', () => {
        screens.removeAttribute('open');
        const target = hostedUrl(frameOrigin, v.id);
        if (!iframe || !target) return;
        screensMenu.querySelectorAll('[aria-current]').forEach((n) => n.removeAttribute('aria-current'));
        b.setAttribute('aria-current', 'page');
        iframe.src = target;
      });
      screensMenu.append(b);
    }
  }
  screens.append(screensSummary, screensMenu);
  bar.append(spin, status, retry, screens, workspaceBtn, fullscreen);

  // The studio runs on the customer's own OpenAI key (Settings modal). This notice appears only when that key is missing
  // or refused; saving a key in Settings re-syncs automatically.
  const keyNotice = el('div', 'ssai-key');
  keyNotice.setAttribute('data-smartsales-key-notice', '');
  keyNotice.setAttribute('role', 'status');
  const keyText = el('span', '');
  const keyAction = el('button', '', 'Open Settings');
  keyAction.type = 'button';
  keyAction.setAttribute('data-smartsales-open-settings', '');
  keyNotice.append(keyText, keyAction);
  keyNotice.hidden = true;

  const stage = el('div', 'ssai-stage');
  const preview = buildPreview();
  stage.append(preview);
  practice.append(bar, keyNotice, stage);

  // ---- Browser-only panels (Free practice, Local AI, this-device progress, preferences) ----
  const localPanels = {};
  for (const id of LOCAL_TABS) localPanels[id] = { panel: makePanel(id), handle: null, user: '', lock: null };
  let freeContext;
  let freeSearch = '';
  const lockCard = (id) => {
    const card = el('div', 'ssai-lockcard');
    card.setAttribute('data-smartsales-locked', id);
    card.style.cssText = 'margin:auto;max-width:420px;padding:24px;text-align:center;color:#a1a1aa';
    const h = el('h2', '', 'Unlock SmartSales AI');
    h.style.cssText = 'margin:0 0 8px;font-size:18px;color:#fafafa';
    const b = el('button', 'ssai-primary', 'Unlock SmartSales AI');
    b.type = 'button';
    b.addEventListener('click', () => unlock());
    card.append(h, el('p', '', 'Free practice, Local AI and your on-device progress are part of the SmartSales AI plan. The academy and the practice library stay free to read.'), b);
    return card;
  };
  const dropLocal = (id) => {
    const entry = localPanels[id];
    entry.handle?.unmount();
    entry.handle = null;
    entry.mounting = false;
    entry.lock?.remove();
    entry.lock = null;
    entry.panel.replaceChildren();
  };
  async function ensureLocal(id) {
    const entry = localPanels[id];
    if (isLocked(smartsalesAccess(clerkNow()))) {
      if (entry.handle) dropLocal(id);
      if (!entry.lock) {
        entry.lock = lockCard(id);
        entry.panel.append(entry.lock);
      }
      return;
    }
    const user = userIdNow() || 'anonymous';
    if ((entry.handle || entry.mounting) && entry.user === user) return;
    if (entry.handle || entry.lock) dropLocal(id);
    entry.user = user;
    entry.mounting = true;
    const host = el('div');
    host.style.cssText = 'flex:1;min-height:0;position:relative;display:flex;flex-direction:column';
    host.style.overflow = 'hidden';
    entry.panel.append(host);
    try {
      const { mountSmartSalesPanel } = await import('./SmartSales/mountSmartSales.tsx');
      entry.mounting = false;
      if (closed || entry.user !== user || !entry.panel.isConnected) return;
      entry.handle = mountSmartSalesPanel(id, host, {
        customerId: user,
        search: freeSearch,
        context: freeContext,
        onOpenLesson: () => showTab('academy'),
        onPractice: (payload = {}) => requestPractice(practiceContext({ ...payload, source: 'dashboard' })),
        keyState,
        onOpenHosted: (viewId) => openHosted(viewId),
        onOpenApiSettings: () => { openSettings().catch(() => {}); },
        onCheckKey: () => checkAdvancedKey(),
        onRemoveKey: () => removeAdvancedKey(),
      });
    } catch {
      entry.mounting = false;
      host.textContent = 'Could not load this panel. Reload the page to try again.';
    }
  }

  // ---- Academy and practice library (SmartVideo-native, free to read) ----
  const academy = makePanel('academy');
  const library = makePanel('library');
  const academyView = SmartSalesAcademy({
    onPractice: (payload = {}) => {
      const ctx = practiceContext({ source: 'academy', lessonId: payload.lessonId, ...(payload.practice || {}) });
      requestPractice(ctx);
    },
  });
  const libraryView = SmartSalesPracticeLibrary({
    onPractice: (payload = {}) => {
      requestPractice(practiceContext({ source: 'library', ...payload }));
    },
    // The 40 sales scenarios are the same React view OpenHiggsBolt uses, mounted on first use (nothing loads until the customer opens it).
    mountScenarios: async (host) => {
      const { mountSmartSalesPanel } = await import('./SmartSales/mountSmartSales.tsx');
      return mountSmartSalesPanel('scenarios', host, {
        customerId: userIdNow() || 'anonymous',
        onPractice: (payload = {}) => requestPractice(practiceContext({ source: 'library', ...payload })),
      });
    },
  });
  academy.append(academyView);
  library.append(libraryView);

  side.append(brand, tabBar);
  root.append(side, localPanels.free.panel, localPanels.local.panel, practice, academy, library, localPanels.dashboard.panel, localPanels.settings.panel);
  container.appendChild(root);

  // ---- Clerk / frame state machine (mirrors src/components/AgentSDRPage.js) ----
  const params = (() => {
    try {
      return parseLocation(window.location).params || {};
    } catch {
      return {};
    }
  })();
  let pendingContext = practiceContext(params);

  let closed = false;
  let started = false; // set once the page finished wiring, so showTab() may start the hosted app
  let iframe = null;
  let frameOrigin = '';
  let frameKeyToken = '';
  let frameUser = '';
  let inFlight = null;
  let inFlightUser = '';
  let ticket = 0;
  let recent = [];
  let lastKey = '';
  let upgrading = false;
  const clerkNow = () => (typeof window !== 'undefined' ? window.Clerk : undefined);
  const userIdNow = () => clerkNow()?.user?.id || '';

  const setMode = (mode, line) => {
    preview.setMode(mode, line);
    spin.hidden = mode !== 'opening';
    status.textContent = line || (mode === 'opening' ? OPENING_LINE : mode === 'error' ? GENERIC_ERROR : PREVIEW_LINE);
    retry.hidden = mode !== 'error';
  };
  const showPreview = (mode, line) => {
    setMode(mode, line);
    if (!preview.isConnected || preview !== stage.lastChild) stage.appendChild(preview);
  };
  const dropFrame = () => {
    iframe?.remove();
    iframe = null;
    frameLoaded = false;
    syncWorkspace();
    frameOrigin = '';
    frameKeyToken = '';
    frameUser = '';
  };
  const cancelRequest = () => {
    ticket += 1;
    inFlight = null;
    inFlightUser = '';
  };
  const lock = () => {
    cancelRequest();
    dropFrame();
    showPreview('locked');
  };

  const open = async (mine, user) => {
    if (!iframe) showPreview('opening');
    const result = await requestSignInUrl(clerkNow());
    if (closed || mine !== ticket) return;
    if (isLocked(smartsalesAccess(clerkNow()))) {
      lock();
      return;
    }
    if (userIdNow() !== user) {
      cancelRequest();
      dropFrame();
      start();
      return;
    }
    if (result.url) {
      frameOrigin = new URL(result.url).origin;
      frameKeyToken = typeof result.keyToken === 'string' ? result.keyToken : '';
      frameUser = user;
      const url = withContext(result.url, pendingContext);
      if (iframe) {
        iframe.src = url;
        return;
      }
      const frame = document.createElement('iframe');
      frame.title = 'SmartSales AI';
      frame.setAttribute('allow', 'clipboard-write; fullscreen; microphone; autoplay');
      // The pod may be waking from zero: keep the preview on top until the workspace's first page has loaded.
      frame.addEventListener('load', () => {
        if (iframe === frame) {
          preview.remove();
          // The workspace is up: stop saying it is opening.
          spin.hidden = true;
          retry.hidden = true;
          status.textContent = 'Your SmartSales AI workspace';
          frameLoaded = true;
          if (!workspaceTouched) workspaceOn = true; // the hosted app has its own sidebar: one sidebar, not two
          syncWorkspace();
          if (pendingHosted) {
            const next = HOSTED_VIEWS.some((v) => v.id === pendingHosted) ? hostedUrl(frameOrigin, pendingHosted) : '';
            pendingHosted = '';
            if (next) frame.src = next;
          }
        }
        startKeySync();
      }, { once: true });
      frame.src = url;
      iframe = frame;
      stage.insertBefore(frame, stage.firstChild);
      return;
    }
    if (LOCKED_ERRORS.has(result.error)) {
      lock();
      return;
    }
    dropFrame();
    showPreview('error', ERROR_LINES[result.error] || GENERIC_ERROR);
  };
  const start = () => {
    const user = userIdNow();
    if (inFlight && inFlightUser === user) return inFlight;
    if (iframe && frameUser !== user) dropFrame();
    ticket += 1;
    const mine = ticket;
    inFlightUser = user;
    const request = open(mine, user).finally(() => {
      if (inFlight === request) {
        inFlight = null;
        inFlightUser = '';
      }
    });
    inFlight = request;
    return request;
  };
  const evaluate = (force = false) => {
    if (closed) return;
    const clerk = clerkNow();
    const access = smartsalesAccess(clerk);
    const key = `${clerk?.user?.id || ''}|${access}`;
    if (!force && key === lastKey) return;
    lastKey = key;
    if (LOCAL_TABS.has(activeTab)) ensureLocal(activeTab);
    if (isLocked(access)) {
      lock();
      return;
    }
    if (activeTab === 'practice' || iframe) start();
  };

  /** Academy/library → practice: carry the context into the app, or ask for the plan. */
  function requestPractice(context) {
    pendingContext = context;
    // Academy, library and progress start the free practice call (no key, no hosted server). Only the explicit Advanced AI tab and
    // deep links without a briefing start the hosted app.
    if (!context.scenarioId && (context.source === 'academy' || context.source === 'library' || context.source === 'dashboard')) {
      freeContext = context;
      localPanels.free.handle?.update({ context });
      showTab('free');
      return;
    }
    showTab('practice');
    if (isLocked(smartsalesAccess(clerkNow()))) {
      unlock();
      return;
    }
    // A sign-in token is single-use and the iframe's current link has already been redeemed: ask for a fresh one (open()
    // carries pendingContext into it) instead of reloading the old link, which the pod refuses as a replay.
    start();
  }

  async function unlock() {
    if (upgrading) return;
    upgrading = true;
    try {
      const { default: UpgradePrompt } = await import('./UpgradePrompt.js');
      await UpgradePrompt(SMARTSALES_UPGRADE);
    } catch {
      /* the prompt could not load: stay on the preview */
    } finally {
      upgrading = false;
    }
    evaluate(true);
  }

  preview.addEventListener('click', (e) => {
    const target = e.target instanceof Element ? e.target.closest('[data-preview-action]') : null;
    if (!target) return;
    e.preventDefault();
    const mode = preview.dataset.mode;
    if (mode === 'opening') return;
    if (mode === 'error' && target.getAttribute('data-preview-action') === 'retry') {
      start();
      return;
    }
    if (mode === 'locked') unlock();
  });
  keyAction.addEventListener('click', () => { openSettings().catch(() => {}); });
  retry.addEventListener('click', () => start());
  workspaceBtn.addEventListener('click', () => { workspaceTouched = true; workspaceOn = !workspaceOn; syncWorkspace(); });
  document.addEventListener('fullscreenchange', onFullscreenChange);
  fullscreen.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await root.requestFullscreen();
    } catch {
      /* fullscreen refused by the browser: the layout still works */
    }
  });

  // ---- Customer BYOK: push the key from the Settings modal into the pod (per tenant, encrypted), once per session ----
  let keySync = null;
  // Saving or clearing the key in the Settings modal updates what the Settings tab shows (masked form only).
  let stopKeyWatch = null;
  try {
    const watch = apiKeyManager.addListener;
    if (typeof watch === 'function') stopKeyWatch = watch.call(apiKeyManager, () => pushKeyState({ saved: Boolean(savedMask()) }));
  } catch {
    /* an old key manager: the tab refreshes on the next check */
  }
  const pushKeyState = (patch = {}) => {
    keyState = { ...keyState, ...patch };
    localPanels.settings.handle?.update({ keyState });
  };
  const savedMask = () => maskKey(apiKeyManager.getOpenAIKey());
  const applyKeyResult = (result) => {
    const status = result?.status;
    const known = status === 'synced' || status === 'unchanged' ? 'connected'
      : status === 'rejected' ? 'invalid'
        : status === 'no_key' ? 'missing'
          : status === 'unsupported' ? 'unsupported'
            : status === 'removed' ? 'removed'
              : 'error';
    pushKeyState({ status: known, mask: result?.mask || (known === 'connected' ? savedMask() : null), saved: Boolean(savedMask()), busy: '' });
  };
  /** Opens one original screen in the Advanced AI frame, starting Advanced AI first when it is not running. */
  const openHosted = (viewId) => {
    if (!HOSTED_VIEWS.some((v) => v.id === viewId)) return;
    showTab('practice');
    if (iframe && frameLoaded && frameOrigin) {
      iframe.src = hostedUrl(frameOrigin, viewId);
      return;
    }
    pendingHosted = viewId;
    start();
  };
  /** Checking contacts the Advanced AI server (and may start it): only ever on the customer's click. */
  const checkAdvancedKey = async () => {
    pushKeyState({ busy: 'check', message: '' });
    if (!iframe || !frameKeyToken) {
      await start();
      // the frame's first load starts the key sync; wait for it to report
      pushKeyState({ busy: '' });
      return;
    }
    if (keySync) keySync.run();
    else startKeySync();
    pushKeyState({ busy: '' });
  };
  const removeAdvancedKey = async () => {
    if (!frameOrigin || !frameKeyToken) {
      pushKeyState({ message: 'Open Advanced AI once to open your workspace, then remove the key.' });
      return;
    }
    pushKeyState({ busy: 'remove', message: '' });
    const result = await removeSmartSalesKey({ origin: frameOrigin, keyToken: frameKeyToken });
    applyKeyResult(result);
    if (result.status === 'error') pushKeyState({ message: 'Something went wrong. Try again in a moment.' });
  };
  const showKeyNotice = (result) => {
    applyKeyResult(result);
    const message = result?.status === 'no_key'
      ? 'SmartSales AI runs on your OpenAI key. Add it in Settings to practise with a real client.'
      : result?.status === 'rejected'
        ? 'Your saved OpenAI key was refused. Check it in Settings.'
        : '';
    keyText.textContent = message;
    keyNotice.hidden = !message;
    keyNotice.dataset.show = message ? '1' : '0';
    keyAction.textContent = result?.status === 'rejected' ? 'Check the key' : 'Add your key';
  };
  async function openSettings() {
    if (document.querySelector('[data-api-keys-modal]')) return;
    const { SettingsModal } = await import('./SettingsModal.js');
    document.body.appendChild(SettingsModal());
  }
  function startKeySync() {
    if (closed || keySync || !frameOrigin || !frameKeyToken) return;
    keySync = installSmartSalesKeySync({ origin: frameOrigin, keyToken: frameKeyToken, onResult: showKeyNotice });
    keySync.run();
  }

  const onMessage = (e) => {
    if (!iframe || e.source !== iframe.contentWindow || e.origin !== frameOrigin || e.data?.type !== 'smartsales:reauth') return;
    const t = Date.now();
    recent = recent.filter((x) => t - x < 60_000);
    if (recent.length >= 3) {
      dropFrame();
      showPreview('error', 'SmartSales AI did not accept the sign-in.');
      return;
    }
    recent.push(t);
    start();
  };
  window.addEventListener('message', onMessage);

  let stopListening = null;
  const listen = (clerk) => {
    if (closed || stopListening || typeof clerk?.addListener !== 'function') return;
    try {
      const stop = clerk.addListener(() => evaluate());
      stopListening = typeof stop === 'function' ? stop : () => {};
    } catch {
      /* an old Clerk: Retry still checks again */
    }
  };

  // Deep link: open the tab the link asked for before Clerk answers. A practice link whose business has a saved briefing, and the
  // objections / pitch links, open the free practice with that briefing; a plain practice link still starts Advanced AI.
  freeSearch = new URLSearchParams(Object.entries(params).filter(([, v]) => typeof v === 'string')).toString();
  const briefingName = String(params.businessName || '').toLowerCase();
  const savedBriefing = (() => { try { return peekBriefing(); } catch { return null; } })();
  const hasBriefing = Boolean(savedBriefing && briefingName && savedBriefing.businessName.toLowerCase() === briefingName);
  if (params.intent === 'objections' || params.intent === 'pitch' || (params.intent === 'practice' && hasBriefing)) showTab('free');
  else if (params.intent === 'practice') showTab('practice');
  else if (params.intent === 'academy' || params.intent === 'lesson') showTab('academy');
  else if (params.intent === 'industry' || params.intent === 'library') showTab('library');
  else if (params.intent === 'progress' || params.intent === 'dashboard') showTab('dashboard');
  else showTab('free');

  started = true;
  evaluate();
  if (activeTab === 'practice') start();
  listen(clerkNow());
  if (!clerkNow()?.loaded) {
    import('../lib/clerkInit.js')
      .then((m) => m.ensureClerkLoaded())
      .catch(() => null)
      .then((clerk) => {
        if (closed) return;
        listen(clerk || clerkNow());
        evaluate();
      });
  }

  container.cleanup = () => {
    closed = true;
    stopHelp();
    keySync?.stop();
    keySync = null;
    try { stopKeyWatch?.(); } catch { /* already gone */ }
    stopKeyWatch = null;
    window.removeEventListener('message', onMessage);
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    try {
      stopListening?.();
    } catch {
      /* already gone */
    }
    stopListening = null;
    for (const id of LOCAL_TABS) localPanels[id].handle?.unmount();
  };

  return container;
}

export default SmartSalesPage;
