// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { createHistoryStudio, HISTORY_ACTIONS } from '../../netlify/functions/_shared/mcpHistory.js';
import { classifyRequest } from '../../netlify/functions/mcp-gateway.js';
import { customTools } from '../../mcp/tools.js';

const env = { SUPABASE_URL: 'https://db.example.co' };
const who = { userId: 'user_owner' };
const rows = [
  { output_url: 'https://cdn.example.com/a.png', prompt: 'a', model_name: 'm', studio_type: 'image', generation_type: 'image', created_at: 't1' },
  { output_url: 'https://cdn.example.com/b.mp4', prompt: 'b', model_name: 'v', studio_type: 'video', generation_type: 'video', created_at: 't2' },
];
const ok = (data) => ({ ok: true, json: async () => data });

describe('history studio', () => {
  it('lists only the key owner\'s history, mapped and filterable', async () => {
    const f = vi.fn(async () => ok({ data: rows }));
    const r = await createHistoryStudio({ env, fetchImpl: f })({ action: 'list', studio: 'video', user_key: 'user_victim' }, who);
    expect(JSON.parse(r.body).items).toEqual([{ url: rows[1].output_url, prompt: 'b', model: 'v', studio: 'video', type: 'video', created_at: 't2' }]);
    expect(f.mock.calls[0][0]).toContain('user_key=user_owner');
    expect(f.mock.calls[0][0]).not.toContain('victim');
  });
  it('deletes with the owner id, never one from the request, and only https links', async () => {
    const f = vi.fn(async () => ok({ ok: true }));
    const st = createHistoryStudio({ env, fetchImpl: f });
    expect((await st({ action: 'delete', url: 'http://x.example/a.png' }, who)).statusCode).toBe(400);
    const r = await st({ action: 'delete', url: 'https://cdn.example.com/a.png', user_key: 'user_victim' }, who);
    expect(r.statusCode).toBe(200);
    expect(f.mock.calls[0][1].headers['x-user-key']).toBe('user_owner');
  });
  it('refuses without a signed-in key, unknown actions, and missing config', async () => {
    const st = createHistoryStudio({ env, fetchImpl: vi.fn() });
    expect((await st({ action: 'list' }, { userId: 'byok' })).statusCode).toBe(401);
    expect((await st({ action: 'save' }, who)).statusCode).toBe(400);
    expect((await createHistoryStudio({ env: {}, fetchImpl: vi.fn() })({ action: 'list' }, who)).statusCode).toBe(503);
  });
  it('classifies list as read and delete as destructive; tools exist with matching risk', () => {
    expect(HISTORY_ACTIONS).toEqual({ list: 'read', delete: 'destructive' });
    expect(classifyRequest('/studio/history', 'POST', { action: 'delete' }).risk).toBe('destructive');
    expect(customTools.find((t) => t.name === 'history_delete').risk).toBe('destructive');
    expect(customTools.find((t) => t.name === 'history_list')).toBeTruthy();
  });
});
