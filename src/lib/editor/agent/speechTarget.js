/**
 * Where a Smart Speech line will land, and what the fit did to it, in plain language.
 *
 * Hosts (the Personalization Modal and both Timeline Editors) describe what they have: the selected clip or scene, the playhead, the video
 * length and the voiceover windows already there. `resolveSpeechTarget` turns that into the one target object the Smart Speech window fits
 * against (`planSpeechFit` in speechFit.js, which runs `fitNarration`). Pure functions: no DOM, no timers.
 *
 * Order of preference for the room: 1. the selected clip/scene (start to end), 2. the scene the playhead is in, 3. the playhead to the
 * end of the video, 4. after the last voiceover (the older default). In every case the room stops at the next voiceover that starts
 * inside it, so a line never lands on top of another one.
 */
import { protect } from '../../../features/personalization/shared/personalization/localAI/speech/protectedTokens';

const EPS = 0.02;
const MIN_ROOM_SEC = 0.3;

/**
 * @typedef {{ startSec: number, endSec: number, label?: string }} Span
 * @param {{ videoSec: number, playheadSec?: number|null, selection?: Span|null, scenes?: Span[], voiceovers?: Span[],
 *   sceneLocked?: boolean, canExtendHost?: boolean, canRipple?: boolean }} i
 * `canRipple`: the host can push everything after the scene later when the scene grows (speechRipple.js), so a scene in the middle may be extended too.
 */
export function resolveSpeechTarget({ videoSec, playheadSec = null, selection = null, scenes = [], voiceovers = [], sceneLocked = false, canExtendHost = true, canRipple = false }) {
  const total = Number.isFinite(videoSec) && videoSec > 0 ? videoSec : 0;
  const windows = voiceovers.filter((v) => Number.isFinite(v.startSec) && Number.isFinite(v.endSec) && v.endSec > v.startSec)
    .map((v) => ({ startSec: v.startSec, endSec: v.endSec }));
  const clamp = (n) => Math.min(Math.max(0, n), total || n);
  let start; let end; let source; let label;
  const sel = selection && selection.endSec > selection.startSec ? selection : null;
  const inScene = playheadSec != null && scenes.find((s) => playheadSec >= s.startSec - EPS && playheadSec < s.endSec - EPS);
  if (sel) {
    start = sel.startSec; end = sel.endSec; source = 'selection';
    label = `selected ${sel.label || 'clip'} (${start.toFixed(1)}–${end.toFixed(1)} s)`;
  } else if (inScene) {
    start = inScene.startSec; end = inScene.endSec; source = 'scene';
    label = `${inScene.label || 'scene'} at the playhead (${start.toFixed(1)}–${end.toFixed(1)} s)`;
  } else if (playheadSec != null && playheadSec > EPS) {
    start = playheadSec; end = total; source = 'playhead';
    label = `from the playhead (${start.toFixed(1)} s) to the end of the video`;
  } else {
    start = windows.reduce((e, w) => Math.max(e, w.endSec), 0); end = total; source = 'after-voiceovers';
    label = start > EPS ? `after the last voiceover (${start.toFixed(1)} s) to the end of the video` : 'the whole video';
  }
  start = clamp(start);
  if (total) end = Math.min(end, total);
  // never run over the next voiceover that starts inside the room
  const nextStart = windows.map((w) => w.startSec).filter((s) => s > start + EPS && s < end - EPS).sort((a, b) => a - b)[0];
  const stoppedByVoiceover = nextStart !== undefined;
  if (stoppedByVoiceover) { end = nextStart; label += ', up to the next voiceover'; }
  const availableSec = Math.max(MIN_ROOM_SEC, end - start);
  // The video can only grow at its own end; extending a scene in the middle would push everything after it.
  const atVideoEnd = !stoppedByVoiceover && total > 0 && end >= total - EPS;
  const locked = !!sceneLocked;
  return {
    startSec: start, endSec: start + availableSec, availableSec, source, label, stoppedByVoiceover,
    canTrim: true, canExtend: !!canExtendHost && !locked && (atVideoEnd || (!!canRipple && source !== 'playhead')), canExtendHost: !!canExtendHost, canRipple: !!canRipple, sceneStartSec: start, sceneEndSec: start + availableSec, locked, videoSec: total, otherWindows: windows,
  };
}

/** The same target with the person's scene lock applied (lock: the scene keeps its length whatever the line needs). */
export function withSceneLock(target, locked) {
  if (!target) return target;
  const atEnd = target.videoSec > 0 && target.startSec + target.availableSec >= target.videoSec - EPS;
  return { ...target, locked: !!locked, canExtend: target.canExtendHost !== false && !locked && ((target.canRipple && target.source !== 'playhead') ? true : atEnd && !target.stoppedByVoiceover) };
}

