// @vitest-environment jsdom
// The Features cards start at opacity 0 and are shown by adding `animate-in`; that class was never added, so the grid stayed invisible.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { FeaturesSection } from '../sections/FeaturesSection.jsx';

let observers;
const realIO = globalThis.IntersectionObserver;
const realMM = window.matchMedia;

beforeEach(() => {
  vi.useFakeTimers();
  observers = [];
  globalThis.IntersectionObserver = class {
    constructor(cb) { this.cb = cb; this.targets = []; observers.push(this); }
    observe(t) { this.targets.push(t); }
    unobserve(t) { this.targets = this.targets.filter((x) => x !== t); }
    disconnect() {}
  };
  window.matchMedia = vi.fn().mockImplementation((q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  vi.useRealTimers();
  globalThis.IntersectionObserver = realIO;
  window.matchMedia = realMM;
  document.body.innerHTML = '';
});

const mount = () => { const s = FeaturesSection({}); document.body.appendChild(s); return s; };

describe('FeaturesSection reveal', () => {
  it('reveals a card when it scrolls into view, and stops watching it', () => {
    const s = mount();
    vi.advanceTimersByTime(150);
    const cards = [...s.querySelectorAll('.feature-category')];
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.every((c) => !c.classList.contains('animate-in'))).toBe(true);
    const io = observers[0];
    expect(io.targets).toHaveLength(cards.length);
    io.cb([{ isIntersecting: true, target: cards[0] }, { isIntersecting: false, target: cards[1] }]);
    expect(cards[0].classList.contains('animate-in')).toBe(true);
    expect(cards[1].classList.contains('animate-in')).toBe(false);
    expect(io.targets).not.toContain(cards[0]);
  });

  it('shows every card at once for reduced motion', () => {
    window.matchMedia = vi.fn().mockImplementation((q) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }));
    const s = mount();
    vi.advanceTimersByTime(150);
    expect([...s.querySelectorAll('.feature-category')].every((c) => c.classList.contains('animate-in'))).toBe(true);
  });

  it('shows every card when the browser has no IntersectionObserver', () => {
    delete globalThis.IntersectionObserver;
    const s = mount();
    vi.advanceTimersByTime(150);
    expect([...s.querySelectorAll('.feature-category')].every((c) => c.classList.contains('animate-in'))).toBe(true);
  });

  it('keeps the Timeline Editor bullet as a link to the demos section', () => {
    const s = mount();
    const a = s.querySelector('[data-te-link]');
    expect(a.getAttribute('href')).toBe('#timeline-editor-demos');
  });

  it('does nothing if the section was never attached', () => {
    const s = FeaturesSection({});
    vi.advanceTimersByTime(150);
    expect(observers).toHaveLength(0);
    expect(s.querySelector('.animate-in')).toBeNull();
  });
});
