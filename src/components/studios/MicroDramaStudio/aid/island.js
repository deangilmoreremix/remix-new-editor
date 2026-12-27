// A React root inside the vanilla studio. Renders synchronously so the studio's DOM is ready when render() returns.
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';

export function createIsland(host, Component) {
  let root = null;
  return {
    host,
    render(props) {
      root ||= createRoot(host);
      flushSync(() => root.render(createElement(Component, props)));
    },
    unmount() {
      root?.unmount();
      root = null;
    },
  };
}
