// MCP client probe against the running backend (:3000) via /mcp/<local test API key> (streamable HTTP, JSON responses).
// usage: node mcp-probe.cjs <label> <outDir>.  Lists tools (+schemas as exposed by the MCP server) and calls read-only tools with minimal args.
const fs = require('fs'); const path = require('path');
const [label, outDir] = process.argv.slice(2); const KEY = 'pm_local_parity_key_0123456789abcdef0123'; const URL_ = `${process.env.PM_BASE || 'http://127.0.0.1:3000'}/mcp/${KEY}`;
let sid = null, n = 0;
const rpc = async (method, params, notify = false) => {
  const body = { jsonrpc: '2.0', method, params, ...(notify ? {} : { id: ++n }) };
  const r = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(sid ? { 'mcp-session-id': sid } : {}) }, body: JSON.stringify(body) });
  const s = r.headers.get('mcp-session-id'); if (s) sid = s; const t = await r.text(); let j = null;
  try { j = JSON.parse(t); } catch { const m = t.match(/data: (.*)/); if (m) try { j = JSON.parse(m[1]); } catch {} }
  return { status: r.status, json: j, raw: j ? undefined : t.slice(0, 200) };
};
const shape = (v, d = 0) => { if (v === null) return 'null'; if (Array.isArray(v)) return v.length ? ['[]', shape(v[0], d + 1)] : ['<empty>']; if (typeof v === 'object') { if (d > 4) return '{...}'; const o = {}; for (const k of Object.keys(v).sort()) o[k] = shape(v[k], d + 1); return o; } return typeof v; };
(async () => {
  const out = {};
  out.initialize = await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'parity', version: '1' } });
  await rpc('notifications/initialized', {}, true);
  const tl = await rpc('tools/list', {}); out.toolsList = tl.json?.result?.tools ?? tl; 
  out.toolNames = Array.isArray(out.toolsList) ? out.toolsList.map((t) => t.name).sort() : null;
  const calls = { integrationList: {}, integrationSchema: { isPremium: false, platform: 'bluesky' }, integrationSchema_x: { isPremium: false, platform: 'x' }, integrationSchema_youtube: { isPremium: false, platform: 'youtube' }, listPosts: { startDate: '2026-01-01T00:00:00Z', endDate: '2026-12-31T00:00:00Z' }, listMediaProviders: {}, listMediaModels: { provider: 'openai', operation: 'image' }, analyticsOverview: { from: '2026-01-01', to: '2026-12-31' }, bestTime: {}, recommendations: {}, watchlist: {}, commentsInbox: {}, filesSearch: { query: 'a' }, brandProfile: {}, campaignDashboard: { id: '00000000-0000-4000-8000-000000000001' }, mediaJobStatus: { jobId: '00000000-0000-4000-8000-000000000001' }, getPost: { id: '00000000-0000-4000-8000-000000000001' }, ragSearch: { query: 'x' }, brandMemorySearch: { query: 'x' }, analyticsPost: { postId: '00000000-0000-4000-8000-000000000001' } };
  out.calls = {};
  for (const [name, args] of Object.entries(calls)) {
    const base = name.replace(/_.*$/, ''); const real = (out.toolNames || []).find((x) => x === base);
    if (!real) { out.calls[name] = { skipped: 'not in MCP tools/list' }; continue; }
    const r = await rpc('tools/call', { name: real, arguments: args });
    const res = r.json?.result; const txt = res?.content?.[0]?.text; let parsed = null; try { parsed = JSON.parse(txt); } catch {}
    out.calls[name] = { http: r.status, isError: res?.isError ?? null, error: r.json?.error?.message?.slice(0, 160), shape: parsed ? shape(parsed) : (txt ? `<text ${txt.slice(0, 120).replace(/\d{4}-\d\d-\d\d[T ][\d:.]+Z?/g, '<ts>')}>` : null), count: parsed?.count };
  }
  fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(path.join(outDir, `mcp-${label}.json`), JSON.stringify(out, null, 1));
  console.log('mcp tools', out.toolNames?.length, 'calls', Object.keys(out.calls).length);
})().catch((e) => { console.error('MCP FAIL', e); process.exit(1); });
