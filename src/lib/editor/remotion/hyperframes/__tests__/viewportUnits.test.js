import { describe, it, expect } from 'vitest';
import { viewportUnitsToPx } from '../BlockClip.jsx';

describe('viewportUnitsToPx (the export runner frame is 1x1 px)', () => {
  it('resolves vmin / vmax / vw / vh against the composition size', () => {
    expect(viewportUnitsToPx('width:2.2vmin;inset:5vmin', 1920, 1080)).toBe('width:23.76px;inset:54px');
    expect(viewportUnitsToPx('a:50vw;b:10vh;c:10vmax', 1920, 1080)).toBe('a:960px;b:108px;c:192px');
    expect(viewportUnitsToPx('x:10vmin', 1080, 1920)).toBe('x:108px');
  });
  it('works inside calc and shadows, leaves other units and words alone', () => {
    expect(viewportUnitsToPx('box-shadow:0 0 .9vmin color-mix(in srgb,var(--a) 55%,transparent);margin:calc(5vmin + 2px)', 1920, 1080)).toContain('0 0 9.72px');
    expect(viewportUnitsToPx('font-size:12px;color:red;--vminx:1', 1920, 1080)).toBe('font-size:12px;color:red;--vminx:1');
  });
});
