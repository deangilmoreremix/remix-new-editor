// src/components/outreach/LocalWriterPanel.js
//
// "Write with a model on this device" (checklist section 22): an optional helper that drafts outreach text with a small language model that runs in
// this browser. It sits under the script box in the Script tool.
//
// What it promises, and where each promise is kept:
//   - Only your facts: the prompt carries the prospect's APPROVED research (and the contact's own fields) plus what you type (localWriter.js collectFacts).
//   - Anything not in those facts is shown, not hidden: every number, price, name, place and claim in the draft that is not in the facts is listed (groundingCheck).
//   - Nothing is used or sent automatically: a draft sits in a box until you press "Use this draft"; this panel never sends anything.
//   - The download is yours to start: it shows the size and licence, a progress bar, Cancel, and a Delete button removes it from this device.
//   - A device that cannot run it well gets the built-in templates and a plain message, not a slow model.
//   - No paid service is called and no credits are used. The only network request is the one that fetches the model files from huggingface.co.
import { LOCAL_TASKS, LOCAL_TASK_IDS, collectFacts, writeLocalDraft } from '../../lib/outreach/localWriter.js';
import { templateDraft } from '../../lib/outreach/localWriterFallback.js';
import { LOCAL_MODEL_ID, localRuntime, assessDevice, makeGenerator } from '../../lib/outreach/localLlm.js';
import { clock } from '../../lib/outreach/transcript.js';

const fmtMb = (b) => `${Math.max(1, Math.round(b / 1048576))} MB`;
const asMs = (at) => { const [m, s] = String(at).split(':').map(Number); return ((m || 0) * 60 + (s || 0)) * 1000; };

/**
 * @param {{ getDraft:()=>object, applyDraft:(task:string, text:string, chapters:{at:string,title:string}[]|null)=>void, rerender:()=>void, ui:{el:Function,button:Function,field:Function} }} o
 */
