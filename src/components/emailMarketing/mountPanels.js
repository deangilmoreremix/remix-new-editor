// Mounts the Email kit React panel into a plain DOM element. Returns an unmount function.
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { EmailKitPanel } from './EmailKitPanel.tsx';

export function mountEmailKit(host, props) {
  const root = createRoot(host);
  root.render(createElement(EmailKitPanel, props));
  return () => root.unmount();
}
