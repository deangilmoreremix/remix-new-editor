// src/components/outreach/EyeContactReport.js
//
// "Eye contact in your recording": reads the recording a few times a second in this browser (the face model the studio
// already uses), then shows an ESTIMATED report: how much of the time you looked at the camera, away, down or reading,
// a consistency score, where it needs work (each range jumps the preview to that moment) and what to change.
// Nothing is uploaded. It measures and coaches; it never changes the video.
//
//   createEyeCheck({ el, button, getUrl, getDuration, scan, ask, rerender, seek, storage? })
//     scan(url, opts) → { frames, step }     (`vision/scan.js` scanVideo with the face model)
//     seek(seconds)   → true when the preview moved
//   → { render(), run(), state(), recompute() }
import { soundCheckFor } from '../../lib/outreach/audioQuality.js';
import { ensureVisionConsent } from '../../lib/outreach/vision/consent.js';
import { buildGazeReport, samplesFromFrames, fmtTime, GAZE_PRESETS, loadGazeSettings, saveGazeSensitivity, prompterAdvice, STATE_LABEL } from '../../lib/outreach/gazeCoach.js';
import { loadTeleprompter, saveTeleprompter } from '../../lib/recorder/teleprompter.js';
import { createMouthSection } from './MouthCheckSection.js';

/** Frames read for the eye check: more than the other checks, so blinks and line-by-line reading can be told apart. */
export const EYE_SCAN_FPS = 6;
export const EYE_SCAN_MAX_FRAMES = 400;

const SEG = { looking: 'bg-emerald-500/80', away: 'bg-orange-400/90', down: 'bg-amber-300/90', reading: 'bg-yellow-200/80', closed: 'bg-white/30', none: 'bg-white/10' };
const TONE = { good: 'text-emerald-300', ok: 'text-amber-300', low: 'text-red-300', unsure: 'text-white/70' };
const HEAD = { good: 'Good', ok: 'Could be better', low: 'Needs work' };
const RANGE_WORD = { away: 'Looking away', down: 'Looking down', reading: 'Reading' };

