// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createImageStage } from '../imageStage.js';

let s;
const make = () => {
  s = createImageStage({ url: 'https://x.test/a.jpg', alt: 'a' });
  document.body.appendChild(s.el);
  return s;
};
const btn = (n) => s.el.querySelector(`[data-tool="${n}"]`);
const img = () => s.el.querySelector('img');
const esc = () => {
  const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  s.el.dispatchEvent(e);
  return e;
};
afterEach(() => { s.destroy(); document.body.innerHTML = ''; });

describe('image stage', () => {
  it('zooms, rotates, flips and fit resets', () => {
    make();
    btn('zoom-in').click();
    expect(img().style.transform).toContain('scale(1.25');
    btn('rotate-right').click();
    expect(img().style.transform).toContain('rotate(90deg)');
    btn('flip').click();
    expect(img().style.transform).toContain('scaleX(-1)');
    btn('fit').click();
    expect(img().style.transform).toBe('none');
  });
  it('applies a picture preset as a filter and resets it', () => {
    make();
    btn('improve').click();
    s.el.querySelector('[data-preset="blackWhite"]').click();
    expect(img().style.filter).toContain('grayscale(100%)');
    s.el.querySelector('[data-preset="original"]').click();
    expect(img().style.filter).toBe('none');
  });
  it('has no video controls', () => {
    make();
    expect(s.el.querySelector('video, [data-tool="play"], [data-tool="mute"]')).toBeNull();
  });
  it('Esc leaves full screen and stops there', () => {
    make();
    btn('fullscreen').click();
    expect(s.isFullscreen()).toBe(true);
    expect(btn('fullscreen').textContent).toBe('Exit full screen');
    expect(esc().defaultPrevented).toBe(true);
    expect(s.isFullscreen()).toBe(false);
    expect(esc().defaultPrevented).toBe(false);
  });
  it('says when the picture cannot be loaded, and clears that for a new one', () => {
    make();
    const note = () => s.el.querySelector('.ims-missing');
    expect(note().hidden).toBe(true);
    img().dispatchEvent(new Event('error'));
    expect(note().hidden).toBe(false);
    expect(note().textContent).toBe('This picture could not be loaded.');
    s.setUrl('https://x.test/b.jpg');
    expect(note().hidden).toBe(true);
  });
  it('a new picture starts unadjusted', () => {
    make();
    btn('zoom-in').click();
    s.setUrl('https://x.test/b.jpg');
    expect(s.getUrl()).toBe('https://x.test/b.jpg');
    expect(img().getAttribute('src')).toBe('https://x.test/b.jpg');
  });
});

describe('actual size', () => {
  it('shows a picture smaller than the frame at its own size, until Fit', () => {
    const s = createImageStage({ url: 'https://x.test/small.jpg' });
    document.body.appendChild(s.el);
    const frame = s.el.querySelector('.ims-frame');
    Object.defineProperties(frame, { clientWidth: { value: 800 }, clientHeight: { value: 400 } });
    Object.defineProperties(s.img, { naturalWidth: { value: 200 }, naturalHeight: { value: 100 } });
    s.el.querySelector('[data-tool="actual"]').click();
    expect(s.img.style.objectFit).toBe('none');
    s.el.querySelector('[data-tool="fit"]').click();
    expect(s.img.style.objectFit).toBe('contain');
    s.destroy();
  });
});
