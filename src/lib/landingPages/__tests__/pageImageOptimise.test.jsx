// @vitest-environment jsdom
// VP-128: the Image block's "Smaller sizes for phones" option reaches the picture, and falls back to the original link on error.
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.hoisted(() => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  globalThis.matchMedia = globalThis.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
});
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { PageImage } from '../editor/components.jsx';
import { PageContext } from '../editor/context.js';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const URL_IN = 'https://upload.wikimedia.org/a/b.jpg';
const roots = [];
const mount = (props) => {
  const host = document.createElement('div'); document.body.appendChild(host);
  const root = createRoot(host); roots.push([root, host]);
  act(() => { root.render(<PageContext.Provider value={{ page: { id: 'abc12345', title: 'T' }, tokens: {}, handlers: {}, preview: false }}><PageImage src={URL_IN} alt="x" {...props} /></PageContext.Provider>); });
  return host.querySelector('img');
};
afterEach(() => { roots.splice(0).forEach(([r, h]) => { act(() => r.unmount()); h.remove(); }); });

describe('PageImage optimise (VP-128)', () => {
  it('uses the resize route with six widths when optimise is yes', () => {
    const img = mount({ optimise: 'yes' });
    expect(img.getAttribute('src')).toContain('/.netlify/images?url=');
    expect(img.getAttribute('srcset')).not.toBeNull();
    expect(img.getAttribute('srcset').split(',')).toHaveLength(6);
  });
  it('falls back to the original link if the resize route fails', () => {
    const img = mount({ optimise: 'yes' });
    act(() => { img.dispatchEvent(new Event('error')); });
    expect(img.getAttribute('src')).toBe(URL_IN);
    expect(img.hasAttribute('srcset')).toBe(false);
  });
  it('keeps the plain link when optimise is no or unset', () => {
    for (const optimise of ['no', undefined]) {
      const img = mount({ optimise });
      expect(img.getAttribute('src')).toBe(URL_IN);
      expect(img.hasAttribute('srcset')).toBe(false);
    }
  });
});
