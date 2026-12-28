// src/lib/recorder/delayVideo.js
//
// Hold a live video track back by a few tens of milliseconds, so the picture and the processed microphone sound line up in the recording.
// The live sound chain (liveChain.js) is a real-time pipeline and cannot be faster than it is; the recorder takes the picture straight from the
// camera, so without this the sound is recorded that much later than the picture. WebCodecs' insertable streams (MediaStreamTrackProcessor
// and MediaStreamTrackGenerator, Chromium) pass the frames through unchanged apart from the wait; nothing is decoded or re-encoded here.
// Where the browser does not have them the original track is returned and the delay is reported as not compensated.

/** Is the picture delay possible in this browser? */
export const canDelayVideo = ({ Processor = globalThis.MediaStreamTrackProcessor, Generator = globalThis.MediaStreamTrackGenerator } = {}) => typeof Processor === 'function' && typeof Generator === 'function';

/**
 * @param {MediaStreamTrack} track  a video track (it is not stopped by this; stop() of the result stops only the delayed copy)
 * @param {number} ms  how long to hold every frame
 * @returns {{ track: MediaStreamTrack, delayed: boolean, stop: () => void }}
 */
export function delayVideoTrack(track, ms, { Processor = globalThis.MediaStreamTrackProcessor, Generator = globalThis.MediaStreamTrackGenerator, now = () => performance.now(), later = (f, t) => setTimeout(f, t), cancel = (h) => clearTimeout(h) } = {}) {
  const same = { track, delayed: false, stop() {} };
  const wait = Math.round(Number(ms));
  if (!track || track.kind !== 'video' || !(wait >= 1) || !canDelayVideo({ Processor, Generator })) return same;
  try {
    const processor = new Processor({ track });
    const generator = new Generator({ kind: 'video' });
    const writer = generator.writable.getWriter();
    const reader = processor.readable.getReader();
    const queue = []; let timer = null; let stopped = false; let writing = false;
    const arm = () => { if (timer === null && !stopped && queue.length) timer = later(() => { timer = null; pump(); }, Math.max(0, queue[0].due - now())); };
    const pump = async () => {
      if (writing) return; writing = true;
      try {
        while (!stopped && queue.length && queue[0].due <= now() + 0.5) {
          const { frame } = queue.shift();
          try { await writer.write(frame); } catch { frame.close?.(); }
        }
      } finally { writing = false; }
      arm();
    };
    (async () => {
      try {
        for (;;) {
          const { value: frame, done } = await reader.read();
          if (done || stopped) { frame?.close?.(); break; }
          queue.push({ frame, due: now() + wait });
          arm();
        }
      } catch { /* the source track ended */ }
    })();
    const stop = () => {
      stopped = true; if (timer !== null) { cancel(timer); timer = null; }
      for (const q of queue.splice(0)) q.frame.close?.();
      try { reader.cancel(); } catch { /* gone */ }
      try { writer.close(); } catch { /* gone */ }
      try { generator.stop?.(); } catch { /* gone */ }
    };
    return { track: generator, delayed: true, stop };
  } catch {
    return same;
  }
}

/**
 * The same stream with its video tracks held back by `ms`. The microphone side of the stream (and what must be stopped with it) is kept.
 * @returns {{ stream: MediaStream, delayed: boolean, stop: () => void }}
 */
export function delayStreamVideo(stream, ms, deps = {}) {
  const Stream = deps.Stream || globalThis.MediaStream;
  const videos = stream?.getVideoTracks?.() || [];
  if (!videos.length || !Stream) return { stream, delayed: false, stop() {} };
  const made = videos.map((t) => delayVideoTrack(t, ms, deps));
  if (!made.some((m) => m.delayed)) return { stream, delayed: false, stop() {} };
  const out = new Stream([...made.map((m) => m.track), ...(stream.getAudioTracks?.() || [])]);
  out.sourceTracks = [...(stream.sourceTracks || []), ...videos]; // stopping the take also stops the camera behind the delayed picture
  out.stopMix = stream.stopMix;
  return { stream: out, delayed: true, stop() { made.forEach((m) => m.stop()); } };
}
