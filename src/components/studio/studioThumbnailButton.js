// The inline "Thumbnail" button for studios that make a finished video or picture (Edit Studio, Viral Studio).
// Click: opens the same Thumbnail drawer the other studios use, with this studio's finished result loaded, else the newest
// video or picture made this session. What you apply is kept on that saved result, the way the Library does it.

import { WORKBENCH_GENERATION_EVENT } from '../../lib/workbench.js';
import { latestFromSaved } from '../VideoPagesButton.js';
import { setGenerationThumbnail } from '../../lib/generationHistory.js';
import { showToast } from '../../lib/loading.js';

let sessionLatest = null;
if (typeof window !== 'undefined') {
  window.addEventListener(WORKBENCH_GENERATION_EVENT, (e) => {
    const next = latestFromSaved(e.detail?.entry);
    if (next) sessionLatest = next;
  });
}

const httpsOnly = (u) => (/^https:\/\//i.test(String(u || '')) ? String(u) : '');

/** Which result the button works on: the studio's own, else the newest this session. Null when there is none yet. */
export function pickThumbnailTarget({ url, type, latest } = {}) {
  const own = httpsOnly(url);
  if (own) return { url: own, type: type === 'video' ? 'video' : 'image' };
  const last = latest && httpsOnly(latest.url);
  return last ? { url: last, type: latest.type === 'video' ? 'video' : 'image', prompt: latest.prompt || '' } : null;
}

const ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true" class="text-primary"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m21 16-5-5-9 8"/></svg>';

/**
 * @param {object} opts
 * @param {string} [opts.studioId]
 * @param {string} [opts.studioName]
 * @param {() => string} [opts.getResult] the finished output URL ('' when there is none)
 * @param {() => string} [opts.getType] 'video' | 'image'
 * @param {() => string} [opts.getAspect]
 * @param {() => string} [opts.getPrompt]
 * @returns {HTMLButtonElement}
 */
export function createStudioThumbnailButton({ studioId = '', studioName = '', getResult, getType, getAspect, getPrompt } = {}) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.studioThumbnail = '';
  btn.className = 'btn-personalize group';
  btn.setAttribute('data-tooltip', 'Add a thumbnail to this video or picture');
  btn.setAttribute('aria-label', 'Thumbnail: add a thumbnail to this video or picture');
  btn.innerHTML = `${ICON}<span class="text-xs font-bold text-primary">Thumbnail</span>`;
  btn.onclick = async (e) => {
    e.stopPropagation();
    const read = (fn) => { try { return typeof fn === 'function' ? fn() : ''; } catch { return ''; } };
    const target = pickThumbnailTarget({ url: read(getResult), type: read(getType), latest: sessionLatest });
    if (!target) { showToast('Make a video or picture first, then add its thumbnail.', 'info', 3500); return; }
    try {
      const { TemplateThumbnailModal, mountThumbnailModal } = await import('../modals/TemplateThumbnailModal.jsx');
      const isVideo = target.type === 'video';
      const modal = new TemplateThumbnailModal({
        appTheme: studioId || 'studio',
        layout: 'panel',
        studioId,
        studioName,
        aspectRatio: read(getAspect) || (isVideo ? '16:9' : '1:1'),
        outputType: isVideo ? 'video' : 'image',
        videoUrl: isVideo ? target.url : '',
        brief: read(getPrompt) || target.prompt || '',
        onApply: async ({ imageUrl }) => {
          try {
            await setGenerationThumbnail(target.url, imageUrl);
            showToast('Thumbnail added', 'success');
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'The thumbnail could not be saved.', 'error', 4000);
          }
        },
        onClear: async () => {
          try { await setGenerationThumbnail(target.url, null); showToast('Thumbnail removed', 'success'); } catch { /* nothing kept */ }
        },
      });
      mountThumbnailModal(modal);
      modal.open();
    } catch {
      showToast('The thumbnail studio could not be opened. Try again.', 'error', 4000);
    }
  };
  return btn;
}
