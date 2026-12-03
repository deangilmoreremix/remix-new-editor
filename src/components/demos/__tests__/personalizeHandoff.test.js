// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { assetForFrame } from '../personalizeHandoff.js';
import { createDemoPlayer } from '../../landing/common/demoPlayer.js';

describe('assetForFrame', () => {
  beforeEach(() => { document.body.className = 'landing-page'; document.body.innerHTML = ''; });
  it('has no clip for a poster-only demo player (those are not personalize cards)', async () => {
    const frame = createDemoPlayer({ label: 'Product demo', poster: '/p.webp', src: '/v.mp4' });
    document.body.appendChild(frame);
    expect(frame.querySelector('video')).toBeNull();
    expect(await assetForFrame(frame)).toBeNull();
  });
});
