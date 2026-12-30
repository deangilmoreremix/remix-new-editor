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
//   - No paid service is called and no credits are used. The only network requests fetch the model files (huggingface.co) and the ONNX Runtime WebAssembly files (cdn.jsdelivr.net).
import { LOCAL_TASKS, LOCAL_TASK_IDS, collectFacts, writeLocalDraft, fitText, spokenScript, tokenizeCompany } from '../../lib/outreach/localWriter.js';
import { templateDraft } from '../../lib/outreach/localWriterFallback.js';
import { LOCAL_MODEL_ID, localRuntime, assessDevice, makeGenerator } from '../../lib/outreach/localLlm.js';
import { clock } from '../../lib/outreach/transcript.js';

const fmtMb = (b) => `${Math.max(1, Math.round(b / 1048576))} MB`;
// The browser's own words for a dropped connection are "network error" / "Failed to fetch": say what happened and what to do.
const friendly = (err) => (/network|failed to fetch|load failed|connection|timed? ?out/i.test(String(err?.message)) ? 'The download was interrupted by a network problem. Nothing was kept. Check your connection and press Download to try again.' : (err?.message || 'The download failed.'));
const FORCE_KEY = 'ov-local-writer-force-v1';
const rememberedForce = () => { try { return globalThis.localStorage?.getItem(FORCE_KEY) === '1'; } catch { return false; } };
const rememberForce = (on) => { try { if (on) globalThis.localStorage?.setItem(FORCE_KEY, '1'); else globalThis.localStorage?.removeItem(FORCE_KEY); } catch { /* storage blocked: it is asked again next time */ } };
const asMs = (at) => { const [m, s] = String(at).split(':').map(Number); return ((m || 0) * 60 + (s || 0)) * 1000; };

/**
 * `speak(text) -> Promise<Blob>` is optional: the app's free local voice (Kokoro, localVoiceover.speakLocal). When given, a script can be heard before it is used.
 * @param {{ getDraft:()=>object, applyDraft:(task:string, text:string, chapters:{at:string,title:string}[]|null)=>void, rerender:()=>void, ui:{el:Function,button:Function,field:Function}, speak?:(text:string, o:{signal:AbortSignal})=>Promise<Blob> }} o
 */
