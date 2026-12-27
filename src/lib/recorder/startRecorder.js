// Ported from Remotion Recorder (https://github.com/remotion-dev/recorder, commit 4c09934),
// src/helpers/start-media-recorder.ts: one recorder per source, saved every 10 s, stopped as soon
// as any of its tracks ends (otherwise the file's timestamps come out corrupt).
import { findGoodSupportedCodec, getExtension } from './codec.js';
import { createFileStorage } from './fileStorage.js';

export const MEDIA_RECORDER_OPTIONS = {
  audioBitsPerSecond: 128000,
  videoBitsPerSecond: 8 * 4000000,
  videoKeyFrameIntervalDuration: 2 * 1000,
};
export const SAVE_EVERY_MS = 10_000;
/** How long Stop waits for the last piece to reach the recovery journal before carrying on. */
export const JOURNAL_FLUSH_WAIT_MS = 5000;
const withinMs = (promise, ms) => new Promise((resolve) => {
  const timer = setTimeout(resolve, ms);
  promise.then(() => { clearTimeout(timer); resolve(); }, () => { clearTimeout(timer); resolve(); });
});

// `journal` (optional, Video Outreach): { open(info) } returns a keeper of every piece as it arrives (src/lib/outreach/recordingRecovery.js),
// so an interrupted recording can be recovered. `sliceMs` is then how often pieces are handed over.
export async function startMediaRecorder({ prefix, timestamp, stream, audioOnly = false, Recorder = globalThis.MediaRecorder, storage, recorderOptions = {}, journal = null, sliceMs = SAVE_EVERY_MS }) {
  const mimeType = findGoodSupportedCodec(stream.getAudioTracks().length > 0, { audioOnly, Recorder });
  const extension = audioOnly ? 'webm' : getExtension(mimeType);
  const filename = `${prefix}${timestamp}.${extension}`;
  // recorderOptions lets a caller with a size budget (e.g. a visitor's video reply) lower the bitrates.
  const options = audioOnly ? { audioBitsPerSecond: MEDIA_RECORDER_OPTIONS.audioBitsPerSecond, mimeType, ...recorderOptions } : { ...MEDIA_RECORDER_OPTIONS, mimeType, ...recorderOptions };
  const recorder = new Recorder(stream, options);
  const writer = await createFileStorage(filename, mimeType, { storage });
  let kept = null;
  if (journal?.open) { try { kept = await journal.open({ id: filename.replace(/\.[^.]+$/, ''), prefix, mimeType, startedAt: timestamp }); } catch { kept = null; } }

  const periodic = new AbortController();
  recorder.addEventListener('dataavailable', ({ data }) => { if (data?.size) { writer.write(data); kept?.append(data); } }, { signal: periodic.signal });

  let stopped = null;
  const stopAndWaitUntilDone = () => {
    if (stopped) return stopped;
    periodic.abort();
    const controller = new AbortController();
    stopped = new Promise((resolve, reject) => {
      recorder.addEventListener('error', () => reject(new Error(`Error recording ${prefix}`)), { once: true, signal: controller.signal });
      recorder.addEventListener('dataavailable', ({ data }) => {
        // The last piece must be in the journal before the take counts as finished, or it could land after the journal is cleared.
        // Bounded, so a journal that never answers (IndexedDB blocked) cannot hang Stop.
        const keptLast = withinMs(Promise.resolve(data?.size ? kept?.append(data) : undefined), JOURNAL_FLUSH_WAIT_MS);
        writer.write(data).then(() => keptLast).then(() => resolve({
          prefix, mimeType, endDate: Date.now(), journal: kept,
          data: () => writer.save(),
          releaseData: () => writer.release(),
        })).catch(reject);
      }, { once: true, signal: controller.signal });
      if (recorder.state === 'inactive') reject(new Error(`Recorder for ${prefix} already stopped`));
      else recorder.stop();
    });
    stopped.finally(() => controller.abort()).catch(() => {});
    return stopped;
  };

  for (const track of stream.getTracks()) track.addEventListener('ended', () => { stopAndWaitUntilDone().catch(() => {}); }, { once: true });

  recorder.start(kept ? sliceMs : SAVE_EVERY_MS);
  // Save what has been recorded so far now (the page is being hidden or closed, or something went wrong), instead of waiting for the next piece.
  const checkpoint = () => { try { if (recorder.state === 'recording') recorder.requestData(); } catch { /* the recorder is stopping */ } };
  return { recorder, stream, mimeType, stopAndWaitUntilDone, checkpoint };
}
