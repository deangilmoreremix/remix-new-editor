// src/components/outreach/ApprovedVarsCard.js
//
// "Details you approve for pages and messages" (VO-10 slice B): price, headline, call-to-action text, booking link, purchase link, phone, email, address and brand colour
// of ONE prospect's business. Each is used only after you approve (or type) it; the page it was read from and when stays with it, and every decision is kept in the
// approval history shown under each detail. Nothing here sends, publishes or fetches: it reads the profile and writes rec.approved.vars (research/approvedVars.js).
//
// Built with the studio's own helpers (el, button, field, textInput), passed in. Mounted by ResearchPanel's per-prospect detail (one call: card.render(contact)).
import { VAR_KEYS, VAR_FIELDS, varCandidates, varValues, varDrift, varTrail, approveVar, rejectVar, revokeVar, validateVar } from '../../lib/outreach/research/approvedVars.js';
import { safeUrl } from '../../lib/outreach/research/profile.js';
import { describeEntry } from '../../lib/outreach/review/trail.js';

/**
 * @param {{ getDraft:()=>object, persist:()=>void, rerender:()=>void, ui:{el,button,field,textInput}, profileOf:(id:string)=>object|null, now?:()=>number }} ctx
 * @returns {{ render:(contact:object)=>HTMLElement|null }}
 */