/**
 * What the fit did, in the words the window shows. `status`: 'fits' (nothing changed), 'adjusted' (sped up and/or the scene grew) or
 * 'needs-review' (it still does not fit, or a protected phrase could not be confirmed).
 * @param {{ fits: boolean, rate: number, stretchRate?: number, extendSec: number, trimStartSec?: number, warning?: string }} fit
 */
export function describeFit(fit, { audioSec, target, protectedProblems = [], manualRate = null } = {}) {
  const chips = [];
  if (fit.rate > 1.001) chips.push(`${manualRate ? 'Sped up (your setting)' : 'Sped up'} ${fit.rate.toFixed(2)}×`);
  else if (manualRate && manualRate < 0.999) chips.push(`Slowed ${manualRate.toFixed(2)}×`);
  if (fit.fixedSpeech?.reachable) chips.push(`Speech made exactly ${fit.fixedSpeech.targetSec.toFixed(1)} s`);
  else if (fit.stretchRate > 1.001) chips.push(`Stretched ${fit.stretchRate.toFixed(2)}× (pitch kept)`);
  if (fit.transitionTrimSec > 0.01) chips.push(`Closing transition shortened ${fit.transitionTrimSec.toFixed(2)} s`);
  if (fit.hold === 'imagery') chips.push('Approved picture shown for the extra time');
  if (fit.extendSec > 0.01) chips.push(`Scene extended ${fit.extendSec.toFixed(1)} s`);
  if (fit.trimStartSec) chips.push('Silence trimmed');
  const review = [];
  if (!fit.fits) review.push(fit.warning || 'The line is longer than the room it has.');
  for (const p of protectedProblems) review.push(p);
  const status = review.length ? 'needs-review' : chips.length ? 'adjusted' : 'fits';
  const room = target && Number.isFinite(target.availableSec) ? `${Number(target.availableSec).toFixed(1)} s of room${target.label ? ` ${target.label}` : ''}` : '';
  const headline = status === 'fits' ? `Fits as is${audioSec ? ` (${audioSec.toFixed(1)} s line)` : ''}${room ? ` in ${room}` : ''}.`
    : status === 'adjusted' ? `Fitted: ${chips.join(', ')}${room ? ` · ${room}` : ''}.`
      : `Needs review: ${review.join(' ')}`;
  return { status, headline, chips, review };
}

const PRICE_RE = /(?:[$€£¥]\s?\d[\d.,]*|\d[\d.,]*\s?%|\b\d[\d.,]*\s?(?:percent|dollars?|euros?|usd|eur)\b)/gi;
const norm = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * Phrases the line must keep whole: names, prices, URLs, the call to action. `brand` carries the resolved values.
 * @param {string} spokenText
 * @param {{ businessName?: string, offer?: string, cta?: string, name?: string, terms?: string[] }} [brand]
 * @returns {string[]}
 */
export function protectedPhrases(spokenText, brand = {}) {
  const text = String(spokenText || '');
  const lc = text.toLowerCase();
  const terms = [brand.businessName, brand.name, brand.offer, brand.cta, ...(brand.terms || [])]
    .map((t) => String(t ?? '').trim()).filter((t) => t && lc.includes(t.toLowerCase()));
  const found = protect(text, { terms }).map.map((m) => m.original).filter((o) => !/^\{\{/.test(o));
  const prices = text.match(PRICE_RE) || [];
  return [...new Set([...found, ...prices].map((s) => s.trim()).filter(Boolean))];
}

/**
 * Checks, against the measured word times, that no protected phrase falls outside the part of the audio that will be heard
 * (after a start trim, within the length). Returns the phrases that would be cut or could not be found. With estimated timing it
 * cannot prove anything, so nothing is trimmed in that case (see planSpeechFit) and the phrases are only checked for presence.
 * @param {{ words: Array<{word:string,startSec:number,endSec:number}>, phrases: string[], trimStartSec?: number, lengthSec?: number, audioSec?: number }} i
 */
export function protectedCut({ words, phrases, trimStartSec = 0, lengthSec, audioSec }) {
  const problems = [];
  const heard = (words || []).map((w) => ({ n: norm(w.word), s: w.startSec, e: w.endSec })).filter((w) => w.n);
  const keepEnd = lengthSec != null ? trimStartSec + lengthSec : (audioSec ?? Infinity);
  for (const phrase of phrases || []) {
    const parts = norm(phrase).split(' ').filter(Boolean);
    if (!parts.length) continue;
    let hit = -1;
    for (let i = 0; i + parts.length <= heard.length && hit < 0; i++) if (parts.every((p, k) => heard[i + k].n === p || heard[i + k].n.includes(p) || p.includes(heard[i + k].n))) hit = i;
    if (hit < 0) { problems.push(`"${phrase}" was not found in the timed words, so it could not be confirmed.`); continue; }
    const first = heard[hit]; const last = heard[hit + parts.length - 1];
    if (first.s < trimStartSec - 0.005 || last.e > keepEnd + 0.005) problems.push(`"${phrase}" would be cut off.`);
  }
  return problems;
}
