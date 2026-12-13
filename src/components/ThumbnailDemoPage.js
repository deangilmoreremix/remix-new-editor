// #/thumbnail-demo: the public demo and explainer for personalized thumbnails (one video, a thumbnail for every contact).
// The React demo is mounted into this plain-JS page element, like the other React pieces in the studios.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import ThumbnailDemo from './thumbnail-demo/ThumbnailDemo.tsx';

export const THUMBNAIL_TOUR = {
  src: '/thumbnail-tour/tour.mp4',
  poster: '/thumbnail-tour/tour.poster.webp',
  captions: '/thumbnail-tour/tour.vtt',
};

/** Whether the deep-dive video file is deployed; the section is left out otherwise, never shown broken. */
async function tourExists() {
  try { const r = await fetch(THUMBNAIL_TOUR.src, { method: 'HEAD' }); return r.ok && /video/.test(r.headers.get('content-type') || ''); } catch { return false; }
}

export function ThumbnailDemoPage() {
  const page = document.createElement('div');
  page.className = 'w-full h-full overflow-y-auto bg-[#0b0d12]';
  page.setAttribute('data-page', 'thumbnail-demo');
  const host = document.createElement('div');
  page.appendChild(host);
  let root = createRoot(host);
  let gone = false;
  const draw = (withVideo) => {
    if (gone || !root) return;
    const props = withVideo ? { videoSrc: THUMBNAIL_TOUR.src, posterSrc: THUMBNAIL_TOUR.poster, captionsSrc: THUMBNAIL_TOUR.captions } : {};
    flushSync(() => root.render(React.createElement(ThumbnailDemo, props)));
  };
  draw(false);
  tourExists().then((ok) => { if (ok) draw(true); });
  page.cleanup = () => { gone = true; const r = root; root = null; setTimeout(() => { try { r?.unmount(); } catch { /* already gone */ } }, 0); };
  return page;
}