export function createApprovedVarsCard({ getDraft, persist, rerender, ui, profileOf, now = Date.now }) {
  const { el, button, field, textInput } = ui;
  const update = (fn) => { const d = getDraft(); const next = fn(d.research || {}); d.research = next; persist(); rerender(); };
  const iso = () => new Date(now()).toISOString();

  function row(c, key, rec, cands, values, state) {
    const spec = VAR_FIELDS[key]; const cur = rec.approved?.vars?.[key];
    const wrap = el('div', 'flex flex-col gap-1 rounded-lg border border-white/10 p-2'); wrap.setAttribute('data-outreach-var', key);
    const used = values.values[spec.token];
    const head = el('div', 'flex flex-wrap items-center gap-2 text-xs');
    head.appendChild(el('span', 'font-semibold text-white/90', spec.label));
    if (used) head.appendChild(el('span', 'rounded-full border border-emerald-400/50 px-2 py-0.5 text-[10px] text-emerald-300', 'Approved'));
    else if (cur?.decision === 'rejected') head.appendChild(el('span', 'rounded-full border border-red-400/50 px-2 py-0.5 text-[10px] text-red-300', 'Rejected'));
    else head.appendChild(el('span', 'rounded-full border border-white/15 px-2 py-0.5 text-[10px] text-white/60', 'Not approved: left out'));
    wrap.appendChild(head);
    if (used) {
      const src = values.sources[spec.token]; const line = el('div', 'text-xs text-white/80', used); line.setAttribute('data-outreach-var-value', key); wrap.appendChild(line);
      const from = el('div', 'text-[11px] text-white/50'); from.appendChild(document.createTextNode(src.typed ? 'Typed by you' : `From their website${src.readAt ? `, read ${src.readAt.slice(0, 10)}` : ''} `));
      if (!src.typed && safeUrl(src.url)) { const a = el('a', 'text-primary/80 underline', 'source page'); a.href = safeUrl(src.url); a.target = '_blank'; a.rel = 'noopener noreferrer'; from.appendChild(a); }
      wrap.appendChild(from);
      const back = button('Take back', { small: true }); back.setAttribute('data-outreach-var-revoke', key); back.addEventListener('click', () => update((all) => revokeVar(all, c.id, key, { now: iso() }).research)); wrap.appendChild(back);
    } else if (cur?.decision === 'approved') {
      const why = values.left.find((l) => l.token === spec.token)?.reason; wrap.appendChild(el('div', 'text-[11px] text-amber-200', `Approved, but not used: ${why || 'it is no longer valid'}.`));
    }
    const sel = el('select', 'rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-xs text-white'); sel.setAttribute('aria-label', `${spec.label} found on their website`); sel.setAttribute('data-outreach-var-candidate', key);
    const none = el('option', '', cands.length ? `Found on their website (${cands.length})…` : 'Nothing found on their website'); none.value = ''; sel.appendChild(none);
    cands.forEach((cd, i) => { const o = el('option', '', `${cd.value}${cd.label ? ` — ${cd.label}` : ''}`); o.value = String(i); sel.appendChild(o); });
    const typed = textInput('', `Or type ${spec.label.toLowerCase()}`); typed.setAttribute('aria-label', `Type ${spec.label.toLowerCase()}`); typed.setAttribute('data-outreach-var-typed', key);
    const ok = button('Approve', { small: true }); ok.setAttribute('data-outreach-var-approve', key);
    const no = button('Reject', { small: true }); no.setAttribute('data-outreach-var-reject', key);
    const msg = el('span', 'text-[11px] text-amber-200', state.messages[key] || ''); msg.setAttribute('data-outreach-var-message', key);
    const pick = () => { const t = typed.value.trim(); if (t) return { value: t, typed: true }; const cd = cands[Number(sel.value)]; return sel.value !== '' && cd ? { value: cd.value, sourceUrl: cd.sourceUrl, readAt: cd.readAt } : null; };
    const act = (fn) => () => { const input = pick(); if (!input) { state.messages[key] = 'Choose a value from their website, or type one.'; rerender(); return; } const check = validateVar(key, input.value); if (!check.ok) { state.messages[key] = `Not saved: ${check.reason}.`; rerender(); return; } let done = null; update((all) => { done = fn(all, input); return done.research; }); if (done && !done.ok) { state.messages[key] = `Not saved: ${done.reason}.`; rerender(); } else state.messages[key] = ''; };
    ok.addEventListener('click', act((all, input) => approveVar(all, c.id, key, input, { now: iso() })));
    no.addEventListener('click', act((all, input) => rejectVar(all, c.id, key, input, { now: iso() })));
    const actions = el('div', 'flex gap-2'); actions.append(ok, no);
    wrap.append(field(`Use for ${spec.label.toLowerCase()}`, sel), typed, actions, msg);
    const trail = varTrail(rec, key);
    if (trail.length) {
      const hist = el('details', 'text-[11px] text-white/60'); hist.setAttribute('data-outreach-var-trail', key);
      hist.appendChild(el('summary', 'cursor-pointer text-white/70', `Approval history (${trail.length})`));
      const ul = el('ul', 'ml-4 list-disc'); for (const e of trail) ul.appendChild(el('li', '', describeEntry(e))); hist.appendChild(ul);
      wrap.appendChild(hist);
    }
    return wrap;
  }

  const state = { messages: {} };
  function render(c) {
    const rec = getDraft().research?.[String(c?.id)]; if (!rec) return null;
    const profile = profileOf(c.id); const cands = varCandidates(profile); const values = varValues(rec, { now: now() }); const drift = varDrift(rec, profile);
    const box = el('div', 'flex flex-col gap-2'); box.setAttribute('data-outreach-vars', String(c.id));
    box.appendChild(el('h4', 'text-sm font-bold', 'Details for pages and messages'));
    box.appendChild(el('p', 'text-xs text-white/50', 'A detail is used only after you approve it. One you do not approve is left out of the page and shows as a gap in drafts; it is never guessed.'));
    for (const d of drift) box.appendChild(el('p', 'text-[11px] text-amber-200', `The latest scan no longer shows the ${VAR_FIELDS[d.field].label.toLowerCase()} you approved (“${d.value}”). Your approval is unchanged until you decide.`));
    const grid = el('div', 'grid gap-2 sm:grid-cols-2');
    for (const key of VAR_KEYS) grid.appendChild(row(c, key, rec, cands[key], values, state));
    box.appendChild(grid);
    return box;
  }
  return { render };
}
