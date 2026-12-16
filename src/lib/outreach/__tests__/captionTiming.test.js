import { describe, it, expect } from 'vitest';
import { shiftLines, shiftWords } from '../captionTiming.js';

describe('captionTiming', () => {
  const lines = [{ text: 'a', startMs: 1000, endMs: 2000 }, { text: 'b', startMs: 100, endMs: 600 }];
  it('moves lines later and earlier by the same amount', () => {
    expect(shiftLines(lines, 500)[0]).toEqual({ text: 'a', startMs: 1500, endMs: 2500 });
    expect(shiftLines(lines, -500)[0]).toEqual({ text: 'a', startMs: 500, endMs: 1500 });
  });
  it('never starts before 0 and keeps the line as long as it was', () => {
    const b = shiftLines(lines, -500)[1];
    expect(b.startMs).toBe(0);
    expect(b.endMs - b.startMs).toBe(500);
  });
  it('clamps a huge shift and tolerates bad input', () => {
    expect(shiftLines(lines, 99999)[0].startMs).toBe(6000);
    expect(shiftLines(lines, 'x')[0]).toEqual(lines[0]);
    expect(shiftLines(null, 100)).toEqual([]);
    expect(shiftWords(undefined, 100)).toEqual([]);
  });
  it('shifts compact words the same way', () => {
    expect(shiftWords([{ s: 200, e: 400, t: 'hi' }], -300)).toEqual([{ s: 0, e: 100, t: 'hi' }]);
  });
});
