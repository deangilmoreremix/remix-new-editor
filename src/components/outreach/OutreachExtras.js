// src/components/outreach/OutreachExtras.js
//
// Two collapsed sections for the Video Outreach studio: "Email kit" (branded templates, domain health, contact data
// quality) and "Free AI (on this device)". Each loads its React panel only when it is first opened, so the studio's
// own load is unchanged. The panels send nothing to a server except the optional domain check.
import { getPersonalizationAccessToken } from '../../lib/personalizationAuth.js';

const LIME = '#d9ff00';

function section(title, hint, load) {
  const box = document.createElement('details');
  box.className = 'rounded-xl border border-white/10 p-3';
  const sum = document.createElement('summary');
  sum.className = 'cursor-pointer text-sm font-bold';
  sum.textContent = title;
  const note = document.createElement('p');
  note.className = 'text-[11px] text-white/45 mt-1';
  note.textContent = hint;
  const host = document.createElement('div');
  host.className = 'mt-3';
  box.append(sum, note, host);
  let unmount = null;
  box.addEventListener('toggle', async () => {
    if (box.open && !unmount) { unmount = await load(host); }
  });
  box.cleanup = () => { try { unmount?.(); } catch { /* already gone */ } unmount = null; };
  return box;
}

/**
 * @param {{ getContacts?: () => object[], getBrand?: () => object, getText?: () => string }} o
 * @returns {HTMLElement}
 */
export function createOutreachExtras({ getContacts = () => [], getBrand = () => ({}), getText = () => '' } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'flex flex-col gap-2';
  wrap.setAttribute('data-outreach-extras', '');
  const kit = section('Email kit: templates, domain health, contact quality', 'Branded email templates, an SPF/DKIM/DMARC readiness check and a contact data report. Nothing is sent from our servers.', async (host) => {
    const { mountEmailKit } = await import('../emailMarketing/mountPanels.js');
    return mountEmailKit(host, { accent: LIME, contacts: getContacts(), brand: getBrand(), getToken: () => getPersonalizationAccessToken() });
  });
  const ai = section('Free AI (on this device)', 'Summaries, copy, proposals and reports from a small model in your browser, with built-in rules when it cannot run. No credits used.', async (host) => {
    const { mountFreeAi } = await import('../freeAI/mountPanels.js');
    return mountFreeAi(host, { accent: LIME, initialText: getText() });
  });
  wrap.append(kit, ai);
  wrap.cleanup = () => { kit.cleanup(); ai.cleanup(); };
  return wrap;
}
