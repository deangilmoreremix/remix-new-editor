// src/components/outreach/MouthCheckSection.js (VO-09 gap C)
//
// "Greeting vs mouth": a section inside the Checks-tab eye-contact card. On request only, it reads the opening of the recording (the
// window the greeting would play over) a few seconds at about 10 frames a second with the app's one face model, and compares the
// presenter's mouth movement with the greeting audio. It shows an ESTIMATED verdict and a small timeline, and lists safe options as
// text. It never lip-syncs, never changes the video, never switches the paid lip-sync on, and uploads nothing.
//
//   createMouthSection({ el, button, getUrl, getGreeting, getGreetings?, hasGreetings?, stamp?, getVideoSeconds, scan, loadGreeting, ask, rerender, storage?, options? })
//     getGreeting()  → { url, seconds } | null     the single greeting of the Voice step (the fallback), what is used when getGreetings is not given
//     getGreetings() → collectGreetings() result (may be a Promise): each prospect's own greeting, deduped, at most MAX_DISTINCT_GREETINGS.
//                      The mouth is scanned ONCE over the longest greeting; the verdict is worked out against each greeting and summarised as the worst.
//     hasGreetings() → boolean (sync)              any per-prospect greeting exists (enables the button when there is no single greeting)
//     stamp()        → string                      changes when the greetings change, so an old result is not shown for new greetings
//     scan(url, o)   → { frames }                  lib/recorder/mouthScan.js scanMouthWindow (o.signal aborts it; it releases the model and video)
//     loadGreeting(url, { signal }) → { env, hopSec }   lib/recorder/mouthScan.js greetingEnvelope
//     options        → { [adviceId]: (ctx) => void }    ADVICE CONTRACT in lib/outreach/mouthCheck.js (name-card, cover, rerecord-name only)
import { ensureVisionConsent } from '../../lib/outreach/vision/consent.js'; // the studio's one face-model question (key outreach-vision-consent:face), shared with the eye check and the still scan
import { analyzeMouth, greetingWindow, framesWithin, summarizeGreetingChecks, adviceItems, VERDICT_TEXT } from '../../lib/outreach/mouthCheck.js';

const TONE = { ok: 'text-emerald-300', risky: 'text-amber-300', unknown: 'text-white/70' };
const HEAD = { ok: 'Looks fine', risky: 'May look out of sync', unknown: 'Not sure' };

