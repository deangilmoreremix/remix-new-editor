// src/lib/recorder/mouthScan.js (VO-09 gap C)
//
// The browser side of the greeting-vs-mouth check: reads ONLY the opening of the recording (the window the greeting would play over,
// about 10 frames a second, a few seconds) with the studio's shared vision loader (the same `face` task the eye-contact check uses; no second
// MediaPipe instance, the same model file and the same consent), and decodes the greeting audio on this device. Frames are read one at a
// time; nothing is kept but the blendshape scores. Nothing is uploaded.
import { vision as defaultVision } from '../outreach/vision/loader.js';
import { videoGrabber } from '../outreach/faceFrame.js';
import { mainFace } from '../outreach/vision/mainFace.js';
import { mouthFromFace, windowTimes, WINDOW_FPS, speechEnvelope } from '../outreach/mouthCheck.js';

const abortError = () => Object.assign(new Error('Stopped'), { name: 'AbortError' });

/** Give the page a turn between frames: scheduler.yield() where the browser has it (keeps priority), else a macrotask. */
export const yieldToMain = () => (typeof globalThis.scheduler?.yield === 'function' ? globalThis.scheduler.yield() : new Promise((r) => setTimeout(r, 0)));

/**
 * Runs on the MAIN thread (the face task is shared with the eye check): the page is given a turn after every frame, and `signal` stops it at
 * the next frame; the task is held while this runs and the hidden video is released in `finally`.
 * `vision` and `grabber` are injectable for tests.
 * @returns {Promise<{ frames:{t:number, mouth:object|null}[], failed:number }>}
 */
export async function scanMouthWindow(url, { seconds, fps = WINDOW_FPS, onProgress, signal, vision = defaultVision, grabber = videoGrabber } = {}) {
  const times = windowTimes(seconds, fps);
  if (!times.length) throw new Error('There is no opening to check.');
  const g = grabber(url);
  let release = null;
  try {
    release = vision.hold('face', 'IMAGE'); // held before the load so a close asked for meanwhile waits for this scan
    await vision.prepare(['face'], { signal });
    const frames = []; let failed = 0;
    for (let i = 0; i < times.length; i += 1) {
      if (signal?.aborted) throw abortError();
      let mouth = null;
      try {
        const frame = await g.grab(times[i]);
        if (!frame) failed += 1; else mouth = mouthFromFace(mainFace((await vision.run('face', frame, { signal })).faces));
      } catch (err) { if (err?.name === 'AbortError') throw err; failed += 1; }
      frames.push({ t: times[i], mouth });
      onProgress?.({ done: i + 1, total: times.length, message: `Checking the opening\u2026 ${i + 1} of ${times.length} frames` });
      await yieldToMain(); // one face read can block the main thread for tens of ms: never two in a row without letting the page paint and handle clicks
      if (signal?.aborted) throw abortError();
    }
    return { frames, failed };
  } finally { release?.(); g.close?.(); }
}

/** Decode a greeting's audio on this device → its loudness envelope and length. `decode` is injectable for tests. */
export async function greetingEnvelope(url, { fetchImpl = globalThis.fetch, decode, signal } = {}) {
  if (signal?.aborted) throw abortError();
  const res = await fetchImpl(url, signal ? { signal } : undefined);
  if (!res.ok) throw new Error(`Could not load the greeting (HTTP ${res.status}).`);
  const buf = await res.arrayBuffer();
  let audio;
  if (decode) audio = await decode(buf);
  else {
    const Ctx = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
    if (!Ctx) throw new Error('This browser cannot read the greeting audio.');
    audio = await new Ctx(1, 1, 24000).decodeAudioData(buf);
  }
  const ch = audio.getChannelData(0);
  const { env, hopSec } = speechEnvelope(ch, audio.sampleRate);
  return { env, hopSec, duration: audio.duration ?? ch.length / audio.sampleRate };
}
