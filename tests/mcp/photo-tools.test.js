// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createPhotoStudio } from '../../netlify/functions/_shared/mcpPhoto.js';
import { ALL_PHOTO_PRESETS, buildPhotoshootPrompt } from '../../src/lib/photoStudio.js';
import { customTools } from '../../mcp/tools.js';

const who = { userId: 'user_owner' };
const st = createPhotoStudio();
const parse = (r) => JSON.parse(r.body);

describe('photo studio tools', () => {
  it('lists all 30 presets', async () => {
    const c = parse(await st({ action: 'presets' }, who)).categories;
    expect(c.flatMap((x) => x.styles).length).toBe(30);
  });
  it('builds the same prompt the studio builds, and the exact edit call it makes', async () => {
    const { category, style } = ALL_PHOTO_PRESETS[3];
    const r = parse(await st({ action: 'prompt', category: category.id, style: style.id, product_image_url: 'https://x.example/p.png', logo_url: 'https://x.example/l.svg', brand_colors: ['#fff'], direction: 'warm' }, who));
    expect(r.prompt).toBe(buildPhotoshootPrompt(style, { primaryColors: ['#fff'], imageryStyle: undefined }, 'warm'));
    expect(r.next).toMatchObject({ tool: 'image_edit', model: 'nano-banana-2-edit' });
    expect(r.next.inputs.images_list).toEqual(['https://x.example/p.png']); // an SVG logo is dropped, as in the app
    expect(r.next.inputs).toMatchObject({ resolution: '2k', aspect_ratio: style.aspect, output_format: 'png' });
  });
  it('validates input and needs a signed-in key', async () => {
    expect((await st({ action: 'prompt', category: 'x', style: 'y', product_image_url: 'https://x.example/p.png' }, who)).statusCode).toBe(400);
    const { category, style } = ALL_PHOTO_PRESETS[0];
    expect((await st({ action: 'prompt', category: category.id, style: style.id, product_image_url: 'http://x.example/p.png' }, who)).statusCode).toBe(400);
    expect((await st({ action: 'presets' }, { userId: 'byok' })).statusCode).toBe(401);
    expect(['photo_presets', 'photo_prompt'].every((n) => customTools.some((t) => t.name === n))).toBe(true);
  });
});
