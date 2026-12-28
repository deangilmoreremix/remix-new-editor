// src/components/outreach/PresenterCheck.js
//
// "Check how I look on camera": one pass over the recording, in this browser, that feeds the face, hands and posture
// cards, the best thumbnail frames and the moving-crop track. Nothing is uploaded; the first run asks before it
// downloads the models. The scan itself is passed in (`scan`), so this card is tested without a camera or a model.
//
//   createPresenterCheck({ el, button, getUrl, getDuration, scan, ask, rerender, actions })
//     actions: { follow({ track, hands, autoZoom }), thumbAt(seconds), arrowAt({ start, end, at, toward }) }
//   → { render(), run(), state(), reset() }
import { fmtTime, FACE_LIMITS } from '../../lib/outreach/faceCoach.js';
import { handReport, HAND_LIMITS } from '../../lib/outreach/handCoach.js';
import { soundCheckFor } from '../../lib/outreach/audioQuality.js';
import { cleanTrack, pathTravel, trackPlan } from '../../lib/outreach/reframe.js';
import { modelsFor, SCAN_MAX_FRAMES } from '../../lib/outreach/vision/scan.js';
import { totalMb } from '../../lib/outreach/vision/models.js';
import { ensureVisionConsent } from '../../lib/outreach/vision/consent.js';

const KINDS = ['face', 'hands', 'pose'];
/** How strict the hand-movement check is. It scales the limits and re-reads the saved frames: no new scan is needed. */
export const SENSITIVITY = Object.freeze({
  relaxed: { label: 'Relaxed', scale: 1.5 },
  normal: { label: 'Normal', scale: 1 },
  strict: { label: 'Strict', scale: 0.7 },
});
export const limitsFor = (level = 'normal') => {
  const k = (SENSITIVITY[level] || SENSITIVITY.normal).scale;
  return { busy: HAND_LIMITS.busy * k, excessive: HAND_LIMITS.excessive * k };
};

const TONE = { good: 'text-emerald-300', warn: 'text-amber-300', bad: 'text-red-300', mute: 'text-white/70' };
const BAR = { visible: 'bg-emerald-500/70', cut: 'bg-amber-400/80', none: 'bg-white/10' };
const GLYPHS = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
/** The arrow glyph for a pointing angle in degrees (0 = right, 90 = down), to the nearest of eight directions. */
export const arrowGlyph = (angle) => (Number.isFinite(angle) ? GLYPHS[((Math.round(angle / 45) % 8) + 8) % 8] : '↓');
const pct = (v) => `${Math.round(v * 100)}%`;

/** Plain-words lines for each card. Pure, so the wording is tested. */
export function summaryLines(result, { sensitivity = 'normal' } = {}) {
  if (!result) return null;
  const out = { face: [], hands: [], pose: [] };
  const f = result.face;
  if (f) {
    if (f.state === 'unsure') out.face.push({ tone: 'mute', text: f.notes[0] });
    else {
      out.face.push({ tone: f.presence >= 0.9 ? 'good' : 'warn', text: `Your face was in view for ${pct(f.presence)} of the recording.` });
      if (f.smile) out.face.push({ tone: 'mute', text: `Smile-like expression in ${f.smile.percent}% of the frames (an estimate of the facial movement, not of how you feel).` });
      if (f.blinks && f.blinks.reliable) out.face.push({ tone: 'mute', text: `About ${f.blinks.perMinute} blinks a minute.` });
      else if (f.blinks) out.face.push({ tone: 'mute', text: 'Blinks could not be counted reliably in this recording.' });
      f.notes.filter((n) => !/^An estimate/.test(n)).forEach((n) => out.face.push({ tone: 'warn', text: n }));
      const est = f.notes.find((n) => /^An estimate/.test(n)); if (est) out.face.push({ tone: 'mute', text: est });
    }
  }
  const h = result.hands;
  if (h) {
    const re = result.frames?.length ? handReport(result.frames, { width: result.width, height: result.height, duration: result.duration, limits: limitsFor(sensitivity) }) : h;
    out.hands = re.notes.map((text) => ({ tone: /cut off|move a lot/.test(text) ? 'warn' : 'mute', text }));
    out.handsReport = re;
  }
  const p = result.pose;
  if (p) out.pose = p.notes.map((text) => ({ tone: /slope|off to one side|left of|right of/.test(text) ? 'warn' : /Good\.$/.test(text) ? 'good' : 'mute', text }));
  return out;
}

