// @vitest-environment jsdom
// VO-06: the LAST piece of a take must not be lost when Stop is pressed while a timed (timeslice) piece is still on its way.
// A real MediaRecorder delivers that timed piece first, then the final piece, then fires `stop`.
import { describe, it, expect, beforeEach } from 'vitest';
import { startMediaRecorder } from '../startRecorder.js';
import { LateTimedRecorder, FakeRecorder, FakeStream, FakeTrack, fakeOpfs, blobText } from './fakes.js';

const stream = () => new FakeStream([new FakeTrack('video'), new FakeTrack('audio')]);
const fakeJournal = () => { const kept = { pieces: [], append: async (b) => { kept.pieces.push(await blobText(b)); } }; return { kept, open: async () => kept }; };

describe('Stop keeps the last piece', () => {
  beforeEach(() => { FakeRecorder.all.length = 0; });
  it('keeps both the timed piece that was in flight and the final piece, in order, in the file and the journal', async () => {
    const j = fakeJournal();
    const { storage } = fakeOpfs();
    const r = await startMediaRecorder({ prefix: 'webcam', timestamp: 1, stream: stream(), Recorder: LateTimedRecorder, storage, journal: j, sliceMs: 3000 });
    r.recorder.flush('a');
    r.recorder.inFlight.push('TIMED'); // a timed piece is queued when the person presses Stop
    const take = await r.stopAndWaitUntilDone();
    const blob = await take.data();
    expect(await blobText(blob)).toBe('aTIMEDEND');
    expect(j.kept.pieces).toEqual(['a', 'TIMED', 'END']);
  });
  it('still works when nothing was in flight (a real recorder with no timed piece pending)', async () => {
    const j = fakeJournal();
    const r = await startMediaRecorder({ prefix: 'webcam', timestamp: 2, stream: stream(), Recorder: FakeRecorder, storage: fakeOpfs().storage, journal: j, sliceMs: 3000 });
    r.recorder.flush('a');
    const take = await r.stopAndWaitUntilDone();
    expect(await blobText(await take.data())).toBe('aend');
    expect(j.kept.pieces).toEqual(['a', 'end']);
  });
  it('finishes only after the stop event, not at the first piece', async () => {
    const r = await startMediaRecorder({ prefix: 'webcam', timestamp: 3, stream: stream(), Recorder: LateTimedRecorder, storage: fakeOpfs().storage });
    r.recorder.inFlight.push('T1', 'T2');
    const take = await r.stopAndWaitUntilDone();
    expect(await blobText(await take.data())).toBe('T1T2END');
  });
});
