// Saving a finished take to the device. Where the browser has the File System Access API (Chrome, Edge) the person picks the
// place and the bytes are streamed to the file, so a long recording is not copied into memory a second time; everywhere else
// (Firefox, Safari) it is an ordinary download. Nothing is uploaded.

/** Save `blob` as `name`. Resolves to 'picker' | 'download' | 'cancelled'. */
export async function saveBlobToDevice(blob, name, { win = globalThis.window, doc = globalThis.document, makeUrl = (b) => URL.createObjectURL(b), revokeUrl = (u) => URL.revokeObjectURL(u) } = {}) {
  if (typeof win?.showSaveFilePicker === 'function') {
    try {
      const ext = (name.match(/\.[a-z0-9]+$/i) || ['.webm'])[0];
      const handle = await win.showSaveFilePicker({ suggestedName: name, types: [{ description: 'Recording', accept: { [blob.type?.split(';')[0] || 'video/webm']: [ext] } }] });
      const writable = await handle.createWritable();
      try { await writable.write(blob); } finally { await writable.close(); }
      return 'picker';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled'; // the person closed the dialog
      // A browser that refuses the picker here (no user gesture left, sandboxed frame) falls through to a normal download.
    }
  }
  const url = makeUrl(blob);
  const a = doc.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => revokeUrl(url), 10000);
  return 'download';
}
