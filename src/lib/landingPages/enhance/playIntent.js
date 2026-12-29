/**
 * Loading is not a play. A video that starts by itself (autoplay, always muted) must not count as a view of it: until the visitor
 * does something to the player, nothing is recorded for it (no play, no 25/50/75% milestones, no completion, no watch time).
 *
 * The first genuine interaction ends the wait: a press or key on the player or its controls (play / pause, seek, volume, fullscreen)
 * or the sound being turned on. From then on the page's existing rules apply unchanged (`play` once per visit, milestones only for
 * playback that walked past them). A page without autoplay is never gated, so its behaviour is exactly what it was.
 */
export function createPlayIntent({ autoplay = false } = {}) {
  let engaged = !autoplay;
  return {
    auto: !!autoplay,
    /** True while an autoplayed video has not been interacted with: record nothing. */
    gated: () => !engaged,
    /** @returns {boolean} true only for the call that ended the wait (so the caller can record the play that is already running) */
    engage() { if (engaged) return false; engaged = true; return true; },
    /** A different video: wait for interaction again. */
    reset() { engaged = !autoplay; },
  };
}

/** Events on a player's container that are the visitor's own doing. */
export const GESTURE_EVENTS = Object.freeze(['pointerdown', 'keydown', 'touchstart']);
