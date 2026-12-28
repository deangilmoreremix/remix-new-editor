// Generation history for the MCP: the signed-in account's own history table (public.smartvideo_generations), the same one the
// app's Library reads (src/lib/accountHistory.js). The gateway uses its service-role client, so every query is filtered to the
// key owner's id here; that id always comes from the verified MCP key, never from the request. Only list and delete are offered;
// saving is done by the generation tools themselves. (The older `generation-history` edge function is not used: it needs a JWT,
// identifies callers by a bare string, and has no delete action.)
import { createClient } from '@supabase/supabase-js';

export const HISTORY_ACTIONS = { list: 'read', delete: 'destructive' };
const TABLE = 'smartvideo_generations';
const reply = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const err = (statusCode, message) => reply(statusCode, { error: { message } });

const defaultDb = (env) => (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } })
  : null);

export function createHistoryStudio({ env = process.env, db = defaultDb } = {}) {
  return async function historyStudio(body, who) {
    if (!who?.userId || who.userId === 'byok') return err(401, 'This needs a signed-in SmartVid MCP key.');
    const action = String(body?.action || '');
    if (!Object.hasOwn(HISTORY_ACTIONS, action)) return err(400, 'Unknown action.');
    const client = typeof db === 'function' ? db(env) : db;
    if (!client) return err(503, 'History is not configured on this deployment.');
    try {
      if (action === 'list') {
        const limit = Math.min(Math.max(parseInt(body?.limit, 10) || 50, 1), 200);
        let q = client.from(TABLE).select('url,prompt,model,studio,type,created_at').eq('clerk_user_id', who.userId);
        if (body?.studio) q = q.eq('studio', String(body.studio).slice(0, 40));
        const { data, error } = await q.order('created_at', { ascending: false }).limit(limit);
        if (error) return err(502, 'Could not read your history right now.');
        const items = (data || []).map((r) => ({ url: r.url, prompt: r.prompt, model: r.model, studio: r.studio, type: r.type, created_at: r.created_at }));
        return reply(200, { items, count: items.length });
      }
      const url = String(body?.url || '');
      if (!/^https:\/\/\S{4,2000}$/.test(url)) return err(400, 'Give the https link of the item to remove from history.');
      const { data, error } = await client.from(TABLE).delete().eq('clerk_user_id', who.userId).eq('url', url).select('url');
      if (error) return err(502, 'Could not remove that item right now.');
      if (!data?.length) return err(404, 'That link is not in your history.');
      return reply(200, { ok: true, removed: data.length });
    } catch {
      return err(502, 'History is unreachable right now.');
    }
  };
}
