// SmartAgentSDR (upstream: AgentSDR) — AI sales development platform (lead database, enrichment, email / LinkedIn / WhatsApp outreach, AI CRM).
//
// Hosts the vendored upstream app (apps/agentsdr, MIT) in an iframe. AgentSDR is a full Next.js + Postgres server with root-relative URLs, so
// it cannot live under a path of this site: it runs on its own origin (a subdomain of smartvid.app, same site as this page so its session
// cookie works inside the frame). See docs/AGENTSDR_DEPLOYMENT.md.
//
// There is NO login page. Access follows what the customer bought: netlify/functions/smartagentsdr-session.js checks the Clerk session, the
// `smartagentsdr` billing feature (or legacy access) and a verified email, and returns a URL carrying a 60-second signed token. The frame
// loads it, the pod signs the customer in to their own workspace, and when that session ends the frame asks this page for a new one.
import { mountStudioChrome } from '../lib/studioChrome.js';

const SESSION_ENDPOINT = '/.netlify/functions/smartagentsdr-session';
const FONT = 'font-family:Inter,system-ui,sans-serif;';
const MESSAGES = {
  signed_out: ['Sign in to use SmartAgentSDR', 'Sign in to SmartVideo first. SmartAgentSDR opens with your SmartVideo account.'],
  not_entitled: ['SmartAgentSDR is not in your plan', 'SmartAgentSDR is sold on its own. Add it to your account to open it here.'],
  email_not_verified: ['Verify your email first', 'Confirm your email address in your SmartVideo account, then open SmartAgentSDR again.'],
  not_configured: ['SmartAgentSDR is not set up yet', 'The service has not been configured on this deployment (SMARTAGENTSDR_URL and SMARTAGENTSDR_SSO_SECRET).'],
};

/** Asks the server for a signed sign-in URL. Resolves to { url } or { error } (an MESSAGES key, or something unexpected). */
async function requestSignInUrl() {
  const clerk = typeof window !== 'undefined' ? window.Clerk : undefined;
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

const notice = (title, text, onRetry) => {
  const wrap = document.createElement('div');
  wrap.style.cssText = 'flex:1;display:flex;align-items:center;justify-content:center;padding:24px;background:#050505;';
  const card = document.createElement('div');
  card.style.cssText = `max-width:420px;width:100%;text-align:center;padding:40px 32px;background:#0a0a0a;border:1px solid #27272a;border-radius:16px;${FONT}`;
  const h = document.createElement('h2');
  h.textContent = title;
  h.style.cssText = 'color:#fff;font-size:20px;font-weight:700;margin:0 0 8px;';
  const p = document.createElement('p');
  p.textContent = text;
  p.style.cssText = `color:#a1a1aa;font-size:14px;line-height:1.5;margin:0${onRetry ? ' 0 20px' : ''};`;
  card.append(h, p);
  if (onRetry) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Try again';
    // App buttons are outline-only (outline-buttons.css clears fills), so use lime border + lime text.
    btn.style.cssText = 'padding:10px 20px;border:1px solid #d9ff00;border-radius:8px;background:transparent;color:#d9ff00;font-weight:600;font-size:14px;cursor:pointer;';
    btn.addEventListener('click', onRetry);
    card.appendChild(btn);
  }
  wrap.appendChild(card);
  return wrap;
};

export function AgentSDRPage() {
  const container = document.createElement('div');
  container.className = 'w-full h-full flex flex-col overflow-hidden bg-app-bg';
  mountStudioChrome(container, { currentRoute: 'agentsdr' });

  let body = notice('Opening SmartAgentSDR…', 'Signing you in with your SmartVideo account.');
  container.appendChild(body);
  const show = (el) => { body.replaceWith(el); body = el; };

  let iframe = null;
  let frameOrigin = '';
  let inFlight = null;
  let recent = [];
  const open = async () => {
    const result = await requestSignInUrl();
    if (result.url) {
      frameOrigin = new URL(result.url).origin;
      if (iframe) { iframe.src = result.url; return; }
      iframe = document.createElement('iframe');
      iframe.src = result.url;
      iframe.title = 'SmartAgentSDR';
      iframe.style.cssText = 'flex:1;min-height:0;border:none;width:100%;background:#050505;display:block;';
      // Own origin; clipboard (copy buttons) and fullscreen are the only permissions the frame needs.
      iframe.setAttribute('allow', 'clipboard-write; fullscreen');
      show(iframe);
      return;
    }
    iframe = null;
    const [title, text] = MESSAGES[result.error] || ['Could not open SmartAgentSDR', 'Something went wrong signing you in. Try again in a moment.'];
    show(notice(title, text, start));
  };
  const start = () => {
    if (!inFlight) inFlight = open().finally(() => { inFlight = null; });
    return inFlight;
  };
  start();

  // The frame's own pages say "ask SmartVideo for a new sign-in" when its session has ended. Only that frame, from the pod's origin, and at most
  // 3 times a minute, so a broken setup cannot loop.
  const onMessage = (e) => {
    if (!iframe || e.source !== iframe.contentWindow || e.origin !== frameOrigin || e.data?.type !== 'smartagentsdr:reauth') return;
    const t = Date.now();
    recent = recent.filter((x) => t - x < 60_000);
    if (recent.length >= 3) { show(notice('Could not keep you signed in', 'SmartAgentSDR did not accept the sign-in. Try again in a moment.', start)); iframe = null; return; }
    recent.push(t);
    start();
  };
  window.addEventListener('message', onMessage);
  container.cleanup = () => window.removeEventListener('message', onMessage);

  return container;
}

export default AgentSDRPage;