export function createLocalWriterPanel({ getDraft, applyDraft, rerender, ui }) {
  const { el, button } = ui;
  const s = {
    open: false, task: 'script', contactId: '', notes: '', language: 'English', useName: true,
    env: null, // { assess, installed, installedBytes, status, progress, error } filled by refresh()
    force: false, busy: false, note: '', result: null, checked: false, abort: null, runtime: null,
  };

  async function refresh() {
    try {
      const r = s.runtime || (s.runtime = await localRuntime());
      const { detectCapabilities } = await import('../../cinegen/lib/local-ai/capabilities');
      const caps = await detectCapabilities();
      const assess = assessDevice(caps, { deviceMemory: globalThis.navigator?.deviceMemory ?? null }, r.model);
      await r.rt.manager.refresh();
      const st = r.rt.manager.state(LOCAL_MODEL_ID);
      s.env = { assess, status: st?.status || 'not-installed', progress: st?.progress || 0, loaded: st?.loadedBytes || 0, total: st?.totalBytes || 0, installedBytes: st?.installedBytes || 0, error: st?.error || '' };
    } catch (err) {
      s.env = { assess: { mode: 'templates', canTry: false, message: 'The local model code could not be loaded here. The built-in templates are used instead.' }, status: 'unavailable', progress: 0, error: err?.message || '' };
    }
    rerender();
  }

  async function download() {
    const r = s.runtime; if (!r) return;
    s.note = '';
    const unsub = r.rt.manager.subscribe(() => { const st = r.rt.manager.state(LOCAL_MODEL_ID); if (st && s.env) { Object.assign(s.env, { status: st.status, progress: st.progress, loaded: st.loadedBytes, total: st.totalBytes, error: st.error || '' }); rerender(); } });
    try {
      // `acceptedLicence` is passed only by this click, after the size, source and licence were shown above the button.
      await r.rt.manager.download(LOCAL_MODEL_ID, { acceptedLicence: true, backend: s.env?.assess?.backend || undefined });
      s.note = 'The model is on this device. Nothing is written until you press Write.';
    } catch (err) {
      s.note = err?.name === 'AbortError' ? 'Download cancelled. Nothing was kept.' : (err?.message || 'The download failed.');
    } finally { unsub(); await refresh(); }
  }
  const cancelDownload = () => { s.runtime?.rt.manager.cancel(LOCAL_MODEL_ID); };
  async function removeModel() {
    try { await s.runtime.rt.manager.remove(LOCAL_MODEL_ID); s.note = 'The model was deleted from this device. You will be asked before it downloads again.'; } catch (err) { s.note = err?.message || 'Could not delete it.'; }
    await refresh();
  }

  async function write(useModel) {
    const draft = getDraft();
    const contact = (draft.contacts || []).find((c) => String(c.id) === String(s.contactId)) || {};
    const research = draft.research?.[String(contact.id)] || null;
    const { facts } = collectFacts({ contact, research });
    const lines = draft.captions?.lines || [];
    const transcript = lines.slice(0, 60).map((l) => ({ at: clock(l.startMs), text: l.text }));
    s.busy = true; s.note = ''; s.result = null; s.checked = false; s.abort = new AbortController(); rerender();
    try {
      if (useModel) {
        const r = s.runtime;
        const out = await writeLocalDraft(s.task, { facts, userText: s.notes, language: s.language, useName: s.useName, transcript }, { generate: makeGenerator(r), signal: s.abort.signal });
        s.result = { ...out, source: 'model' };
      } else {
        const t = await templateDraft(s.task, { contact, research, lines });
        if (!t.text) throw new Error(LOCAL_TASKS[s.task].needsTranscript ? 'Add captions first: this is written from your recording’s words.' : 'Nothing to write.');
        s.result = { task: s.task, text: t.text, chapters: t.chapters, grounding: { ok: true, flags: [] }, message: 'These are the built-in templates: fixed wording from your own fields and approved facts. No model was used.', source: 'templates' };
      }
    } catch (err) {
      s.note = err?.name === 'AbortError' ? 'Stopped.' : (err?.message || String(err));
    } finally { s.busy = false; s.abort = null; rerender(); }
  }

  const accept = () => {
    const out = s.result; if (!out) return;
    applyDraft(out.task, out.text, out.chapters ? out.chapters.map((c) => ({ startMs: asMs(c.at), title: c.title })) : null);
    s.note = `${LOCAL_TASKS[out.task].label} added. Nothing was sent.`; s.result = null; s.checked = false; rerender();
  };

  function render() {
    const box = el('div', 'flex flex-col gap-3 rounded-xl border border-white/10 p-3');
    box.setAttribute('data-local-writer', '');
    const head = el('div', 'flex items-center justify-between gap-2');
    head.appendChild(el('div', 'text-sm font-bold', 'Write with a model on this device'));
    const toggle = button(s.open ? 'Hide' : 'Show', { small: true });
    toggle.setAttribute('data-local-writer-toggle', ''); toggle.setAttribute('aria-expanded', String(s.open));
    toggle.addEventListener('click', () => { s.open = !s.open; if (s.open && !s.env) refresh(); rerender(); });
    head.appendChild(toggle);
    box.append(head, el('p', 'text-xs text-white/60', 'An optional small model that runs in this browser. It drafts from facts you approved and what you type, shows you anything it added, and never sends or uses a draft by itself. No credits are used.'));
    if (!s.open) return box;
    if (!s.env) { box.appendChild(el('p', 'text-xs text-white/60', 'Checking this device…')); return box; }

    const { assess, status } = s.env;
    const model = s.runtime?.model;
    const installed = status === 'installed';
    const useModel = installed && (assess.mode === 'model' || s.force);

    // --- device and model status
    if (assess.mode === 'templates') {
      const dev = el('div', 'rounded-lg border border-amber-400/30 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-100', assess.message);
      dev.setAttribute('data-local-writer-fallback', '');
      if (assess.canTry && !s.force) {
        const tryIt = button('Try the model anyway', { small: true }); tryIt.setAttribute('data-local-writer-force', '');
        tryIt.addEventListener('click', () => { s.force = true; rerender(); });
        dev.append(' ', tryIt);
      }
      box.appendChild(dev);
    }
    if ((assess.mode === 'model' || s.force) && model) {
      const m = el('div', 'flex flex-col gap-2 rounded-lg bg-white/[0.04] px-3 py-2 text-xs');
      m.setAttribute('data-local-writer-model', '');
      if (installed) {
        m.appendChild(el('div', 'text-white/80', `${model.name} is on this device (${fmtMb(s.env.installedBytes)}). It stays in this browser until you delete it.`));
        const del = button('Delete the model from this device', { small: true }); del.setAttribute('data-local-writer-delete', '');
        del.addEventListener('click', removeModel); m.appendChild(del);
      } else if (status === 'downloading' || status === 'queued') {
        const pct = Math.round((s.env.progress || 0) * 100);
        m.appendChild(el('div', 'text-white/80', `Downloading ${model.name}: ${pct}% (${fmtMb(s.env.loaded)} of about ${fmtMb(s.env.total)}). You can keep working.`));
        const bar = el('div', 'h-1.5 rounded-full bg-white/10 overflow-hidden'); bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-valuenow', String(pct));
        const fill = el('div', 'h-full bg-primary'); fill.style.width = `${pct}%`; bar.appendChild(fill); m.appendChild(bar);
        const c = button('Cancel', { small: true }); c.setAttribute('data-local-writer-cancel', ''); c.addEventListener('click', cancelDownload); m.appendChild(c);
      } else {
        const size = fmtMb(model.sizeBytes[assess.backend || 'wasm']);
        m.appendChild(el('div', 'text-white/80', `One-time download of about ${size} from huggingface.co, kept in this browser. Model: ${model.name}, licence ${model.licence.name} (free to use commercially). The model works on this device; your facts and notes are never sent anywhere.`));
        const d = button(`Download the model (${size})`, { small: true, primary: true }); d.setAttribute('data-local-writer-download', '');
        d.addEventListener('click', download); m.appendChild(d);
        if (status === 'error' && s.env.error) m.appendChild(el('div', 'text-red-300', s.env.error));
      }
      box.appendChild(m);
    }

    // --- who it is for, what to say, what to write
    const draft = getDraft();
    const contacts = draft.contacts || [];
    const sel = el('select', 'w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white');
    sel.setAttribute('data-local-writer-contact', '');
    const none = el('option', 'bg-neutral-900', 'No prospect (use only my notes)'); none.value = ''; sel.appendChild(none);
    for (const c of contacts) { const o = el('option', 'bg-neutral-900', [c.firstName, c.lastName, c.company].filter(Boolean).join(' ') || c.email || String(c.id)); o.value = String(c.id); o.selected = String(c.id) === String(s.contactId); sel.appendChild(o); }
    sel.addEventListener('change', () => { s.contactId = sel.value; s.result = null; rerender(); });
    box.appendChild(ui.field('Who it is for', sel));

    const contact = contacts.find((c) => String(c.id) === String(s.contactId)) || {};
    const { facts, left } = collectFacts({ contact, research: draft.research?.[String(contact.id)] || null });
    const factsBox = el('div', 'rounded-lg bg-white/[0.04] px-3 py-2 text-xs text-white/70');
    factsBox.setAttribute('data-local-writer-facts', '');
    factsBox.appendChild(el('div', 'font-semibold text-white/80', facts.length ? 'Facts the draft may use' : 'No facts about this prospect yet'));
    for (const f of facts) factsBox.appendChild(el('div', '', `${f.label}: ${f.value}`));
    if (left.length) factsBox.appendChild(el('div', 'mt-1 text-white/45', `Not used (not approved or not available): ${left.map((x) => x.token).join(', ')}. Approve them in the Research card to let a draft use them.`));
    box.appendChild(factsBox);

    const notes = el('textarea', 'w-full min-h-[70px] rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white outline-none focus:border-primary/60');
    notes.placeholder = 'What you want to say, in your own words (the draft may repeat these facts)'; notes.value = s.notes; notes.setAttribute('data-local-writer-notes', '');
    notes.addEventListener('input', () => { s.notes = notes.value; });
    box.appendChild(ui.field('What you want to say', notes));

    const tasks = el('div', 'flex flex-wrap gap-1.5');
    for (const id of LOCAL_TASK_IDS) { const b = button(LOCAL_TASKS[id].label, { small: true, selected: s.task === id }); b.setAttribute('data-local-writer-task', id); b.addEventListener('click', () => { s.task = id; s.result = null; rerender(); }); tasks.appendChild(b); }
    box.appendChild(tasks);

    const go = button(s.busy ? 'Writing…' : useModel ? `Write the ${LOCAL_TASKS[s.task].label.toLowerCase()} with the model` : `Write the ${LOCAL_TASKS[s.task].label.toLowerCase()} from templates`, { small: true, primary: true });
    go.setAttribute('data-local-writer-go', ''); go.disabled = s.busy;
    go.addEventListener('click', () => write(useModel));
    const row = el('div', 'flex flex-wrap items-center gap-2'); row.appendChild(go);
    if (s.busy && s.abort) { const stop = button('Stop', { small: true }); stop.addEventListener('click', () => s.abort?.abort()); row.appendChild(stop); }
    box.appendChild(row);
    if (!useModel && (assess.mode === 'model' || s.force)) box.appendChild(el('p', 'text-[11px] text-white/45', 'Download the model above to write with it; until then this button uses the built-in templates.'));

    if (s.note) { const n = el('p', 'text-xs text-white/70', s.note); n.setAttribute('role', 'status'); box.appendChild(n); }

    // --- the draft, with what it added; nothing is used until accepted
    const out = s.result;
    if (out) {
      const d = el('div', 'flex flex-col gap-2 rounded-lg border border-white/10 p-3');
      d.setAttribute('data-local-writer-draft', '');
      d.appendChild(el('div', 'text-xs font-semibold text-white/80', `${LOCAL_TASKS[out.task].label} (${out.source === 'model' ? 'written by the model on this device' : 'built-in template'})`));
      const ta = el('textarea', 'w-full min-h-[90px] rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white');
      ta.value = out.text; ta.addEventListener('input', () => { out.text = ta.value; });
      d.appendChild(ta);
      const flags = out.grounding.flags;
      const g = el('div', `rounded-lg px-3 py-2 text-xs ${flags.length ? 'border border-amber-400/40 bg-amber-400/[0.08] text-amber-100' : 'bg-white/[0.04] text-white/70'}`);
      g.setAttribute('data-local-writer-grounding', '');
      g.appendChild(el('div', 'font-semibold', out.message));
      for (const f of flags) g.appendChild(el('div', '', `• ${f.text}: ${f.why}`));
      if (out.droppedTimestamps?.length) g.appendChild(el('div', '', `Left out: chapter times the model made up (${out.droppedTimestamps.join(', ')}).`));
      d.appendChild(g);
      const needCheck = flags.length > 0;
      let box2 = null;
      if (needCheck) { box2 = el('input'); box2.type = 'checkbox'; box2.checked = s.checked; box2.setAttribute('data-local-writer-checked', ''); box2.addEventListener('change', () => { s.checked = box2.checked; rerender(); }); const lab = el('label', 'flex items-center gap-2 text-xs text-white/80'); lab.append(box2, el('span', '', 'I checked the items above and they are true')); d.appendChild(lab); }
      const acts = el('div', 'flex flex-wrap gap-2');
      const use = button(LOCAL_TASKS[out.task].fills ? 'Use this draft' : 'Copy this draft', { small: true, primary: true }); use.setAttribute('data-local-writer-accept', '');
      use.disabled = needCheck && !s.checked;
      use.addEventListener('click', () => { if (LOCAL_TASKS[out.task].fills) accept(); else { try { navigator.clipboard?.writeText(out.text); s.note = 'Copied. Nothing was sent.'; } catch { s.note = 'Select the text above and copy it.'; } rerender(); } });
      const dis = button('Discard', { small: true }); dis.setAttribute('data-local-writer-discard', ''); dis.addEventListener('click', () => { s.result = null; s.checked = false; rerender(); });
      acts.append(use, dis); d.appendChild(acts);
      box.appendChild(d);
    }
    return box;
  }

  return { render };
}
