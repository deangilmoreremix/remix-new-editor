/** Bounded undo/redo history with coalescing of rapid edits (slider drags). */

export function createHistory(initial, { limit = 100, coalesceMs = 900 } = {}) {
  let past = [];
  let present = initial;
  let future = [];
  let lastKey = null;
  let lastTime = 0;

  return {
    get present() { return present; },
    get pastLength() { return past.length; },
    get futureLength() { return future.length; },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    /** Record a new state. Same `key` within `coalesceMs` merges into the previous step. */
    commit(next, { key = null, now = Date.now() } = {}) {
      if (next === present) return present;
      const merge = key && key === lastKey && now - lastTime < coalesceMs && past.length > 0;
      if (!merge) {
        past.push(present);
        if (past.length > limit) past = past.slice(past.length - limit);
      }
      present = next;
      future = [];
      lastKey = key;
      lastTime = now;
      return present;
    },
    /** Replace the present state without making a history step (derived/reconciled data). */
    replace(next) { present = next; return present; },
    undo() {
      if (!past.length) return present;
      future.push(present);
      present = past.pop();
      lastKey = null;
      return present;
    },
    redo() {
      if (!future.length) return present;
      past.push(present);
      present = future.pop();
      lastKey = null;
      return present;
    },
    /** Every state still reachable (for asset garbage collection). */
    all() { return [...past, present, ...future]; },
    clear(state = present) { past = []; future = []; present = state; lastKey = null; },
  };
}
