// SmartAgentSDR (upstream: AgentSDR) — AI sales development platform (lead database, enrichment, email / LinkedIn / WhatsApp outreach, AI CRM).
//
// Hosts the vendored upstream app (apps/agentsdr, MIT) in an iframe. AgentSDR is a full Next.js + Postgres server with root-relative URLs, so
// it cannot live under a path of this site: it runs on its own origin (a subdomain of smartvid.app, same site as this page so its session
// cookie works inside the frame). See docs/AGENTSDR_DEPLOYMENT.md.
//
// There is NO sign-in page. Everyone sees the app:
//   - Visitors and people who have not bought it get a locked preview of the real app (same layout, sample data). Any action in it opens
//     the shared UpgradePrompt, which signs them in with their SmartVideo (Clerk) account and lets them buy.
//   - Buyers (the Clerk Billing feature `smartagentsdr`, or legacy access) see the same preview for the few seconds it takes to fetch their
//     sign-in and wake the pod, then their own workspace replaces it. netlify/functions/smartagentsdr-session.js makes the real check (Clerk
//     session, purchase, verified email) and returns a URL carrying a 60-second signed token; the pod signs them in to their own workspace.
//   - Signing in or buying later (Clerk listener, or closing the UpgradePrompt) moves them to the real app without a reload. When the
//     workspace session ends, the frame asks this page for a new sign-in.
import { mountStudioChrome } from '../lib/studioChrome.js';
import { createEditorBanner, demoteBannerHeading } from '../lib/thumbnails.js';

// The preview needs nothing from Clerk and the page follows Clerk when it arrives, so the first page load can show it without
// waiting for Clerk (see appOpensBeforeClerk in lib/router.js, PR #460).
export const opensBeforeClerk = true;

export const AGENTSDR_FEATURE = 'smartagentsdr';
// SmartAgentSDR is its own product (owner decision, 2026-12-04): SmartVideo full access does not include it, and buyers bring
// their own Unipile, Google Workspace and enrichment accounts.
export const AGENTSDR_UPGRADE = {
  feature: 'SmartAgentSDR',
  title: 'Unlock SmartAgentSDR',
  pitch: 'You can look around freely. SmartAgentSDR is sold on its own, separate from SmartVideo full access: pick the SmartAgentSDR plan below. After you buy, you connect your own Unipile (LinkedIn and WhatsApp), Google Workspace and enrichment accounts in its Settings.',
};
export const HELP_URL = '/smartagentsdr-help/';
const SESSION_ENDPOINT = '/.netlify/functions/smartagentsdr-session';
const PREVIEW_LINE = 'Preview — unlock SmartAgentSDR to use it';
const OPENING_LINE = 'Opening your SmartAgentSDR workspace…';
// Server answers that mean "this person has not bought it (or is not signed in)": show the locked preview.
const LOCKED_ERRORS = new Set(['signed_out', 'not_signed_in', 'not_entitled']);
const ERROR_LINES = {
  email_not_verified: 'Confirm your email address in your SmartVideo account to open your workspace.',
  not_configured: 'SmartAgentSDR is not set up on this site yet.',
};
const GENERIC_ERROR = 'Could not open your SmartAgentSDR workspace.';

/**
 * What the browser can tell about access, from Clerk alone: 'signed_out', 'locked' (signed in, not bought), 'buyer', or 'unknown' (a
 * Clerk too old to answer checkAuthorization: ask the server). The server decides in the end; this only avoids asking it for people who
 * plainly have not bought it.
 */
