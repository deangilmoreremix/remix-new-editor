// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { createPromptsStudio, PROMPT_ACTIONS } from '../../netlify/functions/_shared/mcpPrompts.js';
import { classifyRequest } from '../../netlify/functions/mcp-gateway.js';
import { customTools } from '../../mcp/tools.js';
import { generateGTMVariants } from '../../src/lib/gtmResponses.js';

const who = { userId: 'user_owner', keys: { muapi: 'm'.repeat(20), openai: 'sk-ownerkey-aaaaaaaaaaaaaaaa' } };

describe('prompt studio', () => {
  it('passes the owner\'s own OpenAI key and clamps inputs', async () => {
    const variants = vi.fn(async () => [{ prompt: { finalPrompt: 'x' }, responseId: 'resp_1' }]);
    const r = await createPromptsStudio({ variants })({ action: 'variants', prompt: 'a cat', count: 99, studio: 'cinema-studio' }, who);
    expect(JSON.parse(r.body).variants).toEqual([{ prompt: { finalPrompt: 'x' }, response_id: 'resp_1' }]);
    expect(variants.mock.calls[0][1]).toEqual({ count: 4, apiKey: who.keys.openai });
    expect(variants.mock.calls[0][0].appTheme).toBe('cinema-studio');
  });
  it('refines via the previous response id', async () => {
    const refine = vi.fn(async () => ({ prompt: { finalPrompt: 'y' }, responseId: 'resp_2' }));
    const r = await createPromptsStudio({ refine })({ action: 'refine', response_id: 'resp_1', instruction: 'moodier' }, who);
    expect(JSON.parse(r.body).response_id).toBe('resp_2');
    expect(refine.mock.calls[0][2].apiKey).toBe(who.keys.openai);
  });
  it('never falls back to an operator key: no saved OpenAI key means a clear refusal', async () => {
    const variants = vi.fn();
    const r = await createPromptsStudio({ variants })({ action: 'variants', prompt: 'a' }, { ...who, keys: { muapi: who.keys.muapi, openai: null } });
    expect(r.statusCode).toBe(400);
    expect(JSON.parse(r.body).error.message).toContain('your own OpenAI key');
    expect(variants).not.toHaveBeenCalled();
  });
  it('rejects unsigned keys, unknown actions and missing fields; hides upstream error text', async () => {
    const st = createPromptsStudio({ variants: async () => { throw new Error('OpenAI Responses API returned 500: secret detail'); } });
    expect((await st({ action: 'variants', prompt: 'a' }, { userId: 'byok', keys: who.keys })).statusCode).toBe(401);
    expect((await st({ action: 'x' }, who)).statusCode).toBe(400);
    expect((await st({ action: 'variants' }, who)).statusCode).toBe(400);
    const r = await st({ action: 'variants', prompt: 'a' }, who);
    expect(r.statusCode).toBe(502);
    expect(r.body).not.toContain('secret detail');
  });
  it('is classified, listed as tools, and the app function takes an explicit key', async () => {
    expect(PROMPT_ACTIONS.variants).toBe('write');
    expect(classifyRequest('/studio/prompts', 'POST', { action: 'refine' }).risk).toBe('write');
    expect(customTools.some((t) => t.name === 'prompt_variants') && customTools.some((t) => t.name === 'prompt_refine')).toBe(true);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ id: 'r', output_text: JSON.stringify({}) }), text: async () => '' });
    await generateGTMVariants({ basePrompt: 'a', appTheme: 'image-studio' }, { count: 1, apiKey: 'sk-explicit-aaaaaaaaaaaaaaaa' }).catch(() => {});
    expect(fetchSpy.mock.calls[0][1].headers.Authorization).toBe('Bearer sk-explicit-aaaaaaaaaaaaaaaa');
    fetchSpy.mockRestore();
  });
});
