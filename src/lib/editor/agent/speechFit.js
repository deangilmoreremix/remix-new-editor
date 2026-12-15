/**
 * Fits a generated line into the room the host has for it (the video, or the gap before the next voiceover).
 * Uses the shared fitting chain (silence trim, speed-up, extend) and never cuts words: if it still does not fit it says so.
 *
 * Speed-up here means generating the line again at a faster speed (the voice models speed up natively, so pitch is kept),
 * not time-stretching the finished audio. That is the pitch-preserving method: no resampling and no playback-rate change of the
 * file, so there is no "chipmunk" shift. Trimming only removes silence before and after the words, using MEASURED timing:
 * estimated timing is a guess at where words are, so with it nothing is trimmed (a wrong guess would cut a word).
 */
import { fitNarration } from '../../../features/personalization/shared/personalization/localAI/fitting/durationFit';

const MARGIN_BEFORE = 0.05;
const MARGIN_AFTER = 0.12;

/**
 * @param {{ audioSec: number, timing?: {speechStartSec:number, speechEndSec:number}|null, target: {availableSec:number, canTrim?:boolean, canExtend?:boolean}, speed: number, speedMax: number, maxSpeedUp?: number, allowExtendSec?: number }} i
 */
export function planSpeechFit({ audioSec, timing, target, speed, speedMax, maxSpeedUp = 1.25, allowExtendSec = 0, manualRate = null }) {
  const measured = !!timing && timing.verified !== false && timing.source !== 'estimated';
  const lead = measured ? Math.max(0, timing.speechStartSec - MARGIN_BEFORE) : 0;
  const tail = measured ? Math.max(0, audioSec - (timing.speechEndSec + MARGIN_AFTER)) : 0;
  const trimmable = target.canTrim && measured ? lead + tail : 0;
  const headroom = Math.max(1, Math.min(maxSpeedUp, speedMax / Math.max(0.01, speed)));
  const extend = target.canExtend ? Math.max(0, allowExtendSec) : 0;
  // A manual speed is the person's decision: it is applied as asked (within the voice's own limit), then the rest of the chain runs on what is left.
  const forced = manualRate && manualRate > 0 ? Math.min(manualRate, Math.max(0.5, speedMax / Math.max(0.01, speed))) : null;
  const r = fitNarration({
    speechSec: forced ? audioSec / forced : audioSec, trimmableSilenceSec: trimmable, sceneSec: target.availableSec, sceneLocked: extend <= 0,
    maxSpeed: forced ? 1 : headroom, maxExtendSec: extend, canFreeze: false, canLoopBroll: false,
    order: ['trim-silence', 'speed-up', 'extend-scene', 'flag'],
  });
  const trimmed = r.silenceTrimmedSec > 0;
  return {
    fits: r.fits,
    rate: forced ?? r.playbackRate,
    ...(forced ? { manual: true } : {}),
    extendSec: r.extendSec,
    ...(trimmed ? { trimStartSec: lead, lengthSec: Math.max(0.1, audioSec - lead - tail) } : {}),
    steps: [...(forced ? [`Speed ${forced.toFixed(2)}x set by you.`] : []), ...r.steps.map((s) => s.detail)],
    warning: r.warning || '',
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
  };
}
