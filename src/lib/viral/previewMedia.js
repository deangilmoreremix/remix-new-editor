// Which of a feed item's files is its picture. The card and the viewer must agree.
export function getPreviewMedia(item) {
  if (!item.media || item.media.length === 0) return null;
  const images = item.media.filter((m) => m.type === 'image');
  if (images.length > 0) return images.find((m) => m.role === 'result') || images[0];
  return item.media.find((m) => m.role === 'result') || item.media[0];
}

// Some feed addresses are site-relative; downloading and sharing need the full one.
const absolute = (u) => { if (!u) return ''; try { return new URL(u, globalThis.location?.href).href; } catch { return ''; } };
const isVideoFile = (u) => /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(u);

export function pictureUrl(item) {
  const m = getPreviewMedia(item) || {};
  const url = absolute(m.previewUrl || m.sourceUrl);
  return isVideoFile(url) ? '' : url;
}

export function fallbackPictureUrl(item) {
  const url = absolute(getPreviewMedia(item)?.sourceUrl);
  return isVideoFile(url) ? '' : url;
}
