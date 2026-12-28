// Mounts the app's existing Thumbnail Designer (the one in Social Publishing) inside the vanilla-JS Thumbnail Studio
// modal. It is the same component, so the 30 templates, personalization, video-frame picking, quality check and the
// free GIF export are the same here. Nothing in this file calls an AI model: everything is drawn in the browser.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import ThumbnailDesigner from '../../../features/personalization/components/social-publishing/thumbnail/designer/ThumbnailDesigner';

/**
 * @param {HTMLElement} host
 * @param {{aspectRatio?: string, videoUrl?: string, headline?: string, backgroundImageUrl?: string,
 *   initialProject?: object|null, personalization?: object,
 *   onDone: (result: object) => void, onGifDone?: (r: {gif: Blob, still: Blob, width: number, height: number, project: object}) => void,
 *   onCancel?: () => void}} o
 * @returns {{ unmount: () => void }}
 */
export function mountFreeThumbnailDesigner(host, o) {
  let root = createRoot(host);
  flushSync(() => {
    root.render(
      <ThumbnailDesigner
        aspectRatio={o.aspectRatio}
        compact
        videoUrl={o.videoUrl}
        headline={o.headline}
        backgroundImageUrl={o.backgroundImageUrl || null}
        initialProject={o.initialProject || null}
        personalization={o.personalization}
        onDone={o.onDone}
        onGifDone={o.onGifDone}
        onCancel={o.onCancel}
      />,
    );
  });
  return {
    unmount() {
      if (!root) return;
      const r = root;
      root = null;
      // Unmount after the current event finishes, so a click inside the designer is never torn down mid-handler.
      setTimeout(() => { try { r.unmount(); } catch { /* already gone */ } }, 0);
    },
  };
}
