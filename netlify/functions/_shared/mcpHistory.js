// Generation history for the MCP: the same Supabase function the app's generationHistory.js uses, called with the key
// owner's own id (the app also keys history by the signed-in user id). Only list and delete are offered; saving is done by
// the generation tools themselves. The owner id always comes from the verified MCP key, never from the request.
export const HISTORY_ACTIONS = { list: 'read', delete: 'destructive' };
const reply = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const err = (statusCode, message) => reply(statusCode, { error: { message } });

export function createHistoryStudio({ env = process.env, fetchImpl = (...a) => fetch(...a) } = {}) {
  const base = () => String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  return async function historyStudio(body, who) {
    if (!who?.userId || who.userId === 'byok') return err(401, 'This needs a signed-in SmartVid MCP key.');
    const action = String(body?.action || '');
    if (!Object.hasOwn(HISTORY_ACTIONS, action)) return err(400, 'Unknown action.');
    const root = base();
    if (!root) return err(503, 'History is not configured on this deployment.');
    const fn = `${root}/functions/v1/generation-history`;
    try {
      if (action === 'list') {
        const res = await fetchImpl(`${fn}?action=list&user_key=${encodeURIComponent(who.userId)}`, { headers: { Accept: 'application/json' } });
        if (!res.ok) return err(502, 'Could not read your history right now.');
        const rows = (await res.json())?.data;
        const limit = Math.min(Math.max(parseInt(body?.limit, 10) || 50, 1), 200);
        const studio = body?.studio ? String(body.studio) : null;
        const items = (Array.isArray(rows) ? rows : [])
          .filter((r) => !studio || r.studio_type === studio)
          .slice(0, limit)
          .map((r) => ({ url: r.output_url, prompt: r.prompt, model: r.model_name, studio: r.studio_type, type: r.generation_type, created_at: r.created_at }));
        return reply(200, { items, count: items.length });
      }
      const url = String(body?.url || '');
      if (!/^https:\/\/\S{4,2000}$/.test(url)) return err(400, 'Give the https link of the item to remove from history.');
      const res = await fetchImpl(`${fn}?action=delete&user_key=${encodeURIComponent(who.userId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user-key': who.userId },
        body: JSON.stringify({ url }),
      });
      return res.ok ? reply(200, { ok: true }) : err(502, 'Could not remove that item right now.');
    } catch {
      return err(502, 'History is unreachable right now.');
    }
  };
}
