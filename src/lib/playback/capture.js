/**
 * Capture the current frame of a native video as an image. Explicit user
 * action only. Cross-origin media taints the canvas, so failures are turned
 * into plain-language reasons instead of silent errors.
 */

export class CaptureError extends Error {
  constructor(reason, message) { super(message); this.name = 'CaptureError'; this.reason = reason; }
}

export function captureFileName(base, seconds, type) {
  const stem = String(base || 'frame').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'frame';
  const ms = Math.round((Number.isFinite(seconds) ? seconds : 0) * 1000);
  const mm = String(Math.floor(ms / 60000)).padStart(2, '0');
  const ss = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
  return `${stem}-${mm}m${ss}s.${type === 'image/jpeg' ? 'jpg' : 'png'}`;
}

/** @returns {Promise<Blob>} */
export function captureVideoFrame(video, type = 'image/png', quality = 0.92) {
  if (!video || !video.videoWidth || !video.videoHeight || video.readyState < 2) {
    return Promise.reject(new CaptureError('not-ready', 'Wait for the video to load a frame, then try again.'));
  }
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  try {
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
  } catch (err) {
    return Promise.reject(new CaptureError('draw', `The frame couldn't be drawn: ${err?.message || 'unknown error'}`));
  }
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new CaptureError('blocked', "This video's host doesn't allow frames to be saved from the browser (cross-origin restriction)."));
      }, type, quality);
    } catch (err) {
      reject(new CaptureError(err?.name === 'SecurityError' ? 'blocked' : 'encode',
        err?.name === 'SecurityError'
          ? "This video's host doesn't allow frames to be saved from the browser (cross-origin restriction)."
          : "The frame couldn't be encoded."));
    }
  });
}

export const canCopyImage = () => typeof navigator !== 'undefined' && !!navigator.clipboard?.write && typeof globalThis.ClipboardItem !== 'undefined';

export async function copyImageToClipboard(blob) {
  if (!canCopyImage()) throw new CaptureError('unsupported', "Copying images isn't supported in this browser. Use Download instead.");
  const png = blob.type === 'image/png' ? blob : null; // clipboards only reliably accept PNG
  if (!png) throw new CaptureError('format', 'Copy works with PNG. Capture as PNG, or use Download for JPEG.');
  try { await navigator.clipboard.write([new globalThis.ClipboardItem({ 'image/png': png })]); } catch { throw new CaptureError('denied', 'The browser blocked copying. Allow clipboard access, or use Download.'); }
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
