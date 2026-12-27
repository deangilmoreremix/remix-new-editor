// @vitest-environment jsdom
// VP-041 image fit and focal point, VP-126 lazy images, VP-133 reduced motion.
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

vi.hoisted(() => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  globalThis.matchMedia = globalThis.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
});
import { renderToString } from 'react-dom/server';
import { Render } from '@page-editor/core';
import { editorConfig } from '../editor/config.jsx';
import { PageContext } from '../editor/context.js';
import { imageLook, RATIOS } from '../editor/imageLook.js';
import { sanitizeEditorData } from '../templates.js';

const page = { id: 'abc12345', title: 'Intro', video_url: null, poster_url: null };
const html = (type, props) => renderToString(<PageContext.Provider value={{ page, tokens: {}, handlers: {}, preview: false }}><Render config={editorConfig} data={{ root: { props: {} }, content: [{ type, props: { id: 'x', ...props } }], zones: {} }} /></PageContext.Provider>);

describe('VP-041 imageLook', () => {
  it('gives no class and no style when nothing is set', () => {
    expect(imageLook({})).toEqual({ className: '', style: undefined, size: {} });
  });
  it('sets fit, focal point and box shape; clamps the point to 0..100', () => {
    const l = imageLook({ fit: 'contain', focusX: 120, focusY: -5, ratio: '16/9' });
    expect(l.style).toEqual({ '--pk-fx': '100%', '--pk-fy': '0%', '--pk-fit': 'contain', '--pk-ar': '16/9' });
    expect(l.className).toBe(' pk-image--ratio');
    expect(l.size).toEqual({ width: RATIOS['16/9'][0], height: RATIOS['16/9'][1] });
  });
  it('ignores a bad fit, a non-number point and an unknown ratio', () => {
    const l = imageLook({ fit: 'fill; x', focusX: 'abc', ratio: '5/5' });
    expect(l.style).toBeUndefined();
    expect(l.className).toBe('');
  });
  it('a fit or point alone gives the fit class without a fixed box', () => {
    expect(imageLook({ focusX: 25 }).className).toBe(' pk-image--fit');
  });
});

describe('VP-041 in the editor and the public page', () => {
  it('the Image and Text + picture blocks offer fit, shape and focal point fields', () => {
    for (const t of ['PageImage', 'Showcase']) for (const k of ['fit', 'ratio', 'focusX', 'focusY']) expect(editorConfig.components[t].fields[k], `${t}.${k}`).toBeTruthy();
  });
  it('PageImage renders the variables, the box size and lazy loading', () => {
    const out = html('PageImage', { src: 'https://cdn.example.com/a.jpg', alt: 'A', fit: 'cover', ratio: '1/1', focusX: 30, focusY: 70 });
    expect(out).toContain('pk-image--ratio');
    expect(out).toContain('--pk-fx:30%');
    expect(out).toContain('--pk-fy:70%');
    expect(out).toContain('--pk-ar:1/1');
    expect(out).toContain('loading="lazy"');
    expect(out).toContain('width="1200"');
  });
  it('Showcase picture takes the same look', () => {
    const out = html('Showcase', { variant: 'split', image: 'https://cdn.example.com/a.jpg', imageAlt: 'A', ratio: '4/3', focusX: 10 });
    expect(out).toContain('--pk-ar:4/3');
    expect(out).toContain('--pk-fx:10%');
  });
  it('the saved values survive sanitizeEditorData', () => {
    const data = { root: { props: {} }, content: [{ type: 'PageImage', props: { id: 'x', src: 'https://cdn.example.com/a.jpg', alt: 'A', fit: 'contain', ratio: '16/9', focusX: 20, focusY: 80 } }], zones: {} };
    const p = sanitizeEditorData(data).content[0].props;
    expect(p).toMatchObject({ fit: 'contain', ratio: '16/9', focusX: 20, focusY: 80 });
  });
});

const EDITOR = path.resolve(__dirname, '../editor');
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() && d.name !== '__tests__' ? files(path.join(dir, d.name)) : /\.jsx$/.test(d.name) ? [path.join(dir, d.name)] : []));

describe('VP-126 lazy images', () => {
  // Above-the-fold images are loaded at once on purpose: the page logo, the video cover, the lightbox picture (opened by the visitor),
  // and the picture-chooser thumbnails inside the owner's editor.
  const EAGER_OK = /pk-logo-img|pk-video-cover|pk-lightbox-img|src={logoUrl}|\{\.\.\.attrs\}/; // attrs: profileBlocks Picture sets loading lazy
  it('every <img> in the page blocks and designs is lazy or is a listed above-the-fold image', () => {
    const bad = [];
    for (const f of files(EDITOR)) {
      if (/ImageField\.jsx$/.test(f)) continue; // owner-only thumbnails, already lazy
      fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        if (/^\s*(\*|\/\/)/.test(line)) return;
        for (const m of line.matchAll(/<img\b[^>]*?(?:\/>|>)/g)) if (!/loading=/.test(m[0]) && !EAGER_OK.test(m[0])) bad.push(`${path.basename(f)}:${i + 1}`);
      });
    }
    expect(bad).toEqual([]);
  });
});

describe('VP-133 reduced motion', () => {
  const css = fs.readFileSync(path.resolve(__dirname, '../../../../styles/page-editor-profile.css'), 'utf8');
  it('one rule stops animation, transition and smooth scrolling on every page element', () => {
    const m = css.match(/@media \(prefers-reduced-motion: reduce\) \{\s*\.pk-page, \.pk-page \*[\s\S]*?\n\}/);
    expect(m).toBeTruthy();
    expect(m[0]).toMatch(/animation-duration: 0\.01ms !important/);
    expect(m[0]).toMatch(/transition-duration: 0\.01ms !important/);
    expect(m[0]).toMatch(/scroll-behavior: auto !important/);
    expect(m[0]).toContain('.pk-lightbox');
  });
});
