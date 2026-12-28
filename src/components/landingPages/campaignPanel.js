// "Prepare a campaign" inside the Personal links (Contacts) tab of the Video Pages studio (VP-115..124).
// Bulk personalized pages from the owner's SAVED business profiles: add customers as contacts in small durable chunks, check how complete
// each personal page is, approve and save the complete ones (at most CHUNK_SIZE saves in flight), cancel / resume / retry, export links.
// Nothing here discovers anything: it only reads the profiles already saved in this browser. Nothing is sent or published from here.
import { createTip } from '../../lib/landingPages/tip.js';
import { mountProspectPreview } from '../../lib/landingPages/prospectPreview.js';
import { toContactFields } from '../../lib/landingPages/customerProfile.js';
import { loadCustomers as defaultLoadCustomers } from '../../lib/landingPages/customerSources.js';
import { addContacts as defaultAddContacts, setContactVariant as defaultSetVariant, clearContactVariant as defaultClearVariant, personalUrl } from '../../lib/landingPages/client.js';
import {
  MAX_ATTEMPTS, MAX_BATCH, assignVideos, businessKey, batchKey, campaignCsv, cancelBatch, contactVariantState, counts, createBatch, loadBatch,
  markDone, markFailed, markRunning, nextChunk, prepareVariants, profilesByBusinessKey, readinessReport, resumeBatch, retryFailed, saveBatch,
} from '../../lib/landingPages/enhance/campaign.js';

/**
 * The owner's own library videos (https only), offered as manual-only choices: they carry no business key, so none is matched to a
 * company on its own; the owner picks one for each contact. A failed or empty library gives an empty list.
 */
export async function loadLibraryVideos() {
  const [{ getMuapiAuthContext }, { listAssets }] = await Promise.all([import('../../lib/muapiStudioMedia.js'), import('../../lib/assetLibrary.js')]);
  const rows = await listAssets(await getMuapiAuthContext(), { type: 'video' });
  const seen = new Set();
  const out = [];
  for (const a of rows || []) {
    const url = String(a?.url || '');
    if (!/^https:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);
    out.push({ id: `lib-${out.length}-${String(a?.id ?? '').slice(0, 40)}`, url, businessKey: '', label: String(a?.name || 'Video') });
  }
  return out;
}

/** Items are added / saved a few at a time: a closed tab or a failure loses at most one small chunk, and at most this many requests are in flight. */
export const CHUNK_SIZE = 5;

const BTN = 'inline-flex items-center justify-center gap-1 rounded-lg border border-white/15 min-h-[44px] px-3 py-2 text-xs font-bold text-white hover:border-primary/60 hover:text-primary transition-colors disabled:opacity-50';
const BTN_PRIMARY = 'inline-flex items-center justify-center gap-1 rounded-lg bg-primary min-h-[44px] px-3 py-2 text-xs font-bold text-black disabled:opacity-50';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
const storageOrNull = () => { try { return globalThis.localStorage || null; } catch { return null; } };

/**
 * @param {object} o
 * @param {{ id: string, config?: any }} o.page
 * @param {() => any[]} o.getContacts        the page's contacts as the contacts tab holds them
 * @param {() => Promise<any>} [o.reloadContacts]  refresh that list (after a batch ran)
 * @param {() => Promise<any>} o.getClient   owner's database client (for adding contacts)
 * @param {string} [o.ownerId]               keys the saved batch per owner
 * @param {(msg: string, type?: string) => void} [o.toast]
 * @param {object} [o.deps]                  test seams: loadCustomers, addContacts, setContactVariant, clearContactVariant, storage, origin, download
 * @returns {HTMLElement & { ready: Promise<void> }}
 */
