// Opens a Viral feed picture in the detail popup with the image tools and buttons.
import { MediaDetailView } from '../MediaDetailView.js';
import { buildImageActions } from './imageActions.js';

const isPicture = (item) => !!item && item.mediaType !== 'video';
const mediaOf = (item) => item.media?.find((m) => m.role === 'preview') || item.media?.[0] || {};
const pictureUrl = (item) => mediaOf(item).previewUrl || mediaOf(item).sourceUrl || '';
const PHOTO_EDITOR = [{ title: 'On this device (free)', editors: [{ id: 'photo', label: 'Photo Editor' }] }];

export function openViralViewer(items, item, { onCreateStyle, toast, formatDate = () => '', deps } = {}) {
  if (!isPicture(item) || !pictureUrl(item)) return null;
  const pictures = items.filter((i) => isPicture(i) && pictureUrl(i));
  const index = Math.max(0, pictures.indexOf(item));
  const related = pictures.filter((i) => i !== item && i.categories?.some((c) => item.categories?.includes(c))).slice(0, 4);
  const open = (next) => openViralViewer(items, next, { onCreateStyle, toast, formatDate, deps });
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
      openPhotoEditor({
        imageUrl: view.stage.getUrl(),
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
    onNavigate: (dir) => open(pictures[(index + (dir === 'next' ? 1 : -1) + pictures.length) % pictures.length]),
    relatedTitle: 'More like this',
    relatedItems: related.map((i) => ({ url: pictureUrl(i), type: 'image', thumbnail: pictureUrl(i), title: i.title })),
    onRelatedClick: (i) => open(related[i]),
  });
  view.show();

  const { img, el } = view.stage;
  const fallback = mediaOf(item).sourceUrl;
  img.addEventListener('error', () => { if (fallback && img.getAttribute('src') === url && fallback !== url) view.stage.setUrl(fallback); });
  el.addEventListener('ims:change', (e) => actions.setUrl(e.detail));
  return view;
}