export function createPresenterCheck({ el, button, getUrl, getDuration, scan, ask, rerender, actions = {}, storage = globalThis.localStorage }) {
  let st = null; // { state:'working'|'done'|'error', url, result?, message?, progress? }
  let abort = null;
  let sensitivity = 'normal';
  let follow = { hands: false, autoZoom: false };

  const current = () => (st ? soundCheckFor(st, getUrl()) : null);
  const reset = () => { st = null; };

  async function run() {
    const url = getUrl();
    if (!url || st?.state === 'working') return;
    const keys = modelsFor(KINDS);
    abort = new AbortController();
    st = { state: 'working', url, progress: 'Starting…' }; rerender();
    try {
      // The first time, ask inside the studio before a model is downloaded; a "yes" is remembered per model.
      await ensureVisionConsent(keys, { ask, storage });
      const result = await scan(url, {
        kinds: KINDS, duration: getDuration(), signal: abort.signal,
        onProgress: (p) => { if (!soundCheckFor({ url }, getUrl())) return; st = { ...st, progress: p?.done !== undefined && p?.total ? `Looking at your recording: ${p.done} of ${p.total} frames…` : 'Getting the models ready…' }; rerender(); },
      });
      if (!soundCheckFor({ url }, getUrl())) return; // the recording changed while this ran: ignore the answer
      st = { state: 'done', url, result };
    } catch (err) {
      if (!soundCheckFor({ url }, getUrl())) return;
      st = err?.name === 'AbortError' ? null : { state: 'error', url, message: err?.message || 'The recording could not be checked.' };
    }
    abort = null; rerender();
  }

  function timelineBar(timeline, duration) {
    const bar = el('div', 'flex h-3 w-full overflow-hidden rounded bg-white/5');
    bar.setAttribute('data-presenter-hands-bar', ''); bar.setAttribute('role', 'img');
    const total = duration || (timeline.length ? timeline[timeline.length - 1].end : 1) || 1;
    timeline.forEach((s) => {
      const seg = el('div', BAR[s.state] || BAR.none);
      seg.style.width = `${Math.max(0.5, ((s.end - s.start) / total) * 100)}%`;
      seg.title = `${fmtTime(s.start)} to ${fmtTime(s.end)}: ${s.state === 'visible' ? 'hands in view' : s.state === 'cut' ? 'a hand cut off by the edge' : 'no hands'}`;
      bar.appendChild(seg);
    });
    const shown = timeline.filter((s) => s.state !== 'none').length;
    bar.setAttribute('aria-label', shown ? `Hands in view or cut off in ${shown} stretches of the recording. Green is in view, amber is cut off.` : 'No hands were seen.');
    return bar;
  }

  function section(title, lines) {
    const box = el('div', 'flex flex-col gap-1');
    box.appendChild(el('div', 'text-xs font-bold uppercase tracking-wide text-white/50', title));
    lines.forEach((l) => box.appendChild(el('p', TONE[l.tone] || TONE.mute, l.text)));
    return box;
  }

  function followControls(result) {
    const box = el('div', 'flex flex-col gap-2 rounded-lg border border-white/10 p-2');
    box.setAttribute('data-presenter-follow', '');
    box.appendChild(el('div', 'text-xs font-bold', 'Keep me in the picture as I move'));
    const track = cleanTrack(result.track);
    if (!track) { box.appendChild(el('p', 'text-white/55', 'Your face was not clear in enough of the recording to follow it.')); return box; }
    const plan = trackPlan(track, { srcAspect: result.width / result.height || 16 / 9, dstAspect: 9 / 16 });
    const moves = plan ? pathTravel(plan) : 0;
    const row = el('div', 'flex flex-wrap items-center gap-3 text-xs');
    const mk = (key, label) => {
      const lab = el('label', 'flex items-center gap-1');
      const cb = el('input'); cb.type = 'checkbox'; cb.checked = !!follow[key]; cb.setAttribute('data-presenter-opt', key);
      cb.addEventListener('change', () => { follow = { ...follow, [key]: cb.checked }; });
      lab.append(cb, el('span', '', label)); return lab;
    };
    row.append(mk('hands', 'Keep my hands in too'), mk('autoZoom', 'Zoom in when I sit far back'));
    const go = button('Follow my face', { small: true }); go.setAttribute('data-presenter-follow-go', '');
    go.addEventListener('click', () => actions.follow?.({ track, hands: !!follow.hands, autoZoom: !!follow.autoZoom, frames: result.frames }));
    box.append(row, go, el('p', 'text-white/55', moves < 5
      ? 'You stayed in about the same place, so there is little for the crop to follow. A fixed face crop may be enough.'
      : 'The crop glides to follow you. It works on tall and square shapes; the first and last moments hold still.'));
    return box;
  }

  function render() {
    const box = el('div', 'flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3');
    box.setAttribute('data-outreach-presenter-check', '');
    box.appendChild(el('div', 'text-sm font-bold', 'How you look on camera'));
    const has = !!getUrl();
    const cur = current();
    const working = st?.state === 'working' && cur;
    const runBtn = button(working ? 'Checking…' : cur?.state === 'done' ? 'Check again' : 'Check my framing, hands and posture', { small: true });
    runBtn.setAttribute('data-presenter-run', ''); runBtn.disabled = !has || !!working;
    runBtn.addEventListener('click', () => run());
    const row = el('div', 'flex flex-wrap items-center gap-2'); row.appendChild(runBtn);
    if (working) { const stop = button('Stop', { small: true }); stop.setAttribute('data-presenter-stop', ''); stop.addEventListener('click', () => abort?.abort()); row.appendChild(stop); }
    box.appendChild(row);
    const status = el('div', 'flex flex-col gap-2 text-xs'); status.setAttribute('role', 'status');
    if (!has) status.appendChild(el('p', 'text-white/50', 'Record or add a video first.'));
    else if (!cur) status.appendChild(el('p', 'text-white/50', `Looks at up to ${SCAN_MAX_FRAMES} frames in this browser: whether you stay in the picture, how your head and shoulders sit, how your hands move, and which moments make the best thumbnail. The first time downloads about ${Math.round(totalMb(modelsFor(KINDS)))} MB of models, which your browser then keeps. Nothing is uploaded.`));
    if (working) status.appendChild(el('p', 'text-white/70', st.progress || 'Looking at your recording…'));
    if (cur?.state === 'error') status.appendChild(el('p', 'text-amber-300', cur.message));
    if (cur?.state === 'done') {
      const r = cur.result;
      const lines = summaryLines(r, { sensitivity });
      if (r.failed) status.appendChild(el('p', 'text-white/55', `${r.failed} of ${r.frames.length} frames could not be read and were skipped.`));
      if (lines.face.length) status.appendChild(section('Face and camera', lines.face));
      if (lines.hands.length) {
        const sec = section('Hands', lines.hands);
        if (lines.handsReport?.timeline?.length) sec.appendChild(timelineBar(lines.handsReport.timeline, r.duration));
        const pick = el('div', 'flex items-center gap-2');
        pick.appendChild(el('span', 'text-white/55', 'How strict:'));
        Object.entries(SENSITIVITY).forEach(([k, v]) => {
          const b = button(v.label, { small: true, selected: sensitivity === k }); b.setAttribute('data-presenter-sensitivity', k);
          b.addEventListener('click', () => { sensitivity = k; rerender(); }); pick.appendChild(b);
        });
        sec.appendChild(pick);
        const pts = lines.handsReport?.points || [];
        pts.slice(0, 5).forEach((p) => {
          const line = el('div', 'flex flex-wrap items-center gap-2');
          line.appendChild(el('span', 'text-white/70', `You pointed ${arrowGlyph(p.angle)} around ${fmtTime(p.start)}.`));
          const add = button('Add an arrow here', { small: true }); add.setAttribute('data-presenter-arrow', '');
          add.addEventListener('click', () => actions.arrowAt?.(p)); line.appendChild(add); sec.appendChild(line);
        });
        if (pts.length) sec.appendChild(el('p', 'text-white/45', 'The arrow is placed where the fingertip was in the original picture, so check it if you crop to another shape.'));
        status.appendChild(sec);
      }
      if (lines.pose.length) status.appendChild(section('Posture', lines.pose));
      const best = r.face?.best || [];
      if (best.length) {
        const sec = el('div', 'flex flex-col gap-1');
        sec.appendChild(el('div', 'text-xs font-bold uppercase tracking-wide text-white/50', 'Best thumbnail moments'));
        const rowb = el('div', 'flex flex-wrap gap-2');
        best.forEach((b) => {
          const use = button(`Use ${fmtTime(b.t)}`, { small: true }); use.setAttribute('data-presenter-thumb', String(b.t));
          use.addEventListener('click', () => actions.thumbAt?.(b.t)); rowb.appendChild(use);
        });
        sec.append(rowb, el('p', 'text-white/45', 'Ranked by face size, position, eyes open, looking at the camera and a level head.'));
        status.appendChild(sec);
      }
      status.appendChild(followControls(r));
    }
    if (!status.parentNode) box.appendChild(status);
    return box;
  }

  return { render, run, reset, state: () => st, setSensitivity: (k) => { sensitivity = k; } };
}

export { FACE_LIMITS };
