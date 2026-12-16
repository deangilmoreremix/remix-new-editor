// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { assetForFrame, clientFromDetails, assetsFromDetails, withClipShape } from '../personalizeHandoff.js';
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

describe('brand carried into the full editor', () => {
  const state = { inputs: { firstName: 'Dana', company: 'Globex' }, website: 'globex.com', brand: { logo: 'https://globex.com/logo.png', accent: '#12ab34' } };
  it('passes the chosen brand colour with the client details', () => {
    expect(clientFromDetails(state)).toMatchObject({ name: 'Dana', businessName: 'Globex', brandColors: { primary: '#12ab34' } });
  });
  it('ignores a colour that is not a hex value', () => {
    expect(clientFromDetails({ ...state, brand: { accent: 'red' } }).brandColors).toBeUndefined();
  });
  it('seeds the discovered logo as the starting asset library, and nothing without one', () => {
    expect(assetsFromDetails(state).primaryLogo).toMatchObject({ role: 'logo', url: 'https://globex.com/logo.png' });
    expect(assetsFromDetails({ brand: null })).toBeUndefined();
  });
});

describe('length and shape handed to the full editor', () => {
  const loadedVideo = (duration, width, height) => ({ readyState: 1, duration, videoWidth: width, videoHeight: height });
  it('reads a 30-second tall clip off the card instead of falling back to 5 seconds at 16:9', async () => {
    const asset = await withClipShape({ slug: 'seedance-1', videoSrc: '/s.mp4' }, loadedVideo(30, 720, 1280));
    expect(asset).toMatchObject({ duration: 30, aspectRatio: '9:16' });
  });
  it('keeps a catalog demo\'s own length and shape', async () => {
    const demo = { slug: 'mm', videoSrc: '/m.mp4', duration: 15, aspectRatio: '16:9' };
    expect(await withClipShape(demo, loadedVideo(30, 720, 1280))).toBe(demo);
  });
});