export function createEyeCheck({ el, button, getUrl, getDuration, scan, ask, rerender, seek, storage = globalThis.localStorage, mouth = null }) {
  // VO-09: "Greeting vs mouth" lives in this card (one panel, one face model). Off unless the studio passes `mouth`.
  const mouthSection = mouth ? createMouthSection({ el, button, getUrl, ask, rerender, storage, ...mouth }) : null;
  let st = null; // { state:'working'|'done'|'error', url, frames?, step?, duration?, report?, message?, progress?, note? }

  const settings = () => loadGazeSettings(storage);
  function recompute() {
    if (!st?.frames) return;
    const g = settings();
    const samples = samplesFromFrames(st.frames, { sensitivity: g.sensitivity, calibration: g.calibration });
    st.report = buildGazeReport(samples, { duration: st.duration, sensitivity: g.sensitivity, calibrated: !!g.calibration });
  }

  async function run() {
    const url = getUrl();
    if (!url) return;
    st = { state: 'working', url, progress: 'Looking at your recording…' }; rerender();
    try {
      await ensureVisionConsent(['face'], { ask, storage });
      const res = await scan(url, {
        kinds: ['face'], duration: getDuration(), fps: EYE_SCAN_FPS, maxFrames: EYE_SCAN_MAX_FRAMES,
        onProgress: (p) => { if (st?.state === 'working') { st.progress = p.message || 'Looking at your recording…'; const n = document.querySelector?.('[data-eye-progress]'); if (n) n.textContent = st.progress; } },
      });
      if (!soundCheckFor({ url }, getUrl())) return; // the recording changed while this was running: ignore the answer
      const last = res.frames[res.frames.length - 1]?.t || 0;
      st = { state: 'done', url, frames: res.frames, step: res.step, duration: Number(getDuration()) > 0 ? Number(getDuration()) : last };
      recompute();
    } catch (err) {
      if (!soundCheckFor({ url }, getUrl())) return;
      st = { state: 'error', url, message: err?.name === 'AbortError' ? 'Not checked: the face model was not downloaded.' : (err?.message || 'The eye contact could not be checked.') };
    }
    rerender();
  }

  function timelineBar(r) {
    const bar = el('div', 'flex h-4 w-full overflow-hidden rounded bg-white/5');
    bar.setAttribute('data-eye-timeline', ''); bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', 'Eye-contact timeline: green looking, orange away, amber down, yellow reading');
    for (const g of r.timeline) {
      const seg = el('button', `h-full ${SEG[g.state] || SEG.none} hover:brightness-125`);
      seg.type = 'button'; seg.style.width = `${Math.max(0.3, ((g.end - g.start) / r.duration) * 100)}%`; seg.style.minWidth = '2px';
      seg.title = `${STATE_LABEL[g.state] || g.state} ${fmtTime(g.start)}-${fmtTime(g.end)}`;
      seg.setAttribute('data-eye-seg', g.state);
      seg.addEventListener('click', () => jump(g.start));
      bar.appendChild(seg);
    }
    return bar;
  }

  function jump(t) {
    const ok = seek?.(Math.max(0, t - 0.5)); // a half second before, so the moment is seen arriving
    if (st) { st.note = ok === false ? 'That moment is not in the edited video, or the preview is not open, so it could not jump there.' : ''; }
    if (ok === false) rerender();
  }

  function renderResult(status) {
    const r = st.report;
    const tone = TONE[r.state] || TONE.unsure;
    if (r.state === 'unsure') {
      status.appendChild(el('p', `text-sm font-bold ${tone}`, 'Not sure'));
      r.notes.forEach((n) => status.appendChild(el('p', 'text-white/70', n)));
      status.appendChild(el('p', 'text-white/50', `Your eyes were clear in ${r.coverage.percent}% of the video (estimated).`));
      return;
    }
    status.appendChild(el('p', `text-sm font-bold ${tone}`, `${r.percent.looking}% toward the camera (estimated) · ${HEAD[r.state]}`));
    const stats = el('div', 'flex flex-wrap gap-x-4 gap-y-1 text-white/80'); stats.setAttribute('data-eye-stats', '');
    stats.append(
      el('span', '', `Toward the camera ${r.percent.looking}%`), el('span', '', `Away ${r.percent.away}%`),
      el('span', '', `Downward ${r.percent.down}%`), el('span', '', `Reading ${r.percent.reading}%`),
      el('span', 'font-semibold', `Consistency ${r.score}/100`),
    );
    status.appendChild(stats);
    status.appendChild(el('p', 'text-white/55', `All figures are estimated. Your eyes were clear for ${r.coverage.percent}% of the video${r.coverage.eyesClosedSeconds ? `, eyes shut or hidden for ${Math.round(r.coverage.eyesClosedSeconds)} s (not counted)` : ''}; the rest had no clear face. About ${Math.round(r.eyeContactSeconds)} s of eye contact.`));
    status.appendChild(timelineBar(r));
    if (r.runs.length) {
      status.appendChild(el('p', 'mt-1 font-semibold text-white/80', 'Parts to improve (select one to jump there)'));
      const list = el('div', 'flex flex-wrap gap-1'); list.setAttribute('data-eye-ranges', '');
      for (const run of r.runs) {
        const b = button(`${RANGE_WORD[run.state] || 'Away'} ${fmtTime(run.start)}–${fmtTime(run.end)} (${Math.round(run.seconds)} s)`, { small: true });
        b.setAttribute('data-eye-range', String(run.start));
        b.addEventListener('click', () => jump(run.start));
        list.appendChild(b);
      }
      status.appendChild(list);
    }
    status.appendChild(el('p', 'mt-1 font-semibold text-white/80', 'What to change'));
    r.recommendations.forEach((n) => status.appendChild(el('p', 'text-white/70', n)));
    r.notes.slice(1).forEach((n) => status.appendChild(el('p', 'text-white/50', n)));
    status.appendChild(el('p', 'text-white/45', `An estimate from ${st.frames.length} frames about ${st.step || 0} s apart. Score: 100 minus up to 40 for how much of the time you were not at the camera, 35 for the longest unbroken stretch (8 s or more is the full 35), and 25 for how often it happened (6 or more a minute); runs under 1 s are not counted.`));
    // Teleprompter: one click saves a change for the next take (the recorder reads the same saved settings).
    const advice = prompterAdvice(loadTeleprompter(storage), { share: (r.percent.reading + r.percent.down) / 100 });
    if (advice.length) {
      const box = el('div', 'flex flex-col gap-1'); box.setAttribute('data-eye-prompter', '');
      box.appendChild(el('p', 'font-semibold text-white/80', 'Teleprompter for your next take'));
      const row = el('div', 'flex flex-wrap gap-1');
      for (const a of advice) {
        const b = button(a.label, { small: true }); b.setAttribute('data-eye-advice', a.id);
        b.addEventListener('click', () => { saveTeleprompter({ ...loadTeleprompter(storage), ...a.patch }, storage); st.note = 'Saved. The teleprompter will use it the next time you record.'; rerender(); });
        row.appendChild(b);
      }
      box.appendChild(row); status.appendChild(box);
    }
  }

  function render() {
    const box = el('div', 'flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3');
    box.setAttribute('data-outreach-eye-check', '');
    box.appendChild(el('div', 'text-sm font-bold', 'Eye contact in your recording'));
    const status = el('div', 'flex flex-col gap-1 text-xs'); status.setAttribute('role', 'status');
    const has = !!getUrl();
    st = soundCheckFor(st, getUrl()); // a result belongs to the recording it was measured on
    const run_ = button(st?.state === 'working' ? 'Checking…' : st?.state === 'done' ? 'Check again' : 'Check eye contact', { small: true });
    run_.setAttribute('data-eye-check-run', '');
    run_.disabled = !has || st?.state === 'working';
    run_.addEventListener('click', () => run());
    if (!has) status.appendChild(el('p', 'text-white/50', 'Record or add a video first.'));
    else if (!st) status.appendChild(el('p', 'text-white/50', 'Reads the recording a few times a second in this browser and estimates how often you look at the camera, away, down or at a script. It measures and coaches; it does not change your video. The first time downloads a face model of about 4 MB, which your browser then keeps. Nothing is uploaded.'));
    if (st?.state === 'working') { const p = el('p', 'text-white/70', st.progress || 'Looking at your recording…'); p.setAttribute('data-eye-progress', ''); status.appendChild(p); }
    if (st?.state === 'error') status.appendChild(el('p', 'text-amber-300', st.message));
    if (st?.state === 'done' && st.report) renderResult(status);
    if (st?.note) status.appendChild(el('p', 'text-emerald-300/80', st.note));
    box.append(run_, status);
    if (st?.state === 'done' && st.report) {
      const row = el('label', 'flex items-center gap-2 text-xs text-white/70');
      const sel = el('select', 'rounded border border-white/15 bg-black/30 px-2 py-1'); sel.setAttribute('data-eye-sensitivity', ''); sel.setAttribute('aria-label', 'Eye-contact sensitivity');
      for (const p of Object.values(GAZE_PRESETS)) { const o = el('option', '', p.label); o.value = p.id; if (settings().sensitivity === p.id) o.selected = true; sel.appendChild(o); }
      sel.addEventListener('change', () => { saveGazeSensitivity(sel.value, storage); recompute(); rerender(); });
      row.append(el('span', '', 'Sensitivity'), sel, el('span', 'text-white/45', settings().calibration ? 'Using your calibration.' : 'Not calibrated (calibrate in the recorder).'));
      box.appendChild(row);
    }
    if (mouthSection) box.appendChild(mouthSection.render());
    return box;
  }

  return { render, run, recompute, state: () => st, mouth: mouthSection };
}
