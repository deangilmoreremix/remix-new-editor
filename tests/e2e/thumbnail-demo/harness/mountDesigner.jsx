// Test harness only: mounts the REAL ThumbnailDesigner with a `personalization` prop (the same prop every studio passes), so a browser suite
// can start the designer with picture addresses of its choosing. Served by the vite dev server; not part of the app bundle.
import React from 'react';
import { createRoot } from 'react-dom/client';
import ThumbnailDesigner from '../../../../src/features/personalization/components/social-publishing/thumbnail/designer/ThumbnailDesigner';

export function mountDesigner(el, props) {
  const root = createRoot(el);
  root.render(React.createElement(ThumbnailDesigner, {
    aspectRatio: '16:9', ...props,
    onDone: (r) => { window.__done = { type: r.type, width: r.width, height: r.height, dataUrl: r.dataUrl, project: r.project }; (window.__dones ||= []).push(window.__done); },
    onGifDone: (r) => { window.__gifDone = { bytes: r.gif.size }; },
    onCancel: () => {},
  }));
  return () => root.unmount();
}
