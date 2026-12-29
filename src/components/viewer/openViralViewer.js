// Opens a Viral feed picture in the detail popup with the image tools and buttons.
import { MediaDetailView } from '../MediaDetailView.js';
import { buildImageActions } from './imageActions.js';
import { pictureFetch } from './pictureFetch.js';
import { pictureUrl, fallbackPictureUrl } from '../../lib/viral/previewMedia.js';
import { holdReferrer } from './videoReferrer.js';

const isPicture = (item) => !!item && item.mediaType !== 'video';
const PHOTO_EDITOR = [{ title: 'On this device (free)', editors: [{ id: 'photo', label: 'Photo Editor' }] }];

// The first frame of whichever address is a video, tried in turn.
export function videoThumb(addresses, onVideo, onBroken) {
  const rest = [...new Set(addresses.filter(Boolean))];
  const video = document.createElement('video');
  video.className = 'mdv-related-img';
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';
  let release = () => {};
  video.addEventListener('loadeddata', () => release());
  const next = () => {
    release();
    const address = rest.shift();
    if (!address) { onBroken(); return; }
    // Marked at once so an early click opens the video viewer.
    onVideo(address);
    release = holdReferrer(address);
    video.setAttribute('src', `${address}#t=0.1`);
  };
  video.addEventListener('error', next);
  next();
  return video;
}

// The feed labels some videos as pictures: the same item, as the video its file is.
const asVideo = (item, address) => ({ ...item, mediaType: 'video', media: [{ type: 'video', role: 'result', previewUrl: address, sourceUrl: address }] });

// A prompt with no picture still has a view, so its long prompt can be read and used.
function openPromptOnly(item, onCreateStyle) {
  MediaDetailView.closeActive();
  const view = new MediaDetailView({
    mediaUrl: '',
    mediaType: 'image',
    title: item.title || 'Untitled',
    prompt: item.prompt || '',
    model: item.recommendedModel || '',
    actions: [{ id: 'create-style', label: 'Create This Style', onClick: () => { view.hide(); onCreateStyle?.(item); } }],
  });
  view.show();
  return view;
}

export function openViralViewer(items, item, { onCreateStyle, toast, formatDate = () => '', openVideo, deps } = {}) {
  if (!isPicture(item)) return null;
  if (!pictureUrl(item)) return openPromptOnly(item, onCreateStyle);
  const pictures = items.filter((i) => isPicture(i) && pictureUrl(i));
  const index = Math.max(0, pictures.indexOf(item));
  const related = pictures.filter((i) => i !== item && i.categories?.some((c) => item.categories?.includes(c))).slice(0, 4);
  const open = (next) => openViralViewer(items, next, { onCreateStyle, toast, formatDate, openVideo, deps });
  // Related entries whose "picture" turned out to be a video.
  const videos = new Map();
  const url = pictureUrl(item);

  // Stepping to another picture replaces the popup at once, so two never overlap.
  MediaDetailView.closeActive();
  let view = null;
  const actions = buildImageActions({
    item,
    getUrl: () => view?.stage?.getUrl() || url,
    sourceUrl: item.source?.url || item.curation?.recordUrl || '',
    onCreateStyle: () => onCreateStyle?.(item),
    toast,
    deps: { hide: () => view.hide(), ...deps },
  });

  view = new MediaDetailView({
    mediaUrl: url,
    mediaType: 'image',
    imageTools: true,
    onToast: toast,
    title: item.title || 'Untitled',
    prompt: item.prompt || '',
    model: item.recommendedModel || '',
    source: item.recommendedModel || '',
    author: item.source?.author?.name || item.source?.author?.handle || '',
    category: item.categories?.[0] || '',
    tags: item.categories || [],
    date: formatDate(item.provenance?.updatedAt || item.source?.publishedAt),
    actionsElement: actions.element,
    actions: actions.actions,
    editLabel: 'Edit image',
    editGroups: PHOTO_EDITOR,
    onEdit: async () => {
      const { openPhotoEditor } = await import('../photo-editor/index.js');
      // Closed while the editor was loading.
      const address = view.isClosing ? null : view.stage?.getUrl();
      if (!address) return;
      // The picture itself, read through the app when its host refuses the browser; the address if that fails too.
      const imageBlob = /^https?:/i.test(address) ? await pictureFetch(address).then((r) => (r.ok ? r.blob() : null)).catch(() => null) : null;
      // Closed or stepped on while loading.
      if (view.isClosing || view.stage?.getUrl() !== address) return;
      openPhotoEditor({
        ...(imageBlob ? { imageBlob } : { imageUrl: address }),
        title: item.title,
        onDone: ({ blob }) => {
          const reader = new FileReader();
          reader.onload = () => view.edits?.apply(String(reader.result));
          reader.readAsDataURL(blob);
        },
      });
    },
    galleryItems: pictures,
    galleryIndex: index,
    onNavigate: pictures.length > 1 ? (dir) => {
      const full = view.stage?.isFullscreen();
      const next = open(pictures[(index + (dir === 'next' ? 1 : -1) + pictures.length) % pictures.length]);
      if (full) next?.stage?.enterFullscreen();
    } : null,
    relatedTitle: 'More like this',
    relatedItems: related.map((i) => ({ url: pictureUrl(i), type: 'image', thumbnail: pictureUrl(i), title: i.title })),
    onRelatedClick: (i) => {
      if (!videos.has(i)) return open(related[i]);
      MediaDetailView.closeActive();
      return openVideo(asVideo(related[i], videos.get(i)));
    },
  });
  view.show();

  const { img, el } = view.stage;
  if (pictures.length > 1) view.stage.addSteps((by) => view.onNavigate(by > 0 ? 'next' : 'prev'));
  // A related picture whose preview is gone shows its other address, like the main picture does. The feed also
  // labels some videos as pictures: when no address loads as a picture, show and open it as the video it is.
  view.overlay.querySelectorAll('.mdv-related-item').forEach((button) => {
    const thumb = button.querySelector('img');
    const index = Number(button.dataset.index);
    const other = fallbackPictureUrl(related[index]);
    thumb?.addEventListener('error', () => {
      if (other && thumb.getAttribute('src') !== other) thumb.setAttribute('src', other);
      else if (openVideo) thumb.replaceWith(videoThumb([pictureUrl(related[index]), other], (address) => videos.set(index, address), () => button.remove()));
      else button.remove();
    });
  });
  const fallback = fallbackPictureUrl(item);
  // A picture that no address can show may be a video: if it loads as one, the video viewer takes over.
  const probe = ([address, ...rest]) => {
    if (!address) return;
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'metadata';
    const release = holdReferrer(address);
    video.addEventListener('loadedmetadata', () => {
      release();
      if (!view.isOpen || view.isClosing || img.getAttribute('src') !== shown) return;
      MediaDetailView.closeActive();
      openVideo(asVideo(item, address));
    }, { once: true });
    const shown = img.getAttribute('src');
    video.addEventListener('error', () => { release(); if (view.isOpen && img.getAttribute('src') === shown) probe(rest); }, { once: true });
    video.src = address;
  };
  img.addEventListener('error', () => {
    const shown = img.getAttribute('src');
    if (fallback && shown === url && fallback !== url) view.stage.setUrl(fallback);
    else if (openVideo && /^https?:/i.test(shown)) probe([...new Set([url, fallback])].filter(Boolean));
  });
  el.addEventListener('ims:change', (e) => actions.setUrl(e.detail));
  return view;
}