export function campaignPanel({ page, getContacts, reloadContacts = async () => {}, getClient, ownerId = 'local', toast = () => {}, deps = {} }) {
  const loadVideos = deps.loadVideos || loadLibraryVideos;
  const loadCustomers = deps.loadCustomers || defaultLoadCustomers;
  const addContacts = deps.addContacts || defaultAddContacts;
  const setVariant = deps.setContactVariant || defaultSetVariant;
  const clearVariant = deps.clearContactVariant || defaultClearVariant;
  const storage = deps.storage || storageOrNull();
  const origin = deps.origin ?? globalThis.location?.origin ?? '';
  const pageId = page.id;
  const vKey = `${pageId}:pages`;
  const profileRevision = Number(page.config?.profileRevision) || 0;
  // The sender's own business name (public page settings only, never the private business profile).
  const senderName = String(page.config?.sender?.name || page.config?.brand?.name || '');

  const root = el('section', 'rounded-2xl border border-white/10 bg-panel-bg p-4 flex flex-col gap-4');
  root.setAttribute('aria-label', 'Campaign preparation');
  const S = {
    customers: [], loaded: false, skipped: new Set(), useBusinessLinks: false, buttonText: false, includeEmail: false,
    videos: [], overrides: {}, batch: null, running: false, note: '', approved: new Set(), vBatch: null, vRunning: false, vNote: '', chooseOpen: true,
  };

  // A batch left behind by a reload or a closed tab is offered for Resume (never started on its own).
  if (storage) { S.batch = loadBatch(storage, ownerId, pageId); S.vBatch = loadBatch(storage, ownerId, vKey); }

  const contacts = () => getContacts() || [];
  const commit = (next) => { S.batch = next; if (next && storage) saveBatch(storage, next); draw(); };
  const update = (fn) => { if (S.batch) commit(fn(S.batch)); };
  const commitV = (next) => { S.vBatch = next; if (next && storage) saveBatch(storage, next); draw(); };
  const updateV = (fn) => { if (S.vBatch) commitV(fn(S.vBatch)); };

  // ---- derived
  const resolved = () => {
    const have = new Set(contacts().flatMap((c) => [c.fields?.email ? `e:${String(c.fields.email).toLowerCase()}` : '', `n:${String(c.fields?.firstname || '').toLowerCase()}|${businessKey(c)}`]).filter(Boolean));
    return S.customers.map((c) => {
      const fields = toContactFields(c);
      if (!fields) return null;
      const dupe = !!((c.email && have.has(`e:${String(c.email).toLowerCase()}`)) || have.has(`n:${String(fields.firstname || '').toLowerCase()}|${businessKey({ fields })}`));
      return { id: String(c.id), label: c.label || fields.company || fields.firstname || 'Customer', fields, dupe };
    }).filter(Boolean);
  };
  const profilesByKey = () => profilesByBusinessKey(S.customers);
  // A video is required only when the owner is using videos for this campaign: one made for a company, or one picked by hand.
  const needsVideo = () => S.videos.some((v) => v.businessKey) || Object.values(S.overrides).some(Boolean);
  const assignment = () => assignVideos(contacts(), S.videos, S.overrides);
  const itemsNow = () => prepareVariants(contacts(), profilesByKey(), { videos: assignment().assigned, needsVideo: needsVideo(), useBusinessLinks: S.useBusinessLinks, sender: senderName, buttonText: S.buttonText });
  const stateOf = (id) => contactVariantState(contacts().find((c) => c.id === id)?.fields || {}, profileRevision);

  // ---- batch 1: add customers as contacts
  async function run() {
    if (S.running) return;
    S.running = true; draw();
    try {
      for (;;) {
        const b = S.batch;
        if (!b || b.state !== 'running') break;
        const ids = nextChunk(b, CHUNK_SIZE);
        if (!ids.length) break;
        update((cur) => markRunning(cur, ids));
        // Reconcile against the stored batch plan: a customer that is already a contact (accepted before a reload) counts as added and is
        // not sent again; only a customer that is gone counts as failed.
        const all = resolved();
        const rows = ids.map((id) => all.find((c) => c.id === id));
        try {
          // The owner's own address is not sent unless they add it themselves in the contact form.
          const payload = rows.filter((r) => r && !r.dupe).map((r) => { const fields = { ...r.fields }; delete fields.email; return { fields }; });
          if (payload.length) await addContacts(await getClient(), pageId, payload);
          ids.forEach((id, i) => update((cur) => (rows[i] ? markDone(cur, id) : markFailed(cur, id, 'That customer is no longer available'))));
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Could not add';
          ids.forEach((id) => update((cur) => markFailed(cur, id, msg)));
        }
        // Refresh the contacts after every chunk so a chunk the server accepted but whose answer was lost is seen as added, never sent twice.
        try { await reloadContacts(); } catch { /* keep going with what is shown */ }
      }
    } finally {
      S.running = false; draw();
      try { await reloadContacts(); } catch { /* ignore */ }
      draw();
    }
  }
  const chosen = () => resolved().filter((r) => !r.dupe && !S.skipped.has(r.id));
  const start = () => {
    const ids = chosen().map((c) => c.id);
    if (!ids.length) return;
    S.note = ids.length > MAX_BATCH ? `Only the first ${MAX_BATCH} are in this batch. Run another batch for the rest.` : '';
    commit(createBatch({ id: `b${Date.now()}`, pageId, ownerId, itemIds: ids }));
    void run();
  };
  // A request cut off by a reload is saved as "failed" even when the server accepted it: any unfinished item whose customer is already a
  // contact is counted as added (never failed, never sent again).
  const reconcile = () => {
    const present = new Set(resolved().filter((r) => r.dupe).map((r) => r.id));
    update((cur) => cur.items.filter((i) => i.status !== 'done' && present.has(i.id)).reduce((b, i) => markDone(b, i.id), cur));
  };
  const resume = async () => {
    update((b) => resumeBatch(b));
    S.running = true; draw();
    try { await reloadContacts(); } catch { /* keep going with what is shown */ }
    S.running = false;
    reconcile();
    void run();
  };
  const retry = async () => { try { await reloadContacts(); } catch { /* ignore */ } reconcile(); update((b) => retryFailed(b)); void run(); };
  const dismiss = () => { if (storage) { try { storage.removeItem(batchKey(ownerId, pageId)); } catch { /* ignore */ } } S.batch = null; draw(); };

  // ---- batch 2: save the approved personal pages (each on its own; at most CHUNK_SIZE in flight)
  async function runV() {
    if (S.vRunning) return;
    S.vRunning = true; draw();
    try {
      for (;;) {
        const b = S.vBatch;
        if (!b || b.state !== 'running') break;
        const ids = nextChunk(b, CHUNK_SIZE);
        if (!ids.length) break;
        updateV((cur) => markRunning(cur, ids));
        const items = itemsNow();
        // Each contact is saved on its own, so one failure never loses the others. The server checks and sanitizes every variant again.
        const results = await Promise.allSettled(ids.map(async (id) => {
          const it = items.find((i) => i.contactId === id);
          if (!it || it.status !== 'ready') throw new Error('This page is no longer complete');
          await setVariant(pageId, id, it.variant);
        }));
        results.forEach((r, i) => updateV((cur) => (r.status === 'fulfilled' ? markDone(cur, ids[i]) : markFailed(cur, ids[i], r.reason instanceof Error ? r.reason.message : 'Could not save'))));
      }
    } finally {
      S.vRunning = false; draw();
      try { await reloadContacts(); } catch { /* ignore */ }
      draw();
    }
  }
  const saveApproved = () => {
    const selected = approvableIds().filter((id) => S.approved.has(id));
    if (!selected.length || S.vRunning) return;
    S.approved = new Set(); S.vNote = '';
    commitV(createBatch({ id: `v${Date.now()}`, pageId: vKey, ownerId, itemIds: selected }));
    void runV();
  };
  const approvableIds = () => itemsNow().filter((i) => i.status === 'ready' && stateOf(i.contactId) !== 'approved').map((i) => i.contactId);
  const dismissV = () => { if (storage) { try { storage.removeItem(batchKey(ownerId, vKey)); } catch { /* ignore */ } } S.vBatch = null; draw(); };
  const removeVariant = async (id) => {
    S.vNote = '';
    try { await clearVariant(pageId, id); S.vNote = 'Removed. That personal link now shows your standard page.'; } catch (err) { S.vNote = err instanceof Error ? err.message : 'Could not remove'; }
    try { await reloadContacts(); } catch { /* ignore */ }
    draw();
  };

  const exportApproved = (items, report) => {
    const ready = items.filter((i) => i.status === 'ready');
    const text = campaignCsv(ready, contacts(), pageId, origin, { includeEmail: S.includeEmail });
    if (deps.download) { deps.download('approved-links.csv', text); return; }
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const a = el('a'); a.href = url; a.download = 'approved-links.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    void report;
  };

  // ---- drawing
  const box = (title) => { const d = el('div', 'flex flex-col gap-2'); d.appendChild(el('div', 'text-[11px] font-extrabold uppercase tracking-wide text-secondary', title)); return d; };
  const check = (label, checked, onChange, aria) => {
    const l = el('label', 'flex items-center gap-2 text-xs text-white/80 min-h-[24px]');
    const i = el('input'); i.type = 'checkbox'; i.checked = checked; if (aria) i.setAttribute('aria-label', aria);
    i.addEventListener('change', () => onChange(i.checked));
    l.append(i, el('span', '', label));
    return l;
  };
  const btn = (label, onClick, { primary = false, disabled = false } = {}) => {
    const b = el('button', primary ? BTN_PRIMARY : BTN, label); b.type = 'button'; b.disabled = disabled; b.addEventListener('click', onClick); return b;
  };
  const progress = (label, c) => {
    const finished = c.done + c.failed;
    const bar = el('div', 'h-2 rounded-full bg-white/10 overflow-hidden');
    bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-label', label);
    bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', String(c.total)); bar.setAttribute('aria-valuenow', String(finished));
    const fill = el('div', 'h-full bg-primary'); fill.style.width = `${c.total ? Math.round((finished / c.total) * 100) : 0}%`;
    bar.appendChild(fill);
    return bar;
  };
  const failedList = (b, labelOf) => {
    const failed = b.items.filter((i) => i.status === 'failed');
    if (!failed.length) return null;
    const ul = el('ul', 'text-[11px] text-red-400 list-disc pl-4');
    failed.forEach((i) => ul.appendChild(el('li', '', `${labelOf(i.id)}: ${i.error || 'failed'} (attempt ${i.attempts} of ${MAX_ATTEMPTS})`)));
    return ul;
  };

  function drawAdd() {
    const sec = box('1. Add customers');
    const all = resolved();
    const candidates = all.filter((r) => !r.dupe);
    const picked = chosen();
    const b = S.batch;
    if (!b) {
      const row = el('div', 'flex flex-wrap items-center gap-3 text-xs text-white/60');
      row.appendChild(el('span', '', !S.loaded ? 'Looking for your saved businesses…' : candidates.length ? `${candidates.length} saved business${candidates.length === 1 ? '' : 'es'} not yet contacts${candidates.length > MAX_BATCH ? ` (the first ${MAX_BATCH} per batch)` : ''}.` : 'Every saved business is already a contact, or none has a name or company yet.'));
      row.appendChild(btn(`Add ${Math.min(picked.length, MAX_BATCH)} as contacts`, start, { primary: true, disabled: !picked.length || S.running }));
      sec.appendChild(row);
      if (candidates.length > 1) {
        const d = el('details', 'text-xs text-white/70'); d.open = S.chooseOpen;
        d.addEventListener('toggle', () => { S.chooseOpen = d.open; });
        d.appendChild(el('summary', 'cursor-pointer', `Choose which businesses (${picked.length} of ${candidates.length} selected)`));
        const tools = el('div', 'mt-1 flex flex-wrap gap-2');
        tools.append(btn('Select all', () => { S.skipped = new Set(); draw(); }), btn('Select none', () => { S.skipped = new Set(candidates.map((x) => x.id)); draw(); }));
        const ul = el('ul', 'mt-1 grid gap-1 sm:grid-cols-2');
        candidates.forEach((x) => { const li = el('li'); li.appendChild(check(x.label, !S.skipped.has(x.id), (on) => { if (on) S.skipped.delete(x.id); else S.skipped.add(x.id); draw(); }, `Include ${x.label}`)); ul.appendChild(li); });
        tools.appendChild(createTip('bulkSelect'));
        d.append(tools, ul);
        sec.appendChild(d);
      }
      const shared = Object.values(profilesByKey()).filter((p) => p?.ambiguous).map((p) => String(p.names?.[0] || '')).filter(Boolean);
      if (shared.length) {
        const n = el('p', 'text-[11px] text-amber-300', `More than one saved business is called ${shared.map((x) => `\u201c${x}\u201d`).join(', ')}. Their pages are not filled from either until they have different names.`);
        n.setAttribute('role', 'note'); n.appendChild(createTip('bulkSameName')); sec.appendChild(n);
      }
      return sec;
    }
    const c = counts(b);
    const retryable = b.items.filter((i) => i.status === 'failed' && i.attempts < MAX_ATTEMPTS).length;
    const exhausted = b.items.filter((i) => i.status === 'failed' && i.attempts >= MAX_ATTEMPTS).length;
    const interrupted = !S.running && (b.state === 'cancelled' || (b.state === 'running' && (c.queued || c.running)));
    sec.appendChild(progress('Batch progress', c));
    const st = el('p', 'text-xs text-white/70', `${c.done} of ${c.total} added · ${c.failed} failed · ${c.queued + c.running} waiting${c.cancelled ? ` · ${c.cancelled} stopped` : ''}${b.state === 'complete' ? ' · finished' : b.state === 'cancelled' ? ' · cancelled (finished work is kept)' : interrupted ? ' · interrupted' : ''}`);
    st.setAttribute('role', 'status'); st.appendChild(createTip('bulkConcurrency')); sec.appendChild(st);
    const acts = el('div', 'flex flex-wrap gap-2');
    if (S.running && b.state === 'running') acts.appendChild(btn('Cancel', () => update((x) => cancelBatch(x))));
    if (interrupted) acts.appendChild(btn('Resume', () => { void resume(); }));
    if (retryable) acts.appendChild(btn(`Retry failed (${retryable})`, () => { void retry(); }, { disabled: S.running }));
    if (!S.running) acts.appendChild(btn('Dismiss', dismiss));
    acts.appendChild(createTip('bulkRetryCancel'));
    sec.appendChild(acts);
    if (exhausted) sec.appendChild(el('p', 'text-[11px] text-white/50', `${exhausted} item${exhausted === 1 ? '' : 's'} failed ${MAX_ATTEMPTS} times and will not be retried automatically.`));
    const labelOf = (id) => resolved().find((x) => x.id === id)?.label || S.customers.find((x) => String(x.id) === id)?.label || id;
    const fl = failedList(b, labelOf); if (fl) sec.appendChild(fl);
    return sec;
  }

  // Read-only preview of one prospect's page (nothing is saved, sent or looked up).
  let previewView = null;
  async function openPreview(i) {
    try { previewView?.destroy(); } catch { /* ignore */ }
    previewView = null;
    const c = contacts().find((x) => x.id === i.contactId);
    S.preview = { id: i.contactId, label: i.label, applied: [], fallbacks: [], pending: true };
    draw();
    const host = root.querySelector('[data-prospect-preview-host]');
    if (!host) return;
    const view = await (deps.mountProspectPreview || mountProspectPreview)(host, page, c?.fields || {}, i.variant);
    previewView = view;
    S.preview = { id: i.contactId, label: i.label, applied: view.applied, fallbacks: view.fallbacks, pending: false };
    drawPreviewNote();
  }
  function closePreview() { try { previewView?.destroy(); } catch { /* ignore */ } previewView = null; S.preview = null; draw(); }
  function drawPreviewNote() {
    const n = root.querySelector('[data-prospect-preview-note]');
    if (!n || !S.preview) return;
    const p = S.preview;
    n.textContent = `Preview as ${p.label}: ${p.applied.length ? `changed ${p.applied.join(', ')}` : 'nothing changed'}.${p.fallbacks.length ? ` Shows your standard page for: ${p.fallbacks.join(', ')}.` : ''} Your button links and videos are unchanged. Nothing is saved or sent.`;
    try { n.scrollIntoView({ block: 'nearest' }); } catch { /* scrolling is a nicety */ }
  }

  function personalPage(i, items) {
    void items;
    const st = stateOf(i.contactId);
    const v = i.variant || {};
    const wrap = el('div', 'flex flex-col gap-1');
    if (st === 'approved') wrap.appendChild(el('span', 'text-emerald-300', 'Approved and saved'));
    if (st === 'stale') wrap.appendChild(el('span', 'text-amber-300', 'Out of date: your business details changed after this page was approved. The link shows your standard page until you approve it again.'));
    if (st !== 'none') {
      const r = el('span', 'flex flex-wrap items-center gap-2');
      const a = el('a', 'underline text-white/80', 'Preview personal page'); a.href = personalUrl(pageId, i.contactId, ''); a.target = '_blank'; a.rel = 'noopener noreferrer'; a.setAttribute('aria-label', `Preview personal page for ${i.label}`);
      const rm = el('button', 'text-red-400 hover:text-red-200', 'Remove'); rm.type = 'button'; rm.setAttribute('aria-label', `Remove personal page for ${i.label}`); rm.addEventListener('click', () => { void removeVariant(i.contactId); });
      r.append(a, rm); wrap.appendChild(r);
    }
    if (i.status === 'ready' && st !== 'approved') {
      wrap.appendChild(check(st === 'stale' ? 'Approve again' : 'Approve', S.approved.has(i.contactId), (on) => { if (on) S.approved.add(i.contactId); else S.approved.delete(i.contactId); draw(); }, `Approve personal page for ${i.label}`));
      const d = el('details', 'text-white/60'); d.appendChild(el('summary', 'cursor-pointer text-white/70', 'Review'));
      const lines = el('div', 'mt-1 flex flex-col gap-0.5');
      lines.appendChild(el('span', '', `Headline: ${v.headline || '–'}`));
      if (v.heroImage) lines.appendChild(el('span', '', 'Picture: included'));
      if (v.logo) lines.appendChild(el('span', '', 'Logo: included'));
      if (v.accent) { const s = el('span', '', `Colour: ${v.accent}`); s.dataset.accent = v.accent; lines.appendChild(s); }
      if (v.subhead) lines.appendChild(el('span', '', `Subheading: ${v.subhead}`));
      if (v.ctaLabel) lines.appendChild(el('span', '', `Button text: ${v.ctaLabel} (button link stays yours)`));
      if (v.offer) lines.appendChild(el('span', '', `Offer: ${v.offer.name}${v.offer.endsAt ? ` (until ${String(v.offer.endsAt).slice(0, 10)})` : ''}`));
      if (v.bookingUrl) lines.appendChild(el('span', '', `Booking link: ${v.bookingUrl}`));
      if (v.purchaseUrl) lines.appendChild(el('span', '', `Checkout link: ${v.purchaseUrl}`));
      if (v.video) lines.appendChild(el('span', '', 'Video: included'));
      if (v.services?.length) lines.appendChild(el('span', '', `Services: ${v.services.map((x) => x.name).join(', ')}`));
      if (v.products?.length) lines.appendChild(el('span', '', `Products: ${v.products.map((x) => x.name).join(', ')}`));
      lines.appendChild(el('span', 'text-white/40', "Replaces the matching text and pictures on this person's link only. Button destinations stay as you set them, except the calendar and checkout buttons when you turned that on."));
      d.appendChild(lines);
      // Preview as this prospect, before saving or sharing: their name, logo, colour, headline and description, with your button and your videos kept.
      const pv = el('button', 'mt-1 underline text-white/80 self-start', 'Preview as this prospect'); pv.type = 'button'; pv.dataset.prospectPreview = i.contactId;
      pv.setAttribute('aria-label', `Preview as ${i.label}`);
      pv.addEventListener('click', () => { void openPreview(i); });
      d.appendChild(pv); wrap.appendChild(d);
    }
    return wrap;
  }

  function drawVideos() {
    if (!S.videos.length) return null;
    const sec = box('3. Videos');
    { const vp = el('p', 'text-[11px] text-white/40', 'A video made for a company is matched to the contact with that company; videos from your library are never matched on their own, so pick one for each contact. A video that cannot be used is listed below.'); vp.appendChild(createTip('bulkVideos')); sec.appendChild(vp); }
    const a = assignment();
    const list = el('div', 'flex flex-col gap-1');
    contacts().slice(0, MAX_BATCH).forEach((ct) => {
      const name = ct.fields?.company || ct.fields?.firstname || 'contact';
      const l = el('label', 'flex items-center gap-2 text-xs text-white/70');
      l.appendChild(el('span', 'w-1/3 truncate', ct.fields?.company || ct.fields?.firstname || 'Contact'));
      const sel = el('select', 'min-h-[44px] flex-1 rounded-lg border border-white/15 bg-black/30 px-2 text-xs text-white');
      sel.setAttribute('aria-label', `Video for ${name}`);
      const none = el('option', '', a.assigned[ct.id] ? 'Matched by company' : 'No video'); none.value = ''; sel.appendChild(none);
      S.videos.forEach((v) => { const o = el('option', '', v.label || v.id); o.value = v.id; sel.appendChild(o); });
      sel.value = S.overrides[ct.id] || '';
      sel.addEventListener('change', () => { if (sel.value) S.overrides[ct.id] = sel.value; else delete S.overrides[ct.id]; S.approved.delete(ct.id); draw(); });
      l.appendChild(sel); list.appendChild(l);
    });
    sec.appendChild(list);
    if (a.rejected.length) {
      const ul = el('ul', 'text-[11px] text-amber-300 list-disc pl-4'); ul.setAttribute('aria-label', 'Videos not assigned');
      a.rejected.forEach((r) => ul.appendChild(el('li', '', `${r.contactId ? contacts().find((x) => x.id === r.contactId)?.fields?.company || 'A contact' : S.videos.find((v) => v.id === r.videoId)?.label || 'A video'}: ${r.reason}`)));
      sec.appendChild(ul);
    }
    return sec;
  }

  function drawCheck() {
    const sec = box('2. Check each page');
    sec.appendChild((() => { const c = check("Use each business's own booking and checkout link (only calendar and hosted-checkout buttons already on this page are changed; off by default)", S.useBusinessLinks, (on) => { S.useBusinessLinks = on; draw(); }); const w = el('div', 'flex items-center gap-1'); w.append(c, createTip('bulkBusinessLinks')); return w; })());
    sec.appendChild(check('Add button text for each business, such as "Book a call about Sunshine Dental" (the button still goes to your own link; off by default)', S.buttonText, (on) => { S.buttonText = on; S.approved = new Set(); draw(); }, 'Add button text for each business'));
    const items = itemsNow();
    const report = readinessReport(items);
    if (!report.total) { sec.appendChild(el('p', 'text-xs text-white/40', 'No contacts yet. Add saved businesses above first.')); return { sec, items, report }; }
    const st = el('p', 'text-xs text-white/70', `${report.ready} of ${report.total} personal pages are complete (${report.completeness}% average completeness). ${report.note}`);
    st.setAttribute('role', 'status'); sec.appendChild(st);
    if (contacts().length > MAX_BATCH) sec.appendChild(el('p', 'text-[11px] text-white/40', `Showing the first ${MAX_BATCH} contacts.`));
    const wrap = el('div', 'overflow-x-auto');
    const t = el('table', 'w-full text-xs text-left text-white/80');
    t.appendChild(el('caption', 'sr-only', 'Completeness for each contact'));
    const hr = el('tr', 'text-[11px] uppercase tracking-wide text-white/40');
    ['Contact', 'Status', 'Complete', 'Missing or to check', 'Personal page'].forEach((h) => hr.appendChild(el('th', 'px-2 py-1', h)));
    const thead = el('thead'); thead.appendChild(hr);
    const tbody = el('tbody');
    items.forEach((i) => {
      const tr = el('tr', 'border-t border-white/5');
      const name = el('td', 'px-2 py-1', i.label); if (i.company) name.appendChild(el('span', 'text-white/40', ` · ${i.company}`));
      const pp = el('td', 'px-2 py-1 align-top'); pp.appendChild(personalPage(i, items));
      tr.append(name, el('td', 'px-2 py-1', i.status === 'ready' ? 'Complete' : 'Needs attention'), el('td', 'px-2 py-1', `${i.readiness.score}%`), el('td', 'px-2 py-1 text-white/60', [...i.readiness.missing, ...i.warnings].join(', ') || '–'), pp);
      tbody.appendChild(tr);
    });
    t.append(thead, tbody); wrap.appendChild(t); sec.appendChild(wrap);

    const ap = el('div', 'flex flex-col gap-2'); ap.setAttribute('aria-label', 'Approve personal pages');
    { const apn = el('p', 'text-[11px] text-white/40', "Review each complete page, then approve it. Only approved pages are saved, and each shows only on that contact's own link. Anyone else, and the plain link, still see your standard page."); apn.appendChild(createTip('personalPageApproval')); ap.appendChild(apn); }
    const vb = S.vBatch; const vc = vb ? counts(vb) : null;
    const vInterrupted = !!vb && !S.vRunning && (vb.state === 'cancelled' || (vb.state === 'running' && (vc.queued || vc.running)));
    const approvable = approvableIds(); const selected = approvable.filter((id) => S.approved.has(id));
    if (!S.vRunning && !vInterrupted) {
      const r = el('div', 'flex flex-wrap items-center gap-2');
      r.append(btn(`Approve all ready (${approvable.length})`, () => { S.approved = new Set(approvable); draw(); }, { disabled: !approvable.length }),
        btn(`Save ${selected.length} approved page${selected.length === 1 ? '' : 's'}`, saveApproved, { primary: true, disabled: !selected.length }));
      ap.appendChild(r);
    }
    if (vb) {
      ap.appendChild(progress('Saving personal pages', vc));
      const vs = el('p', 'text-xs text-white/70', `${vc.done} of ${vc.total} personal pages saved · ${vc.failed} failed · ${vc.queued + vc.running} waiting${vc.cancelled ? ` · ${vc.cancelled} stopped` : ''}${vb.state === 'complete' ? ' · finished' : vb.state === 'cancelled' ? ' · cancelled (saved pages are kept)' : vInterrupted ? ' · interrupted' : ''}`);
      vs.setAttribute('role', 'status'); ap.appendChild(vs);
      const vRetryable = vb.items.filter((i) => i.status === 'failed' && i.attempts < MAX_ATTEMPTS).length;
      const r = el('div', 'flex flex-wrap gap-2');
      if (S.vRunning && vb.state === 'running') r.appendChild(btn('Cancel saving', () => updateV((x) => cancelBatch(x))));
      if (vInterrupted) r.appendChild(btn('Resume saving', () => { updateV((x) => resumeBatch(x)); void runV(); }));
      if (vRetryable) r.appendChild(btn(`Retry failed pages (${vRetryable})`, () => { updateV((x) => retryFailed(x)); void runV(); }, { disabled: S.vRunning }));
      if (!S.vRunning) r.appendChild(btn('Dismiss', dismissV));
      ap.appendChild(r);
      const fl = failedList(vb, (id) => items.find((i) => i.contactId === id)?.label || id); if (fl) ap.appendChild(fl);
    }
    if (S.vNote) { const n = el('p', 'text-xs text-white/60', S.vNote); n.setAttribute('role', 'status'); ap.appendChild(n); }
    sec.appendChild(ap);
    return { sec, items, report };
  }

  function draw() {
    const head = el('div');
    head.append(el('h3', 'text-sm font-extrabold uppercase tracking-wide text-white', 'Prepare a campaign'),
      el('p', 'text-xs text-white/40 mt-1', `Add your saved businesses as contacts, see what each personal page is missing, approve and save the complete ones, and export the links that are ready. Nothing is discovered, sent or published from here. Batches hold up to ${MAX_BATCH} contacts.`));
    const kids = [head];
    if (S.note) { const n = el('p', 'text-xs text-white/60', S.note); n.setAttribute('role', 'status'); kids.push(n); }
    kids.push(drawAdd());
    const { sec, items, report } = drawCheck();
    kids.push(sec);
    const vs = drawVideos(); if (vs) kids.push(vs);
    const ex = box(`${vs ? '4' : '3'}. Export approved links`);
    ex.appendChild(check('Include email addresses in the file (off by default)', S.includeEmail, (on) => { S.includeEmail = on; draw(); }));
    ex.appendChild(btn(`Export ${report.ready} approved link${report.ready === 1 ? '' : 's'} (CSV)`, () => exportApproved(items, report), { disabled: !report.ready }));
    kids.push(ex);
    if (S.preview) {
      const box2 = el('div', 'rounded-xl border border-white/15 bg-black/30 p-2 flex flex-col gap-2'); box2.setAttribute('role', 'region'); box2.setAttribute('aria-label', 'Prospect preview');
      const note = el('p', 'text-xs text-white/70', ''); note.dataset.prospectPreviewNote = ''; note.setAttribute('role', 'status');
      const host = el('div', 'rounded-lg overflow-y-auto max-h-[70vh] bg-white'); host.dataset.prospectPreviewHost = '';
      box2.append(note, btn('Close preview', closePreview), host);
      kids.push(box2);
    }
    root.replaceChildren(...kids);
    if (S.preview && !S.preview.pending && previewView) { /* the drawn preview was replaced: draw it again */ void reopenPreview(); }
  }
  async function reopenPreview() {
    const p = S.preview; if (!p || S.reopening) return;
    S.reopening = true;
    try {
      const c = contacts().find((x) => x.id === p.id);
      const it = itemsNow().find((x) => x.contactId === p.id);
      const host = root.querySelector('[data-prospect-preview-host]');
      if (host && it) { try { previewView?.destroy(); } catch { /* ignore */ } previewView = await (deps.mountProspectPreview || mountProspectPreview)(host, page, c?.fields || {}, it.variant); drawPreviewNote(); }
    } finally { S.reopening = false; }
  }

  root.refresh = () => draw();   // the Contacts tab calls this after it reloads its list (a CSV import adds contacts from outside this panel)
  draw();
  const videosReady = Promise.resolve().then(() => loadVideos()).then((v) => { S.videos = Array.isArray(v) ? v : []; }).catch(() => { S.videos = []; });
  root.ready = Promise.all([videosReady, Promise.resolve(loadCustomers()).then((r) => { S.customers = r?.customers || []; }).catch(() => { S.customers = []; })]).then(() => undefined).finally(() => { S.loaded = true; draw(); });
  void toast;
  return root;
}
