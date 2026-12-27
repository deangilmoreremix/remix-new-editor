// Saving a finished take to the device. Where the browser has the File System Access API (Chrome, Edge) the person picks the
// place and the bytes are streamed to the file, so a long recording is not copied into memory a second time; everywhere else
// (Firefox, Safari) it is an ordinary download. Nothing is uploaded.

/**
 * Write `blob` to an open File System Access writable. When the write (or the closing commit) fails the writable is aborted, so no
 * half-written file is left at the chosen place, and the ORIGINAL error is thrown (an error from abort() never replaces it).
 */
export async function writeBlobToWritable(writable, blob) {
  try {
    await writable.write(blob);
    await writable.close();
  } catch (err) {
    try { await writable.abort?.(); } catch { /* the original error is the one that matters */ }
    throw err;
  }
}

/** Save `blob` as `name`. Resolves to 'picker' | 'download' | 'cancelled'. A failed write is thrown (original error, nothing left behind); a picker that cannot even open falls back to a download. */
export async function saveBlobToDevice(blob, name, { win = globalThis.window, doc = globalThis.document, makeUrl = (b) => URL.createObjectURL(b), revokeUrl = (u) => URL.revokeObjectURL(u) } = {}) {
  if (typeof win?.showSaveFilePicker === 'function') {
    let writable = null;
    try {
      const ext = (name.match(/\.[a-z0-9]+$/i) || ['.webm'])[0];
      const handle = await win.showSaveFilePicker({ suggestedName: name, types: [{ description: 'Recording', accept: { [blob.type?.split(';')[0] || 'video/webm']: [ext] } }] });
      writable = await handle.createWritable();
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled'; // the person closed the dialog
      // A browser that refuses the picker here (no user gesture left, sandboxed frame) falls through to a normal download.
    }
    if (writable) { await writeBlobToWritable(writable, blob); return 'picker'; }
  }
  const url = makeUrl(blob);
  const a = doc.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => revokeUrl(url), 10000);
  return 'download';
}
