// Opens the existing Personalize image editor (React) over a vanilla popup.
import React from 'react';
import { createRoot } from 'react-dom/client';
import ImageEditorModal from '../../features/personalization/shared/personalization/image-editor/ImageEditorModal';

export async function openAiEditor({ url, name = 'Image', onApply }) {
  const host = document.createElement('div');
  host.style.cssText = 'position:relative;z-index:10100';
  document.body.appendChild(host);
  const root = createRoot(host);
  const close = () => { root.unmount(); host.remove(); };
  root.render(
    <ImageEditorModal
      open
      asset={{ id: 'viewer-image', name, imageUrl: url, originalImageUrl: url, source: 'current-job' }}
      onClose={close}
      onApply={(result) => { onApply(result); close(); }}
    />,
  );
  return close;
}
