// ChatCut (upstream: OpenChatCut) — an AI video editor with a timeline, an agent chat and MCP tools.
//
// Hosts the vendored editor (apps/video-agent-studio, AGPL-3.0-or-later) in an iframe on its own origin (a subdomain of smartvid.app, so its
// session cookie works inside the frame). OpenChatCut is a single-user, local-first editor with root-relative URLs, so it cannot live under a
// path of this site and cannot be shared: a small supervisor on Beam (apps/video-agent-studio/beam) gives every signed-in person a private
// editor with their own projects, settings and saved keys. See docs/CHATCUT_DEPLOYMENT.md.
//
// There is no sign-in page of its own. The page asks netlify/functions/chatcut-session.js for a URL carrying a 60-second signed token; that
// function makes the real check (Clerk session, SmartVideo full access, verified email). Everyone else sees a short card instead of the editor.
//   - Signed out or without access: a card with a button that opens the shared UpgradePrompt (it signs people in and lets them buy).
//   - Signing in or buying later (Clerk listener, or closing the UpgradePrompt) opens the editor without a reload.
//   - When the editor's 8-hour session ends, its frame asks this page for a new sign-in.
import { mountStudioChrome } from '../lib/studioChrome.js';
import { createEditorBanner } from '../lib/thumbnails.js';

export const CHATCUT_UPGRADE = {
  feature: 'ChatCut',
  title: 'Unlock ChatCut',
  pitch: 'ChatCut is included with SmartVideo full access. Sign in, or add full access below, and your own private editor opens right here.',
};
export const SOURCE_URL = 'https://github.com/deangilmoreremix/remix-new-editor/tree/develop/apps/video-agent-studio';
const SESSION_ENDPOINT = '/.netlify/functions/chatcut-session';
const OPENING_LINE = 'Opening your private ChatCut editor… the first start can take up to a minute.';
const LOCKED_LINE = 'ChatCut opens with your SmartVideo account. Sign in, or add full access, to open your own private editor.';
// Server answers that mean "not signed in, or no access": show the card with the Unlock button.
const LOCKED_ERRORS = new Set(['signed_out', 'not_signed_in', 'not_entitled']);
const ERROR_LINES = {
  email_not_verified: 'Confirm your email address in your SmartVideo account to open ChatCut.',
  not_configured: 'ChatCut is not set up on this site yet.',
  clerk_unavailable: 'Could not check your account just now. Try again in a moment.',
  busy: 'All ChatCut workspaces are in use right now. Try again in a minute.',
};
const GENERIC_ERROR = 'Could not open your ChatCut editor.';

