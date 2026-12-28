// The buttons beside a viral picture. After an edit the picture only exists on this device, so anything that needs a
// web address uploads it first, and only when that button is pressed.
import { createResultBar } from '../studio/resultBar.js';
import { copyToStorage } from '../../lib/resultActions/copyToStorage.js';
import { pictureFetch } from './pictureFetch.js';

const isWeb = (u) => /^https?:\/\//i.test(String(u || ''));

const defaults = {
  stagePrefill: async (p) => (await import('../../lib/studioPrefill.js')).stageStudioPrefill(p),
  navigate: async (route) => (await import('../../lib/router.js')).navigate(route),
  openPersonalization: async (o) => (await import('../../features/personalization/mount.jsx')).openPersonalization(o),
  openVideoPages: async (entry) => (await import('../VideoPagesButton.js')).openVideoPages(entry),
  openSocialPublish: async (o) => (await import('../../lib/socialPublishHelpers.js')).openSocialPublish(o),
  uploadImage: async (dataUrl) => {
    const blob = await (await fetch(dataUrl)).blob();
    const { saveAsset } = await import('../../lib/assetLibrary.js');
    const ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
    return (await saveAsset(new File([blob], `edited-picture.${ext}`, { type: blob.type }), {}, { source: 'viral-viewer' })).url;
  },
  saveFile: async (url, fetchImpl) => {
    const res = await fetchImpl(url);
    if (!res.ok) throw new Error('This picture could not be read.');
    const blob = await res.blob();
    const { saveAsset } = await import('../../lib/assetLibrary.js');
    await saveAsset(new File([blob], `viral-picture.${(blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: blob.type }), {}, { source: 'viral-viewer' });
  },
  openWindow: (url) => window.open(url, '_blank', 'noopener,noreferrer'),
  hide: () => {},
};

export function buildImageActions({ item, getUrl, sourceUrl, onCreateStyle, toast = () => {}, deps = {} }) {
  const d = { ...defaults, ...deps };
  const title = item.title || 'Picture';
  const fetchImpl = (url, init) => pictureFetch(url, init, d.loadBlob && { load: d.loadBlob });
  const copy = (url, options) => copyToStorage(url, { ...options, fetchImpl });
  const bar = createResultBar({ url: getUrl(), kind: 'image', title, filename: 'viral-picture', showSocial: false, fetchImpl, deps: { copy } });

  const uploads = new Map();
  async function webUrl() {
    const url = getUrl();
    if (isWeb(url)) return url;
    // Held as soon as it starts, so a second click waits for the same upload; a failed one is forgotten.
    if (!uploads.has(url)) uploads.set(url, Promise.resolve(d.uploadImage(url)).catch((err) => { uploads.delete(url); throw err; }));
    return uploads.get(url);
  }
  const withWebUrl = (then) => async () => {
    try { await then(await webUrl()); } catch (err) { toast(err?.message || 'Could not save the edited picture.'); }
  };

  const publish = document.createElement('button');
  publish.type = 'button';
  publish.dataset.publish = '';
  publish.className = 'mdv-action-btn mdv-action-ghost';
  publish.textContent = 'Publish to Social';
  publish.addEventListener('click', withWebUrl((url) => d.openSocialPublish({ mediaUrl: url, mediaType: 'image', title })));
  bar.el.firstElementChild.appendChild(publish);

  const actions = [
    { id: 'personalize', label: 'Personalize', onClick: withWebUrl(async (url) => { await d.openPersonalization({ studioId: 'image', mediaUrl: url, mediaType: 'image', prompt: item.prompt || '' }); d.hide(); }) },
    { id: 'video-pages', label: 'Video Pages', onClick: withWebUrl(async (url) => { await d.openVideoPages({ type: 'image', url, prompt: item.prompt || '', studio: 'viral', thumbnail_url: '' }); d.hide(); }) },
    { id: 'create-style', label: 'Create This Style', onClick: () => { d.hide(); onCreateStyle?.(); } },
    ...(item.prompt ? [{ id: 'regenerate', label: 'Regenerate', onClick: async () => {
      try {
        await d.stagePrefill({ route: 'image', prompt: item.prompt, ref: 'viral-viewer', autoGenerate: false });
        d.hide();
        await d.navigate('image');
      } catch (err) { toast(err?.message || 'Could not open the image studio.'); }
    } }] : []),
    { id: 'save-asset', label: 'Save to Assets', onClick: async () => {
      try { await d.saveFile(getUrl(), fetchImpl); toast('Saved to your Assets.'); } catch (err) { toast(err?.message || 'Could not save this picture.'); }
    } },
    ...(isWeb(sourceUrl) ? [{ id: 'source', label: 'Source', onClick: () => d.openWindow(sourceUrl) }] : []),
  ];
  return { element: bar.el, actions, setUrl: (url) => bar.setUrl(url, { kind: 'image' }) };
}
