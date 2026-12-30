// src/lib/outreach/editHistory.js
//
// Undo / redo for the Video Outreach edit recipe (draft.edit). The recipe is plain data and "Apply edits" always renders from the
// ORIGINAL recording, so stepping back through recipe states never touches the recording itself (edits are non-destructive).
// Local files added as the before/after clip are not part of the saved recipe (they cannot be restored from JSON), so they are
// left out of the snapshots and kept as they are when a state is restored.

const LIMIT = 100;
const plain = (edit) => JSON.stringify({ ...edit, before: null, after: null });

export function createEditHistory({ limit = LIMIT } = {}) {
  const past = []; let future = [];
  const cap = () => { while (past.length > limit) past.shift(); };
  return {
    /** Remember the recipe as it is NOW (call before a change). Returns false when it equals the newest remembered state (the redo branch is dropped either way). */
    push(edit) {
      const s = plain(edit);
      future = []; // a new change starts a new branch: whatever was undone can no longer be redone
      // Compared with what is really in `past`, not with the last state seen: after an undo the restored state has left `past`, so it must be saved again.
      if (s === past[past.length - 1]) return false;
      past.push(s); cap();
      return true;
    },
    /** Step back from `current`. Returns the earlier recipe (plain object) or null. */
    undo(current) {
      if (!past.length) return null;
      const now = plain(current);
      let prev = past.pop();
      while (prev === now && past.length) prev = past.pop(); // identical snapshots are skipped
      if (prev === now) return null;
      future.push(now);
      return JSON.parse(prev);
    },
    redo(current) {
      if (!future.length) return null;
      past.push(plain(current)); cap();
      return JSON.parse(future.pop());
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    clear() { past.length = 0; future = []; },
  };
}
