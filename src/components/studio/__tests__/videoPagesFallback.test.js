// videoPagesFallback: a studio with an empty [data-video-pages-slot] gets the button there (never in the banner or page corner),
// and it goes away while the studio's own button is visible, so there are never two.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { mountVideoPagesFallback, hasOwnVideoPagesButton } from '../videoPagesFallback.js';

// jsdom has no layout: treat an element as shown unless it (or a parent) is display:none.
const shown = function () { for (let e = this; e; e = e.parentElement) if (e.style?.display === 'none') return []; return [{}]; };
const realRects = Element.prototype.getClientRects;

afterEach(() => { document.body.innerHTML = ''; Element.prototype.getClientRects = realRects; vi.useRealTimers(); });

function area() {
  Element.prototype.getClientRects = shown;
  const a = document.createElement('main');
  a.id = 'content-area';
  document.body.appendChild(a);
  return a;
}

describe('videoPagesFallback', () => {
  it('adds no banner or page-corner button when the studio has no slot', () => {
    const a = area();
    a.innerHTML = '<div><div data-studio-header="brand"></div><p>tool</p></div>';
    const f = mountVideoPagesFallback(a, 'brand');
    expect(a.querySelector('[data-video-pages-fallback]')).toBeNull();
    f.stop();
  });

  it('adds nothing when the studio already shows its own button', () => {
    const a = area();
    a.innerHTML = '<div><button data-studio-video-pages>Video Pages</button></div>';
    mountVideoPagesFallback(a, 'image');
    expect(a.querySelector('[data-video-pages-fallback]')).toBeNull();
    expect(hasOwnVideoPagesButton(a)).toBe(true);
  });

  it('a hidden own button does not count, and the fallback leaves once it is shown', () => {
    vi.useFakeTimers();
    const a = area();
    a.innerHTML = '<span data-video-pages-slot></span><div id="row" style="display:none"><button data-studio-video-pages>Video Pages</button></div>';
    const f = mountVideoPagesFallback(a, 'edit');
    expect(a.querySelector('[data-video-pages-fallback]')).not.toBeNull();
    a.querySelector('#row').style.display = '';
    f.sync();
    expect(a.querySelector('[data-video-pages-fallback]')).toBeNull();
  });

  it('its own button is not mistaken for the studio\'s', () => {
    const a = area();
    mountVideoPagesFallback(a, 'viral');
    expect(hasOwnVideoPagesButton(a)).toBe(false);
  });
});

describe('videoPagesFallback slot', () => {
  it('goes inline in a studio\'s own slot, never in its banner', () => {
    const a = area();
    a.innerHTML = '<header><div data-video-pages-slot><span>Balance</span></div></header><div data-studio-header="x"></div>';
    mountVideoPagesFallback(a, 'smart-video-studio');
    const slot = a.querySelector('[data-video-pages-slot]');
    expect(slot.firstElementChild.matches('[data-video-pages-fallback]')).toBe(true);
    expect(slot.firstElementChild.style.position).toBe('');
  });
});

describe('videoPagesFallback, a page that renders later', () => {
  it('moves into a slot that appears after mount (React pages commit after the router mounts this)', () => {
    vi.useFakeTimers();
    const a = area();
    mountVideoPagesFallback(a, 'smart-video-studio');
    expect(a.querySelector('[data-video-pages-fallback]')).toBeNull();
    a.insertAdjacentHTML('beforeend', '<header><span data-video-pages-slot></span></header>');
    return Promise.resolve().then(() => {
      vi.advanceTimersByTime(250);
      expect(a.querySelector('[data-video-pages-slot] > [data-video-pages-fallback]')).not.toBeNull();
      expect(a.querySelectorAll('[data-video-pages-fallback]').length).toBe(1);
    });
  });

  it('stop() removes it, as the router does on navigation', () => {
    const a = area();
    a.innerHTML = '<span data-video-pages-slot></span>';
    const f = mountVideoPagesFallback(a, 'explore');
    expect(a.querySelector('[data-video-pages-fallback]')).not.toBeNull();
    f.stop();
    expect(a.querySelector('[data-video-pages-fallback]')).toBeNull();
  });
});