export function createMouthSection({ el, button, getUrl, getGreeting, getGreetings, hasGreetings, stamp, getVideoSeconds, scan, loadGreeting, ask, rerender, storage = globalThis.localStorage, options = {} }) {
  let st = null; // { state:'working'|'done'|'error'|'stopped', url, key, summary?, set?, message?, progress?, seconds?, ac? }
  const single = () => { const g = getGreeting?.(); return g?.url && g.seconds > 0 ? g : null; };
  const keyOf = (url) => `${url}|${stamp ? stamp() : `${single()?.url || ''}|${single()?.seconds || 0}`}`;
  const canRun = (url) => !!url && (!!single() || !!hasGreetings?.());
  const setProgress = (text) => { if (st?.state === 'working') { st.progress = text; const n = document.querySelector?.('[data-mouth-progress]'); if (n) n.textContent = text; } };

  // A run belongs to the recording and the greeting/campaign it started on. When either changes, the run is outdated: it is cancelled and forgotten
  // (the check is advisory, so nothing waits on it), and a new check can start at once. A result is only kept by the run that is still the current one.
  const outdated = (s) => !!s && (s.url !== getUrl() || s.key !== keyOf(getUrl()));
  const dropIfOutdated = () => { if (st && outdated(st)) { st.ac?.abort(); st = null; return true; } return false; };

  async function run() {
    dropIfOutdated();
    const url = getUrl();
    if (!canRun(url) || st?.state === 'working') return;
    const key = keyOf(url); const ac = new AbortController(); const mine = { state: 'working', url, key, progress: 'Looking at the opening\u2026', ac };
    st = mine; rerender();
    try {
      try { await ensureVisionConsent(['face'], { ask, storage }); } catch (err) { throw Object.assign(err, { declined: true }); }
      const set = (await getGreetings?.()) || (single() ? { groups: [{ ...single(), ids: [], names: [] }], distinct: 1, total: 0, unchecked: 0, notChecked: 0, capped: false } : null);
      if (!set?.groups?.length && set?.skipped) throw new Error(`Not checked: ${set.skipped === 1 ? 'the prospect' : `all ${set.skipped} prospects`} with a recorded name clip hear${set.skipped === 1 ? 's' : ''} your own voice, so there is no synthetic greeting to compare with your mouth.`);
      if (!set?.groups?.length) throw new Error('There is no greeting to compare with yet. Make the greeting first (Voice step).');
      const decoded = []; let unreadable = 0;
      for (let i = 0; i < set.groups.length; i += 1) {
        if (ac.signal.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
        setProgress(set.groups.length > 1 ? `Reading greeting ${i + 1} of ${set.groups.length}\u2026` : 'Reading the greeting\u2026');
        try { decoded.push({ g: set.groups[i], audio: await loadGreeting(set.groups[i].url, { signal: ac.signal }) }); } catch (err) { if (err?.name === 'AbortError') throw err; unreadable += 1; }
      }
      if (!decoded.length) throw new Error('The greeting audio could not be read in this browser.');
      const videoSeconds = getVideoSeconds?.();
      const seconds = greetingWindow(Math.max(...decoded.map((d) => d.g.seconds)), videoSeconds);
      const res = await scan(url, { seconds, signal: ac.signal, onProgress: (p) => setProgress(p.message) });
      if (st !== mine) return; // this run was replaced or cancelled: its result is dropped
      if (outdated(mine)) { st = null; rerender(); return; } // the recording, greeting or campaign changed while it ran: nothing stale is shown, and a new check can start
      const items = decoded.map(({ g, audio }) => ({ ...g, result: analyzeMouth({ frames: framesWithin(res.frames, greetingWindow(g.seconds, videoSeconds)), env: audio.env, hopSec: audio.hopSec }) }));
      st = { state: 'done', url, key, seconds, set: { ...set, unreadable }, summary: summarizeGreetingChecks(items) };
    } catch (err) {
      if (st !== mine) return;
      const stopped = err?.name === 'AbortError';
      st = { state: stopped && !err.declined ? 'stopped' : 'error', url, key, message: err?.declined ? 'Not checked: the face model was not downloaded.' : stopped ? 'Stopped. Nothing was checked, and the face model was released.' : (err?.message || 'The greeting could not be compared with your mouth.') };
    }
    rerender();
  }

  const cancel = () => { if (dropIfOutdated()) { rerender(); return; } if (st?.state === 'working') { st.ac?.abort(); setProgress('Stopping\u2026'); } };

  function timeline(r, seconds) {
    const wrap = el('div', 'flex flex-col gap-0.5'); wrap.setAttribute('data-mouth-timeline', '');
    wrap.setAttribute('role', 'img'); wrap.setAttribute('aria-label', `Mouth movement and greeting loudness over the first ${seconds.toFixed(1)} seconds, both estimated`);
    const row = (label, vals, color, attr) => {
      const line = el('div', 'flex items-center gap-2'); line.appendChild(el('span', 'w-20 shrink-0 text-white/55', label));
      const bars = el('div', 'flex h-6 flex-1 items-end gap-px rounded bg-white/5'); bars.setAttribute(attr, '');
      vals.forEach((v) => { const b = el('div', `${v == null ? 'bg-white/10' : color} min-w-px flex-1`); b.style.height = v == null ? '8%' : `${Math.max(4, Math.round(v * 100))}%`; bars.appendChild(b); });
      line.appendChild(bars); return line;
    };
    wrap.append(row('Your mouth', r.series.mouth, 'bg-orange-300/80', 'data-mouth-row'), row('Greeting', r.series.speech, 'bg-emerald-400/80', 'data-greeting-row'));
    wrap.appendChild(el('p', 'text-white/40', `First ${seconds.toFixed(1)} s. Grey = no clear face in that frame.`));
    return wrap;
  }

  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  function renderResult(status) {
    const sum = st.summary; const r = sum.result; const gr = sum.greetings; const multi = gr.total > 1 || sum.prospects.total > 0;
    status.appendChild(el('p', `text-sm font-bold ${TONE[sum.verdict]}`, `${HEAD[sum.verdict]} (estimated)`));
    status.appendChild(el('p', 'text-white/75', VERDICT_TEXT[sum.verdict]?.[sum.reason] || ''));
    if (multi) {
      const of = `${gr.total} checked greeting${gr.total === 1 ? '' : 's'} (${sum.prospects.risky + sum.prospects.ok + sum.prospects.unknown} prospects)`;
      const line = el('p', 'text-white/80', gr.risky ? `May look out of sync for ${gr.risky} of ${of}.` : gr.unknown ? `Not sure for ${gr.unknown} of ${of}; the rest look fine.` : `Looks fine for all ${of}.`);
      if (st.set.skipped) line.textContent += ` ${st.set.skipped} more ${st.set.skipped === 1 ? 'prospect was' : 'prospects were'} not checked (their own recorded name clip plays).`;
      line.setAttribute('data-mouth-summary', ''); status.appendChild(line);
      if (sum.affectedNames.length) { const l = el('p', 'text-white/60', `First affected: ${sum.affectedNames.join(', ')}${sum.affectedMore ? ` and ${sum.affectedMore} more` : ''}.`); l.setAttribute('data-mouth-affected', ''); status.appendChild(l); }
    }
    const set = st.set; const notes = [];
    if (set.capped) notes.push(`Only the first ${set.groups.length} of ${set.distinct} different greetings were compared (${plural(set.notChecked, 'prospect')} not checked). The mouth was read once; only the comparison is repeated.`);
    if (set.skipped) notes.push(`${plural(set.skipped, 'prospect')} ${set.skipped === 1 ? 'was' : 'were'} not checked: a name clip you recorded plays for ${set.skipped === 1 ? 'them' : 'each'}, so they hear your own voice, not a synthetic greeting. Not counted as fine or risky.`);
    if (set.unchecked) notes.push(`${plural(set.unchecked, 'prospect')} ${set.unchecked === 1 ? 'has' : 'have'} no greeting yet, and no fallback greeting, so ${set.unchecked === 1 ? 'it was' : 'they were'} not checked.`);
    if (set.unreadable) notes.push(`${plural(set.unreadable, 'greeting')} could not be read and ${set.unreadable === 1 ? 'was' : 'were'} left out.`);
    notes.forEach((t) => { const n = el('p', 'text-white/55', t); n.setAttribute('data-mouth-note', ''); status.appendChild(n); });
    if (r.metrics) {
      status.appendChild(el('p', 'text-white/50', `Your face was clear in ${Math.round(r.coverage * 100)}% of the opening. Mouth moving: ${r.talking ? 'yes' : 'not visibly'}. Match with the greeting${multi && gr.total > 1 ? ' (the one shown)' : ''}: ${r.agreement == null ? 'n/a' : `${Math.round(r.agreement * 100)}%`}.`));
      status.appendChild(timeline(r, Math.min(st.seconds, sum.worst.seconds)));
    } else status.appendChild(el('p', 'text-white/50', `Your face was clear in ${Math.round(r.coverage * 100)}% of the opening.`));
    const items = adviceItems(sum, options, { affectedIds: sum.affectedIds });
    if (items.length) {
      const box = el('div', 'flex flex-col gap-1'); box.setAttribute('data-mouth-advice', '');
      box.appendChild(el('p', 'mt-1 font-semibold text-white/80', 'Safe options'));
      items.forEach((it) => {
        const line = el('div', 'flex flex-wrap items-center gap-2'); line.setAttribute('data-mouth-option', it.id);
        line.appendChild(el('span', 'text-white/70', it.text));
        if (it.action && !it.informationOnly) { const b = button('Open', { small: true }); b.addEventListener('click', it.action); line.appendChild(b); }
        box.appendChild(line);
      });
      status.appendChild(box);
    }
    status.appendChild(el('p', 'text-white/45', 'This checks whether the greeting would play over a moving mouth. It does not lip-sync or change the video. It is an estimate from about 10 frames a second and the face model\u2019s mouth scores, which a beard, glasses, a turned head or a hand near the mouth can fool.'));
  }

  function render() {
    const box = el('div', 'mt-1 flex flex-col gap-1 border-t border-white/10 pt-2'); box.setAttribute('data-outreach-mouth-check', '');
    box.appendChild(el('div', 'text-sm font-bold', 'Greeting vs mouth'));
    const status = el('div', 'flex flex-col gap-1 text-xs'); status.setAttribute('role', 'status');
    const url = getUrl();
    dropIfOutdated(); // a result (or a run still going) belongs to the recording and greetings it was measured on
    const ready = canRun(url); const working = st?.state === 'working';
    const run_ = button(working ? 'Checking\u2026' : st?.state === 'done' ? 'Check again' : 'Check greeting vs mouth', { small: true });
    run_.setAttribute('data-mouth-check-run', ''); run_.disabled = !ready || working;
    run_.addEventListener('click', () => run());
    if (!url) status.appendChild(el('p', 'text-white/50', 'Record or add a video first.'));
    else if (!ready) status.appendChild(el('p', 'text-white/50', 'Make the greeting first (Voice step), then check whether it would play over a moving mouth.'));
    else if (!st) status.appendChild(el('p', 'text-white/50', 'Checks whether each prospect\u2019s greeting would play over a moving mouth. Reads only the first few seconds of your recording in this browser (once, whatever the number of prospects), and compares your mouth with each greeting\u2019s loudness. It does not lip-sync or change your video. Nothing is uploaded.'));
    if (working) {
      const p = el('p', 'text-white/70', st.progress); p.setAttribute('data-mouth-progress', ''); status.appendChild(p);
      const c = button('Cancel', { small: true }); c.setAttribute('data-mouth-cancel', ''); c.addEventListener('click', cancel); status.appendChild(c);
    }
    if (st?.state === 'error') status.appendChild(el('p', 'text-amber-300', st.message));
    if (st?.state === 'stopped') status.appendChild(el('p', 'text-white/60', st.message));
    if (st?.state === 'done') renderResult(status);
    box.append(run_, status);
    return box;
  }

  return { render, run, cancel, state: () => st };
}
