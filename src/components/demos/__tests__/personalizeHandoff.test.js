// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { assetForFrame } from '../personalizeHandoff.js';
import { createDemoPlayer } from '../../landing/common/demoPlayer.js';

describe('assetForFrame', () => {
  beforeEach(() => { document.body.className = 'landing-page'; document.body.innerHTML = ''; });
  it('reads a poster-only demo player before Play (no <video> yet)', async () => {
    const frame = createDemoPlayer({ label: 'Product demo', poster: '/p.webp', src: '/v.mp4' });
    document.body.appendChild(frame);
    expect(frame.querySelector('video')).toBeNull();
    const found = await assetForFrame(frame);
    expect(found.asset).toMatchObject({ title: 'Product demo', videoSrc: '/v.mp4', posterSrc: '/p.webp' });
  });
});
