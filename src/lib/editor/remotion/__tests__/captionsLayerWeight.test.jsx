// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const frame = vi.hoisted(() => {
  // The composition module draws on a canvas while it loads; jsdom has none, so it gets a context that accepts everything.
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (k === 'measureText' ? () => ({ width: 10 }) : () => ctx)), set: (t, k, v) => { t[k] = v; return true; } });
  HTMLCanvasElement.prototype.getContext = () => ctx;
  return { value: 0 };
});
vi.mock('remotion', async (orig) => ({ ...(await orig()), useCurrentFrame: () => frame.value, useVideoConfig: () => ({ fps: 30, height: 1000, width: 1000, durationInFrames: 300 }) }));

import { CaptionsLayer, FontsReady } from '../TimelineComposition.jsx';

const captions = [
  { text: 'one', startMs: 0, endMs: 400, timestampMs: null, confidence: null },
  { text: ' two', startMs: 400, endMs: 800, timestampMs: null, confidence: null },
  { text: ' three', startMs: 800, endMs: 1200, timestampMs: null, confidence: null },
];
const html = (style, ms) => { frame.value = Math.round((ms / 1000) * 30); return renderToStaticMarkup(<FontsReady.Provider value><CaptionsLayer layer={{ captions, style: { fontSize: 6, combineMs: 2000, ...style } }} /></FontsReady.Provider>); };
const weights = (markup) => [...markup.matchAll(/grid-area:1 \/ 1;text-align:center;font-weight:(\d+)/g)].map((m) => Number(m[1]));

describe('timeline captions layer: weight', () => {
  it('honours the Studio weight name instead of only bold / not bold', () => {
    expect(html({ weight: 'light' }, 100)).toContain('font-weight:300');
    expect(html({ bold: true }, 100)).toContain('font-weight:800');
    expect(html({ bold: false }, 100)).toContain('font-weight:500');
  });
  it('light-to-bold: the spoken word is bold, the others light, with a hidden heavy copy that holds the width', () => {
    const m = html({ weightTransition: 'light-to-bold' }, 700);
    expect(weights(m)).toEqual([300, 800, 300]);
    expect((m.match(/visibility:hidden;font-weight:800/g) || []).length).toBe(3);
  });
  it('bold-to-light is the reverse; without motion there is no extra markup', () => {
    expect(weights(html({ weightTransition: 'bold-to-light' }, 700))).toEqual([800, 300, 800]);
    expect(html({}, 700)).not.toContain('inline-grid');
  });
});
