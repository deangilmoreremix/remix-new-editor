// src/components/outreach/CampaignReviewPanel.js
//
// Two cards for the Outreach studio, built on src/lib/outreach/campaignReview.js:
//   renderTiers()   Prospects step: the campaign size tier, a plain safety plan, and (when a list was too long) the contacts that did not fit.
//   renderReview()  Generate step, once a campaign exists: every prospect with its readiness, filters, approve / needs-an-asset / override per row,
//                   bulk approve of the ready rows, and an export of the approved rows only.
// Decisions are written into draft.research[<contact id>].review and saved through the studio's persist(), which already saves the draft to this
// browser (localStorage + the IndexedDB backup) and, when signed in, to the account (research/cloudSync.js, revision-checked). Nothing here sends,
// publishes or generates anything.
import {
  CAMPAIGN_TIERS, CAMPAIGN_LIMIT, tierFor, safetyPlan, planInputs, lookupDevice, splitIntoBatches, contactsCsv,
  buildReview, filterRows, FILTERS, CHECKS, WAIVABLE, approveRow, approveAllReady, flagNeedsAsset, setWaiver, clearWaiver, clearDecision, approvedRows, exportCsv, exportFiles,
} from '../../lib/outreach/campaignReview.js';
import { fillTemplate, contactValues } from '../../lib/outreach/draft.js';

const STATUS_LABEL = { ready: 'Ready', missing: 'Missing something', failed: 'Failed', approved: 'Approved', 'needs-asset': 'Needs an asset', changed: 'Changed since approved' };
const STATUS_TONE = {
  ready: 'border-primary/40 text-primary', approved: 'border-emerald-400/50 text-emerald-300', failed: 'border-red-400/40 text-red-300',
  missing: 'border-amber-300/40 text-amber-200', 'needs-asset': 'border-amber-300/40 text-amber-200', changed: 'border-amber-300/40 text-amber-200',
};
const CELL = { ok: ['✓', 'text-emerald-300', 'ok'], missing: ['–', 'text-amber-200', 'missing'], failed: ['!', 'text-red-300', 'failed'], waived: ['~', 'text-sky-300', 'waived'], na: ['·', 'text-white/30', 'not needed'] };
const PAGE = 100;

function saveBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
const safeName = (s) => String(s || 'campaign').replace(/[^\w-]+/g, '_').slice(0, 60) || 'campaign';

/**
 * @param {{ getDraft:()=>object, persist:()=>void, rerender:()=>void, ui:{el:Function,button:Function,card:Function},
 *           now?:()=>number, lookup?:()=>Promise<object>, getOverflow?:()=>object[], clearOverflow?:()=>void,
 *           download?:(name:string, blob:Blob)=>void, makeZip?:(files:object[])=>Promise<Uint8Array>, syncNote?:(()=>string)|null }} ctx
 */
