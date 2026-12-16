import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// The app's rule (src/styles/outline-buttons.css): buttons are never filled. Check the viewer's own button rules.
const css = readFileSync('src/components/modals/modal-styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2] }));
const BUTTON = /\.(control-btn|speed-btn|aspect-btn|pm-chip|pm-menu-item|pm-line|pm-reset-one|pm-swatch|play-btn|pm-badge)\b/;
const fillOf = (body) => /(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/i.exec(body)?.[1].trim().toLowerCase();
const visible = (v) => v && !/^(transparent|none|inherit|initial|unset)\b/.test(v);

describe('viewer buttons follow the studio outline-only design', () => {
  const viewerButtonRules = rules.filter((r) => /\.pm-|\.pm-mini/.test(r.selector) && BUTTON.test(r.selector));

  test('the viewer defines button rules at all', () => { expect(viewerButtonRules.length).toBeGreaterThan(10); });

  test('no viewer button rule sets a fill', () => {
    const offenders = viewerButtonRules.filter((r) => visible(fillOf(r.body))).map((r) => `${r.selector} -> ${fillOf(r.body)}`);
    expect(offenders).toEqual([]);
  });

  test('buttons keep a thin border and the studio radius/type', () => {
    const base = rules.find((r) => r.selector.includes('.pm-root :is(.control-btn, .speed-btn'));
    expect(base.body).toMatch(/border:\s*1px solid rgba\(255,255,255,0\.10\)/);
    expect(base.body).toMatch(/border-radius:\s*8px/);
    expect(base.body).toMatch(/font-size:\s*11px/);
    expect(base.body).toMatch(/font-weight:\s*700/);
    expect(base.body).toMatch(/background:\s*transparent/);
  });

  test('selected state is a neon border and neon text, primary is the neon left edge', () => {
    const sel = rules.find((r) => r.selector.includes('[aria-pressed="true"]') && r.selector.includes('.pm-root') && /color:\s*#d9ff00/.test(r.body));
    expect(sel.body).toMatch(/border-color:\s*rgba\(217,255,0,0\.55\)/);
    const play = rules.find((r) => r.selector === '.pm-root .play-btn');
    expect(play.body).toMatch(/border-left:\s*2px solid #d9ff00/);
  });

  test('no viewer button is given dark text meant for a fill', () => {
    const dark = viewerButtonRules.filter((r) => /(?:^|;)\s*color:\s*var\(--on-primary/.test(r.body));
    expect(dark).toEqual([]);
  });
});

describe('modal-styles.css is valid', () => {
  test('braces balance (an orphaned rule body breaks the production build, which the dev server tolerates)', () => {
    let depth = 0;
    for (const ch of css) {
      depth += ch === '{' ? 1 : ch === '}' ? -1 : 0;
      expect(depth, 'a closing brace with no opening one').toBeGreaterThanOrEqual(0);
    }
    expect(depth).toBe(0);
  });
});
