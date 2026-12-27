// src/lib/landingPages/discovery/savedProfilePicker.js
//
// VP-012, the customer-facing side of the shared profile bridge: in "Page from a website" the owner can start from a business that is
// ALREADY saved in their clients (Personalization Modal / Video Outreach), without reading the website again, and can send a reviewed
// profile back with "Save to my clients". Both act only when a button is pressed. The saved copy is handed over as a profile to REVIEW:
// nothing is approved, nothing is published. Signed-out: nothing is offered. Logic lives in src/shared/profileBridge (ported from OpenHiggsBolt).
import { savedProfilesFor, importForVideoPages, saveProfileToClients, describeAge, DEVICE_LOCAL_LABEL } from '../../../shared/profileBridge/savedProfileStore.ts';
import { pullSavedClients, mirrorToAccount } from '../../../shared/profileBridge/profileServerSync.ts';
import { createTip } from '../tip.js';

const BTN = 'inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-4 py-2 text-sm font-bold text-white hover:border-primary/60 hover:text-primary disabled:opacity-50';
const SELECT = 'w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white focus:outline-none focus:border-primary/50';

/** Pure: the label shown for one saved business. */
export function savedEntryLabel(e) {
  return `${e.clientName} (${e.host})`;
}

/** Pure: what "Save to my clients" says after a save attempt. */
export function saveMessage(r) {
  if (r?.ok) return r.created ? 'Saved to your clients. Personalization and Video Outreach can start from it.' : 'Updated in your clients.';
  if (r?.reason === 'conflict') return 'Both this profile and the saved copy were edited. Open it in Personalization to choose which version to keep; nothing was changed.';
  if (r?.reason === 'no-user') return 'Sign in to save this business to your clients.';
  if (r?.reason === 'too-big') return 'This profile is too large to save to your clients.';
  return 'We could not save this profile to your clients.';
}

/**
 * The picker. `onUse(profile, note)` is called with a profile to review. Returns { el, refresh, saveBar }.
 * deps lets tests replace the account calls; by default the saved clients are also mirrored to the owner's account.
 */
export function createSavedProfilePicker({ ownerId = null, doc = document, onUse, deps = {} } = {}) {
  const list = deps.savedProfilesFor || savedProfilesFor;
  const pull = deps.pullSavedClients || pullSavedClients;
  const mirror = deps.mirrorToAccount || mirrorToAccount;
  const save = deps.saveProfileToClients || saveProfileToClients;
  const el = (tag, cls = '', text = '') => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };

  const root = el('div', 'flex flex-col gap-2 rounded-lg border border-white/10 p-3'); root.dataset.savedProfilePicker = '';
  root.hidden = true;
  const head = el('div', 'flex items-center gap-1'); head.append(el('span', 'text-sm font-bold', 'Start from a saved business'));
  const tip = createTip('savedProfilePicker'); if (tip) head.append(tip);
  const select = el('select', SELECT); select.setAttribute('aria-label', 'Saved business');
  const note = el('p', 'text-xs text-secondary', 'We will not read the website again. You still check and approve every fact and picture.');
  const use = el('button', BTN, 'Use saved profile'); use.type = 'button';
  const status = el('p', 'text-xs text-primary font-bold'); status.setAttribute('role', 'status');
  root.append(head, select, note, use, status);

  let entries = [];
  const draw = () => {
    entries = ownerId ? list(ownerId, { includeDeviceLocal: true }) : [];
    root.hidden = !entries.length;
    select.replaceChildren(...entries.map((e) => { const o = el('option', '', `${savedEntryLabel(e)}${e.deviceLocal ? ` - ${DEVICE_LOCAL_LABEL}` : ''}`); o.value = e.clientId; return o; }));
  };
  const refresh = async () => {
    draw();
    if (!ownerId) return;
    try { const r = await pull(ownerId); if (r?.changed) draw(); } catch { /* the account copy is a bonus: the device copy is already shown */ }
  };
  use.addEventListener('click', () => {
    const entry = entries.find((e) => e.clientId === select.value);
    const r = entry ? importForVideoPages(entry) : null;
    if (!r) { status.textContent = 'That saved profile could not be opened.'; return; }
    status.textContent = '';
    onUse?.(r.profile, `Using the profile saved for ${entry.clientName}. ${describeAge(entry)} Check it and approve what you want to use.`);
  });

  // "Save to my clients": shown under the review, acts on press only.
  const saveBar = el('div', 'flex flex-wrap items-center gap-2'); saveBar.dataset.saveToClients = '';
  const saveBtn = el('button', BTN, 'Save to my clients'); saveBtn.type = 'button';
  const saveStatus = el('span', 'text-xs text-primary font-bold'); saveStatus.setAttribute('role', 'status');
  const saveTip = createTip('saveToClients');
  saveBar.append(saveBtn); if (saveTip) saveBar.append(saveTip); saveBar.append(saveStatus);
  saveBar.bindProfile = (getProfile) => {
    saveBtn.onclick = () => {
      const r = save(ownerId, getProfile(), { resolve: undefined });
      saveStatus.textContent = saveMessage(r);
      if (r?.ok) void Promise.resolve(mirror(r.clientId)).catch(() => {});
      draw();
    };
  };
  void refresh();
  return { el: root, saveBar, refresh };
}