export function createCampaignReviewPanel({ getDraft, persist, rerender, ui, now = () => Date.now(), lookup = lookupDevice, getOverflow = () => [], clearOverflow = () => {}, download = saveBlob, makeZip = null, syncNote = null }) {
  const { el, button, card } = ui;
  const state = { filter: 'all', limit: PAGE, open: '', form: null, message: '', env: null, envAsked: false };
  const draft = () => getDraft();

  const chip = (text, tone = '') => el('span', `rounded-full border px-2 py-0.5 text-[11px] font-semibold ${tone || 'border-white/15 text-white/70'}`, text);
  const say = (m) => { state.message = m; rerender(); };

  // ---------------------------------------------------------------- tiers
  function renderTiers() {
    const d = draft(); const contacts = d.contacts || [];
    if (!state.envAsked) { state.envAsked = true; Promise.resolve().then(() => lookup()).then((e) => { state.env = e || {}; rerender(); }).catch(() => { state.env = {}; }); }
    const plan = safetyPlan({ ...planInputs(d, { greetingOf: (c) => fillTemplate(d.greeting, contactValues(c), d.fallbacks).trim().toLowerCase() }), depth: 'quick', storage: state.env?.storage || null, device: state.env?.device || null });
    const overflow = getOverflow() || [];
    const box = card('Campaign size', 'Which tier this list is in, and what it means for this browser. Every number comes from a limit in the code or from what your browser reports.');
    box.setAttribute('data-outreach-tiers', '');
    const row = el('div', 'flex flex-wrap items-center gap-2');
    for (const t of CAMPAIGN_TIERS) {
      const on = plan.tier.tier === t;
      const c = chip(`Up to ${t}`, on ? 'border-primary/60 bg-primary/10 text-primary' : 'border-white/10 text-white/45');
      c.setAttribute('data-outreach-tier', String(t)); if (on) c.setAttribute('aria-current', 'true');
      row.appendChild(c);
    }
    box.appendChild(row);
    const total = contacts.length + overflow.length; const whole = tierFor(total);
    box.appendChild(el('p', 'text-sm text-white/80', contacts.length
      ? `${contacts.length} contact${contacts.length === 1 ? '' : 's'} in this campaign: tier ${plan.tier.tier || CAMPAIGN_LIMIT}${plan.tier.headroom ? ` (${plan.tier.headroom} spare)` : ''}. ${plan.evidence}`
      : 'Add contacts to see which tier the list is in.'));
    const summary = box.lastChild; summary.setAttribute('data-outreach-tier-summary', '');
    if (overflow.length || whole.over) {
      const batches = splitIntoBatches(Array.from({ length: total }, (_, i) => ({ id: i })), CAMPAIGN_LIMIT);
      const over = el('div', 'flex flex-col gap-2 rounded-xl border border-amber-300/40 bg-amber-300/5 p-3 text-sm'); over.setAttribute('data-outreach-tier-over', '');
      over.appendChild(el('p', 'font-semibold text-amber-200', `${total} contacts is more than one campaign can hold (${CAMPAIGN_LIMIT}).`));
      over.appendChild(el('p', 'text-white/70', `Nothing was dropped. This campaign has the first ${contacts.length}${overflow.length ? `; the other ${overflow.length} are held aside and are not in it` : ''}. Run them as ${batches.length} campaigns: ${batches.map((b) => `${b.from}–${b.to}`).join(', ')}.`));
      if (overflow.length) {
        const dl = button(`Download the ${overflow.length} that did not fit (CSV)`, { small: true }); dl.setAttribute('data-outreach-tier-overflow-csv', '');
        dl.addEventListener('click', () => download(`${safeName(d.name)}-next-batch.csv`, new Blob([contactsCsv(overflow)], { type: 'text/csv' })));
        const drop = button('I have saved them', { small: true }); drop.setAttribute('data-outreach-tier-overflow-clear', '');
        drop.addEventListener('click', () => { clearOverflow(); rerender(); });
        const r = el('div', 'flex flex-wrap gap-2'); r.append(dl, drop); over.appendChild(r);
        over.appendChild(el('p', 'text-[11px] text-white/50', 'The held-aside contacts are kept only until you leave this page or press the second button. Download them first.'));
      }
      box.appendChild(over);
    }
    const list = el('div', 'flex flex-col divide-y divide-white/5 text-xs'); list.setAttribute('data-outreach-tier-plan', '');
    for (const i of plan.items) {
      const line = el('div', 'flex flex-col gap-0.5 py-2'); line.setAttribute('data-outreach-tier-item', i.id);
      const head = el('div', 'flex flex-wrap items-center gap-2');
      head.append(el('span', 'font-semibold text-white/85', i.label), el('span', 'text-white/70', i.value), chip(i.status === 'warn' || i.status === 'over' ? 'Check' : i.status === 'ok' ? 'OK' : 'Note', i.status === 'warn' || i.status === 'over' ? 'border-amber-300/40 text-amber-200' : i.status === 'ok' ? 'border-primary/40 text-primary' : ''));
      line.append(head, el('span', 'text-white/55', i.note), el('span', 'text-[10px] text-white/35', `Source: ${i.source}`));
      list.appendChild(line);
    }
    box.appendChild(list);
    if (plan.recommendedBatch && !overflow.length && !whole.over) box.appendChild(el('p', 'text-xs text-amber-200', `Suggested: run this list in batches of ${plan.recommendedBatch}. This is a cautious suggestion, not a measured limit.`));
    return box;
  }

  // ---------------------------------------------------------------- review
  const write = (res, doneText) => {
    if (!res.ok) { say(res.reason || 'That could not be done.'); return false; }
    draft().research = res.research; persist();
    state.message = `${doneText}${res.synced === false ? ' (kept on this device only: this prospect’s research has not finished, so it is not saved to your account)' : ''}`;
    rerender(); return true;
  };

  function renderReview() {
    const d = draft();
    const box = card('Campaign review', 'Every prospect, with what is ready and what is missing. Approve each one, or approve everything that is ready. Nothing is sent or published from here.');
    box.setAttribute('data-outreach-review', '');
    if (!(d.contacts || []).length) { box.appendChild(el('p', 'text-xs text-white/55', 'Add contacts first.')); return box; }
    const review = buildReview(d, { now: now() });
    const c = review.counts;
    const sum = el('div', 'flex flex-wrap gap-2'); sum.setAttribute('data-outreach-review-counts', '');
    for (const [k, label] of [['ready', 'Ready'], ['approved', 'Approved'], ['missing', 'Missing something'], ['failed', 'Failed'], ['needs-asset', 'Needs an asset'], ['changed', 'Changed']]) {
      const s = chip(`${c[k]} ${label.toLowerCase()}`, c[k] ? STATUS_TONE[k] : 'border-white/10 text-white/40'); s.setAttribute('data-outreach-review-count', k); sum.appendChild(s);
    }
    box.appendChild(sum);

    // filters
    const bar = el('div', 'flex flex-wrap items-center gap-2');
    const sel = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-xs text-white'); sel.setAttribute('aria-label', 'Show prospects'); sel.setAttribute('data-outreach-review-filter', '');
    const opts = [...FILTERS.map(([id, label]) => [id, `${label}${id === 'all' ? ` (${c.total})` : c[id] !== undefined ? ` (${c[id]})` : ''}`]),
      ...CHECKS.filter(([k]) => review.byCheck[k]).map(([k, label]) => [`missing:${k}`, `Missing: ${label.toLowerCase()} (${review.byCheck[k]})`])];
    for (const [id, label] of opts) { const o = el('option', '', label); o.value = id; o.selected = state.filter === id; sel.appendChild(o); }
    sel.addEventListener('change', () => { state.filter = sel.value; state.limit = PAGE; rerender(); });
    const all = button(`Approve all ready (${c.ready})`, { primary: true, small: true }); all.disabled = !c.ready; all.setAttribute('data-outreach-review-approve-all', '');
    all.addEventListener('click', () => {
      const res = approveAllReady(draft().research || {}, review.rows, { now: now() });
      draft().research = res.research; persist(); state.message = res.approved.length ? `Approved ${res.approved.length} prospect${res.approved.length === 1 ? '' : 's'}. The rest were left as they were.` : 'Nothing was ready to approve.'; rerender();
    });
    bar.append(sel, all); box.appendChild(bar);

    // table
    const shown = filterRows(review.rows, state.filter);
    const wrap = el('div', 'max-h-[460px] overflow-auto rounded-xl border border-white/10');
    const table = el('table', 'w-full min-w-[820px] border-collapse text-left text-xs'); table.setAttribute('data-outreach-review-table', '');
    const thead = el('thead', 'sticky top-0 bg-panel-bg text-white/60'); const hr = el('tr', '');
    hr.appendChild(el('th', 'px-3 py-2 font-semibold', 'Prospect'));
    for (const [k, label] of CHECKS) { const th = el('th', 'px-2 py-2 text-center font-semibold', label); th.setAttribute('data-outreach-review-col', k); hr.appendChild(th); }
    hr.append(el('th', 'px-2 py-2 font-semibold', 'Status'), el('th', 'px-2 py-2 font-semibold', 'Actions')); thead.appendChild(hr); table.appendChild(thead);
    const tbody = el('tbody', 'divide-y divide-white/5');
    for (const r of shown.slice(0, state.limit)) {
      const tr = el('tr', ''); tr.setAttribute('data-outreach-review-row', r.id); tr.setAttribute('data-status', r.status);
      const who = el('td', 'px-3 py-2'); who.append(el('div', 'font-semibold text-white', r.name || r.id), el('div', 'text-white/45', r.company || r.email || '')); tr.appendChild(who);
      for (const [k] of CHECKS) {
        const ch = r.checks[k]; const [glyph, tone, word] = CELL[ch.state];
        const td = el('td', 'px-2 py-2 text-center'); const s = el('span', tone, glyph); s.setAttribute('role', 'img'); s.setAttribute('aria-label', `${word}${ch.why ? `: ${ch.why}` : ''}`); s.title = ch.why || word; s.setAttribute('data-check', `${k}:${ch.state}`);
        td.appendChild(s); tr.appendChild(td);
      }
      const st = el('td', 'px-2 py-2'); const stChip = chip(STATUS_LABEL[r.status], STATUS_TONE[r.status]); stChip.setAttribute('data-outreach-review-status', r.status); st.appendChild(stChip); tr.appendChild(st);
      const act = el('td', 'px-2 py-2'); const group = el('div', 'flex flex-wrap gap-1');
      const approve = button(r.status === 'approved' ? 'Approved' : r.status === 'changed' ? 'Approve again' : 'Approve', { small: true }); approve.setAttribute('data-outreach-review-approve', r.id);
      approve.disabled = r.status === 'approved' || r.base !== 'ready' || !r.hasRecord;
      approve.title = approve.disabled && r.status !== 'approved' ? (r.reasons[0] || 'Not ready') : '';
      approve.addEventListener('click', () => write(approveRow(draft().research || {}, r, { now: now() }), `Approved ${r.name || r.id}.`));
      const needs = button('Needs asset', { small: true }); needs.setAttribute('data-outreach-review-needs', r.id); needs.disabled = !r.hasRecord;
      needs.addEventListener('click', () => { state.open = r.id; state.form = { kind: 'asset', assets: '', note: '' }; rerender(); });
      const over = button('Override', { small: true }); over.setAttribute('data-outreach-review-override', r.id); over.disabled = !r.hasRecord || !r.missingKeys.some((k) => WAIVABLE.includes(k)) && !r.waivedKeys.length;
      over.addEventListener('click', () => { state.open = r.id; state.form = { kind: 'waive', check: r.missingKeys.find((k) => WAIVABLE.includes(k)) || '', note: '' }; rerender(); });
      group.append(approve, needs, over);
      if (r.decision?.decision) { const undo = button('Undo', { small: true }); undo.setAttribute('data-outreach-review-undo', r.id); undo.addEventListener('click', () => write(clearDecision(draft().research || {}, r.id), `Removed the decision for ${r.name || r.id}.`)); group.appendChild(undo); }
      act.appendChild(group); tr.appendChild(act); tbody.appendChild(tr);
      if (r.reasons.length || r.decision?.note || r.waivedKeys.length || state.open === r.id) {
        const more = el('tr', ''); more.setAttribute('data-outreach-review-detail', r.id);
        const td = el('td', 'px-3 pb-2 text-white/55'); td.colSpan = CHECKS.length + 3;
        if (r.reasons.length) td.appendChild(el('div', '', r.reasons.slice(0, 4).join(' · ')));
        if (r.decision?.decision === 'needs-asset') td.appendChild(el('div', 'text-amber-200', `Needs: ${(r.decision.assets || []).join(', ') || 'an asset'}${r.decision.note ? ` — ${r.decision.note}` : ''}`));
        for (const k of r.waivedKeys) {
          const w = el('div', 'flex flex-wrap items-center gap-2 text-sky-300'); w.append(el('span', '', `Override on ${CHECKS.find(([x]) => x === k)[1].toLowerCase()}: ${r.checks[k].why}`));
          const rm = button('Remove', { small: true }); rm.setAttribute('data-outreach-review-unwaive', `${r.id}:${k}`); rm.addEventListener('click', () => write(clearWaiver(draft().research || {}, r.id, k), 'Override removed.')); w.appendChild(rm); td.appendChild(w);
        }
        if (state.open === r.id && state.form) td.appendChild(form(r));
        more.appendChild(td); tbody.appendChild(more);
      }
    }
    table.appendChild(tbody); wrap.appendChild(table); box.appendChild(wrap);
    box.appendChild(el('p', 'text-xs text-white/50', `Showing ${Math.min(shown.length, state.limit)} of ${shown.length}${state.filter !== 'all' ? ' matching' : ''}.`));
    if (shown.length > state.limit) { const more = button(`Show ${Math.min(PAGE, shown.length - state.limit)} more`, { small: true }); more.setAttribute('data-outreach-review-more', ''); more.addEventListener('click', () => { state.limit += PAGE; rerender(); }); box.appendChild(more); }

    // export
    const ok = approvedRows(review);
    const ex = el('div', 'flex flex-wrap items-center gap-2 border-t border-white/10 pt-3'); ex.setAttribute('data-outreach-review-export', '');
    const csv = button(`Download approved links (CSV, ${ok.length})`, { small: true }); csv.disabled = !ok.length; csv.setAttribute('data-outreach-review-csv', '');
    csv.addEventListener('click', () => { download(`${safeName(d.name)}-approved-links.csv`, new Blob([exportCsv(d, buildReview(d, { now: now() }))], { type: 'text/csv' })); say(`Downloaded ${ok.length} approved prospect${ok.length === 1 ? '' : 's'}.`); });
    const zip = button(`Download approved pack (.zip, ${ok.length})`, { small: true }); zip.disabled = !ok.length; zip.setAttribute('data-outreach-review-zip', '');
    zip.addEventListener('click', async () => {
      try {
        const files = exportFiles(d, buildReview(d, { now: now() }), { now: now() });
        const bytes = await (makeZip ? makeZip(files) : import('../../lib/outreach/zipStore.js').then((m) => m.createZip(files)));
        download(`${safeName(d.name)}-approved-pack.zip`, new Blob([bytes], { type: 'application/zip' })); say(`Downloaded a pack of ${ok.length} approved prospect${ok.length === 1 ? '' : 's'}.`);
      } catch { say('The pack could not be made.'); }
    });
    ex.append(csv, zip, el('span', 'text-[11px] text-white/45', 'Only approved prospects. Links and picture addresses only: no media is copied, nothing is sent.')); box.appendChild(ex);
    if (state.message) { const m = el('p', 'text-xs text-amber-200', state.message); m.setAttribute('role', 'status'); m.setAttribute('data-outreach-review-message', ''); box.appendChild(m); }
    const note = syncNote ? syncNote() : ''; if (note) box.appendChild(el('p', 'text-[11px] text-white/40', `Saved here and in your account: ${note}`));
    return box;
  }

  function form(r) {
    const f = state.form; const wrap = el('form', 'mt-2 flex flex-wrap items-end gap-2 rounded-lg border border-white/10 p-2'); wrap.setAttribute('data-outreach-review-form', f.kind);
    const input = (label, value, onInput, attr) => { const l = el('label', 'flex flex-col gap-1 text-[11px] text-white/60'); const i = el('input', 'rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-xs text-white'); i.value = value || ''; i.setAttribute('data-outreach-review-field', attr); i.addEventListener('input', () => onInput(i.value)); l.append(label, i); return l; };
    if (f.kind === 'asset') {
      wrap.append(input('What is needed (comma separated)', f.assets, (v) => { f.assets = v; }, 'assets'), input('Note', f.note, (v) => { f.note = v; }, 'note'));
      const go = button('Save exception', { small: true, primary: true }); go.type = 'submit'; wrap.appendChild(go);
      wrap.addEventListener('submit', (e) => { e.preventDefault(); const ok = write(flagNeedsAsset(draft().research || {}, r.id, { assets: f.assets.split(','), note: f.note }, { now: now() }), `${r.name || r.id} needs an asset.`); if (ok) { state.form = null; state.open = ''; } });
    } else {
      const choose = el('label', 'flex flex-col gap-1 text-[11px] text-white/60'); const s = el('select', 'rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-xs text-white'); s.setAttribute('data-outreach-review-field', 'check');
      for (const k of r.missingKeys.filter((x) => WAIVABLE.includes(x))) { const o = el('option', '', CHECKS.find(([x]) => x === k)[1]); o.value = k; o.selected = k === f.check; s.appendChild(o); }
      s.addEventListener('change', () => { f.check = s.value; }); choose.append('Skip this check', s);
      wrap.append(choose, input('Why', f.note, (v) => { f.note = v; }, 'note'));
      const go = button('Save override', { small: true, primary: true }); go.type = 'submit'; go.disabled = !s.options.length; wrap.appendChild(go);
      wrap.addEventListener('submit', (e) => { e.preventDefault(); const ok = write(setWaiver(draft().research || {}, r.id, f.check, f.note, { now: now() }), 'Override saved. Approve the prospect again to include it.'); if (ok) { state.form = null; state.open = ''; } });
    }
    const cancel = button('Cancel', { small: true }); cancel.addEventListener('click', () => { state.form = null; state.open = ''; rerender(); }); wrap.appendChild(cancel);
    return wrap;
  }

  return { renderTiers, renderReview, state };
}
