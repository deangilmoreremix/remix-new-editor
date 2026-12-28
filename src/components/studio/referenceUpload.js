/**
 * Upload control for a video model's extra reference videos or audio files.
 * The model decides the request field (`keys` lists the names used in the catalog) and the limit.
 */
import { uploadMediaFile } from '../../lib/editor/upload.js';
import { apiKeyManager } from '../../lib/apiKeyManager.js';
import { AuthModal } from '../AuthModal.js';
import { showToast } from '../../lib/loading.js';

const BUTTON = 'h-10 px-3 rounded-xl border text-xs font-bold bg-white/5 border-white/10 text-secondary hover:bg-white/10 hover:border-primary/40';

export function createReferenceUpload(kind, keys) {
  let field = null;
  let max = 0;
  let isList = true;
  let urls = [];

  const element = document.createElement('div');
  element.className = 'shrink-0 flex items-center gap-1 mt-1.5';
  element.style.display = 'none';

  const input = document.createElement('input');
  input.type = 'file';
  input.accept = `${kind}/*`;
  input.className = 'hidden';
  input.dataset.refInput = kind;

  const add = document.createElement('button');
  add.type = 'button';
  add.className = BUTTON;
  add.dataset.refAdd = kind;

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = BUTTON;
  remove.textContent = '✕';
  remove.setAttribute('aria-label', `Remove reference ${kind}`);

  const label = () => {
    add.textContent = `+ Ref ${kind}${urls.length ? ` ${urls.length}/${max}` : ''}`;
    add.disabled = urls.length >= max;
    remove.style.display = urls.length ? '' : 'none';
  };
  const clear = () => {
    urls = [];
    input.value = '';
    label();
  };

  add.onclick = () => input.click();
  // Removes the most recent file.
  remove.onclick = () => { urls = urls.slice(0, -1); label(); };
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    if (!apiKeyManager.getKey()) { AuthModal(() => input.click()); return; }
    const target = field;
    add.disabled = true;
    add.textContent = 'Uploading…';
    try {
      const url = await uploadMediaFile(file);
      // The model may have changed while the file was uploading.
      if (url && target === field) urls = [...urls, url].slice(0, max);
    } catch (err) {
      showToast(`Failed to upload ${kind}: ${err.message}`, 'error');
    } finally {
      input.value = '';
      label();
    }
  };

  element.append(input, add, remove);
  label();

  return {
    element,
    clear,
    sync(model) {
      field = keys.find((key) => model?.inputs?.[key]) || null;
      const schema = field ? model.inputs[field] : null;
      isList = schema?.type === 'array';
      max = schema ? (isList ? schema.maxItems || 1 : 1) : 0;
      urls = urls.slice(0, max);
      element.style.display = field ? '' : 'none';
      label();
    },
    params: () => (field && urls.length ? { [field]: isList ? urls : urls[0] } : {}),
  };
}
