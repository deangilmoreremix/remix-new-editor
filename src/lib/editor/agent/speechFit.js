/**
 * Fits a generated line into the room the host has for it (the video, or the gap before the next voiceover).
 * Uses the shared fitting chain (silence trim, speed-up, extend) and never cuts words: if it still does not fit it says so.
 *
 * Speed-up here means generating the line again at a faster speed (the voice models speed up natively, so pitch is kept),
 * not time-stretching the finished audio. That is the pitch-preserving method: no resampling and no playback-rate change of the
 * file, so there is no "chipmunk" shift. When the voice cannot go any faster (no speed control, or already at its own ceiling), the chain may
 * then stretch the finished audio with a pitch-preserving time-stretch (lib/audio/timeStretch.js, SoundTouch) within `maxStretch`
 * (default 1 here = off; the Smart Speech window passes DEFAULT_MAX_STRETCH, 1.25). The stretched file is the one added to the
 * timeline, so the preview and the export play the same audio. Trimming only removes silence before and after the words, using MEASURED timing:
 * estimated timing is a guess at where words are, so with it nothing is trimmed (a wrong guess would cut a word).
 */
import { fitNarration } from '../../../features/personalization/shared/personalization/localAI/fitting/durationFit';

/** Longest pitch-preserving stretch the Smart Speech window applies unless the person lowers it (1 = never). */
export const DEFAULT_MAX_STRETCH = 1.25;
const MARGIN_BEFORE = 0.05;
const MARGIN_AFTER = 0.12;

/**
 * @param {{ audioSec: number, timing?: {speechStartSec:number, speechEndSec:number}|null, target: {availableSec:number, canTrim?:boolean, canExtend?:boolean}, speed: number, speedMax: number, maxSpeedUp?: number, maxStretch?: number, allowExtendSec?: number }} i
 */
export const FIXED_SPEECH_MIN_RATE = 0.8;
export const FIXED_SPEECH_MAX_RATE = 1.5;
export const MIN_TRANSITION_SEC = 0.2;

/**
 * Extra inputs beyond the speed / stretch / extend chain:
 *  - `fixedSpeechSec`: the person wants the SPEECH itself to last exactly this long (a slot of 6 s, an ad read of 15 s). Silence around the words is trimmed (measured timing
 *    only), then the finished audio is stretched with the pitch kept by whatever rate lands on that length. Outside 0.8x to 1.5x (it would sound wrong) nothing is
 *    changed and the person is told how long the line naturally is.
 *  - `transitionOutSec`: the closing fade or dissolve of the scene. The line must end before it starts; the chain shortens it (never below MIN_TRANSITION_SEC, never
 *    removes it) when that is what makes the line fit. Reported as `transitionTrimSec`.
 *  - `imagery`: an approved business picture the person chose; it covers the extra seconds after the scene (reported as `hold: 'imagery'`).
 */
