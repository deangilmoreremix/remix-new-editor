// Test harness only: mounts the REAL exported ResultView of the Personalization Modal (the screen that shows a finished personalized picture
// and its "Design a thumbnail" button) with the props the modal gives it for an image result.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { ResultView } from '../../../../src/features/personalization/shared/personalization/PersonalizationModal';

export function mountResultView(el, url, thumbnailProfile) {
  const root = createRoot(el); const noop = () => {};
  const result = { type: 'image', url, metadata: {} };
  root.render(React.createElement(ResultView, { result, resultTab: 'images', setResultTab: noop, source: { title: 'Sample', sourceMedia: '' }, promptState: { original: 'p', personalized: 'p', edited: '' }, generateAgain: noop, returnToEditing: () => { window.__backToEditing = true; }, retryBranding: noop, outputType: 'image', setOutputType: noop, download: noop, editInImageStudio: noop, editInVideoStudio: noop, publish: noop, sharedMediaCount: 0, isVideo: false, eligibleModes: [], mode: 'replace', setMode: noop, canPublish: false, thumbnailProfile }));
  return () => root.unmount();
}
