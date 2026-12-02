// SmartAgentSDR (upstream: AgentSDR) — AI sales development platform (lead database, enrichment, email / LinkedIn / WhatsApp outreach, AI CRM).
//
// Hosts the vendored upstream app (apps/agentsdr, MIT) in an iframe. AgentSDR is a full Next.js + Postgres server with
// root-relative URLs throughout, so it cannot live under a path of this site: it runs on its own origin (a subdomain of
// smartvid.app, same site as this page so its login cookie works inside the frame). See docs/AGENTSDR_DEPLOYMENT.md.
//
// Access: this page is for signed-in, paid (or legacy_access) users. AgentSDR then has its own sign-in (invite-only by default);
// the origin itself is not secret, so that login is what protects the data.
import { mountStudioChrome } from '../lib/studioChrome.js';
import { builderAccess } from './OpenThornStudio.js';

const FONT = 'font-family:Inter,system-ui,sans-serif;';

/** The AgentSDR origin from VITE_AGENTSDR_URL, or '' when none is configured. */
export const agentsdrUrl = () => {
  const configured = (import.meta.env?.VITE_AGENTSDR_URL || '').trim();
  return configured.replace(/\/$/, '');
};

const notice = (title, text) => {
  const wrap = document.createElement('div');
  wrap.style.cssText = 'flex:1;display:flex;align-items:center;justify-content:center;padding:24px;background:#050505;';
  const card = document.createElement('div');
  card.style.cssText = `max-width:420px;width:100%;text-align:center;padding:40px 32px;background:#0a0a0a;border:1px solid #27272a;border-radius:16px;${FONT}`;
  const h = document.createElement('h2');
  h.textContent = title;
  h.style.cssText = 'color:#fff;font-size:20px;font-weight:700;margin:0 0 8px;';
  const p = document.createElement('p');
  p.textContent = text;
  p.style.cssText = 'color:#a1a1aa;font-size:14px;line-height:1.5;margin:0;';
  card.append(h, p);
  wrap.appendChild(card);
  return wrap;
};

export function AgentSDRPage() {
  const container = document.createElement('div');
  container.className = 'w-full h-full flex flex-col overflow-hidden bg-app-bg';
  mountStudioChrome(container, { currentRoute: 'agentsdr' });

  const base = agentsdrUrl();
  if (!base) {
    container.appendChild(notice('SmartAgentSDR is not set up yet', 'The service address has not been configured on this deployment (VITE_AGENTSDR_URL).'));
    return container;
  }

  const clerk = typeof window !== 'undefined' ? window.Clerk : undefined;
  const access = builderAccess(clerk);
  if (access === 'signed_out') {
    container.appendChild(notice('Sign in to use SmartAgentSDR', 'SmartAgentSDR is available to signed-in SmartVideo members.'));
    return container;
  }
  if (access === 'unpaid') {
    container.appendChild(notice('SmartAgentSDR is a member feature', 'Upgrade your plan to use SmartAgentSDR.'));
    return container;
  }

  const iframe = document.createElement('iframe');
  iframe.src = base;
  iframe.title = 'SmartAgentSDR';
  iframe.style.cssText = 'flex:1;min-height:0;border:none;width:100%;background:#050505;display:block;';
  // Own origin; clipboard (copy buttons) and fullscreen are the only permissions the frame needs.
  iframe.setAttribute('allow', 'clipboard-write; fullscreen');
  container.appendChild(iframe);
  return container;
}

export default AgentSDRPage;
