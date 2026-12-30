// src/components/outreach/LocalVoicePanel.js
//
// The "Free local voice" part of the Voice step (checklist section 20): voice, speed, ready-made lines, pronunciation
// respellings (for the whole campaign and for the prospect being previewed), the model download size and a remove button,
// a low-device or language message, and a way to speak one part of a line again. It runs on this computer; the text
// never leaves it and there are no credits. Respellings are what the person types: nothing is guessed.
import {
  LOCAL_MODEL, LOCAL_VOICE_OPTIONS, VOICEOVER_LINES, MIN_SPEED, MAX_SPEED, clampSpeed, localVoiceId, localLanguageSupport,
  deviceAdvice, probeDevice, probeDeviceAsync, localVoiceStatus, onLocalVoiceStatus, cancelLocalVoice, parseRespellings, respellingsToText, respellingsFor, spokenText, sizeNote, modelStatus, removeModel,
  clearLocalGreetings, splitSegments, renderSegments, replaceSegment, joinSegments, placementReport,
} from '../../lib/outreach/localVoiceover.js';

/**
 * @param {{ getDraft:()=>object, persist:()=>void, rerender:()=>void, ui:{el:Function,button:Function},
 *   previewContact:()=>object|null, previewLine:()=>string, synth:(text:string)=>Promise<{samples:Float32Array,sampleRate:number}>,
 *   saveGreeting:(o:{contactId:string,spoken:string,samples:Float32Array,sampleRate:number,durationSec:number})=>Promise<void>,
 *   insertLine:(text:string)=>void, videoSeconds:()=>number, speechStartSec:()=>number|undefined, device?:object }} o
 */
