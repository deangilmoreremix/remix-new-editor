/** Export tab: PNG / JPEG / WebP / AVIF with quality, scale, download and clipboard. */
import { h, selectField, sliderField, button, section } from './dom.js';
import { downloadBlob, exportFilename, copyBlobToClipboard, avifSupported, saveProjectFile, pickFiles, openProjectFile } from './actions.js';
import { formatBytes } from '../../lib/freeImageEdit/exportImage.js';

export function createExportPanel(editor, ui, ctx) {
  const el = h('div');
  const o = ui.exportOpts;
  const avif = avifSupported();
  const sizeInfo = h('p', { class: 'pe-note' });
  const result = h('div', { class: 'pe-result', hidden: true });
  const fmt = selectField({ label: 'Format', value: o.format, options: [{ value: 'PNG', label: 'PNG (lossless, transparency)' }, { value: 'JPEG', label: 'JPEG (small, no transparency)' }, { value: 'WebP', label: 'WebP (small, transparency)' }, { value: 'AVIF', label: avif ? 'AVIF (smallest)' : 'AVIF (not supported here → WebP)' }], onChange: (v) => { o.format = v; sync(); } });
  const q = sliderField({ label: 'Quality', value: o.quality, min: 1, max: 100, unit: '%', onInput: (v) => { o.quality = v; } });
  const scale = selectField({ label: 'Size', value: o.scale, options: [{ value: 1, label: 'Original resolution (100%)' }, { value: 2, label: '200% (upscaled)' }, { value: 0.75, label: '75%' }, { value: 0.5, label: '50%' }, { value: 0.25, label: '25%' }], onChange: (v) => { o.scale = Number(v); sync(); } });

  function sync() {
    q.hidden = o.format === 'PNG';
    const c = editor.state.canvas;
    sizeInfo.textContent = `Output: ${Math.round(c.width * o.scale)} × ${Math.round(c.height * o.scale)} px.${o.format === 'AVIF' && !avif ? ' This browser cannot make AVIF; you will get WebP instead.' : ''}`;
  }

  async function run(kind) {
    if (editor.isEmpty()) { editor.toast('Add a photo first.'); return; }
    ctx.busy(true, 'Exporting…');
    try {
      const out = await editor.exportImage({ format: o.format, quality: o.quality, scale: o.scale });
      const name = exportFilename(editor.title, out.type);
      if (kind === 'download') downloadBlob(out.blob, name);
      if (kind === 'copy') await copyBlobToClipboard(out.blob);
      result.hidden = false;
      result.textContent = `${kind === 'copy' ? 'Copied' : 'Saved'} ${name}: ${out.width} × ${out.height} px, ${formatBytes(out.blob.size)} (${out.type.replace('image/', '').toUpperCase()}). ${out.note || ''}`;
      return out;
    } catch (e) { editor.toast(e.message || 'Export failed.', 'error'); } finally { ctx.busy(false); }
    return null;
  }

  el.append(
    section('Export picture', fmt, q, scale, sizeInfo,
      h('div', { class: 'pe-actions' },
        button('Download', () => run('download'), { cls: 'pe-primary' }),
        button('Copy to clipboard', () => run('copy'))),
      result,
      h('p', { class: 'pe-note' }, 'Privacy: exported pictures are rebuilt from pixels, so camera EXIF, GPS location and other embedded metadata of your originals is never included.')),
    section('Project',
      h('p', { class: 'pe-note' }, 'A project keeps every layer, effect stack and mask editable. The last project is also saved automatically in this browser.'),
      h('div', { class: 'pe-actions' },
        button('Save project', async () => { try { const n = await saveProjectFile(editor); result.hidden = false; result.textContent = `Project saved (${formatBytes(n)}).`; } catch (e) { editor.toast(e.message, 'error'); } }),
        button('Open project…', async () => { const [f] = await pickFiles('.json,application/json'); if (f) { try { await openProjectFile(editor, f); ctx.fit(); } catch (e) { editor.toast(e.message || 'Could not open that project.', 'error'); } } }))),
  );
  sync();
  return { el, refresh: sync };
}
