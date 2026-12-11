import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { getStudioThumbnail, getBannerThumbnail } from '../lib/thumbnails.js';

// SmartWarmupAI, SmartVidDownloader, SmartAgentSDR, Smart Video Studio and SmartVid Studio use generated studio art like every other app,
// not a screenshot of the app or of its guide.
const NEW_APPS = { smartwarmupai: 'smartwarmupai', 'media-hub': 'smartviddownloader', agentsdr: 'agentsdr', 'smart-video-studio': 'smart-video-studio', 'muapi-studio': 'smartvid-studio' };

const dimensions = (file) => {
  const b = fs.readFileSync(file);
  expect(b.slice(0, 4).toString()).toBe('RIFF');
  expect(b.slice(8, 12).toString()).toBe('WEBP');
  // VP8 (lossy) chunk: width/height are 14-bit little-endian at bytes 26-29
  return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
};

describe('studio art for the newer apps', () => {
  for (const [id, file] of Object.entries(NEW_APPS)) {
    it(`${id} uses its own generated studio image (real webp, 1408x768)`, () => {
      const path = getStudioThumbnail(id);
      expect(path).toBe(`/thumbnails/studios/${file}.webp`);
      expect(path).not.toContain('/guides/');
      expect(dimensions(`public${path}`)).toEqual({ w: 1408, h: 768 });
      expect(getBannerThumbnail(id)).toBe(path);
    });
  }
  it('the five images are different from each other and from every other app', () => {
    const all = Object.values(NEW_APPS).map((f) => `/thumbnails/studios/${f}.webp`);
    expect(new Set(all).size).toBe(5);
    const hashes = all.map((p) => fs.readFileSync(`public${p}`).toString('base64'));
    const others = fs.readdirSync('public/thumbnails/studios').filter((n) => n.endsWith('.webp') && !Object.values(NEW_APPS).some((f) => n === `${f}.webp`));
    const otherBytes = new Set(others.map((n) => fs.readFileSync(`public/thumbnails/studios/${n}`).toString('base64')));
    for (const h of hashes) expect(otherBytes.has(h)).toBe(false);
  });
});
