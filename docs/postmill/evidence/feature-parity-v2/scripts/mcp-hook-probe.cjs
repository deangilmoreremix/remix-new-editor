// MCP client probe against the running backend (:3000): lists tools and calls the two MOCK hook tools with a privileged and a read-only API key.
// usage: node mcp-hook-probe.cjs <outFile> <privilegedKey> <readOnlyKey>
const fs = require('fs'); const [outFile, KEY_RW, KEY_RO] = process.argv.slice(2);
const session = (key) => { let sid = null, n = 0; const url = `${process.env.PM_BASE || 'http://127.0.0.1:3000'}/mcp/${key}`;
  const rpc = async (method, params, notify = false) => {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(sid ? { 'mcp-session-id': sid } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', method, params, ...(notify ? {} : { id: ++n }) }) });
    const s = r.headers.get('mcp-session-id'); if (s) sid = s; const t = await r.text(); let j = null;
    try { j = JSON.parse(t); } catch { const m = t.match(/data: (.*)/); if (m) try { j = JSON.parse(m[1]); } catch {} }
    return { http: r.status, json: j };
  };
  return { rpc, init: async () => { const i = await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'hook-proof', version: '1' } }); await rpc('notifications/initialized', {}, true); return i; } };
};
const brief = (r) => { const res = r.json?.result; const txt = res?.content?.[0]?.text; return { http: r.http, isError: res?.isError ?? null, error: r.json?.error?.message?.slice(0, 160), text: txt ? txt.slice(0, 200) : null }; };
(async () => {
  const out = {};
  for (const [label, key] of [['privileged', KEY_RW], ['readOnly', KEY_RO]]) {
    const s = session(key); await s.init();
    const tl = await s.rpc('tools/list', {}); const names = (tl.json?.result?.tools ?? []).map((t) => t.name).sort();
    out[label] = { toolCount: names.length, hookToolsListed: names.filter((x) => x.startsWith('svMock')), annotations: Object.fromEntries((tl.json?.result?.tools ?? []).filter((t) => t.name.startsWith('svMock')).map((t) => [t.name, t.annotations ?? null])) };
    out[label].callRead = brief(await s.rpc('tools/call', { name: 'svMockRead', arguments: {} }));
    out[label].callWrite = brief(await s.rpc('tools/call', { name: 'svMockWrite', arguments: { title: 'hello' } }));
    out[label].allNames = names;
  }
  fs.writeFileSync(outFile, JSON.stringify(out, null, 1)); console.log(JSON.stringify({ privileged: { n: out.privileged.toolCount, hook: out.privileged.hookToolsListed, r: out.privileged.callRead, w: out.privileged.callWrite }, readOnly: { n: out.readOnly.toolCount, r: out.readOnly.callRead, w: out.readOnly.callWrite } }, null, 1));
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
