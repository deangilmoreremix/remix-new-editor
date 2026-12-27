// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createEditHistory } from '../editHistory.js';

const E = (o = {}) => ({ trimStart: 0, cuts: [], finish: { bass: 0 }, before: null, after: null, ...o });

describe('edit undo / redo', () => {
  it('steps back and forward through recipe states', () => {
    const h = createEditHistory(); let e = E();
    h.push(e); e = E({ cuts: [[1, 2]] });
    h.push(e); e = E({ cuts: [[1, 2]], finish: { bass: 0.5 } });
    expect(h.canUndo()).toBe(true); expect(h.canRedo()).toBe(false);
    e = h.undo(e); expect(e.finish.bass).toBe(0);
    expect(e.cuts).toEqual([[1, 2]]);
    e = h.undo(e); expect(e.cuts).toEqual([]);
    expect(h.undo(e)).toBeNull();
    e = h.redo(e); expect(e.cuts).toEqual([[1, 2]]);
    e = h.redo(e); expect(e.finish.bass).toBe(0.5);
    expect(h.redo(e)).toBeNull();
  });
  it('a new change after an undo drops the redo branch', () => {
    const h = createEditHistory(); h.push(E()); let e = E({ trimStart: 1 });
    e = h.undo(e); expect(h.canRedo()).toBe(true);
    h.push(e); expect(h.canRedo()).toBe(false);
  });
  it('ignores identical snapshots and the local before/after clip files', () => {
    const h = createEditHistory();
    expect(h.push(E())).toBe(true);
    expect(h.push(E({ before: { name: 'intro.mp4' } }))).toBe(false); // before/after are not part of the saved recipe
    expect(h.undo(E())).toBeNull();
  });
  it('keeps a bounded history and clears', () => {
    const h = createEditHistory({ limit: 3 });
    for (let i = 0; i < 10; i += 1) h.push(E({ trimStart: i }));
    let n = 0; let e = E({ trimStart: 10 }); while ((e = h.undo(e))) n += 1;
    expect(n).toBe(3);
    h.push(E({ trimStart: 1 })); h.clear(); expect(h.canUndo()).toBe(false);
  });
});
