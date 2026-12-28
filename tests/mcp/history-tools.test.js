// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createHistoryStudio, HISTORY_ACTIONS } from '../../netlify/functions/_shared/mcpHistory.js';
import { classifyRequest } from '../../netlify/functions/mcp-gateway.js';
import { customTools } from '../../mcp/tools.js';

const env = {};
const who = { userId: 'user_owner' };
const rows = [
  { url: 'https://cdn.example.com/a.png', prompt: 'a', model: 'm', studio: 'image', type: 'image', created_at: 't1' },
  { url: 'https://cdn.example.com/b.mp4', prompt: 'b', model: 'v', studio: 'video', type: 'video', created_at: 't2' },
];
// A fake query builder that records the filters and applies the owner and studio filters to a shared table.
function fakeDb(table = rows.map((r) => ({ ...r, clerk_user_id: 'user_owner' })).concat([{ url: 'https://cdn.example.com/x.png', prompt: 'x', model: 'm', studio: 'image', type: 'image', created_at: 't0', clerk_user_id: 'user_victim' }])) {
  const log = [];
  const from = () => {
    const f = []; let del = false;
    const b = {
      select() { return b; }, order() { return b; }, limit() { return b; },
      delete() { del = true; return b; },
      eq(k, v) { f.push([k, v]); log.push([k, v]); return b; },
      then(res) {
        const hit = table.filter((r) => f.every(([k, v]) => r[k] === v));
        if (del) for (const r of hit) table.splice(table.indexOf(r), 1);
        return Promise.resolve({ data: hit, error: null }).then(res);
      },
    };
    return b;
  };
  return { db: { from }, log, table };
}

describe('history studio', () => {
  it('lists only the key owner\'s history, mapped and filterable', async () => {
    const { db, log } = fakeDb();
    const r = await createHistoryStudio({ env, db })({ action: 'list', studio: 'video', clerk_user_id: 'user_victim', user_key: 'user_victim' }, who);
    expect(JSON.parse(r.body).items).toEqual([{ url: rows[1].url, prompt: 'b', model: 'v', studio: 'video', type: 'video', created_at: 't2' }]);
    expect(log).toContainEqual(['clerk_user_id', 'user_owner']);
    expect(log.some(([, v]) => v === 'user_victim')).toBe(false);
  });
  it('deletes only the owner\'s own row, only https links, and says when nothing matched', async () => {
    const { db, table } = fakeDb();
    const st = createHistoryStudio({ env, db });
    expect((await st({ action: 'delete', url: 'http://x.example/a.png' }, who)).statusCode).toBe(400);
    // The victim's link is not removable by this owner.
    expect((await st({ action: 'delete', url: 'https://cdn.example.com/x.png' }, who)).statusCode).toBe(404);
    expect(table.some((r) => r.url === 'https://cdn.example.com/x.png')).toBe(true);
    const r = await st({ action: 'delete', url: 'https://cdn.example.com/a.png' }, who);
    expect(r.statusCode).toBe(200);
    expect(JSON.parse(r.body).removed).toBe(1);
    expect(table.some((r2) => r2.url === 'https://cdn.example.com/a.png')).toBe(false);
  });
  it('refuses without a signed-in key, unknown actions, and missing config', async () => {
    const st = createHistoryStudio({ env, db: fakeDb().db });
    expect((await st({ action: 'list' }, { userId: 'byok' })).statusCode).toBe(401);
    expect((await st({ action: 'save' }, who)).statusCode).toBe(400);
    expect((await createHistoryStudio({ env: {} })({ action: 'list' }, who)).statusCode).toBe(503);
  });
  it('classifies list as read and delete as destructive; tools exist with matching risk', () => {
    expect(HISTORY_ACTIONS).toEqual({ list: 'read', delete: 'destructive' });
    expect(classifyRequest('/studio/history', 'POST', { action: 'delete' }).risk).toBe('destructive');
    expect(customTools.find((t) => t.name === 'history_delete').risk).toBe('destructive');
    expect(customTools.find((t) => t.name === 'history_list')).toBeTruthy();
  });
});