export function agentsdrAccess(clerk) {
  if (!clerk?.user || !clerk?.session) return 'signed_out';
  if (clerk.user.publicMetadata?.legacy_access === true) return 'buyer';
  if (typeof clerk.session.checkAuthorization !== 'function') return 'unknown';
  try { return clerk.session.checkAuthorization({ feature: AGENTSDR_FEATURE }) === true ? 'buyer' : 'locked'; } catch { return 'locked'; }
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

// ---- The locked preview ---------------------------------------------------------------------------------------------------------------
// A static copy of the app's Leads page, with the section names of the real side menu (apps/agentsdr/src/components/nav/navConfig.ts)
// and made-up sample rows. Nothing in it does anything by itself: the page decides what a click means (UpgradePrompt, or nothing while a
// buyer's workspace opens).

const STYLE = `
.asdr{position:absolute;inset:0;display:flex;flex-direction:column;background:#09090b;color:#fafafa;font-family:Inter,system-ui,sans-serif;font-size:14px;overflow:hidden}
.asdr button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;text-align:left;padding:0}
.asdr-bar{display:flex;align-items:center;gap:10px;padding:7px 16px;border-bottom:1px solid #1f1f23;background:#0c0c0e;font-size:12.5px;color:#a1a1aa;flex-wrap:wrap}
.asdr-bar [data-agentsdr-status]{flex:1;min-width:0}
.asdr .asdr-act{padding:4px 12px;border:1px solid #d9ff00;border-radius:8px;color:#d9ff00;font-weight:600;font-size:12.5px}
.asdr-spin{width:10px;height:10px;border:2px solid #3f3f46;border-top-color:#d9ff00;border-radius:50%;animation:asdr-spin 0.9s linear infinite}
@keyframes asdr-spin{to{transform:rotate(360deg)}}
.asdr-body{flex:1;min-height:0;display:flex}
.asdr-side{width:236px;flex-shrink:0;border-right:1px solid #1f1f23;display:flex;flex-direction:column;padding:12px;gap:2px;overflow-y:auto}
.asdr-brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:16px;padding:4px 4px 12px}
.asdr-logo{width:28px;height:28px;border-radius:8px;background:#4f46e5;display:inline-flex;align-items:center;justify-content:center;font-size:12px;flex-shrink:0}
.asdr .asdr-search{display:flex;align-items:center;gap:8px;border:1px solid #27272a;border-radius:10px;padding:7px 10px;color:#71717a;margin-bottom:10px;width:100%}
.asdr-search kbd{margin-left:auto;font-size:11px;border:1px solid #27272a;border-radius:4px;padding:0 4px}
.asdr-sec{font-size:12px;color:#71717a;padding:12px 8px 4px}
.asdr .asdr-nav{display:flex;align-items:center;gap:10px;width:100%;padding:7px 8px;border-radius:8px;color:#d4d4d8}
.asdr .asdr-nav:hover{background:#18181b}
.asdr .asdr-nav.on{background:#18181b;color:#fff;font-weight:600}
.asdr-dot{width:16px;height:16px;border-radius:4px;flex-shrink:0;border:1px solid #3f3f46}
.asdr-count{margin-left:auto;font-size:11px;color:#a1a1aa;border:1px solid #27272a;border-radius:6px;padding:0 6px}
.asdr-chev{margin-left:auto;color:#52525b}
.asdr-foot{margin-top:auto;border-top:1px solid #1f1f23;padding-top:8px}
.asdr .asdr-ws{display:flex;align-items:center;gap:10px;margin-top:8px;border:1px solid #27272a;border-radius:12px;padding:8px;width:100%}
.asdr-ws small{display:block;color:#a1a1aa;font-size:12px}
.asdr-main{flex:1;min-width:0;overflow:auto;padding:24px 28px}
.asdr-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px}
.asdr-head h1{margin:0;font-size:24px;font-weight:700}
.asdr-head p{margin:4px 0 0;color:#a1a1aa}
.asdr .asdr-primary{border:1px solid #d9ff00;color:#d9ff00;border-radius:8px;padding:8px 14px;font-weight:600;white-space:nowrap}
.asdr-tabs{display:flex;gap:20px;border-bottom:1px solid #27272a;margin:20px 0 16px}
.asdr .asdr-tabs button{padding:8px 2px;color:#a1a1aa}
.asdr .asdr-tabs button.on{color:#fff;border-bottom:2px solid #d9ff00}
.asdr-card{border:1px solid #27272a;border-radius:14px;overflow:hidden}
.asdr-cardhead{display:flex;align-items:center;gap:10px;padding:14px 16px}
.asdr-cardhead strong{display:block}
.asdr-cardhead small{color:#a1a1aa}
.asdr .asdr-find{margin-left:auto;border:1px solid #27272a;border-radius:8px;padding:7px 12px;color:#71717a;min-width:180px}
.asdr .asdr-filter{border:1px solid #27272a;border-radius:8px;padding:7px 12px}
.asdr table{width:100%;border-collapse:collapse}
.asdr th{text-align:left;font-weight:500;color:#a1a1aa;background:#111113;padding:10px 16px;font-size:13px}
.asdr td{padding:10px 16px;border-top:1px solid #18181b;vertical-align:middle}
.asdr tr.asdr-row{cursor:pointer}
.asdr tr.asdr-row:hover td{background:#111113}
.asdr td small{display:block;color:#a1a1aa;font-size:12px}
.asdr-av{width:30px;height:30px;border-radius:50%;background:#27272a;display:inline-flex;align-items:center;justify-content:center;font-size:11px;color:#d4d4d8;margin-right:10px;flex-shrink:0}
.asdr-who{display:flex;align-items:center}
.asdr-reach{display:flex;gap:8px}
.asdr-reach i{width:12px;height:12px;border-radius:3px;display:inline-block}
.asdr-pill{display:inline-block;font-size:12px;border-radius:6px;padding:1px 8px;border:1px solid}
.asdr-pill.g{color:#4ade80;border-color:#166534;background:#052e16}
.asdr-pill.r{color:#f87171;border-color:#7f1d1d;background:#2a0a0a}
.asdr-pill.o{color:#fb923c;border-color:#7c2d12;background:#2a1205}
@media (max-width:760px){.asdr-side{display:none}.asdr-hide-sm{display:none}.asdr-main{padding:16px}.asdr .asdr-find{display:none}}
`;

const NAV = [
  [null, [['Analytics']]],
  ['CRM', [['Action required', { count: 12 }], ['Funnel', { group: true }], ['Leads', { on: true }], ['Meetings'], ['Sequences']]],
  ['Outreach', [['Email', { group: true, color: '#f97316' }], ['LinkedIn', { group: true, color: '#3b82f6' }], ['WhatsApp', { group: true, color: '#22c55e' }]]],
  ['Data', [['Tables'], ['Prospecting', { group: true }]]],
];
const FOOTER = [['Developers', { group: true }], ['Settings'], ['Help']];
// Made-up people and companies (sample data only).
const ROWS = [
  ['Maya Ellison', 'Head of Growth', 'Brightline', 'brightline.example', 'Series B founders · Q4', 'g', 'Interested · Trial requested', 'AI change · Action required'],
  ['Omar Haddad', 'Head of Demand Generation', 'Northwind', 'northwind.example', 'Series B founders · Q4', 'r', 'Not interested · Not right now', 'Due Dec 3'],
  ['Liam Novak', 'SDR Manager', 'Kestrel Pay', 'kestrelpay.example', 'Series B founders · Q4', 'g', 'Interested · Information requested', 'AI change · Due Dec 3'],
  ['Ryan Holloway', 'Chief Operating Officer', 'Fernway', 'fernway.example', 'RevOps leaders · US', 'g', 'Interested · Meeting no-show', ''],
  ['Diego Ortiz', 'Revenue Operations Manager', 'Lumen Labs', 'lumenlabs.example', 'RevOps leaders · US', 'g', 'Interested · Meeting done', 'Next action Dec 7'],
  ['Alina Esposito', 'Co-founder', 'Quillstack', 'quillstack.example', 'Series B founders · Q4', 'o', 'Other · Left company', ''],
  ['Hannah Berg', 'Director of Business Development', 'Tidewater', 'tidewater.example', 'Series B founders · Q4', 'o', 'Other · Out of office', ''],
  ['Nadia Kapoor', 'SDR Manager', 'Orbitly', 'orbitly.example', 'RevOps leaders · US', 'r', 'Not interested · Not right now', 'Next action Dec 31'],
];

// Hover help for the preview's controls, shown by the shared layer (components/studio/tooltipLayer.js). The real workspace has its own
// tooltips (apps/agentsdr/host/overlay/src/components/help).
const HELP = {
  unlock: 'See the plans and open your own SmartAgentSDR workspace.',
  Search: 'Jump to any page or action.',
  Analytics: 'Sends, opens, replies and meetings over time across every channel. Pick a date range and channel to see what is working.',
  'Action required': 'Your to-do queue: replies to review, AI drafts to approve and tasks that are due. Nothing drafted is sent until you approve it.',
  Funnel: 'Every deal in stage columns. Drag a card to move a lead along. Filter by stage and save your own views.',
  Leads: 'Your people and companies, imported from CSV or Excel or added by hand. Open a person to see every message with them.',
  Meetings: 'Booked and recorded meetings from Google Calendar and Fathom. See recordings and notes beside each lead.',
  Sequences: 'Timed follow-up steps that stop when the lead replies. Write the steps once, then assign them to a stage.',
  Email: 'Email campaigns, and one inbox for replies from all your mailboxes. Needs a connected Google Workspace mailbox.',
  LinkedIn: 'Connection requests and messages from your LinkedIn account. Needs an account connected through Unipile.',
  WhatsApp: 'WhatsApp message and call campaigns. Needs a linked number.',
  Tables: 'Spreadsheet-style tables with AI columns that fill in missing details. You supply the data provider keys.',
  Prospecting: 'Check and score company websites against your criteria. Then find contacts at the sites that qualify.',
  Developers: 'LinkedIn connections, job history and webhooks. Use it to check LinkedIn activity.',
  Settings: 'Mailboxes, accounts, sending limits, AI and your knowledge base. Set these up before your first campaign.',
  Help: 'Instructions for every part of SmartAgentSDR.',
  Workspace: 'Your own private workspace. No one else sees your leads.',
  'Import people': 'Add people from a CSV or Excel file.',
  People: 'Everyone you can reach, one row each.',
  Companies: 'The same people grouped by employer.',
  'Search people': 'Find a person by name or company.',
  Filter: 'Show only the rows that match your conditions.',
};

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
const btn = (cls, text, action) => {
  const b = el('button', cls, text);
  b.type = 'button';
  b.setAttribute('data-preview-action', action || text);
  const help = HELP[action || text];
  if (help) { b.dataset.helpText = help; b.dataset.helpName = action === 'unlock' ? 'Unlock' : action || text; }
  return b;
};
const initials = (name) => name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();

function navRow(label, opts = {}) {
  const b = btn(`asdr-nav${opts.on ? ' on' : ''}`, undefined, label);
  const dot = el('span', 'asdr-dot');
  if (opts.color) { dot.style.background = opts.color; dot.style.borderColor = opts.color; }
  b.append(dot, el('span', '', label));
  if (opts.count) b.append(el('span', 'asdr-count', String(opts.count)));
  else if (opts.group) b.append(el('span', 'asdr-chev', '›'));
  return b;
}

function buildPreview() {
  const root = el('div', 'asdr');
  root.setAttribute('data-agentsdr-preview', '');
  root.append(el('style', '', STYLE));

  const bar = el('div', 'asdr-bar');
  const spin = el('span', 'asdr-spin');
  const status = el('span', '', PREVIEW_LINE);
  status.setAttribute('data-agentsdr-status', '');
  status.setAttribute('role', 'status');
  const action = btn('asdr-act', 'Unlock', 'unlock');
  bar.append(spin, status, action);

  const side = el('nav', 'asdr-side');
  side.setAttribute('aria-label', 'SmartAgentSDR preview menu');
  const brand = el('div', 'asdr-brand');
  brand.append(el('span', 'asdr-logo', 'AI'), el('span', '', 'SmartAgentSDR'));
  const search = btn('asdr-search', undefined, 'Search');
  search.append(el('span', '', 'Search or jump to…'), el('kbd', '', '⌘K'));
  side.append(brand, search);
  for (const [section, items] of NAV) {
    if (section) side.append(el('div', 'asdr-sec', section));
    for (const [label, opts] of items) side.append(navRow(label, opts));
  }
  const foot = el('div', 'asdr-foot');
  for (const [label, opts] of FOOTER) foot.append(navRow(label, opts));
  const ws = btn('asdr-ws', undefined, 'Workspace');
  const wsText = el('span');
  wsText.append(el('span', '', 'Your workspace'), el('small', '', 'Sample data'));
  ws.append(el('span', 'asdr-logo', 'W'), wsText);
  foot.append(ws);
  side.append(foot);

  const main = el('main', 'asdr-main');
  const head = el('div', 'asdr-head');
  const words = el('div');
  words.append(el('h1', '', 'Leads'), el('p', '', 'Every person and company you can reach, with their outreach and CRM state.'));
  head.append(words, btn('asdr-primary', 'Import people'));
  const tabs = el('div', 'asdr-tabs');
  tabs.append(btn('on', 'People'), btn('', 'Companies'));

  const card = el('div', 'asdr-card');
  const cardHead = el('div', 'asdr-cardhead');
  const title = el('div');
  title.append(el('strong', '', 'People'), el('small', '', '700 people'));
  cardHead.append(title, btn('asdr-find', 'Search people…', 'Search people'), btn('asdr-filter', 'Filter'));
  const table = el('table');
  const thead = el('thead');
  const hr = el('tr');
  [['Name'], ['Company'], ['Reach', 'asdr-hide-sm'], ['Outreach', 'asdr-hide-sm'], ['CRM']].forEach(([t, c]) => hr.append(el('th', c, t)));
  thead.append(hr);
  const tbody = el('tbody');
  for (const [name, role, company, domain, campaign, tone, crm, next] of ROWS) {
    const tr = el('tr', 'asdr-row');
    tr.setAttribute('data-preview-action', `Open ${name}`);
    tr.dataset.helpText = 'See this person’s details and history.';
    tr.dataset.helpName = name;
    const who = el('td');
    const whoWrap = el('div', 'asdr-who');
    const whoText = el('div');
    whoText.append(el('span', '', name), el('small', '', role));
    whoWrap.append(el('span', 'asdr-av', initials(name)), whoText);
    who.append(whoWrap);
    const co = el('td');
    co.append(el('span', '', company), el('small', '', domain));
    const reach = el('td', 'asdr-hide-sm');
    const icons = el('div', 'asdr-reach');
    for (const c of ['#f97316', '#3b82f6', '#52525b']) { const i = el('i'); i.style.background = c; icons.append(i); }
    reach.append(icons);
    const out = el('td', 'asdr-hide-sm', campaign);
    const crmCell = el('td');
    crmCell.append(el('span', `asdr-pill ${tone}`, crm));
    if (next) crmCell.append(el('small', '', next));
    tr.append(who, co, reach, out, crmCell);
    tbody.append(tr);
  }
  table.append(thead, tbody);
  card.append(cardHead, table);
  main.append(head, tabs, card);

  const body = el('div', 'asdr-body');
  body.append(side, main);
  root.append(bar, body);

  /** mode: 'locked' (visitor / not bought), 'opening' (a buyer's workspace is on its way), 'error' (a buyer's workspace did not open). */
  root.setMode = (mode, line) => {
    root.dataset.mode = mode;
    spin.hidden = mode !== 'opening';
    status.textContent = line || (mode === 'opening' ? OPENING_LINE : mode === 'error' ? GENERIC_ERROR : PREVIEW_LINE);
    action.hidden = mode === 'opening';
    action.textContent = mode === 'error' ? 'Retry' : 'Unlock';
    action.setAttribute('data-preview-action', mode === 'error' ? 'retry' : 'unlock');
    action.dataset.helpName = action.textContent;
    action.dataset.helpText = mode === 'error' ? 'Try opening your workspace again.' : HELP.unlock;
  };
  root.setMode('locked');
  return root;
}

// ---- The page -------------------------------------------------------------------------------------------------------------------------

export function AgentSDRPage() {
  const container = document.createElement('div');
  container.className = 'w-full h-full flex flex-col overflow-hidden bg-app-bg';
  mountStudioChrome(container, { currentRoute: 'agentsdr' });
  // The preview has its own h1 ("Leads"), so the banner's title is not a second one.
  container.appendChild(demoteBannerHeading(createEditorBanner('agentsdr', 'SmartAgentSDR', 'AI sales development: leads, enrichment and outreach')));

  // Help: the rebranded AgentSDR documentation (apps/smartagentsdr-help, built to public/smartagentsdr-help), open to everyone.
  const helpBar = document.createElement('div');
  helpBar.style.cssText = 'flex:none;display:flex;justify-content:flex-end;align-items:center;gap:12px;padding:6px 14px;background:#09090b;border-bottom:1px solid #27272a;font-size:13px;';
  const helpLink = document.createElement('a');
  helpLink.href = HELP_URL;
  helpLink.target = '_blank';
  helpLink.rel = 'noopener';
  helpLink.textContent = 'SmartAgentSDR Help';
  helpLink.setAttribute('data-agentsdr-help', '');
  helpLink.style.cssText = 'color:#d9ff00;text-decoration:none;font-weight:600;';
  helpBar.append(helpLink);
  container.appendChild(helpBar);

  // The preview and (for a buyer) the frame share one stage; the frame sits under the preview until its first page has loaded.
  const stage = document.createElement('div');
  stage.style.cssText = 'flex:1;min-height:0;position:relative;background:#09090b;';
  container.appendChild(stage);
  const preview = buildPreview();
  stage.appendChild(preview);

  let closed = false;
  let iframe = null;
  let frameOrigin = '';
  let frameUser = ''; // the Clerk user whose workspace the frame shows
  let inFlight = null;
  let inFlightUser = '';
  let ticket = 0; // only the newest sign-in request may open the frame
  let recent = [];
  let lastKey = '';
  let upgrading = false;
  const clerkNow = () => (typeof window !== 'undefined' ? window.Clerk : undefined);

  const showPreview = (mode, line) => {
    preview.setMode(mode, line);
    if (!preview.isConnected || preview !== stage.lastChild) stage.appendChild(preview);
  };
  const dropFrame = () => {
    iframe?.remove();
    iframe = null;
    frameOrigin = '';
    frameUser = '';
  };
  const userIdNow = () => clerkNow()?.user?.id || '';
  // Forget any request still on its way, so its answer cannot open a workspace for whoever is signed in by then.
  const cancelRequest = () => { ticket += 1; inFlight = null; inFlightUser = ''; };
  const lock = () => { cancelRequest(); dropFrame(); showPreview('locked'); };

  const open = async (mine, user) => {
    if (!iframe) showPreview('opening');
    const result = await requestSignInUrl(clerkNow());
    // A newer request (another user, a retry, a sign-out) has taken over: this answer belongs to nobody now.
    if (closed || mine !== ticket) return;
    // Signed out (or lost the purchase) while we were asking: back to the preview.
    if (isLocked(agentsdrAccess(clerkNow()))) { lock(); return; }
    // Someone else signed in while we were asking: never show them this workspace; ask again for them.
    if (userIdNow() !== user) { cancelRequest(); dropFrame(); start(); return; }
    if (result.url) {
      frameOrigin = new URL(result.url).origin;
      frameUser = user;
      if (iframe) { iframe.src = result.url; return; }
      const frame = document.createElement('iframe');
      frame.title = 'SmartAgentSDR';
      frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:none;background:#09090b;display:block;';
      // Own origin; clipboard (copy buttons), fullscreen, and the microphone for voice rehearsal and calls.
      frame.setAttribute('allow', 'clipboard-write; fullscreen; microphone');
      // The pod may be waking from zero: keep the preview on top until the workspace's first page has loaded, then swap.
      frame.addEventListener('load', () => { if (iframe === frame) preview.remove(); }, { once: true });
      frame.src = result.url;
      iframe = frame;
      stage.insertBefore(frame, stage.firstChild);
      return;
    }
    if (LOCKED_ERRORS.has(result.error)) { lock(); return; }
    // A buyer whose workspace did not open: keep the preview, with a small note and Retry.
    dropFrame();
    showPreview('error', ERROR_LINES[result.error] || GENERIC_ERROR);
  };
  const start = () => {
    const user = userIdNow();
    if (inFlight && inFlightUser === user) return inFlight;
    // A frame left from another account goes before anything is asked for this one.
    if (iframe && frameUser !== user) dropFrame();
    ticket += 1;
    const mine = ticket;
    inFlightUser = user;
    const request = open(mine, user).finally(() => { if (inFlight === request) { inFlight = null; inFlightUser = ''; } });
    inFlight = request;
    return request;
  };

  /** Looks at Clerk and moves between the preview and the workspace. `force` asks again even if nothing seems to have changed. */
  const evaluate = (force = false) => {
    if (closed) return;
    const clerk = clerkNow();
    const access = agentsdrAccess(clerk);
    const key = `${clerk?.user?.id || ''}|${access}`;
    if (!force && key === lastKey) return;
    lastKey = key;
    if (isLocked(access)) { lock(); return; }
    start();
  };

  async function unlock() {
    if (upgrading) return;
    upgrading = true;
    try {
      const { default: UpgradePrompt } = await import('./UpgradePrompt.js');
      await UpgradePrompt(AGENTSDR_UPGRADE);
    } catch {
      /* the prompt could not load: stay on the preview */
    } finally {
      upgrading = false;
    }
    // A sign-in or purchase made in the prompt: look again (the prompt has already reloaded the session).
    evaluate(true);
  }

  preview.addEventListener('click', (e) => {
    const target = e.target instanceof Element ? e.target.closest('[data-preview-action]') : null;
    if (!target) return;
    e.preventDefault();
    const mode = preview.dataset.mode;
    if (mode === 'error') { if (target.getAttribute('data-preview-action') === 'retry') start(); return; }
    if (mode === 'locked') unlock();
    // 'opening': the workspace is on its way; the preview does nothing meanwhile.
  });

  // The frame's own pages say "ask SmartVideo for a new sign-in" when its session has ended. Only that frame, from the pod's origin, and at most
  // 3 times a minute, so a broken setup cannot loop.
  const onMessage = (e) => {
    if (!iframe || e.source !== iframe.contentWindow || e.origin !== frameOrigin || e.data?.type !== 'smartagentsdr:reauth') return;
    const t = Date.now();
    recent = recent.filter((x) => t - x < 60_000);
    if (recent.length >= 3) { dropFrame(); showPreview('error', 'SmartAgentSDR did not accept the sign-in.'); return; }
    recent.push(t);
    start();
  };
  window.addEventListener('message', onMessage);

  // Clerk: decide now with what is loaded, then follow sign-ins, sign-outs and purchases without a reload.
  let stopListening = null;
  const listen = (clerk) => {
    if (closed || stopListening || typeof clerk?.addListener !== 'function') return;
    try {
      const stop = clerk.addListener(() => evaluate());
      stopListening = typeof stop === 'function' ? stop : () => {};
    } catch { /* an old Clerk: the UpgradePrompt and Retry still check again */ }
  };
  evaluate();
  listen(clerkNow());
  if (!clerkNow()?.loaded) {
    import('../lib/clerkInit.js')
      .then((m) => m.ensureClerkLoaded())
      .catch(() => null)
      .then((clerk) => { if (closed) return; listen(clerk || clerkNow()); evaluate(); });
  }

  container.cleanup = () => {
    closed = true;
    window.removeEventListener('message', onMessage);
    try { stopListening?.(); } catch { /* already gone */ }
    stopListening = null;
  };

  return container;
}

export default AgentSDRPage;
