// A React root inside the vanilla studio. React and antd are loaded on first use; after that it renders
// synchronously, so the studio's DOM is ready when render() returns.
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';

let views = null;
const load = () => import('./aidViews/views.jsx').then((m) => { views = m; });

export function createIsland(host) {
  let root = null;
  let wanted = null; // the latest [view name, props], or null once unmounted
  const draw = () => {
    root ||= createRoot(host);
    const [name, props] = wanted;
    flushSync(() => root.render(createElement(views[name], props)));
  };
  return {
    host,
    render(name, props) {
      wanted = [name, props];
      if (views) draw();
      else load().then(() => { if (wanted) draw(); }, () => { host.textContent = 'This screen could not be loaded. Reload the page.'; });
    },
    unmount() {
      wanted = null;
      root?.unmount();
      root = null;
    },
  };
}
