// src/components/outreach/SpeechCoachPanel.js
//
// "Speech coach" inside the Captions panel (checklist section 11): pace, speaking against silence, filler words, repeated
// words and long pauses, worked out in the browser from the words Whisper heard. Every problem is on a small timeline and
// in a list the person can look at, play, and tick. Nothing is cut until they press Cut, and the cuts go into the same cut
// list as "Remove pauses" (so each one can also be undone there). It sends nothing anywhere and uses no credits.
import { analyzeSpeech, cutsForIssues } from '../../lib/outreach/speechCoach.js';

const KIND = { filler: ['“um” or “uh”', 'bg-amber-400'], repeat: ['Repeated', 'bg-sky-400'], pause: ['Long pause', 'bg-fuchsia-400'], maybe: ['Maybe filler', 'bg-white/40'] };
const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
const seconds = (n) => `${n.toFixed(1)} s`;

/**
 * @param {{ getWords:()=>object[], getCuts:()=>number[][], getDuration:()=>number, addCuts:(cuts:number[][])=>void|Promise<void>, restoreCuts:(cuts:number[][])=>void|Promise<void>,
 *   seekMs:(ms:number)=>void, rerender:()=>void, ui:{el:Function,button:Function} }} o
 */
export function createSpeechCoachPanel({ getWords, getCuts, getDuration, addCuts, restoreCuts, seekMs, rerender, ui }) {
  const { el, button } = ui;
  // `undo` holds the cut lists from before each speech cut, for this session only. The cut list itself stays editable.
  const state = { open: false, chosen: null, undo: [], note: '' };

  function render({ captionsHaveWords }) {
    const box = el('div', 'flex flex-col gap-3 rounded-xl border border-white/10 p-3');
    box.setAttribute('data-speech-coach', '');
    const head = el('div', 'flex items-center justify-between gap-2');
    head.appendChild(el('div', 'text-sm font-bold', 'Speech coach'));
    const toggle = button(state.open ? 'Hide' : 'Show', { small: true });
    toggle.setAttribute('data-speech-coach-toggle', '');
    toggle.setAttribute('aria-expanded', String(state.open));
    toggle.addEventListener('click', () => { state.open = !state.open; rerender(); });
    head.appendChild(toggle);
    box.appendChild(head);
    box.appendChild(el('p', 'text-xs text-white/60', 'Pace, “um” sounds, repeated words and long pauses, worked out on this computer from your captions. Nothing is cut until you press Cut.'));
    if (!state.open) return box;

    const words = getWords();
    if (!words.length) {
      box.appendChild(el('p', 'text-xs text-white/70', captionsHaveWords
        ? 'These captions were made before the coach existed, so they do not have word times. Press “Make again” to make captions with them.'
        : 'Make captions first: the coach reads the words and times from them.'));
      return box;
    }
    const report = analyzeSpeech(words);
    if (!report.enough) { box.appendChild(el('p', 'text-xs text-white/70', 'There are too few words to say anything useful about the pace yet.')); return box; }

    const paceWord = { slow: 'slow', good: 'steady', fast: 'fast' }[report.pace];
    const stats = el('div', 'grid grid-cols-2 gap-2 text-xs sm:grid-cols-5');
    for (const [label, value, attr] of [
      ['Pace', `${report.wpm} words/min (${paceWord})`, 'pace'],
      ['Speaking', `${Math.round(report.speakingShare * 100)}% (silence ${seconds(report.silenceSec)})`, 'speaking'],
      ['“Um” sounds', String(report.fillers), 'fillers'],
      ['Repeats', String(report.repeats), 'repeats'],
      ['Long pauses', `${report.longPauses} (${seconds(report.pauseSec)})`, 'pauses'],
    ]) {
      const s = el('div', 'rounded-lg bg-white/[0.04] px-2.5 py-2');
      s.setAttribute(`data-coach-${attr}`, '');
      s.append(el('div', 'text-[10px] uppercase tracking-wide text-white/45', label), el('div', 'font-semibold text-white', value));
      stats.appendChild(s);
    }
    box.appendChild(stats);
    const tips = el('ul', 'flex list-disc flex-col gap-1 pl-5 text-xs text-white/70');
    tips.setAttribute('data-coach-tips', '');
    report.tips.forEach((t) => tips.appendChild(el('li', '', t)));
    box.appendChild(tips);

    // The timeline: one mark per problem, across the part of the recording that has speech. Click a mark to jump the preview there.
    const total = Math.max(1, words[words.length - 1].e);
    const bar = el('div', 'relative h-5 w-full overflow-hidden rounded-md bg-white/[0.06]');
    bar.setAttribute('data-coach-timeline', '');
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Where the problems are in the recording');
    report.issues.forEach((it) => {
      const m = el('button', `absolute top-0 h-full min-w-[4px] ${KIND[it.kind][1]} opacity-80 hover:opacity-100 focus:opacity-100`);
      m.type = 'button';
      m.style.left = `${(it.startMs / total) * 100}%`;
      m.style.width = `${Math.max(0.6, ((it.endMs - it.startMs) / total) * 100)}%`;
      m.setAttribute('aria-label', `${KIND[it.kind][0]} at ${clock(it.startMs)}: ${it.text}`);
      m.setAttribute('data-coach-mark', it.id);
      m.addEventListener('click', () => seekMs(it.startMs));
      bar.appendChild(m);
    });
    box.appendChild(bar);

    if (!report.issues.length) return box;
    // Everything that can be cut starts ticked; "maybe" words cannot be cut here at all.
    if (!state.chosen) state.chosen = new Set(report.issues.filter((i) => i.removable).map((i) => i.id));
    const list = el('div', 'flex max-h-44 flex-col gap-1 overflow-y-auto rounded-lg bg-white/[0.03] p-2 text-xs');
    list.setAttribute('data-coach-list', '');
    const summary = el('p', 'text-xs text-white/70');
    summary.setAttribute('aria-live', 'polite');
    summary.setAttribute('data-coach-summary', '');
    const cutBtn = button('Cut the ticked ones', { small: true, primary: true });
    cutBtn.setAttribute('data-coach-cut', '');
    const refresh = () => {
      const cuts = cutsForIssues(words, report.issues, [...state.chosen], { duration: getDuration() || Infinity });
      const saved = cuts.reduce((n, [a, b]) => n + (b - a), 0);
      summary.textContent = cuts.length ? `${cuts.length} cut${cuts.length === 1 ? '' : 's'}, about ${seconds(saved)} shorter. Word times are estimates, so play a few first.` : 'Nothing ticked.';
      cutBtn.disabled = !cuts.length;
      cutBtn.dataset.count = String(cuts.length);
    };
    report.issues.forEach((it) => {
      const row = el('div', 'flex items-center gap-2');
      row.setAttribute('data-coach-row', it.id);
      const cb = el('input');
      cb.type = 'checkbox';
      cb.disabled = !it.removable;
      cb.checked = it.removable && state.chosen.has(it.id);
      cb.setAttribute('aria-label', `${KIND[it.kind][0]} at ${clock(it.startMs)}: ${it.text}`);
      cb.addEventListener('change', () => { if (cb.checked) state.chosen.add(it.id); else state.chosen.delete(it.id); refresh(); });
      const play = button('Play', { small: true });
      play.setAttribute('aria-label', `Play near ${clock(it.startMs)}`);
      play.addEventListener('click', () => seekMs(Math.max(0, it.startMs - 800)));
      row.append(cb, el('span', 'w-9 shrink-0 tabular-nums text-white/40', clock(it.startMs)), el('span', `shrink-0 rounded px-1.5 py-0.5 text-[10px] text-black ${KIND[it.kind][1]}`, KIND[it.kind][0]),
        el('span', 'flex-1 truncate text-white/85', it.kind === 'pause' ? `${it.text} of silence` : `“${it.text}”${it.removable ? '' : ' (not cut for you)'}`), play);
      list.appendChild(row);
    });
    const actions = el('div', 'flex flex-wrap items-center gap-2');
    const all = button('Tick all', { small: true });
    all.addEventListener('click', () => { state.chosen = new Set(report.issues.filter((i) => i.removable).map((i) => i.id)); rerender(); });
    const none = button('Tick none', { small: true });
    none.addEventListener('click', () => { state.chosen = new Set(); rerender(); });
    cutBtn.addEventListener('click', async () => {
      const cuts = cutsForIssues(words, report.issues, [...state.chosen], { duration: getDuration() || Infinity });
      if (!cuts.length) return;
      state.undo.push(getCuts().map((c) => [...c]));
      await addCuts(cuts);
      state.chosen = null; // the same words are now cut; start the list fresh
      state.note = `Cut ${cuts.length}. Play the video to check it; use “Undo last speech cut” if you do not like it.`;
      rerender();
    });
    const undo = button('Undo last speech cut', { small: true });
    undo.setAttribute('data-coach-undo', '');
    undo.disabled = !state.undo.length;
    undo.addEventListener('click', async () => {
      const before = state.undo.pop();
      if (!before) return;
      await restoreCuts(before);
      state.chosen = null;
      state.note = 'Undone.';
      rerender();
    });
    actions.append(all, none, cutBtn, undo);
    box.append(list, summary, actions);
    if (state.note) { const n = el('p', 'text-xs text-primary'); n.setAttribute('role', 'status'); n.textContent = state.note; box.appendChild(n); state.note = ''; }
    refresh();
    return box;
  }

  /** A new recording or new captions: the old choices and undo history no longer apply. */
  const reset = () => { state.chosen = null; state.undo = []; state.note = ''; };
  return { render, reset, state };
}
