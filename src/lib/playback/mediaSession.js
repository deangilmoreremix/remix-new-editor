/**
 * Media Session integration (hardware media keys / OS controls).
 * Only the player that calls attachMediaSession most recently receives commands;
 * detach() restores the previous owner's absence and clears every handler.
 */
let owner = null;
const ACTIONS = ['play', 'pause', 'seekforward', 'seekbackward'];

export function mediaSessionSupported() {
  return typeof navigator !== 'undefined' && !!navigator.mediaSession;
}

/** @returns {() => void} detach function (safe to call more than once) */
export function attachMediaSession({ title, artworkUrl, onPlay, onPause, onSeekBy } = {}) {
  if (!mediaSessionSupported()) return () => {};
  const token = {};
  owner = token;
  const ms = navigator.mediaSession;
  const set = (action, fn) => { try { ms.setActionHandler(action, fn); } catch { /* action unsupported */ } };
  set('play', () => onPlay?.());
  set('pause', () => onPause?.());
  set('seekforward', (d) => onSeekBy?.(d?.seekOffset || 10));
  set('seekbackward', (d) => onSeekBy?.(-(d?.seekOffset || 10)));
  try {
    if (typeof globalThis.MediaMetadata !== "undefined") {
      ms.metadata = new globalThis.MediaMetadata({ title: title || 'Video preview', artwork: artworkUrl ? [{ src: artworkUrl }] : [] });
    }
  } catch { /* ignore */ }
  return () => {
    if (owner !== token) return; // a newer player owns the session
    owner = null;
    ACTIONS.forEach((a) => set(a, null));
    try { ms.metadata = null; } catch { /* ignore */ }
  };
}
