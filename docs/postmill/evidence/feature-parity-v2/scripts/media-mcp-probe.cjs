// /media-mcp probe (Bearer API key, streamable HTTP). usage: PM_BASE=http://127.0.0.1:3000 node media-mcp-probe.cjs <label> <outDir>
const fs = require('fs'), path = require('path');
const [label, outDir] = process.argv.slice(2); const KEY = 'pm_local_parity_key_0123456789abcdef0123'; const BASE = process.env.PM_BASE || 'http://127.0.0.1:3000';
let sid = null, n = 0;
const rpc = async (url, method, params, notify = false) => {
  const r = await fetch(BASE + url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${KEY}`, ...(sid ? { 'mcp-session-id': sid } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', method, params, ...(notify ? {} : { id: ++n }) }) });
  const s = r.headers.get('mcp-session-id'); if (s) sid = s; const t = await r.text(); let j = null;
  try { j = JSON.parse(t); } catch { const m = t.match(/data: (.*)/); if (m) try { j = JSON.parse(m[1]); } catch {} }
  return { status: r.status, json: j, raw: j ? undefined : t.slice(0, 200) };
};
(async () => {
  const out = { url: '/media-mcp' };
  out.initialize = await rpc('/media-mcp', 'initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'parity', version: '1' } });
  await rpc('/media-mcp', 'notifications/initialized', {}, true);
  const tl = await rpc('/media-mcp', 'tools/list', {}); out.toolsListStatus = tl.status; out.tools = tl.json?.result?.tools ?? null; out.toolNames = Array.isArray(out.tools) ? out.tools.map((t) => t.name).sort() : null; out.raw = tl.raw;
  const noKey = await fetch(BASE + '/media-mcp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); out.noKeyStatus = noKey.status;
  fs.writeFileSync(path.join(outDir, `media-mcp-${label}.json`), JSON.stringify(out, null, 1)); console.log('media-mcp', tl.status, out.toolNames?.length, 'noKey', out.noKeyStatus);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