export function planSpeechFit({ audioSec, timing, target, speed, speedMax, maxSpeedUp = 1.25, maxStretch = 1, allowExtendSec = 0, manualRate = null, hold = null, fixedSpeechSec = null, transitionOutSec = 0, imagery = false }) {
  if (fixedSpeechSec > 0) return planFixedSpeech({ audioSec, timing, target, fixedSpeechSec, transitionOutSec });
  const measured = !!timing && timing.verified !== false && timing.source !== 'estimated';
  const lead = measured ? Math.max(0, timing.speechStartSec - MARGIN_BEFORE) : 0;
  const tail = measured ? Math.max(0, audioSec - (timing.speechEndSec + MARGIN_AFTER)) : 0;
  const trimmable = target.canTrim && measured ? lead + tail : 0;
  const headroom = Math.max(1, Math.min(maxSpeedUp, speedMax / Math.max(0.01, speed)));
  const extend = target.canExtend ? Math.max(0, allowExtendSec) : 0;
  // A manual speed is the person's decision: it is applied as asked (within the voice's own limit), then the rest of the chain runs on what is left.
  const forced = manualRate && manualRate > 0 ? Math.min(manualRate, Math.max(0.5, speedMax / Math.max(0.01, speed))) : null;
  // hold: when the line is longer than the picture, the last frame is held ('freeze') or the picture plays again ('loop') instead of the video simply being made longer.
  const holdKind = hold === 'freeze' || hold === 'loop' || (hold === 'imagery' && imagery) ? hold : null;
  const transOut = Math.max(0, Number(transitionOutSec) || 0);
  const transSlack = Math.max(0, transOut - MIN_TRANSITION_SEC);
  const r = fitNarration({
    speechSec: forced ? audioSec / forced : audioSec, trimmableSilenceSec: trimmable, sceneSec: Math.max(0.1, target.availableSec - transOut), sceneLocked: extend <= 0, transitionSlackSec: transSlack, canInsertImagery: holdKind === 'imagery',
    maxSpeed: forced ? 1 : headroom, maxStretch, maxExtendSec: extend, canFreeze: holdKind === 'freeze', canLoopBroll: holdKind === 'loop',
    order: ['trim-silence', 'speed-up', 'stretch', 'adjust-transitions', holdKind === 'freeze' ? 'freeze-frame' : holdKind === 'loop' ? 'loop-broll' : holdKind === 'imagery' ? 'insert-imagery' : 'extend-scene', 'flag'],
  });
  const trimmed = r.silenceTrimmedSec > 0;
  // holding or looping is bounded by the same "longest the video may grow" limit as extending
  const overHold = !!holdKind && r.extendSec > extend + 1e-3;
  // a transition that was not shortened leaves the room it reserved unused: only the shortened amount counts as used
  const steps = r.steps.map((st) => (st.strategy === 'loop-broll' ? `The video plays again from the start for ${r.extendSec.toFixed(2)}s.` : st.detail));
  return {
    ...(holdKind && r.extendSec > 0 ? { hold: holdKind } : {}),
    fits: r.fits && !overHold,
    rate: forced ?? r.playbackRate,
    stretchRate: r.stretchRate,
    ...(forced ? { manual: true } : {}),
    extendSec: overHold ? extend : r.extendSec,
    ...(r.transitionTrimSec > 0 ? { transitionTrimSec: r.transitionTrimSec, transitionNewSec: Math.max(MIN_TRANSITION_SEC, transOut - r.transitionTrimSec) } : {}),
    ...(trimmed ? { trimStartSec: lead, lengthSec: Math.max(0.1, audioSec - lead - tail) } : {}),
    steps: [...(forced ? [`Speed ${forced.toFixed(2)}x set by you.`] : []), ...steps],
    warning: overHold ? `Holding the picture would add ${r.extendSec.toFixed(1)}s, more than the ${extend.toFixed(1)}s the video may grow. Allow a longer video, or shorten the line.` : r.warning || '',
  };
}

/** Fixed speech duration: see planSpeechFit. */
function planFixedSpeech({ audioSec, timing, target, fixedSpeechSec, transitionOutSec = 0 }) {
  const measured = !!timing && timing.verified !== false && timing.source !== 'estimated';
  const lead = measured && target.canTrim ? Math.max(0, timing.speechStartSec - MARGIN_BEFORE) : 0;
  const tail = measured && target.canTrim ? Math.max(0, audioSec - (timing.speechEndSec + MARGIN_AFTER)) : 0;
  const base = Math.max(0.1, audioSec - lead - tail);
  const rate = base / fixedSpeechSec;
  const room = Math.max(0.1, target.availableSec - Math.max(0, Number(transitionOutSec) || 0));
  const reachable = rate >= FIXED_SPEECH_MIN_RATE && rate <= FIXED_SPEECH_MAX_RATE;
  const trimmed = lead + tail > 0.01;
  if (!reachable) {
    return { fits: false, rate: 1, stretchRate: 1, fixedSpeech: { targetSec: fixedSpeechSec, naturalSec: base, reachable: false }, extendSec: 0, steps: [],
      warning: `The line is ${base.toFixed(1)} s long; making it exactly ${fixedSpeechSec.toFixed(1)} s would need ${rate.toFixed(2)}x, outside ${FIXED_SPEECH_MIN_RATE}x to ${FIXED_SPEECH_MAX_RATE}x where the voice still sounds natural. Nothing was changed. Choose a length between ${(base / FIXED_SPEECH_MAX_RATE).toFixed(1)} and ${(base / FIXED_SPEECH_MIN_RATE).toFixed(1)} s, or change the wording.` };
  }
  const fits = fixedSpeechSec <= room + 1e-3;
  return {
    fits, rate: 1, stretchRate: Math.abs(rate - 1) < 1e-3 ? 1 : rate, fixedSpeech: { targetSec: fixedSpeechSec, naturalSec: base, reachable: true }, extendSec: 0,
    ...(trimmed ? { trimStartSec: lead, lengthSec: base } : {}),
    steps: [...(trimmed ? ['Silence around the words trimmed.'] : []), `Speech made exactly ${fixedSpeechSec.toFixed(2)} s (stretched ${rate.toFixed(2)}x with the pitch kept).`],
    warning: fits ? '' : `The speech is fixed at ${fixedSpeechSec.toFixed(1)} s but the scene only has ${room.toFixed(1)} s of room.`,
  };
}

