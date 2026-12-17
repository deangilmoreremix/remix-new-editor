// src/lib/outreach/exportRecovery.js
//
// Recovery for a failed or cancelled export (checklist sections 14 and 24). When rendering the edited video stops, the edit settings are
// not touched (they are the draft's own, saved as you work), so nothing has to be re-recorded or set again: this only remembers what was
// being rendered and why it stopped, so the studio can offer Retry. If the browser cannot encode MP4 (no H.264 / AAC encoder), Retry
// renders WebM instead and says so. Pure logic: the studio does the rendering.

/** Errors that mean "this browser cannot encode that format" rather than "something broke". */
const CODEC_ERROR = /codec|encoder|encoding|h\.?264|avc1?|aac|mp4a|VideoEncoder|AudioEncoder|not supported|unsupported|cannot encode|can'?t encode|isConfigSupported|NotSupportedError/i;

export function isUnsupportedCodec(err) {
  if (!err) return false;
  if (err.name === 'NotSupportedError') return true;
  return CODEC_ERROR.test(String(err.message || err));
}
export const isCancelled = (err) => err?.name === 'AbortError' || /cancel+ed/i.test(String(err?.message || ''));

/**
 * What happened and what Retry should do.
 * @param {Error} err
 * @param {{ container?: 'mp4'|'webm', online?: boolean }} ctx the container that was being rendered
 * @returns {{ kind:'cancelled'|'codec'|'offline'|'failed', retryContainer:'mp4'|'webm', message:string, canRetry:true }}
 */
export function describeExportFailure(err, { container = 'mp4', online = globalThis.navigator?.onLine } = {}) {
  if (isCancelled(err)) return { kind: 'cancelled', retryContainer: container, canRetry: true, message: 'The export was cancelled. Your edit settings are kept: press Retry to render again, nothing needs recording again.' };
  if (container === 'mp4' && isUnsupportedCodec(err)) {
    return { kind: 'codec', retryContainer: 'webm', canRetry: true, message: 'This browser cannot make an MP4 video (the encoder it needs is missing). Retry renders a WebM video instead, which plays in browsers and most players. Your edit settings are kept.' };
  }
  if (online === false) return { kind: 'offline', retryContainer: container, canRetry: true, message: 'The export stopped because the connection was lost while saving. Your edit settings are kept: reconnect and press Retry.' };
  const raw = String(err?.message || err || '').replace(/^Error:\s*/, '').slice(0, 240);
  return { kind: 'failed', retryContainer: container, canRetry: true, message: `The export did not finish${raw ? `: ${raw}` : ''}. Your edit settings are kept: press Retry; nothing needs recording again.` };
}

/** The note to show after a successful render that fell back to WebM. */
export const webmFallbackNote = 'This browser cannot make MP4, so your video was saved as WebM.';

/**
 * Remembers one failed export. `settings` is a plain copy of what was asked (not the video itself), so Retry repeats the same request.
 */
export function createExportRetry() {
  let last = null;
  return {
    fail(err, settings) {
      const info = describeExportFailure(err, { container: settings?.container || 'mp4' });
      last = { settings: { ...settings, container: info.retryContainer }, info, at: Date.now() };
      return info;
    },
    succeed() { last = null; },
    get pending() { return last; },
  };
}
