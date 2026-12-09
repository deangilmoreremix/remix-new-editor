// "Connect an AI tool" consent screen: the page an MCP client (Claude, Cursor, ...) sends a person to so they can approve it
// (#/smartwarmupai/connect?client_id=...&redirect_uri=...). It is the studio's own page, not the dashboard's /oauth/authorize,
// because the dashboard has no sign-in of its own (it borrows this app's Clerk session from a parent window) and, framed, it
// cannot send the whole window back to the client's callback. Here the window is the top one: the SmartVideo session is read
// directly, exchanged at the backend for a session there (POST /auth/clerk, the same exchange the dashboard makes), the request
// is checked and approved through the backend's own OAuth endpoints, and the browser is sent to the client with its code.
// The backend (apps/warmbly-server, OAUTH_AUTHORIZE_URL) advertises this page as the authorization endpoint.

const API = '/smartwarmupai-api';

// The standard authorization-request parameters; anything else in the address is dropped.
const REQUEST_KEYS = ['response_type', 'client_id', 'redirect_uri', 'scope', 'state', 'code_challenge', 'code_challenge_method', 'resource'];

/** The authorization request in the address, or null when it cannot be one (no client or no place to send the code). */
export function consentRequest(params) {
  const out = {};
  for (const k of REQUEST_KEYS) if (typeof params?.[k] === 'string' && params[k]) out[k] = params[k];
  return out.client_id && out.redirect_uri ? out : null;
}

// Executable and local pseudo-schemes are never navigated to (the same backstop the dashboard's consent page has).
const UNSAFE_SCHEMES = new Set(['javascript:', 'data:', 'vbscript:', 'file:', 'blob:', 'about:', 'filesystem:']);
export function isSafeRedirect(raw) {
  try { return !UNSAFE_SCHEMES.has(new URL(raw).protocol.toLowerCase()); } catch { return false; }
}

/** Where approving sends the code, phrased for a person. */
export function redirectDestination(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) ? 'an app on this device' : u.host;
    }
    return `the ${u.protocol.replace(/:$/, '')} app on this device`;
  } catch { return 'the app'; }
}

/** Where a refusal goes: the client's address with error=access_denied, or null when it is not safe to go there. */
export function denyUrl(info) {
  if (!info?.redirect_uri || !isSafeRedirect(info.redirect_uri)) return null;
  const u = new URL(info.redirect_uri);
  u.searchParams.set('error', 'access_denied');
  if (info.state) u.searchParams.set('state', info.state);
  return u.toString();
}

export class ConsentError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

