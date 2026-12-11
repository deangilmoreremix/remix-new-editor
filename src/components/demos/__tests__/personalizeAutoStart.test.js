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
    const card = document.createElement('article');
    card.className = 'mmx-card';
    card.appendChild(createMediaFrame(demo(), { mode: 'poster' }));
    document.body.appendChild(card);
    await settle();
    expect(document.querySelectorAll('[data-pz-rail]')).toHaveLength(1);
  });

  it('comparison and noPersonalize frames never get one', async () => {
    document.body.appendChild(createMediaFrame(demo({ comparison: true }), { mode: 'poster' }));
    document.body.appendChild(createMediaFrame(demo(), { mode: 'poster', noPersonalize: true }));
    await settle();
    expect(document.querySelectorAll('[data-pz-rail]')).toHaveLength(0);
  });

  it('hero/feature/app landing clips and the studio demo player never get one (not template cards)', async () => {
    document.body.appendChild(createLandingVideo({ name: 'c04-image-studio', label: 'x' }));
    document.body.appendChild(createDemoPlayer({ label: 'Demo', poster: '/p.webp', src: '/v.mp4' }));
    document.body.appendChild(createLandingVideo({ name: 'c07-edit-tools', label: 'before after' }));
    await settle();
    expect(document.querySelectorAll('[data-pz-rail]')).toHaveLength(0);
  });
});
