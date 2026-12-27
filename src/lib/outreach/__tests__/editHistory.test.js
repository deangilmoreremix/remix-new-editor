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

  // VO-06 review: editing after an undo must keep the restored state so it can be undone again.
  it('keeps the restored state when a new change is made after an undo (A -> B, undo, A -> C)', () => {
    const h = createEditHistory(); const A = E(); const B = E({ trimStart: 1 }); const C = E({ trimStart: 2 });
    h.push(A); // about to change A to B
    const cur = h.undo(B); expect(cur).toEqual(A); // back at A
    h.push(cur); // about to change A to C: A must be remembered
    expect(h.canUndo()).toBe(true);
    expect(h.undo(C)).toEqual(A);
  });
  it('does not skip the restored state with a longer history', () => {
    const h = createEditHistory(); const S = (n) => E({ trimStart: n });
    h.push(S(0)); h.push(S(1)); h.push(S(2)); // states 0,1,2 remembered, now at 3
    let cur = h.undo(S(3)); expect(cur.trimStart).toBe(2);
    h.push(cur); // branch from 2
    cur = S(9);
    cur = h.undo(cur); expect(cur.trimStart).toBe(2); // the state the branch started from
    cur = h.undo(cur); expect(cur.trimStart).toBe(1);
  });
  it('editing after a redo can still be undone step by step', () => {
    const h = createEditHistory(); const S = (n) => E({ trimStart: n });
    h.push(S(0)); h.push(S(1)); // at 2
    let cur = h.undo(S(2)); cur = h.undo(cur); expect(cur.trimStart).toBe(0);
    cur = h.redo(cur); expect(cur.trimStart).toBe(1);
    h.push(cur); // change from 1 to 5
    cur = h.undo(S(5)); expect(cur.trimStart).toBe(1);
    cur = h.undo(cur); expect(cur.trimStart).toBe(0);
  });
  it('redo respects the history limit', () => {
    const h = createEditHistory({ limit: 3 }); const S = (n) => E({ trimStart: n });
    for (let i = 0; i < 3; i += 1) h.push(S(i)); // past = 0,1,2
    let cur = S(3);
    for (let i = 0; i < 3; i += 1) cur = h.undo(cur); // future holds 3 states
    for (let i = 0; i < 3; i += 1) cur = h.redo(cur);
    h.push(cur); h.push(S(10)); h.push(S(11)); h.push(S(12));
    let n = 0; cur = S(13); while ((cur = h.undo(cur))) n += 1;
    expect(n).toBe(3);
  });
  it('redo alone cannot grow the history beyond the limit', () => {
    const h = createEditHistory({ limit: 2 }); const S = (n) => E({ trimStart: n });
    h.push(S(0)); h.push(S(1));
    let cur = h.undo(S(2)); cur = h.undo(cur);
    // simulate a larger past by redoing then undoing repeatedly
    for (let i = 0; i < 6; i += 1) { cur = h.redo(cur) || cur; cur = h.undo(cur) || cur; }
    let n = 0; cur = S(5); while ((cur = h.undo(cur))) n += 1;
    expect(n).toBeLessThanOrEqual(2);
  });
});
