/**
 * Runs the Smart Speech quality checks against the line the person just generated: the real decoded audio, the real
 * timing, and the real room the host has for it. Nothing here is a canned result; checks that cannot run say so.
 */
import { runSpeechQa, qaSummary } from '../../../features/personalization/shared/personalization/localAI/qa/speechQa';
import { listenCheck, expectedInScript } from '../../../features/personalization/shared/personalization/localAI/qa/listenCheck';
import { paidCheck } from '../../../features/personalization/shared/personalization/localAI/qa/projectQa';
import { paidReport, startPaidWatch } from '../../../features/personalization/shared/personalization/localAI/qa/paidWatch';
import { speechCaptionCues } from '../../../features/personalization/shared/personalization/localAI/speech/applySpeech';

async function decode(url) {
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Ctx) throw new Error('This browser cannot decode audio.');
  const ctx = new Ctx();
  try {
    const buf = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
    return { samples: buf.getChannelData(0), sampleRate: buf.sampleRate };
  } finally { ctx.close?.(); }
}

/**
 * @param {{ url: string, script: string, timing?: object|null, target?: object|null, expected?: Record<string,string>,
 *   fit?: object|null, decodeAudio?: Function, heardText?: string }} i
 */
export async function qaForLine({ url, script, timing, target, expected, fit, decodeAudio, heardText }) {
  let audio = null;
  let decodeError = null;
  try { audio = await (decodeAudio || decode)(url); } catch (err) { decodeError = err?.message || 'The audio could not be read.'; }
  const checks = runSpeechQa({
    script,
    expected,
    samples: audio?.samples,
    sampleRate: audio?.sampleRate,
    timing: timing || undefined,
    startSec: target?.startSec ?? 0,
    sceneSec: Number.isFinite(target?.availableSec) ? (target.startSec ?? 0) + target.availableSec + (fit?.extendSec || 0) : undefined,
    heardText,
    captions: timing?.verified ? speechCaptionCues({ script, ...timing }, target?.startSec ?? 0) : undefined,
    // A scene the fit extends makes the video that much longer (the host ripples what follows), so captions up to the extended end are inside it.
    videoSec: Number.isFinite(target?.videoSec) ? target.videoSec + (Number.isFinite(fit?.extendSec) ? Math.max(0, fit.extendSec) : 0) : target?.videoSec,
    otherWindows: target?.otherWindows,
  });
  if (decodeError) checks.unshift({ id: 'decode', label: 'Audio can be read', status: 'warn', detail: `${decodeError} The audio level and clipping were not checked.`, fix: 'Preview the line and listen to it.' });
  startPaidWatch();
  checks.push(paidCheck(paidReport()));
  if (!timing) checks.push({ id: 'timing', label: 'Word timing is measured', status: 'not-checked', detail: 'No timing is available for this line, so captions and visual cues will not be synchronised.' });
  return { checks, summary: qaSummary(checks) };
}

/**
 * "Listen and check" for the line just generated: the recogniser (Whisper) writes down what it hears in the audio and it is compared
 * with the script (wrong name / price / address / call to action, missing, repeated or extra words, wrong language). Asks before the
 * model is downloaded (`confirmDownload`); resolves null when the person says no.
 * @returns {Promise<{ heard: string, checks: object[] } | null>}
 */
export async function listenLine({ url, script, language, expected, confirmDownload, signal, transcribe }) {
  return listenCheck({ url, script, language, expected: expectedInScript(script, expected || {}), confirmDownload, signal, transcribe });
}
