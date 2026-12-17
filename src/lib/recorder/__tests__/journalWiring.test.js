// @vitest-environment jsdom
// The recorder keeps every piece in the journal when one is given (Video Outreach), and behaves exactly as before when none is.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { startSession } from '../session.js';
import { SAVE_EVERY_MS, JOURNAL_FLUSH_WAIT_MS } from '../startRecorder.js';
import { FakeRecorder, FakeStream, FakeTrack, fakeOpfs } from './fakes.js';

const stream = () => new FakeStream([new FakeTrack('video'), new FakeTrack('audio')]);
const fakeJournal = () => { const opened = []; return { opened, open: async (info) => { const kept = { info, pieces: [], append: async (b) => { kept.pieces.push(b); } }; opened.push(kept); return kept; } }; };

describe('recorder journal wiring', () => {
  beforeEach(() => { FakeRecorder.all.length = 0; });
  it('without a journal nothing changes: pieces every 10 s, take has no journal', async () => {
    const s = await startSession([{ prefix: 'webcam', stream: stream() }], { Recorder: FakeRecorder, storage: fakeOpfs().storage, now: () => 1 });
    expect(FakeRecorder.all[0].timeslice).toBe(SAVE_EVERY_MS);
    const r = await s.stop(); expect(r.takes[0].journal).toBe(null);
  });
  it('with a journal every piece, including the last, is kept, and pieces come every sliceMs', async () => {
    const j = fakeJournal();
    const s = await startSession([{ prefix: 'webcam', stream: stream() }, { prefix: 'display', stream: stream() }], { Recorder: FakeRecorder, storage: fakeOpfs().storage, now: () => 7, journal: j, sliceMs: 3000 });
    expect(FakeRecorder.all.map((r) => r.timeslice)).toEqual([3000, 3000]);
    expect(j.opened.map((k) => k.info)).toEqual([
      expect.objectContaining({ id: 'webcam7', prefix: 'webcam', startedAt: 7 }),
      expect.objectContaining({ id: 'display7', prefix: 'display', startedAt: 7 }),
    ]);
    FakeRecorder.all[0].flush('piece1'); FakeRecorder.all[0].flush('piece2');
    await s.stop();
    expect(j.opened[0].pieces.length).toBe(3); // two while recording + the last one on stop
    expect(j.opened[1].pieces.length).toBe(1);
  });
  it('a journal that cannot open does not stop the recording', async () => {
    const bad = { open: async () => { throw new Error('IndexedDB blocked'); } };
    const s = await startSession([{ prefix: 'webcam', stream: stream() }], { Recorder: FakeRecorder, storage: fakeOpfs().storage, now: () => 1, journal: bad, sliceMs: 3000 });
    expect(FakeRecorder.all[0].timeslice).toBe(SAVE_EVERY_MS); // no journal, the usual timing
    const r = await s.stop(); expect(r.takes.length).toBe(1);
  });
  it('the take is not finished until its last piece is in the journal', async () => {
    let release; const gate = new Promise((r) => { release = r; });
    const slow = { open: async () => ({ pieces: [], append: async function (b) { await gate; this.pieces.push(b); } }) };
    const s = await startSession([{ prefix: 'webcam', stream: stream() }], { Recorder: FakeRecorder, storage: fakeOpfs().storage, now: () => 3, journal: slow, sliceMs: 3000 });
    let done = false; const stopping = s.stop().then((r) => { done = true; return r; });
    await new Promise((r) => setTimeout(r, 20));
    expect(done).toBe(false); // still waiting for the journal write
    release(); const r = await stopping;
    expect(done).toBe(true); expect(r.takes.length).toBe(1);
  });
  it('a journal that never answers cannot hang Stop: it carries on after the wait', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const hung = { open: async () => ({ pieces: [], append: () => new Promise(() => {}) }) };
      const s = await startSession([{ prefix: 'webcam', stream: stream() }], { Recorder: FakeRecorder, storage: fakeOpfs().storage, now: () => 4, journal: hung, sliceMs: 3000 });
      let done = false; const stopping = s.stop().then((r) => { done = true; return r; });
      await vi.advanceTimersByTimeAsync(JOURNAL_FLUSH_WAIT_MS - 100);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(200);
      const r = await stopping;
      expect(done).toBe(true); expect(r.takes.length).toBe(1);
    } finally { vi.useRealTimers(); }
  });
});
