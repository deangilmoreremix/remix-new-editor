import { beforeEach, describe, expect, it, vi } from 'vitest';

const pass = vi.hoisted(() => ({ headers: vi.fn(), clear: vi.fn() }));
vi.mock('../directorPass.js', () => ({ directorPassHeaders: pass.headers, clearDirectorPass: pass.clear }));
vi.mock('../supabase.js', () => ({ supabase: { functions: { invoke: vi.fn(async () => ({ error: new Error('not used') })) } } }));

const { directorRuntime } = await import('../directorAgentRuntime.js');

describe('Storyboard quick actions on the paid agent route', () => {
  beforeEach(() => {
    pass.headers.mockReset();
    pass.clear.mockReset();
    directorRuntime.isGenerating = false;
  });

  it('sends the Director pass to /api/agents for a buyer', async () => {
    pass.headers.mockResolvedValue({ Authorization: 'Bearer pass' });
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ success: true, message: 'done' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const out = await directorRuntime.executeAgentCommand('summarizer', { prompt: 'x' });
    expect(out.source).toBe('express');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/agents/agent/summarize-video');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer pass', 'Content-Type': 'application/json' });
    vi.unstubAllGlobals();
  });

  it('stops a non-buyer with the upgrade error and runs no fallback', async () => {
    const err = Object.assign(new Error('Director needs SmartVideo full access.'), { upgrade: true, status: 403 });
    pass.headers.mockRejectedValue(err);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(directorRuntime.executeAgentCommand('summarizer', { prompt: 'x' })).rejects.toBe(err);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(directorRuntime.isGenerating).toBe(false);
    vi.unstubAllGlobals();
  });

  it('forgets a pass the backend refused', async () => {
    pass.headers.mockResolvedValue({ Authorization: 'Bearer old' });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
    await directorRuntime.executeAgentCommand('summarizer', {}).catch(() => {});
    expect(pass.clear).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