/** Asks the server for a signed sign-in URL. Resolves to { url } or { error } (a server error code, or something unexpected). */
export async function requestSignInUrl(clerk, fetchImpl = globalThis.fetch) {
  if (!clerk?.user || !clerk?.session) return { error: 'signed_out' };
  try {
    const token = await clerk.session.getToken();
    const res = await fetchImpl(SESSION_ENDPOINT, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    const body = await res.json().catch(() => ({}));
    if (res.ok && typeof body.url === 'string') return { url: body.url };
    return { error: body.error || `http_${res.status}` };
  } catch {
    return { error: 'network' };
  }
}

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

/** The card shown instead of the editor: a status line, a spinner while opening, and one button (Unlock, or Retry after an error). */
function buildCard() {
  const root = el('div', 'absolute inset-0 flex items-center justify-center p-6 bg-[#09090b] text-zinc-100');
  root.setAttribute('data-chatcut-card', '');
  const box = el('div', 'flex max-w-md flex-col items-center gap-4 text-center');
  const spin = el('span', 'h-5 w-5 animate-spin rounded-full border-2 border-zinc-700 border-t-[#d9ff00]');
  const status = el('p', 'text-sm text-zinc-300');
  status.setAttribute('role', 'status');
  status.setAttribute('data-chatcut-status', '');
  const action = el('button', 'rounded-lg border border-[#d9ff00] px-4 py-2 text-sm font-semibold text-[#d9ff00]');
  action.type = 'button';
  box.append(spin, status, action);
  root.appendChild(box);
  root.setMode = (mode, line) => {
    root.dataset.mode = mode;
    spin.hidden = mode !== 'opening';
    status.textContent = line || (mode === 'opening' ? OPENING_LINE : mode === 'error' ? GENERIC_ERROR : LOCKED_LINE);
    action.hidden = mode === 'opening';
    action.textContent = mode === 'error' ? 'Retry' : 'Unlock';
    action.setAttribute('data-chatcut-action', mode === 'error' ? 'retry' : 'unlock');
  };
  root.action = action;
  root.setMode('locked');
  return root;
}

export function ChatCutPage() {
  const container = document.createElement('div');
  container.className = 'w-full h-full flex flex-col overflow-hidden bg-app-bg';
  mountStudioChrome(container, { currentRoute: 'chatcut' });
  container.appendChild(createEditorBanner('chatcut', 'ChatCut', 'An AI video editor with a timeline, an agent and your own private workspace'));

  // OpenChatCut is AGPL-3.0-or-later: people who use it over the network are offered the source it runs.
  const sourceBar = el('div', 'flex-none flex justify-end gap-3 px-4 py-1.5 text-xs bg-[#09090b] border-b border-zinc-800');
  const sourceLink = el('a', 'font-semibold text-[#d9ff00]', 'Source code (AGPL-3.0)');
  sourceLink.href = SOURCE_URL;
  sourceLink.target = '_blank';
  sourceLink.rel = 'noopener';
  sourceLink.setAttribute('data-chatcut-source', '');
  sourceBar.appendChild(sourceLink);
  container.appendChild(sourceBar);

  const stage = el('div', 'flex-1 min-h-0 relative bg-[#09090b]');
  container.appendChild(stage);
  const card = buildCard();
  stage.appendChild(card);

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
  const userIdNow = () => clerkNow()?.user?.id || '';

  const showCard = (mode, line) => {
    card.setMode(mode, line);
    if (!card.isConnected) stage.appendChild(card);
  };
  const dropFrame = () => {
    iframe?.remove();
    iframe = null;
    frameOrigin = '';
    frameUser = '';
  };
  // Forget any request still on its way, so its answer cannot open a workspace for whoever is signed in by then.
  const cancelRequest = () => { ticket += 1; inFlight = null; inFlightUser = ''; };
  const lock = () => { cancelRequest(); dropFrame(); showCard('locked'); };

  const open = async (mine, user) => {
    if (!iframe) showCard('opening');
    const result = await requestSignInUrl(clerkNow());
    // A newer request (another user, a retry, a sign-out) has taken over: this answer belongs to nobody now.
    if (closed || mine !== ticket) return;
    // Someone else signed in while we were asking: never show them this workspace; ask again for them.
    if (userIdNow() !== user) { cancelRequest(); dropFrame(); if (userIdNow()) start(); else lock(); return; }
    if (result.url) {
      frameOrigin = new URL(result.url).origin;
      frameUser = user;
      if (iframe) { iframe.src = result.url; return; }
      const frame = document.createElement('iframe');
      frame.title = 'ChatCut';
      frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:none;background:#09090b;display:block;';
      // Own origin; clipboard, fullscreen, and the microphone and camera for voice and recording tools.
      frame.setAttribute('allow', 'clipboard-read; clipboard-write; fullscreen; microphone; camera');
      // The pod may be waking from zero: keep the card on top until the editor's first page has loaded, then swap.
      frame.addEventListener('load', () => { if (iframe === frame) card.remove(); }, { once: true });
      frame.src = result.url;
      iframe = frame;
      stage.insertBefore(frame, stage.firstChild);
      return;
    }
    if (LOCKED_ERRORS.has(result.error)) { lock(); return; }
    // Someone with access whose editor did not open: a short note and Retry.
    dropFrame();
    showCard('error', ERROR_LINES[result.error] || GENERIC_ERROR);
  };
  const start = () => {
    const user = userIdNow();
    if (!user) { lock(); return Promise.resolve(); }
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

  /** Looks at Clerk and moves between the card and the editor. `force` asks again even if nothing seems to have changed. */
  const evaluate = (force = false) => {
    if (closed) return;
    const clerk = clerkNow();
    const key = `${clerk?.user?.id || ''}`;
    if (!force && key === lastKey) return;
    lastKey = key;
    if (!key) {
      // Clerk is still loading: say so instead of flashing the Unlock card at someone who is about to turn out to be signed in.
      if (!clerk?.loaded) { cancelRequest(); dropFrame(); showCard('opening', 'Checking your sign-in…'); } else lock();
      return;
    }
    start();
  };

  async function unlock() {
    if (upgrading) return;
    upgrading = true;
    try {
      const { default: UpgradePrompt } = await import('./UpgradePrompt.js');
      await UpgradePrompt(CHATCUT_UPGRADE);
    } catch {
      /* the prompt could not load: stay on the card */
    } finally {
      upgrading = false;
    }
    // A sign-in or purchase made in the prompt: look again (the prompt has already reloaded the session).
    evaluate(true);
  }

  card.action.addEventListener('click', (e) => {
    e.preventDefault();
    if (card.dataset.mode === 'error') start();
    else if (card.dataset.mode === 'locked') unlock();
  });

  // The frame's own session page says "ask SmartVideo for a new sign-in" when its 8 hours are over. Only that frame, from its own origin, and at
  // most 3 times a minute, so a broken setup cannot loop.
  const onMessage = (e) => {
    if (!iframe || e.source !== iframe.contentWindow || e.origin !== frameOrigin || e.data?.type !== 'chatcut:reauth') return;
    const t = Date.now();
    recent = recent.filter((x) => t - x < 60_000);
    if (recent.length >= 3) { dropFrame(); showCard('error', 'ChatCut did not accept the sign-in.'); return; }
    recent.push(t);
    start();
  };
  window.addEventListener('message', onMessage);

  // Clerk: decide now with what is loaded, then follow sign-ins and sign-outs without a reload.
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
      .then((clerk) => { if (closed) return; listen(clerk || clerkNow()); evaluate(true); });
  }

  container.cleanup = () => {
    closed = true;
    window.removeEventListener('message', onMessage);
    try { stopListening?.(); } catch { /* already gone */ }
    stopListening = null;
  };

  return container;
}

export default ChatCutPage;
