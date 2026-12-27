// @vitest-environment jsdom
// VO-06 parity: one recording at a time across tabs (Web Locks), one window may recover or delete a given take, checkpoints on page hide/freeze/error,
// and a forced checkpoint reaching the running recorders. Ported from OpenHiggsBolt tests/video-outreach/recorder/recoveryHardening (feat/vo-06-complete eb3448048).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { acquireRecordingSession, claimRecovery, onCheckpointEvents, JOURNAL_SLICE_MS } from '../recordingRecovery.js';
import { startSession } from '../../recorder/session.js';
import { startMediaRecorder } from '../../recorder/startRecorder.js';
import { FakeRecorder, FakeStream, FakeTrack } from '../../recorder/__tests__/fakes.js';

beforeEach(() => { FakeRecorder.all = []; FakeTrack.all = []; });

// A minimal Web Locks: an exclusive lock per name, ifAvailable supported.
function fakeLocks() {
  const held = new Set();
  return {
    request(name, opts, cb) {
      if (typeof opts === 'function') { cb = opts; opts = {}; }
      if (held.has(name)) { if (opts?.ifAvailable) return Promise.resolve(cb(null)); return new Promise(() => {}); }
      held.add(name);
      return Promise.resolve(cb({ name })).finally(() => held.delete(name));
    },
  };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('one recording at a time', () => {
  it('a second tab is refused while the first records, and allowed after it lets go', async () => {
    const locks = fakeLocks();
    const first = await acquireRecordingSession({ locks });
    expect(first.ok).toBe(true);
    expect((await acquireRecordingSession({ locks })).ok).toBe(false);
    first.release();
    await tick();
    expect((await acquireRecordingSession({ locks })).ok).toBe(true);
  });
  it('without Web Locks every tab may record', async () => {
    expect((await acquireRecordingSession({ locks: undefined })).ok).toBe(true);
  });
  it('only one window can recover or delete a given take', async () => {
    const locks = fakeLocks();
    const a = await claimRecovery('webcam1', { locks });
    expect(typeof a).toBe('function');
    expect(await claimRecovery('webcam1', { locks })).toBeNull();
    expect(typeof (await claimRecovery('audio2', { locks }))).toBe('function'); // a different take is free
    a();
    await tick();
    expect(typeof (await claimRecovery('webcam1', { locks }))).toBe('function');
  });
});

describe('checkpoints', () => {
  it('pieces are handed to the recovery journal at most every 5 s, so a crash costs at most that much', () => {
    expect(JOURNAL_SLICE_MS).toBeLessThanOrEqual(5000);
  });
  it('a checkpoint flushes the running and the paused recorders (pause() does not emit what was recorded since the last piece)', async () => {
    const asked = [];
    class R extends FakeRecorder { requestData() { asked.push(this.state); } }
    const mk = (kinds) => new FakeStream(kinds.map((k) => new FakeTrack(k)));
    const session = await startSession([{ prefix: 'webcam', stream: mk(['video', 'audio']) }, { prefix: 'display', stream: mk(['video']) }], { Recorder: R, storage: undefined });
    session.checkpoint();
    expect(asked).toEqual(['recording', 'recording']);
    session.pause();
    session.checkpoint();
    expect(asked).toEqual(['recording', 'recording', 'paused', 'paused']); // a paused recorder still holds media since its last piece
  });
  it('startMediaRecorder returns a checkpoint that survives a recorder that is stopping', async () => {
    class R extends FakeRecorder { requestData() { throw new Error('InvalidStateError'); } }
    const rec = await startMediaRecorder({ prefix: 'webcam', timestamp: 1, stream: new FakeStream([new FakeTrack('video')]), Recorder: R, storage: undefined });
    expect(typeof rec.checkpoint).toBe('function');
    expect(() => rec.checkpoint()).not.toThrow();
  });
  it('page hide, freeze, an error and an unhandled rejection each trigger a checkpoint; hiding the tab does, showing it does not', () => {
    const target = new globalThis.EventTarget();
    target.document = Object.assign(new globalThis.EventTarget(), { visibilityState: 'visible' });
    const fn = vi.fn();
    const off = onCheckpointEvents(fn, target);
    for (const e of ['pagehide', 'error', 'unhandledrejection']) target.dispatchEvent(new Event(e));
    target.document.dispatchEvent(new Event('freeze')); // `freeze` is fired on the Document and does not bubble to the window
    expect(fn).toHaveBeenCalledTimes(4);
    target.dispatchEvent(new Event('freeze')); // never reaches a window listener in a real browser, so none is registered
    expect(fn).toHaveBeenCalledTimes(4);
    target.document.dispatchEvent(new Event('visibilitychange'));
    expect(fn).toHaveBeenCalledTimes(4);
    target.document.visibilityState = 'hidden';
    target.document.dispatchEvent(new Event('visibilitychange'));
    expect(fn).toHaveBeenCalledTimes(5);
    off();
    target.dispatchEvent(new Event('pagehide')); target.document.dispatchEvent(new Event('freeze'));
    expect(fn).toHaveBeenCalledTimes(5);
  });
});
