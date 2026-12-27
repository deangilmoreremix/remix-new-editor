// "Business profile" control in the Video Pages editor (Design tab) - VP-012 D7. Vanilla DOM.
//
// Search the owner's saved businesses (the shared profile bridge: Personalization Modal, Video Outreach, Video Pages), preview what a
// saved business holds, tick what to use, and apply it to THIS page. Reuses savedProfilesFor / importForVideoPages / pullSavedClients and
// the page-patch engine (buildProposals / applyProposals); there is no second profile store.
//
//  - Selecting a business only previews it. No website is read. Refresh re-reads the owner's ACCOUNT copy, and only on a click.
//  - Applying never overwrites text the owner edited by hand (anything that differs from both the design's own text and what the
//    previous profile put there) unless "Replace text I edited by hand" is ticked. The sender's own buttons, links, phone and email are never written.
//  - Pictures, videos and quotes are not applied here: they need a rights or permission decision, made in "+ From a website (full profile)".
//  - "Undo last apply" restores the page and its profile exactly as they were.
import { savedProfilesFor, importForVideoPages, describeAge, DEVICE_LOCAL_LABEL } from '../../shared/profileBridge/savedProfileStore.ts';
import { pullSavedClients } from '../../shared/profileBridge/profileServerSync.ts';
import { approveProfile } from '../../lib/landingPages/enhance/businessProfile.js';
import { approvedView } from '../../lib/landingPages/enhance/approvedView.js';
import { planBrandRoot, brandKitFrom } from '../../lib/landingPages/enhance/brand.js';
import { buildProposals, applyProposals, defaultSelection, getAt } from '../../lib/landingPages/enhance/profilePatch.js';
import { catalogSelections } from '../../lib/landingPages/enhance/catalogItems.js';
import { getTemplate } from '../../lib/landingPages/templates.js';
import { createTip } from '../../lib/landingPages/tip.js';

const BTN = 'inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 min-h-[44px] px-4 py-2 text-sm font-bold text-white hover:border-primary/60 hover:text-primary disabled:opacity-50';
const INPUT = 'w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-muted focus:outline-none focus:border-primary/50';
const TEXT_COLLECTIONS = [['services', 'Services'], ['products', 'Products'], ['offers', 'Offers'], ['faqs', 'Questions and answers'], ['locations', 'Locations']];
const BUSINESS_KEYS = ['name', 'tagline', 'description', 'industry', 'phone', 'email', 'address'];
const list = (v) => (Array.isArray(v) ? v : []);
const json = (v) => JSON.stringify(v ?? null);
const blank = (v) => v == null || v === '' || (Array.isArray(v) && !v.length);
const pageKey = () => 'editor';

/** Pure: does an entry match the search words (name, host or website)? */
export function matchesSearch(entry, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  return q.split(/\s+/).every((w) => `${entry.clientName} ${entry.host} ${entry.website}`.toLowerCase().includes(w));
}

/** Pure: the text facts and items of a saved profile the owner can tick: [{ id, group, label }]. Nothing here is a picture, video or quote. */
export function previewRows(profile) {
  const rows = [];
  BUSINESS_KEYS.forEach((k) => { const v = profile?.business?.[k]?.value; if (v) rows.push({ id: `business.${k}`, group: 'About the business', label: `${k}: ${String(v).slice(0, 90)}` }); });
  TEXT_COLLECTIONS.forEach(([coll, title]) => list(profile?.[coll]).forEach((it) => { const t = it.name || it.q || it.address; if (t) rows.push({ id: it.id, group: title, label: String(t).slice(0, 90) }); }));
  return rows;
}