async function api(fetchImpl, method, path, { token, body, query } = {}) {
  const res = await fetchImpl(`${API}${path}${query ? `?${new URLSearchParams(query)}` : ''}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) {
    if (res.status === 403 && data?.code === 'not_entitled') throw new ConsentError('not_entitled', 'SmartWarmupAI is included with SmartVideo full access.');
    throw new ConsentError('failed', data?.error_description || data?.message || `The service answered ${res.status}.`);
  }
  return data;
}

/** Swaps the SmartVideo session for a SmartWarmupAI one, then asks the backend what this client wants. */
export async function loadConsent({ request, clerk, fetchImpl = fetch }) {
  const jwt = await clerk?.session?.getToken?.();
  if (!jwt) throw new ConsentError('signed_out', 'Sign in to SmartVideo to continue.');
  const login = await api(fetchImpl, 'POST', '/v1/auth/clerk', { body: { token: jwt } });
  const token = login?.token?.access_token;
  if (!token) throw new ConsentError('failed', 'This account needs a step this page cannot show (two-factor or a password link).');
  const info = await api(fetchImpl, 'GET', '/v1/oauth/authorize/details', { token, query: request });
  return { token, info };
}

/** Approves: the backend mints the code and says where to send the browser. */
export async function approve({ request, token, fetchImpl = fetch }) {
  const { redirect_url: url } = await api(fetchImpl, 'POST', '/v1/oauth/authorize', {
    token,
    body: {
      response_type: request.response_type || 'code', client_id: request.client_id, redirect_uri: request.redirect_uri, scope: request.scope || '',
      state: request.state || '', code_challenge: request.code_challenge || '', code_challenge_method: request.code_challenge_method || '',
    },
  });
  if (!isSafeRedirect(url)) throw new ConsentError('failed', "This app's redirect address is not allowed.");
  return url;
}

const el = (tag, style, text) => {
  const e = document.createElement(tag);
  if (style) Object.assign(e.style, style);
  if (text != null) e.textContent = text;
  return e;
};

/**
 * The page. Dependencies are passed in by the studio: `whenClerkReady`, `hasPaidAccess`, `waitForBackend`, `openUpgrade`.
 * `navigate` is where the whole window goes to finish (location.assign in the browser).
 */
export function SmartWarmupAIConnect({ params, whenClerkReady, hasPaidAccess, waitForBackend, openUpgrade, fetchImpl = (...a) => fetch(...a), navigate = (u) => window.location.assign(u) }) {
  const root = el('div', { minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' });
  const card = el('div', { width: '100%', maxWidth: '440px', borderRadius: '16px', padding: '24px', background: 'rgba(128,128,128,.08)', border: '1px solid rgba(128,128,128,.25)' });
  root.append(card);
  const request = consentRequest(params);
  let disposed = false;
  root.cleanup = () => { disposed = true; };

  const button = (label, onClick, primary) => {
    const b = el('button', { padding: '8px 16px', borderRadius: '10px', border: primary ? '0' : '1px solid rgba(128,128,128,.4)', background: primary ? '#d9ff00' : 'transparent', color: primary ? '#000' : 'inherit', cursor: 'pointer', font: 'inherit', fontWeight: primary ? '700' : '500' }, label);
    b.type = 'button'; b.onclick = onClick; return b;
  };
  const show = (title, lines = [], actions = []) => {
    if (disposed) return;
    card.replaceChildren(el('h2', { margin: '0 0 8px', fontSize: '18px' }, title), ...lines.map((t) => el('p', { margin: '6px 0', fontSize: '13px', opacity: '.8' }, t)));
    if (actions.length) { const row = el('div', { display: 'flex', gap: '8px', marginTop: '16px' }); row.append(...actions); card.append(row); }
  };

  const needsAccess = () => show('SmartWarmupAI needs SmartVideo full access', ['Connecting an AI tool is part of SmartVideo full access.'],
    [button('Unlock', async () => { if (await openUpgrade()) start(); }, true)]);

  const consent = (info, token) => {
    const scopes = (info.scopes || []).map((s) => `• ${s.replace(/_/g, ' ')}`);
    const lines = [`${info.name || 'An app'} wants to connect to ${info.organization_name || 'your workspace'}.`, `Approving sends access to ${redirectDestination(info.redirect_uri)}. Only approve if you started this from that app.`];
    if (scopes.length) lines.push('It will be able to:', ...scopes);
    if (info.withheld_scopes?.length) lines.push(`Not granted (your role does not allow it): ${info.withheld_scopes.map((s) => s.replace(/_/g, ' ')).join(', ')}.`);
    show(`Connect ${info.name || 'an app'}`, lines, [
      button('Approve', async () => {
        show('Connecting…', ['Sending you back to the app.']);
        try { navigate(await approve({ request, token, fetchImpl })); }
        catch (err) { show("This request can't be completed", [err.message || 'Could not complete authorization.'], [button('Try again', () => consent(info, token), true)]); }
      }, true),
      button('Cancel', () => { const u = denyUrl(info); if (u) navigate(u); else show('Cancelled', ['You can close this tab.']); }),
    ]);
  };

  async function start() {
    if (!request) { show("This request can't be completed", ['The link is missing the app it is for or where to send it back. Start the connection again from your AI tool.']); return; }
    show('Connect an AI tool', ['Checking the request…']);
    const clerk = await whenClerkReady();
    if (disposed) return;
    if (!clerk?.user) {
      show('Sign in to continue', ['Connecting an AI tool to SmartWarmupAI needs your SmartVideo account.'],
        [button('Sign in', () => { try { clerk?.openSignIn?.({ forceRedirectUrl: window.location.href, fallbackRedirectUrl: window.location.href }); } catch { /* Clerk not ready */ } }, true)]);
      // Signing in (here or in another tab) continues without a reload.
      try { const stop = clerk?.addListener?.(() => { if (globalThis.window?.Clerk?.user) { stop?.(); start(); } }); } catch { /* ignore */ }
      return;
    }
    if (!hasPaidAccess(clerk)) { needsAccess(); return; }
    try {
      await waitForBackend({ onWaiting: () => show('Connect an AI tool', ['Starting SmartWarmupAI… this can take up to a minute after a quiet period.']) });
      if (disposed) return;
      const { token, info } = await loadConsent({ request, clerk, fetchImpl });
      if (disposed) return;
      consent(info, token);
    } catch (err) {
      if (err.kind === 'not_entitled') needsAccess();
      else show("This request can't be completed", [err.message || 'Something went wrong.'], [button('Try again', start, true)]);
    }
  }

  start();
  return root;
}
