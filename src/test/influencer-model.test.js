// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { muapi } from '../lib/muapi.js';

describe('AI Influencer backend model', () => {
  it('uses the model MuAPI publishes and sends the chosen style', async () => {
    const source = readFileSync('src/components/InfluencerStudio.js', 'utf8');
    expect(source).toContain("id: 'hf-soul-image-to-image'");
    expect(source).not.toContain('higgsfield-soul-image-to-image');
    expect(source).toContain('extraParams: { style: selectedStyle }');
    let sent;
    muapi._requireMuapiKey = () => {};
    muapi._getMuapiHeaders = () => ({});
    vi.stubGlobal('fetch', vi.fn(async (url, o) => {
      if (String(o?.body || '').includes('"endpoint"')) sent = JSON.parse(o.body);
      return { ok: false, status: 500, statusText: 'test', text: async () => '', json: async () => ({}) };
    }));
    await muapi.generateI2I({ model: 'hf-soul-image-to-image', image_url: 'https://x/a.png', prompt: 'p', aspect_ratio: '1:1', extraParams: { style: 'Quiet luxury' } }).catch(() => {});
    expect(sent.endpoint).toBe('hf-soul-image-to-image');
    expect(sent.params).toMatchObject({ prompt: 'p', image_url: 'https://x/a.png', style: 'Quiet luxury' });
    vi.unstubAllGlobals();
  });
});
