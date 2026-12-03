// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createMediaFrame } from '../../landing/sections/minimax/mediaFrame.js';
import { resetPersonalizeAutoStart } from '../personalizeAutoStart.js';
import { createLandingVideo } from '../../landing/common/landingVideo.js';
import { createDemoPlayer } from '../../landing/common/demoPlayer.js';
import { stopPersonalizeRails } from '../personalizeRails.js';

const demo = (extra = {}) => ({ slug: 's', title: 'T', videoSrc: '/v.webm', posterSrc: '/p.jpg', ...extra });
const settle = () => new Promise((r) => setTimeout(r, 400));

describe('createMediaFrame is the one place that adds the sidebar', () => {
  beforeEach(() => { document.body.className = 'landing-page'; document.body.innerHTML = ''; resetPersonalizeAutoStart(); });
  afterEach(() => { stopPersonalizeRails(); vi.restoreAllMocks(); });

  it('a normal demo frame gets a rail with no per-section code', async () => {
    document.body.appendChild(createMediaFrame(demo(), { mode: 'poster' }));
    await settle();
    expect(document.querySelectorAll('[data-pz-rail]')).toHaveLength(1);
  });

  it('comparison and noPersonalize frames never get one', async () => {
    document.body.appendChild(createMediaFrame(demo({ comparison: true }), { mode: 'poster' }));
    document.body.appendChild(createMediaFrame(demo(), { mode: 'poster', noPersonalize: true }));
    await settle();
    expect(document.querySelectorAll('[data-pz-rail]')).toHaveLength(0);
  });

  it('landing clips and the click-to-play demo player get one too; the before/after clip does not', async () => {
    document.body.appendChild(createLandingVideo({ name: 'c04-image-studio', label: 'x' }));
    document.body.appendChild(createDemoPlayer({ label: 'Demo', poster: '/p.webp', src: '/v.mp4' }));
    document.body.appendChild(createLandingVideo({ name: 'c07-edit-tools', label: 'before after' }));
    await settle();
    expect(document.querySelectorAll('[data-pz-rail]')).toHaveLength(2);
  });
});
