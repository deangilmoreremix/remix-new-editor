// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { STUDIOS } from '../../netlify/functions/mcp-gateway.js';
import { buildRequest } from '../../netlify/functions/timeline-llm.js';
import { customTools } from '../../mcp/tools.js';

const who = { userId: 'user_owner', keys: { muapi: 'm'.repeat(20), openai: 'sk-ownerkey-aaaaaaaaaaaaaaaa' } };

describe('script studio', () => {
  it('runs the timeline text AI with the owner\'s own OpenAI key and only the offered tasks', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ output_text: JSON.stringify({ title: 't', shots: [] }), model: 'm' }), text: async () => '' });
    const r = await STUDIOS.script({ task: 'storyboard', input: { text: 'a robot learns to paint', shots: 4 } }, who);
    expect(r.statusCode).toBe(200);
    expect(f.mock.calls[0][0]).toBe('https://api.openai.com/v1/responses');
    expect(f.mock.calls[0][1].headers.Authorization).toBe('Bearer sk-ownerkey-aaaaaaaaaaaaaaaa');
    expect(JSON.parse(f.mock.calls[0][1].body).input[0].content).toBe(buildRequest('storyboard', { text: 'a robot learns to paint', shots: 4 }).body.input[0].content);
    f.mockClear();
    for (const task of ['raw', 'chat', 'frame', 'nope']) expect((await STUDIOS.script({ task, input: { text: 'x', user: 'x' } }, who)).statusCode).toBe(400);
    expect(f).not.toHaveBeenCalled();
    f.mockRestore();
  });
  it('refuses without a saved OpenAI key or a signed-in key', async () => {
    const f = vi.spyOn(globalThis, 'fetch');
    const r = await STUDIOS.script({ task: 'storyboard', input: { text: 'x' } }, { ...who, keys: { muapi: who.keys.muapi, openai: null } });
    expect(r.statusCode).toBe(401); expect(f).not.toHaveBeenCalled();
    expect((await STUDIOS.script({ task: 'storyboard', input: { text: 'x' } }, { userId: 'byok', keys: who.keys })).statusCode).toBe(401);
    expect(customTools.some((t) => t.name === 'script_tool')).toBe(true);
    f.mockRestore();
  });
});
