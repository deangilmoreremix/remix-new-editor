// personalizeAutoStart.js
//
// The single hook that gives EVERY demo video the Personalize sidebar. It is
// called from createMediaFrame() (the one factory all demo videos go through),
// so a new demo card gets the sidebar with no per-section wiring. Frames that
// are before/after comparisons or decorative backgrounds opt out with
// `noPersonalize` / `demo.comparison` and never reach this.
//
// The rails code is loaded lazily on the first eligible frame and started once.

export function ensurePersonalizeRails() {
  // startPersonalizeRails() is idempotent, so no one-shot latch: after a route change stops the rails, the next card restarts them.
  if (typeof window === 'undefined') return;
  import('./personalizeRails.js').then((m) => m.startPersonalizeRails()).catch(() => {});
}

/** Test helper: allow a fresh start. */
export function resetPersonalizeAutoStart() {}
