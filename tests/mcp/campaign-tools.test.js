// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { createCampaignStudio } from '../../netlify/functions/_shared/mcpCampaign.js';
import { buildConceptsPrompt, buildCopyPrompt, buildImagePrompt, normalizeConcepts } from '../../src/lib/campaignPrompts.js';
import { buildBrandTextPrompt } from '../../src/lib/brandAnalysis.js';
import { customTools } from '../../mcp/tools.js';

const st = createCampaignStudio(); const who = { userId: 'user_owner' };
const run = async (b, w = who) => { const r = await st(b, w); return { code: r.statusCode, ...JSON.parse(r.body) }; };
const brand = { brandName: 'Acme', toneOfVoice: ['warm'], primaryColors: ['#111'], imageryStyle: 'cinematic' };
const concepts = JSON.stringify({ concepts: [1, 2, 3, 4, 5].map((i) => ({ title: `T${i}`, theme: 'th', key_message: 'km', hook: 'h', cta: 'Buy', visual_direction: 'vd' })) });

describe('campaign studio', () => {
  it('builds exactly the prompts the studio builds and parses like the studio', async () => {
    expect((await run({ action: 'concepts_prompt', brand, goal: 'sales', direction: 'bold' })).prompt).toBe(buildConceptsPrompt(brand, 'sales', 'bold'));
    const c = (await run({ action: 'concepts_parse', text: '```json\n' + concepts + '\n```' })).concepts;
    expect(c).toEqual(normalizeConcepts(concepts)); expect(c.length).toBe(4);
    const concept = c[0];
    expect((await run({ action: 'copy_prompt', brand, concept, platform: 'linkedin' })).prompt).toBe(buildCopyPrompt(brand, concept, { platform: 'linkedin' }));
    const img = await run({ action: 'image_prompt', brand, concept, platform: 'instagram-feed', headline: 'Hi' });
    expect(img.prompt).toBe(buildImagePrompt(brand, concept, { platform: 'instagram-feed' }, 'Hi', { noText: true })); expect(img.aspect).toBe('1:1');
  });
  it('cuts copy to the platform word caps', async () => {
    const long = JSON.stringify({ headline: Array(40).fill('w').join(' '), body: 'b', cta: 'go now please today' });
    const r = await run({ action: 'copy_parse', platform: 'linkedin', text: long });
    expect(r.headline.split(' ').length).toBeLessThan(40);
  });
  it('assembles a brand record from a scrape and the text reply, and rejects bad input', async () => {
    const site = { title: 'Acme', description: 'd', bodyText: 'b', rawColors: ['#ff0000'], logoCandidates: ['https://a.example/l.png'], fonts: ['Inter'] };
    expect((await run({ action: 'brand_prompt', site })).prompt).toBe(buildBrandTextPrompt({ title: 'Acme', description: 'd', bodyText: 'b' }));
    const b = (await run({ action: 'brand_assemble', url: 'https://acme.example', site, text: JSON.stringify({ brand_name: 'Acme Co', tone_of_voice: ['warm'] }) })).brand;
    expect(b).toMatchObject({ brandName: 'Acme Co', toneOfVoice: ['warm'], logoUrl: 'https://a.example/l.png', fonts: ['Inter'] });
    expect((await run({ action: 'concepts_parse', text: 'no json here' })).code).toBe(422);
    expect((await run({ action: 'copy_prompt', brand, concept: {}, platform: 'nope' })).code).toBe(400);
    expect((await run({ action: 'options' }, { userId: 'byok' })).code).toBe(401);
  });
  it('tools orchestrate the text step through the normal generate path', async () => {
    const calls = [];
    const client = {
      studio: async (n, b) => { calls.push([n, b.action]); const r = await st(b, who); return JSON.parse(r.body); },
      submit: vi.fn(async () => ({ request_id: 'r1' })),
      wait: vi.fn(async () => ({ status: 'completed', text: concepts })),
    };
    const out = await customTools.find((t) => t.name === 'campaign_concepts').run({ brand, goal: 'sales' }, client);
    expect(out.concepts.length).toBe(4);
    expect(client.submit).toHaveBeenCalledWith('gpt-5-nano', expect.objectContaining({ prompt: expect.any(String) }));
    expect(calls.map((c) => c[1])).toEqual(['concepts_prompt', 'concepts_parse']);
    for (const n of ['campaign_options', 'campaign_concepts', 'campaign_asset', 'brand_analyze']) expect(customTools.some((t) => t.name === n), n).toBe(true);
  });
});
