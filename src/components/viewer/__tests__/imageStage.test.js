// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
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
    s = createImageStage({ url: 'https://x.test/small.jpg' });
    document.body.appendChild(s.el);
    const frame = s.el.querySelector('.ims-frame');
    Object.defineProperties(frame, { clientWidth: { value: 800 }, clientHeight: { value: 400 } });
    Object.defineProperties(s.img, { naturalWidth: { value: 200 }, naturalHeight: { value: 100 } });
    s.el.querySelector('[data-tool="actual"]').click();
    expect(s.img.style.objectFit).toBe('none');
    s.el.querySelector('[data-tool="fit"]').click();
    expect(s.img.style.objectFit).toBe('contain');
  });
});

describe('actual size after other view tools', () => {
  const sized = (w, h) => {
    s = createImageStage({ url: 'https://x.test/p.jpg' });
    document.body.appendChild(s.el);
    Object.defineProperties(s.el.querySelector('.ims-frame'), { clientWidth: { value: 800 }, clientHeight: { value: 400 } });
    Object.defineProperties(s.img, { naturalWidth: { value: w }, naturalHeight: { value: h } });
    return (tool) => s.el.querySelector(`[data-tool="${tool}"]`).click();
  };
  it('leaves Fill frame', () => {
    const press = sized(1600, 800);
    press('view'); press('fit-cover'); press('actual');
    expect(s.img.style.objectFit).toBe('contain');
    expect(s.img.style.transform).toContain('scale(2)');
  });
  it('allows for the shrink of a quarter turn', () => {
    const press = sized(1600, 800);
    press('rotate-right'); press('actual');
    expect(s.img.style.transform).toContain('scale(2) rotate(90deg)');
  });
  it('zoom out leaves a small picture at its own size', () => {
    const press = sized(200, 100);
    press('actual'); press('zoom-out');
    expect(s.img.style.objectFit).toBe('none');
  });
});

describe('previous and next inside full screen', () => {
  it('adds buttons that step through the pictures', () => {
    s = createImageStage({ url: 'https://x.test/p.jpg' });
    document.body.appendChild(s.el);
    const step = vi.fn();
    s.addSteps(step);
    s.el.querySelector('[data-tool="prev"]').click();
    s.el.querySelector('[data-tool="next"]').click();
    expect(step.mock.calls).toEqual([[-1], [1]]);
  });
});

describe('actual size of a small picture on its side', () => {
  it('stays at its own pixel size', () => {
    s = createImageStage({ url: 'https://x.test/small.jpg' });
    document.body.appendChild(s.el);
    Object.defineProperties(s.el.querySelector('.ims-frame'), { clientWidth: { value: 800 }, clientHeight: { value: 400 } });
    Object.defineProperties(s.img, { naturalWidth: { value: 200 }, naturalHeight: { value: 100 } });
    s.el.querySelector('[data-tool="rotate-right"]').click();
    s.el.querySelector('[data-tool="actual"]').click();
    expect(s.img.style.objectFit).toBe('none');
    // Nothing is scaled: the element is already the picture's own size.
    expect(s.img.style.transform).toBe('rotate(90deg)');
  });
});

describe('native size of a tall picture on its side', () => {
  it('gives the element the picture\'s own box, so nothing is cut off, until Fit', () => {
    s = createImageStage({ url: 'https://x.test/tall.jpg' });
    document.body.appendChild(s.el);
    Object.defineProperties(s.el.querySelector('.ims-frame'), { clientWidth: { value: 800 }, clientHeight: { value: 400 } });
    Object.defineProperties(s.img, { naturalWidth: { value: 200 }, naturalHeight: { value: 600 } });
    s.el.querySelector('[data-tool="rotate-right"]').click();
    s.el.querySelector('[data-tool="actual"]').click();
    expect([s.img.style.width, s.img.style.height]).toEqual(['200px', '600px']);
    expect([s.img.style.left, s.img.style.top]).toEqual(['calc(50% - 100px)', 'calc(50% - 300px)']);
    s.el.querySelector('[data-tool="fit"]').click();
    expect([s.img.style.width, s.img.style.height, s.img.style.left, s.img.style.top]).toEqual(['', '', '', '']);
  });
});

describe('native size stays native through further turns', () => {
  it('does not double when turned back upright', () => {
    s = createImageStage({ url: 'https://x.test/small.jpg' });
    document.body.appendChild(s.el);
    Object.defineProperties(s.el.querySelector('.ims-frame'), { clientWidth: { value: 800 }, clientHeight: { value: 400 } });
    Object.defineProperties(s.img, { naturalWidth: { value: 200 }, naturalHeight: { value: 100 } });
    const press = (tool) => s.el.querySelector(`[data-tool="${tool}"]`).click();
    press('rotate-right'); press('actual'); press('rotate-left');
    expect(s.img.style.objectFit).toBe('none');
    expect(s.img.style.transform).toBe('none');
    press('rotate-right');
    expect(s.img.style.transform).toBe('rotate(90deg)');
  });
});

describe('actual size of a picture that only fits upright', () => {
  const at = (w, h, bw, bh) => {
    s = createImageStage({ url: 'https://x.test/p.jpg' });
    document.body.appendChild(s.el);
    Object.defineProperties(s.el.querySelector('.ims-frame'), { clientWidth: { value: bw }, clientHeight: { value: bh } });
    Object.defineProperties(s.img, { naturalWidth: { value: w }, naturalHeight: { value: h } });
    s.el.querySelector('[data-tool="rotate-right"]').click();
    s.el.querySelector('[data-tool="actual"]').click();
  };
  it('shows one picture pixel per screen pixel after a quarter turn', () => {
    // contain scale 4/3 x zoom 1.5 x quarter-turn shrink 0.5 = 1
    at(600, 300, 800, 400);
    expect(s.img.style.transform).toContain('scale(0.75) rotate(90deg)');
  });
  it('does not shrink a turned small picture in a very wide frame', () => {
    at(100, 100, 1200, 240);
    expect(s.img.style.transform).toBe('rotate(90deg)');
  });
});