/** Pure: the proposals for `profile` on the page's data, each marked `kept` when the owner edited that spot by hand (so it is left alone). */
export function planApply(config, rawProfile, tickedIds, { replaceManual = false } = {}) {
  const key = pageKey(config);
  const page = config?.[key];
  if (!page) return { proposals: [], manualPaths: [], profile: null, view: null };
  const profile = approveProfile(rawProfile, tickedIds);
  const view = approvedView(profile);
  const opts = (v) => ({ insert: true, catalog: catalogSelections(v) });
  const { proposals } = buildProposals(view, page, opts(view));
  const tpl = getTemplate(config.template);
  const prevNext = new Map();
  if (config.businessProfile && tpl?.editorData) {
    const pv = approvedView(config.businessProfile);
    if (pv) buildProposals(pv, tpl.editorData, opts(pv)).proposals.forEach((p) => prevNext.set(p.path, p.next));
  }
  const manualPaths = proposals.filter((p) => {
    const cur = getAt(page, p.path);
    if (blank(cur)) return false;
    return json(cur) !== json(tpl?.editorData ? getAt(tpl.editorData, p.path) : undefined) && json(cur) !== json(prevNext.get(p.path)) && json(cur) !== json(p.next);
  }).map((p) => p.path);
  return { proposals, manualPaths: replaceManual ? [] : manualPaths, editedPaths: manualPaths, profile, view };
}

/** Pure: the config after applying. Returns { config, applied, skipped, previous }. */
export function applyToConfig(config, rawProfile, tickedIds, opts = {}) {
  const key = pageKey(config);
  const plan = planApply(config, rawProfile, tickedIds, opts);
  if (!plan.profile) return { config, applied: [], skipped: [], previous: null, plan };
  const done = applyProposals(config[key], plan.proposals, defaultSelection(plan.proposals), { manualPaths: plan.manualPaths });
  return { config: { ...config, [key]: done.data, businessProfile: plan.profile }, applied: done.applied, skipped: done.skipped, previous: { [key]: config[key], businessProfile: config.businessProfile }, plan };
}

/**
 * Pure (Task 02): apply the APPROVED brand colours and fonts of a saved profile to the page's root. `brandKit.applied` records what the brand last wrote, so a
 * colour or font the owner changed by hand since is kept; `confirm(labels)` is asked once before replacing such values (false = keep them). Only the approved view
 * is read (no unapproved fonts, logo or colours). Returns { config, plan, previous }.
 */
export function applyBrandToConfig(config, rawProfile, tickedIds, { confirm = () => false } = {}) {
  const key = pageKey(config);
  const page = config?.[key];
  if (!page) return { config, plan: null, previous: null };
  const view = approvedView(approveProfile(rawProfile, tickedIds));
  const kit = brandKitFrom(view, {});
  const applied = config?.brandKit?.applied;
  let plan = planBrandRoot(page.root?.props, kit, { applied });
  if (plan.kept.length && confirm(plan.kept.map((k) => plan.labels[k] || k))) plan = planBrandRoot(page.root?.props, kit, { applied, force: plan.kept });
  const next = { ...page, root: { ...(page.root || {}), props: plan.props } };
  const brandKit = { ...(config.brandKit || {}), ...kit, ...(Object.keys(plan.applied).length ? { applied: plan.applied } : {}) };
  return { config: { ...config, [key]: next, brandKit }, plan, previous: { [key]: page, brandKit: config.brandKit } };
}

/**
 * @param {{ getConfig: () => object, setConfig: (config: object, opts?: { remount?: boolean }) => void, ownerId: () => string|null,
 *   say?: (m: string) => void, deps?: { savedProfilesFor?: Function, pullSavedClients?: Function } }} io
 */