export function createLocalWriterPanel({ getDraft, applyDraft, rerender, ui, speak }) {
  const { el, button } = ui;
  const s = {
    open: false, task: 'script', contactId: '', notes: '', tone: '', language: 'English', useName: true, variant: 0,
    audio: null, speaking: false, speakAbort: null,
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
      // "Try the model anyway" is a choice the person made once on a processor-only device: remember it while the model is on this device, so a later visit does not ask again.
      if (st?.status === 'installed' && assess.mode === 'templates' && assess.canTry && rememberedForce()) s.force = true;
      s.env = { assess, status: st?.status || 'not-installed', progress: st?.progress || 0, loaded: st?.loadedBytes || 0, total: st?.totalBytes || 0, installedBytes: st?.installedBytes || 0, error: st?.error || '' };
    } catch (err) {
      s.env = { assess: { mode: 'templates', canTry: false, message: 'The local model code could not be loaded here. The built-in templates are used instead.' }, status: 'unavailable', progress: 0, error: err?.message || '' };
    }
    rerender();
  }

  async function download() {
    const r = s.runtime; if (!r) return;
    s.note = '';
    const unsub = r.rt.manager.subscribe(() => { const st = r.rt.manager.state(LOCAL_MODEL_ID); if (st && s.env) { Object.assign(s.env, { status: st.status, progress: st.progress, loaded: st.loadedBytes, total: st.totalBytes, installedBytes: st.installedBytes || s.env.installedBytes || 0, error: st.error || '' }); rerender(); } });
    try {
      // `acceptedLicence` is passed only by this click, after the size, source and licence were shown above the button.
      await r.rt.manager.download(LOCAL_MODEL_ID, { acceptedLicence: true, backend: s.env?.assess?.backend || undefined });
      s.note = 'The model is on this device. Nothing is written until you press Write.';
    } catch (err) {
      s.note = err?.name === 'AbortError' ? 'Download cancelled. Nothing was kept.' : friendly(err);
    } finally { unsub(); await refresh(); }
  }
  const cancelDownload = () => { s.runtime?.rt.manager.cancel(LOCAL_MODEL_ID); };
  async function removeModel() {
    try { await s.runtime.rt.manager.remove(LOCAL_MODEL_ID); s.force = false; rememberForce(false); s.note = 'The model was deleted from this device. You will be asked before it downloads again.'; } catch (err) { s.note = err?.message || 'Could not delete it.'; }
    await refresh();
  }

  async function write(useModel, variant = 0) {
    const draft = getDraft();
    const contact = (draft.contacts || []).find((c) => String(c.id) === String(s.contactId)) || {};
    const research = draft.research?.[String(contact.id)] || null;
    const { facts } = collectFacts({ contact, research });
    const lines = draft.captions?.lines || [];
    const transcript = lines.slice(0, 60).map((l) => ({ at: clock(l.startMs), text: l.text }));
    s.busy = true; s.note = ''; s.result = null; s.checked = false; s.variant = variant; clearAudio(); s.abort = new AbortController(); rerender();
    try {
      if (useModel) {
        const r = s.runtime;
        const out = await writeLocalDraft(s.task, { facts, userText: s.notes, tone: s.tone, variant, language: s.language, useName: s.useName, transcript }, { generate: makeGenerator(r), signal: s.abort.signal });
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
    const limit = LOCAL_TASKS[out.task].limit;
    let base = out.text;
    if (out.task === 'intro') { // one greeting template for every prospect: the prospect it was written for must not be named in it
      const d = getDraft(); const contact = (d.contacts || []).find((c) => String(c.id) === String(s.contactId)) || {};
      base = tokenizeCompany(base, { contact, facts: collectFacts({ contact, research: d.research?.[String(contact.id)] || null }).facts });
    }
    const text = limit ? fitText(base, limit) : base;
    applyDraft(out.task, text, out.chapters ? out.chapters.map((c) => ({ startMs: asMs(c.at), title: c.title })) : null);
    s.note = `${LOCAL_TASKS[out.task].label} added${text.length < base.trim().length ? ` (shortened to fit the ${limit} character limit)` : ''}. Nothing was sent.`; s.result = null; s.checked = false; clearAudio(); rerender();
  };

  function clearAudio() { s.speakAbort?.abort(); s.speakAbort = null; s.speaking = false; if (s.audio?.url) URL.revokeObjectURL(s.audio.url); s.audio = null; }
  // Hand the draft to the app's free local voice and play it back. Nothing is saved or attached; the voice step does that.
  async function hear() {
    const out = s.result; if (!out || !speak) return;
    const draft = getDraft();
    const contact = (draft.contacts || []).find((c) => String(c.id) === String(s.contactId)) || {};
    const text = spokenScript(out.text, contact, draft.fallbacks);
    if (!text) { s.note = 'There is nothing to say yet.'; rerender(); return; }
    clearAudio(); s.speaking = true; s.note = ''; const ctl = new AbortController(); s.speakAbort = ctl; rerender();
    try {
      const blob = await speak(text, { signal: ctl.signal });
      // Stop (or Discard / a new draft) during engine start-up or the consent prompt does not reach the voice: the speech can still finish.
      // A cancelled or superseded preview must not produce audio or attach to a newer draft.
      if (ctl.signal.aborted || s.speakAbort !== ctl) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
      s.audio = { url: URL.createObjectURL(blob), text };
    }
    catch (err) { if (s.speakAbort === ctl) s.note = err?.name === 'AbortError' ? 'Stopped.' : (err?.message || 'The voice could not be made.'); }
    finally { if (s.speakAbort === ctl) { s.speaking = false; s.speakAbort = null; } rerender(); }
  }
  // Let go of the model's memory without deleting the download: the next draft loads it again.
  async function freeMemory() {
    try { s.runtime?.rt.client.dispose(); s.note = 'Memory released. The model stays downloaded and loads again for the next draft.'; } catch (err) { s.note = err?.message || 'Could not release it.'; }
    rerender();
  }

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
        tryIt.addEventListener('click', () => { s.force = true; rememberForce(true); rerender(); });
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
        del.addEventListener('click', removeModel);
        const free = button('Free memory', { small: true }); free.setAttribute('data-local-writer-free', ''); free.disabled = s.busy;
        free.title = 'Stop the model running in the background. The download stays on this device.'; free.addEventListener('click', freeMemory);
        const mrow = el('div', 'flex flex-wrap gap-2'); mrow.append(del, free); m.appendChild(mrow);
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
        if (status === 'error' && s.env.error) m.appendChild(el('div', 'text-red-300', friendly({ message: s.env.error })));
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
    sel.addEventListener('change', () => { s.contactId = sel.value; s.result = null; clearAudio(); rerender(); });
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
    const tone = el('input', 'w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white outline-none focus:border-primary/60');
    tone.type = 'text'; tone.maxLength = 120; tone.placeholder = 'e.g. warm, plain-spoken, no jargon'; tone.value = s.tone; tone.setAttribute('data-local-writer-tone', '');
    tone.addEventListener('input', () => { s.tone = tone.value; });
    box.appendChild(ui.field('Brand tone (optional)', tone));

    const tasks = el('div', 'flex flex-wrap gap-1.5');
    for (const id of LOCAL_TASK_IDS) { const b = button(LOCAL_TASKS[id].label, { small: true, selected: s.task === id }); b.setAttribute('data-local-writer-task', id); b.addEventListener('click', () => { s.task = id; s.result = null; clearAudio(); rerender(); }); tasks.appendChild(b); }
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
      const dis = button('Discard', { small: true }); dis.setAttribute('data-local-writer-discard', ''); dis.addEventListener('click', () => { s.result = null; s.checked = false; clearAudio(); rerender(); });
      acts.append(use, dis);
      if (out.source === 'model') { const again = button('Write again', { small: true }); again.setAttribute('data-local-writer-again', ''); again.disabled = s.busy; again.title = 'A different wording, from the same facts'; again.addEventListener('click', () => write(true, (s.variant || 0) + 1)); acts.appendChild(again); }
      if (speak && LOCAL_TASKS[out.task].fills && ['script', 'greeting'].includes(LOCAL_TASKS[out.task].fills)) {
        const hearBtn = button(s.speaking ? 'Making the voice…' : 'Hear it with the free local voice', { small: true }); hearBtn.setAttribute('data-local-writer-hear', ''); hearBtn.disabled = s.speaking;
        hearBtn.addEventListener('click', hear); acts.appendChild(hearBtn);
        if (s.speaking) { const stopV = button('Stop', { small: true }); stopV.setAttribute('data-local-writer-hear-stop', ''); stopV.addEventListener('click', () => s.speakAbort?.abort()); acts.appendChild(stopV); }
      }
      d.appendChild(acts);
      if (s.audio) { const au = el('audio', 'w-full'); au.controls = true; au.src = s.audio.url; au.setAttribute('data-local-writer-audio', ''); d.append(au, el('p', 'text-[11px] text-white/45', 'Made on this device with the free local voice. Choose the voice and use it in the Voice step; nothing was saved or sent.')); }
      const lim = LOCAL_TASKS[out.task].limit;
      if (lim && out.text.trim().length > lim) d.appendChild(el('p', 'text-[11px] text-amber-300', `This field holds ${lim} characters. “Use this draft” keeps the first whole sentence or words that fit (now ${out.text.trim().length}).`));
      box.appendChild(d);
    }
    return box;
  }

  return { render };
}
