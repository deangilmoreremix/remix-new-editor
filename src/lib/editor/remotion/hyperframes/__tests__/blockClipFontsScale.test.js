// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { runScriptsAtUnitScale } from '../BlockClip.jsx';

const scaled = () => {
  const outer = document.createElement('div'); outer.style.transform = 'scale(0.5)';
  const inner = document.createElement('div'); outer.appendChild(inner); document.body.appendChild(outer);
  return { outer, inner };
};

describe('slice final32: block builds queued on document.fonts.ready see the unscaled player', () => {
  it('keeps the ancestors unscaled until fonts.ready resolved, then restores them', async () => {
    const { outer, inner } = scaled();
    let release; const ready = new Promise((r) => { release = r; });
    let seenInBuild = null;
    const p = runScriptsAtUnitScale(inner, async () => { ready.then(() => { seenInBuild = outer.style.transform; }); }, { doc: { fonts: { ready } } });
    await new Promise((r) => setTimeout(r, 20));
    expect(outer.style.transform).toBe('none'); // script returned, fonts still loading: still suspended
    release(); await p;
    expect(seenInBuild).toBe('none'); // the block's own callback ran before the transform came back
    expect(outer.style.transform).toBe('scale(0.5)');
  });
  it('is bounded when fonts never settle and works without document.fonts', async () => {
    const { outer, inner } = scaled();
    await runScriptsAtUnitScale(inner, async () => 1, { fontsMs: 30, doc: { fonts: { ready: new Promise(() => {}) } } });
    expect(outer.style.transform).toBe('scale(0.5)');
    expect(await runScriptsAtUnitScale(inner, async () => 7, { doc: {} })).toBe(7);
  });
});
