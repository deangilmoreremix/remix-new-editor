// Mounts the Free AI React panel into a plain DOM element. Returns an unmount function.
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FreeAiPanel } from './FreeAiPanel.tsx';

export function mountFreeAi(host, props) {
  const root = createRoot(host);
  root.render(createElement(FreeAiPanel, props));
  return () => root.unmount();
}
