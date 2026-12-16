/** File-level actions shared by the top bar and panels: download, clipboard, project save/open. */
import { extForType } from '../../lib/freeImageEdit/exportImage.js';

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const safe = (s) => String(s || 'photo').replace(/[^a-z0-9-_ ]/gi, '').trim().replace(/\s+/g, '-').toLowerCase() || 'photo';

export function exportFilename(title, type) { return `${safe(title)}.${extForType(type)}`; }

export async function saveProjectFile(editor) {
  const json = await editor.exportProjectString();
  const blob = new Blob([json], { type: 'application/json' });
  downloadBlob(blob, `${safe(editor.title)}.photoproject.json`);
  return blob.size;
}

export async function openProjectFile(editor, file) {
  const text = await file.text();
  await editor.loadProject(text);
}

/** Does this browser encode AVIF from a canvas? */
export function avifSupported() {
  try { const c = document.createElement('canvas'); c.width = c.height = 1; return c.toDataURL('image/avif').startsWith('data:image/avif'); } catch { return false; }
}

export async function copyBlobToClipboard(blob) {
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') throw new Error('Your browser does not allow copying pictures. Use Download instead.');
  let png = blob;
  if (blob.type !== 'image/png') {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    c.getContext('2d').drawImage(bmp, 0, 0);
    png = await new Promise((res) => c.toBlob(res, 'image/png'));
  }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
}

/** Photos the Photo Editor can open: everything the browser decodes, plus PSD and TIFF (HEIC only where the browser supports it). */
export const IMAGE_ACCEPT = 'image/*,.psd,.tif,.tiff,.heic,.heif';

export const pickFiles = (accept, multiple = false) => new Promise((resolve) => {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = accept; input.multiple = multiple;
  input.style.display = 'none';
  input.addEventListener('change', () => { resolve([...input.files]); input.remove(); });
  input.addEventListener('cancel', () => { resolve([]); input.remove(); });
  document.body.append(input);
  input.click();
});