export function businessProfilePanel(io) {
  const listFn = io.deps?.savedProfilesFor || savedProfilesFor;
  const pull = io.deps?.pullSavedClients || pullSavedClients;
  const say = io.say || (() => {});
  const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };

  const box = el('details', 'rounded-xl border border-white/10 bg-white/5 text-xs text-secondary'); box.dataset.businessProfilePanel = '';
  const sum = el('summary', 'cursor-pointer select-none px-3 py-2 font-bold text-primary flex items-center gap-1', 'Business profile');
  const tip = createTip('businessProfileControl'); if (tip) sum.append(tip);
  const body = el('div', 'flex flex-col gap-2 p-3'); box.append(sum, body);

  const current = el('p', 'text-white/80'); current.dataset.currentProfile = '';
  const search = el('input', INPUT); search.type = 'search'; search.placeholder = 'Search my saved businesses'; search.setAttribute('aria-label', 'Search saved businesses');
  const select = el('select', INPUT); select.setAttribute('aria-label', 'Saved business');
  const none = el('p', '', 'No saved businesses yet. Save one from "+ From a website (full profile)" or from Personalization.'); none.dataset.noSaved = '';
  const age = el('p', 'text-secondary');
  const rowsBox = el('div', 'flex flex-col gap-1'); rowsBox.dataset.profilePreview = '';
  const note = el('p', 'text-secondary', 'Pictures, videos and quotes need your rights or permission decision, so they are added from "+ From a website (full profile)", not here.');
  const replaceLab = el('label', 'inline-flex items-center gap-2 text-white/80'); const replaceBox = el('input'); replaceBox.type = 'checkbox'; replaceBox.dataset.replaceManual = '';
  replaceLab.append(replaceBox, el('span', '', 'Replace text I edited by hand'));
  const changes = el('ul', 'list-disc pl-5 text-white/70'); changes.dataset.profileChanges = '';
  const status = el('p', 'font-bold text-primary'); status.setAttribute('role', 'status'); status.dataset.profileStatus = '';
  const applyBtn = el('button', BTN, 'Apply to this page'); applyBtn.type = 'button'; applyBtn.dataset.applyProfile = '';
  const refreshBtn = el('button', BTN, 'Refresh'); refreshBtn.type = 'button'; refreshBtn.dataset.refreshProfile = '';
  const brandBtn = el('button', BTN, 'Apply brand colours and fonts'); brandBtn.type = 'button'; brandBtn.dataset.applyBrand = '';
  const undoBtn = el('button', BTN, 'Undo last apply'); undoBtn.type = 'button'; undoBtn.hidden = true; undoBtn.dataset.undoProfile = '';
  const actions = el('div', 'flex flex-wrap gap-2'); actions.append(applyBtn, brandBtn, refreshBtn, undoBtn);
  body.append(current, search, select, none, age, rowsBox, note, replaceLab, changes, actions, status);

  let entries = []; let raw = null; let last = null;
  const ticked = new Set();
  const selectedEntry = () => entries.find((e) => e.clientId === select.value) || null;

  const drawCurrent = () => {
    const bp = io.getConfig()?.businessProfile;
    const host = bp?.website ? String(bp.website).replace(/^https?:\/\/(www\.)?/i, '').replace(/\/.*$/, '') : '';
    current.textContent = host ? `This page uses the profile of ${host}.` : 'This page is not using a saved business yet.';
  };
  const drawChanges = () => {
    changes.replaceChildren();
    const cfg = io.getConfig();
    if (!raw || !ticked.size) { applyBtn.disabled = true; return; }
    const plan = planApply(cfg, raw, [...ticked], { replaceManual: replaceBox.checked });
    const edited = new Set(plan.editedPaths || []);
    plan.proposals.filter((p) => p.status !== 'blocked').slice(0, 12).forEach((p) => {
      const keep = plan.manualPaths.includes(p.path);
      changes.append(el('li', '', `${p.label}${keep ? ' - kept, you edited it' : edited.has(p.path) ? ' - replaces your edit' : ''}`));
    });
    applyBtn.disabled = !plan.proposals.length;
    if (!plan.proposals.length) changes.append(el('li', '', 'This design has nothing to fill from the ticked facts.'));
  };
  const drawPreview = () => {
    rowsBox.replaceChildren(); ticked.clear(); raw = null;
    const entry = selectedEntry();
    age.textContent = entry ? `${describeAge(entry)}${entry.deviceLocal ? ` ${DEVICE_LOCAL_LABEL}.` : ''}` : '';
    const imported = entry ? importForVideoPages(entry) : null;
    raw = imported?.profile || null;
    const rows = raw ? previewRows(raw) : [];
    let group = '';
    rows.forEach((r) => {
      if (r.group !== group) { group = r.group; rowsBox.append(el('p', 'font-bold text-white mt-1', group)); }
      const lab = el('label', 'inline-flex items-center gap-2'); const c = el('input'); c.type = 'checkbox'; c.checked = true; c.dataset.useFact = r.id; ticked.add(r.id);
      c.addEventListener('change', () => { if (c.checked) ticked.add(r.id); else ticked.delete(r.id); drawChanges(); });
      lab.append(c, el('span', '', r.label)); rowsBox.append(lab);
    });
    if (entry && !rows.length) rowsBox.append(el('p', '', 'This saved business holds no text facts to apply.'));
    drawChanges();
  };
  const drawList = () => {
    const owner = io.ownerId();
    const all = owner ? listFn(owner, { includeDeviceLocal: true }) : [];
    entries = all.filter((e) => matchesSearch(e, search.value));
    const keep = select.value;
    select.replaceChildren(...entries.map((e) => { const o = el('option', '', `${e.clientName} (${e.host})`); o.value = e.clientId; return o; }));
    if (entries.some((e) => e.clientId === keep)) select.value = keep;
    none.hidden = all.length > 0; select.hidden = !all.length; search.hidden = !all.length;
    if (all.length && !entries.length) { none.hidden = false; none.textContent = 'No saved business matches that search.'; } else none.textContent = 'No saved businesses yet. Save one from "+ From a website (full profile)" or from Personalization.';
    drawPreview();
  };

  search.addEventListener('input', drawList);
  select.addEventListener('change', () => { status.textContent = ''; drawPreview(); });
  replaceBox.addEventListener('change', drawChanges);
  refreshBtn.addEventListener('click', async () => {
    const owner = io.ownerId();
    if (!owner) { status.textContent = 'Sign in to refresh your saved businesses.'; return; }
    refreshBtn.disabled = true; status.textContent = 'Checking your account...';
    try { const r = await pull(owner); drawList(); status.textContent = r?.state === 'offline' ? 'Could not reach your account. Showing what is saved on this device.' : r?.changed ? 'Updated from your account.' : 'Already up to date.'; } catch { status.textContent = 'Could not refresh right now.'; }
    refreshBtn.disabled = false;
  });
  applyBtn.addEventListener('click', () => {
    if (!raw || !ticked.size) return;
    const cfg = io.getConfig();
    const r = applyToConfig(cfg, raw, [...ticked], { replaceManual: replaceBox.checked });
    if (!r.applied.length) { status.textContent = r.skipped.length ? 'Nothing changed: everything it would fill was edited by you or is yours to set.' : 'Nothing to change on this page.'; return; }
    last = r.previous;
    io.setConfig(r.config, { remount: true });
    undoBtn.hidden = false;
    status.textContent = `Applied ${r.applied.length} change${r.applied.length === 1 ? '' : 's'}${r.skipped.length ? `; kept ${r.skipped.length} you edited` : ''}. Save the page to keep them.`;
    say(status.textContent); drawCurrent(); drawChanges();
  });
  brandBtn.addEventListener('click', () => {
    if (!raw) return;
    const ask = io.confirm || ((labels) => (typeof window !== 'undefined' && window.confirm(`You changed the ${labels.join(' and ')} yourself. Replace ${labels.length === 1 ? 'it' : 'them'} with the brand's?`)));
    const r = applyBrandToConfig(io.getConfig(), raw, [...ticked], { confirm: ask });
    if (!r.plan) { status.textContent = 'Nothing to change on this page.'; return; }
    if (r.plan.changed.length) { last = r.previous; io.setConfig(r.config, { remount: true }); undoBtn.hidden = false; }
    else if (!io.getConfig().brandKit?.applied && Object.keys(r.plan.applied).length) io.setConfig(r.config, { remount: false });
    const names = r.plan.kept.map((k) => r.plan.labels[k] || k).join(' and ');
    status.textContent = r.plan.kept.length ? `Brand applied. Kept your own ${names}.` : r.plan.changed.length ? 'Brand colours and fonts applied. Save the page to keep them.' : 'The brand colours and fonts are already on the page.';
    say(status.textContent); drawCurrent();
  });
  undoBtn.addEventListener('click', () => {
    if (!last) return;
    io.setConfig({ ...io.getConfig(), ...last }, { remount: true });
    last = null; undoBtn.hidden = true; status.textContent = 'Undone.'; drawCurrent(); drawChanges();
  });

  box.addEventListener('toggle', () => { if (box.open) { drawCurrent(); drawList(); } });
  drawCurrent(); drawList();
  box.refresh = () => { drawCurrent(); drawList(); };
  return box;
}
