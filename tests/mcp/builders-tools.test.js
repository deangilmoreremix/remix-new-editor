// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createBuildersStudio } from '../../netlify/functions/_shared/mcpBuilders.js';
import { buildNanoBananaPrompt, CAMERA_MAP, LENS_MAP, FOCAL_PERSPECTIVE, APERTURE_EFFECT, QUICK_PROMPTS } from '../../src/lib/promptUtils.js';
import { customTools } from '../../mcp/tools.js';

const st = createBuildersStudio(); const who = { userId: 'user_owner' };
const run = async (b, w = who) => { const r = await st(b, w); return { code: r.statusCode, ...JSON.parse(r.body) }; };

describe('builders studio', () => {
  it('cinema prompt equals the studio\'s own builder for the same choices', async () => {
    const [camera, lens, focal, aperture] = [Object.keys(CAMERA_MAP)[1], Object.keys(LENS_MAP)[2], Object.keys(FOCAL_PERSPECTIVE)[3], Object.keys(APERTURE_EFFECT)[1]];
    const r = await run({ action: 'cinema_prompt', prompt: 'a lighthouse', camera, lens, focal_length: focal, aperture });
    expect(r.prompt).toBe(buildNanoBananaPrompt('a lighthouse', camera, lens, focal, aperture));
    expect((await run({ action: 'cinema_prompt', prompt: 'x', camera: 'nope', lens, focal_length: focal, aperture })).code).toBe(400);
    expect((await run({ action: 'cinema_options' })).apertures).toEqual(Object.keys(APERTURE_EFFECT));
  });
  it('lists starters, animate prompts and effect rules', async () => {
    expect((await run({ action: 'enhancers' })).image_starters.length).toBe(QUICK_PROMPTS.length);
    const a = await run({ action: 'animate_prompts' });
    expect(a.defaults.length).toBeGreaterThan(0); expect(Object.keys(a.by_source)).toEqual(expect.arrayContaining(['asset', 'photoshoot', 'image']));
    expect(Object.keys((await run({ action: 'effect_params' })).fields)).toContain('prompt');
  });
  it('validates effect params with the studio\'s rules', async () => {
    const ok = await run({ action: 'effect_validate', params: { prompt: 'sparkles' } });
    expect(ok.valid).toBe(true);
    const bad = await run({ action: 'effect_validate', params: { prompt: 'x'.repeat(5000) } });
    expect(bad.valid).toBe(false); expect(bad.errors.length).toBeGreaterThan(0);
    expect((await run({ action: 'effect_validate' })).code).toBe(400);
  });
  it('needs a signed-in key and knows only its actions; tools exist', async () => {
    expect((await run({ action: 'enhancers' }, { userId: 'byok' })).code).toBe(401);
    expect((await run({ action: 'save' })).code).toBe(400);
    for (const n of ['cinema_options', 'cinema_prompt', 'prompt_starters', 'animate_prompts', 'effects_params', 'effects_validate']) expect(customTools.some((t) => t.name === n), n).toBe(true);
  });
});