export function createLocalVoicePanel(o) {
  const { el, button } = o.ui;
  const state = { status: null, note: '', segments: null, busy: false, probe: null, probing: false, live: null };
  // The sync probe cannot tell a real GPU from `navigator.gpu` merely existing; the model manager's detector can. Asked once, on first render.
  const device = () => deviceAdvice(o.device || state.probe || probeDevice());
  function ensureProbe() {
    if (o.device || state.probe || state.probing) return;
    state.probing = true;
    probeDeviceAsync().then((p) => { state.probe = p; }).catch(() => { state.probe = probeDevice(); }).finally(() => { state.probing = false; if (state.live?.isConnected) o.rerender(); });
  }

  // Download / load / speaking progress, updated in place (a full rerender per progress event would rebuild the whole step).
  function paintLive() {
    const box = state.live;
    if (!box?.isConnected) return;
    const s = localVoiceStatus();
    box.hidden = s.phase === 'idle';
    if (box.hidden) return;
    const pct = Math.round(Math.max(0, Math.min(1, s.fraction)) * 100);
    box.querySelector('[data-local-voice-progress-text]').textContent = `${s.message || (s.phase === 'speaking' ? 'Speaking…' : 'Preparing…')}${s.device ? ` (${s.device === 'webgpu' ? 'graphics card' : 'processor'})` : ''}`;
    const bar = box.querySelector('[data-local-voice-progress-bar]');
    bar.style.width = `${pct}%`; bar.parentElement.setAttribute('aria-valuenow', String(pct));
    box.setAttribute('data-local-voice-phase', s.phase);
  }
  // The status listener lives in a module-level set, so a panel that is gone must let go of it (it holds the segment sample buffers). The panel is
  // reused when its step is shown again, so it subscribes on render, and unsubscribes when an event finds its progress box detached or on destroy().
  let unsub = null;
  function onStatus() {
    if (state.live && !state.live.isConnected) { destroy(); return; }
    paintLive();
  }
  function ensureSubscribed() { if (!unsub) unsub = onLocalVoiceStatus(onStatus); }
  function destroy() { if (unsub) { unsub(); unsub = null; } }

  async function refreshStatus() { state.status = await modelStatus(); o.rerender(); }

  function select(options, value, onChange, attr) {
    const sel = el('select', 'w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-white');
    if (attr) sel.setAttribute(attr, '');
    for (const [v, label] of options) { const opt = el('option', 'bg-neutral-900', label); opt.value = v; opt.selected = v === value; sel.appendChild(opt); }
    sel.addEventListener('change', () => onChange(sel.value));
    return sel;
  }

  function segmentEditor(box) {
    const draft = o.getDraft();
    const pc = o.previewContact();
    const line = o.previewLine();
    const map = respellingsFor(draft, pc?.id);
    const wrap = el('div', 'flex flex-col gap-2 rounded-xl border border-white/10 p-3');
    wrap.setAttribute('data-local-segments', '');
    wrap.appendChild(el('div', 'text-sm font-bold', 'Change one part of this greeting'));
    wrap.appendChild(el('p', 'text-xs text-white/60', 'Speaks the greeting one sentence at a time. Change a sentence and only that sentence is spoken again; the others keep their audio.'));
    if (!state.segments) {
      const start = button('Split into parts', { small: true });
      start.setAttribute('data-local-segments-start', '');
      start.disabled = state.busy || !line;
      start.addEventListener('click', async () => {
        state.busy = true; state.note = 'Making each part…'; o.rerender();
        try { state.segments = await renderSegments(splitSegments(spokenText(line, map)), o.synth); state.note = ''; }
        catch (e) { state.note = e.message; }
        state.busy = false; o.rerender();
      });
      wrap.appendChild(start);
    } else {
      state.segments.forEach((seg, i) => {
        const row = el('div', 'flex items-center gap-2');
        const input = el('input', 'min-w-0 flex-1 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-sm text-white');
        input.value = seg.text;
        input.setAttribute('data-local-segment', String(i));
        const redo = button('Speak again', { small: true });
        redo.disabled = state.busy;
        redo.addEventListener('click', async () => {
          state.busy = true; state.note = 'Speaking that part again…'; o.rerender();
          try { state.segments = await replaceSegment(state.segments, i, spokenText(input.value, map), o.synth); state.note = ''; }
          catch (e) { state.note = e.message; }
          state.busy = false; o.rerender();
        });
        row.append(input, redo);
        wrap.appendChild(row);
      });
      const joined = joinSegments(state.segments);
      const useIt = button('Use this for this prospect', { primary: true, small: true });
      useIt.setAttribute('data-local-segments-use', '');
      useIt.disabled = state.busy || !pc;
      useIt.addEventListener('click', async () => {
        state.busy = true; state.note = 'Saving…'; o.rerender();
        try {
          await o.saveGreeting({ contactId: String(pc.id), spoken: spokenText(line, map), samples: joined.samples, sampleRate: joined.sampleRate, durationSec: joined.durationSec });
          state.note = 'Saved: this prospect hears the edited greeting.';
        } catch (e) { state.note = e.message; }
        state.busy = false; o.rerender();
      });
      const reset = button('Start over', { small: true });
      reset.addEventListener('click', () => { state.segments = null; state.note = ''; o.rerender(); });
      const actions = el('div', 'flex gap-2'); actions.append(useIt, reset);
      wrap.appendChild(actions);
      const report = placementReport({ speechSec: joined.durationSec, videoSec: o.videoSeconds(), speechStartSec: o.speechStartSec(), speed: clampSpeed(draft.voice.speed) });
      wrap.appendChild(el('p', `text-[11px] ${report.fits ? 'text-white/45' : 'text-amber-300'}`, `Length ${joined.durationSec.toFixed(1)} s, placed at the start of the video.${report.warning ? ` ${report.warning}` : report.fits ? '' : ` It is ${report.overBySec} s longer than the video${report.suggestedSpeed ? `; speed ${report.suggestedSpeed.toFixed(2)} would fit.` : '.'}`}`));
    }
    box.appendChild(wrap);
  }

  function render() {
    ensureSubscribed();
    const draft = o.getDraft();
    const box = el('div', 'flex flex-col gap-3');
    box.setAttribute('data-local-voice', '');
    const lang = localLanguageSupport(draft.language);
    const dev = device();
    ensureProbe();
    box.appendChild(el('p', 'text-xs text-white/60', `Free voice that runs in this browser (${LOCAL_MODEL.name}, ${LOCAL_MODEL.licence}). No credits. ${LOCAL_MODEL.languages.join(' and ')} only.`));
    if (!lang.ok) { const w = el('p', 'text-xs text-amber-300', lang.reason); w.setAttribute('data-local-voice-language', ''); box.appendChild(w); }
    if (dev.message) { const w = el('p', `text-xs ${dev.level === 'unsupported' ? 'text-red-300' : 'text-amber-300'}`, dev.message); w.setAttribute('data-local-voice-device', dev.level); box.appendChild(w); }

    box.appendChild(select(LOCAL_VOICE_OPTIONS.map((v) => [v.id, v.label]), localVoiceId(draft.voice.localVoice), (v) => {
      draft.voice = { ...draft.voice, localVoice: v, fallbackUrl: '', fallbackDuration: 0 }; o.persist(); o.rerender();
    }, 'data-local-voice-select'));

    const speedRow = el('label', 'flex items-center gap-3 text-sm');
    const speed = el('input', 'flex-1'); speed.type = 'range'; speed.min = String(MIN_SPEED); speed.max = String(MAX_SPEED); speed.step = '0.05';
    speed.value = String(clampSpeed(draft.voice.speed)); speed.setAttribute('data-local-voice-speed', ''); speed.setAttribute('aria-label', 'Speaking speed');
    const speedLabel = el('span', 'w-12 text-right text-xs text-white/60', `${clampSpeed(draft.voice.speed).toFixed(2)}x`);
    speed.addEventListener('input', () => { speedLabel.textContent = `${clampSpeed(speed.value).toFixed(2)}x`; });
    speed.addEventListener('change', () => { draft.voice = { ...draft.voice, speed: clampSpeed(speed.value), fallbackUrl: '', fallbackDuration: 0 }; o.persist(); o.rerender(); });
    speedRow.append(el('span', 'text-xs font-semibold text-secondary', 'Speed'), speed, speedLabel);
    box.appendChild(speedRow);

    // Ready-made lines: name, business, place, product, service, offer, call to action.
    const chips = el('div', 'flex flex-wrap items-center gap-1.5');
    chips.appendChild(el('span', 'text-[11px] text-white/45', 'Add a line:'));
    for (const l of VOICEOVER_LINES) {
      const b = el('button', 'rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary hover:bg-primary/20', l.label);
      b.type = 'button'; b.setAttribute('data-local-line', l.id);
      b.addEventListener('click', () => o.insertLine(l.text));
      chips.appendChild(b);
    }
    box.appendChild(chips);
    box.appendChild(el('p', 'text-[11px] text-white/45', 'A prospect without that detail does not get that line: nothing is made up.'));

    // Pronunciation: what the person types, applied to whole words.
    const pc = o.previewContact();
    const all = el('textarea', 'min-h-[56px] w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white');
    all.setAttribute('data-local-respell-all', ''); all.placeholder = 'Nguyen = win\nCholula = cho-loo-la'; all.value = respellingsToText(draft.voice.respell);
    all.addEventListener('change', () => { draft.voice = { ...draft.voice, respell: parseRespellings(all.value), fallbackUrl: '', fallbackDuration: 0 }; o.persist(); o.rerender(); });
    box.append(el('div', 'text-xs font-semibold text-secondary', 'How to say words (one per line: word = how it sounds)'), all);
    if (pc) {
      const one = el('textarea', 'min-h-[40px] w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white');
      one.setAttribute('data-local-respell-one', ''); one.placeholder = 'Only for this prospect'; one.value = respellingsToText(draft.respell?.[String(pc.id)]);
      one.addEventListener('change', () => {
        const next = { ...(draft.respell || {}) }; const m = parseRespellings(one.value);
        if (Object.keys(m).length) next[String(pc.id)] = m; else delete next[String(pc.id)];
        draft.respell = next; o.persist(); o.rerender();
      });
      box.append(el('div', 'text-xs font-semibold text-secondary', `Only for ${[pc.firstName, pc.lastName].filter(Boolean).join(' ') || pc.email || 'this prospect'} (wins over the list above)`), one);
    }

    // Live progress of the model download, the load from the browser's saved copy, and each sentence. Hidden when nothing is running.
    const live = el('div', 'flex flex-col gap-1.5 rounded-xl border border-primary/30 bg-primary/5 p-3');
    live.setAttribute('data-local-voice-live', ''); live.hidden = true; live.setAttribute('role', 'status');
    const track = el('div', 'h-1.5 w-full overflow-hidden rounded-full bg-white/10'); track.setAttribute('role', 'progressbar'); track.setAttribute('aria-valuemin', '0'); track.setAttribute('aria-valuemax', '100');
    const fill = el('div', 'h-full bg-primary'); fill.setAttribute('data-local-voice-progress-bar', ''); fill.style.width = '0%'; track.appendChild(fill);
    const liveText = el('span', 'flex-1 text-xs text-white/80'); liveText.setAttribute('data-local-voice-progress-text', '');
    const stop = button('Stop', { small: true }); stop.setAttribute('data-local-voice-cancel', ''); stop.addEventListener('click', () => cancelLocalVoice());
    const liveRow = el('div', 'flex items-center gap-2'); liveRow.append(liveText, stop);
    live.append(liveRow, track);
    box.appendChild(live);
    state.live = live;
    Promise.resolve().then(paintLive);

    // Model download and cache controls.
    const model = el('div', 'flex flex-wrap items-center gap-2 text-[11px] text-white/55');
    model.setAttribute('data-local-model', '');
    const st = state.status;
    model.appendChild(el('span', 'flex-1', st ? (st.cached ? `Voice model downloaded (about ${LOCAL_MODEL.sizeMB} MB).` : `Not downloaded yet. ${sizeNote()}`) : sizeNote()));
    if (!st) { const check = button('Check', { small: true }); check.addEventListener('click', refreshStatus); model.appendChild(check); }
    if (st?.cached) {
      const rm = button('Remove the voice model', { small: true });
      rm.setAttribute('data-local-model-remove', '');
      rm.addEventListener('click', async () => { try { await removeModel(); state.note = 'Voice model removed from this browser.'; } catch (e) { state.note = e.message; } await refreshStatus(); });
      model.appendChild(rm);
    }
    const forget = button('Forget made greetings', { small: true });
    forget.setAttribute('data-local-forget', '');
    forget.addEventListener('click', () => { const n = clearLocalGreetings(draft); o.persist(); state.note = n ? `Forgot ${n} made greeting${n === 1 ? '' : 's'}; they will be made again.` : 'There were no made greetings.'; o.rerender(); });
    model.appendChild(forget);
    box.appendChild(model);

    if (lang.ok && dev.level !== 'unsupported') segmentEditor(box);
    if (state.note) { const n = el('p', 'text-xs text-primary', state.note); n.setAttribute('role', 'status'); box.appendChild(n); }
    return box;
  }

  return { render, state, refreshStatus, destroy };
}