/** Shifts word times when the start of the file is skipped, so they stay relative to when the audio is heard. */
export function shiftTiming(timing, trimStartSec) {
  if (!timing || !trimStartSec) return timing;
  const sh = (v) => Number(Math.max(0, v - trimStartSec).toFixed(3));
  return {
    ...timing,
    speechStartSec: sh(timing.speechStartSec), speechEndSec: sh(timing.speechEndSec),
    words: timing.words.map((w) => ({ ...w, startSec: sh(w.startSec), endSec: sh(w.endSec) })),
    captions: timing.captions.map((c) => ({ ...c, startSec: sh(c.startSec), endSec: sh(c.endSec) })),
    ...(timing.visemes ? { visemes: timing.visemes.map((v) => ({ ...v, startSec: sh(v.startSec) })) } : {}),
    ...(timing.phonemes ? { phonemes: timing.phonemes.map((p) => ({ ...p, startSec: sh(p.startSec) })) } : {}),
  };
}

/** Word and caption times after the audio was stretched by `rate` (2 = twice as fast): every time is divided by the rate. */
export function scaleTiming(timing, rate) {
  if (!timing || !(rate > 0) || Math.abs(rate - 1) < 1e-6) return timing;
  const sc = (v) => Number((v / rate).toFixed(3));
  return {
    ...timing,
    speechStartSec: sc(timing.speechStartSec), speechEndSec: sc(timing.speechEndSec),
    words: timing.words.map((w) => ({ ...w, startSec: sc(w.startSec), endSec: sc(w.endSec) })),
    captions: timing.captions.map((c) => ({ ...c, startSec: sc(c.startSec), endSec: sc(c.endSec) })),
    ...(timing.visemes ? { visemes: timing.visemes.map((v) => ({ ...v, startSec: sc(v.startSec), durSec: Number((v.durSec / rate).toFixed(3)) })) } : {}),
    ...(timing.phonemes ? { phonemes: timing.phonemes.map((p) => ({ ...p, startSec: sc(p.startSec) })) } : {}),
  };
}

/**
 * The line is placed from `startSec` and lasts the MEASURED `audioSec` (the length of the file that was generated, after any trim, speed-up or stretch).
 * A video whose length is fixed ends at `videoSec`, and the export stops the audio there: whatever of the line is later than that is cut off, usually the
 * last word, the call to action or the offer. This says how much later, and what to do about it:
 *  - not locked: the video grows by exactly that much (whole frames), so the whole line is heard;
 *  - locked (the person fixed the length): nothing grows; `cutOff` is true and the caller must say so, with the existing ways out.
 * The estimate of the length is never used: the caller passes the measured length, so the line is not spoken twice to learn it.
 */
export function planVideoEndOverrun({ startSec = 0, audioSec, videoSec, fps = 30, locked = false, tolerance = 0.02 }) {
  const end = Math.max(0, startSec) + Math.max(0, audioSec || 0);
  const overSec = Number.isFinite(videoSec) && videoSec > 0 ? end - videoSec : 0;
  if (!(overSec > tolerance)) return { overSec: 0, extendSec: 0, extendFrames: 0, cutOff: false, lineEndSec: end };
  if (locked) return { overSec, extendSec: 0, extendFrames: 0, cutOff: true, lineEndSec: end };
  const frames = Math.ceil(overSec * fps - 1e-6);
  return { overSec, extendSec: frames / fps, extendFrames: frames, cutOff: false, lineEndSec: end };
}

/**
 * Fitting AFTER the line is on the timeline: the check is made on what was really placed (the measured length of the audio file, the scene's end after any
 * extension, the closing fade after any shortening), not on the estimate the window showed before Add.
 * `reserveSec` is the closing fade the line has to end before (0 when the person did not ask for that).
 */
export function fitAfterInsert({ startSec = 0, audioSec, sceneEndSec, reserveSec = 0, tolerance = 0.03 }) {
  const lineEndSec = Math.max(0, startSec) + Math.max(0, audioSec || 0);
  const limit = (Number.isFinite(sceneEndSec) ? sceneEndSec : Infinity) - Math.max(0, reserveSec);
  const overSec = lineEndSec - limit;
  const fits = !(overSec > tolerance);
  const f = (n) => n.toFixed(2);
  return {
    fits, lineEndSec, limitSec: limit, overSec: fits ? 0 : overSec,
    message: !Number.isFinite(limit) ? `After adding: the line ends at ${f(lineEndSec)} s.`
      : fits ? `After adding: the line ends at ${f(lineEndSec)} s, ${f(Math.max(0, limit - lineEndSec))} s before ${reserveSec > 0 ? 'the closing fade starts' : 'its scene ends'} (${f(limit)} s). It fits.`
        : `After adding: the line ends at ${f(lineEndSec)} s, ${f(overSec)} s after ${reserveSec > 0 ? 'the closing fade starts' : 'its scene ends'} (${f(limit)} s). Check it.`,
  };
}
