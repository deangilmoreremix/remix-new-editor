// MCP client probe against the running patched backend: tools/list, then calls through /mcp/<apiKey> with a privileged (owner) key and a
// read-only (viewer) key. usage: node mcp-probe.cjs <outFile> <port> <ownerKey> <viewerKey>
const fs = require('fs'); const [outFile, port, KEY_RW, KEY_RO] = process.argv.slice(2);
const session = (key) => { let sid = null, n = 0; const url = `http://127.0.0.1:${port}/mcp/${key}`;
  const rpc = async (method, params, notify = false) => {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(sid ? { 'mcp-session-id': sid } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', method, params, ...(notify ? {} : { id: ++n }) }) });
    const s = r.headers.get('mcp-session-id'); if (s) sid = s; const t = await r.text(); let j = null;
    try { j = JSON.parse(t); } catch { const m = t.match(/data: (.*)/); if (m) try { j = JSON.parse(m[1]); } catch {} }
    return { http: r.status, json: j };
  };
  return { rpc, init: async () => { const i = await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'bundle-proof', version: '1' } }); await rpc('notifications/initialized', {}, true); return i; } };
};
const brief = (r) => { const res = r.json?.result; const txt = res?.content?.[0]?.text; return { http: r.http, isError: res?.isError ?? null, error: r.json?.error?.message?.slice(0, 200), text: txt ? txt.slice(0, 400) : null }; };
const CALLS = [
  ['readProfiles', 'smartvideoBusinessProfileList', {}],
  ['readJobStatus', 'smartvideoMuapiJobStatus', { jobId: 'job_1' }],
  ['freePlan', 'smartvideoBulkGenerationPlan', { mode: 'free', rowKeys: ['r1', 'r2'] }],
  ['writeCampaign', 'smartvideoCampaignCreate', { name: 'Bundle proof campaign' }],
  ['paidGenerate', 'smartvideoMuapiGenerate', { kind: 'image', model: 'stub-model', prompt: 'a candle' }],
  ['publishAttempt', 'smartvideoPostmillPublish', { draftId: 'draft_1', integrationIds: ['int_1'] }],
];
(async () => {
  const out = {};
  for (const [label, key] of [['owner', KEY_RW], ['viewer', KEY_RO]]) {
    const s = session(key); await s.init();
    const tl = await s.rpc('tools/list', {}); const tools = tl.json?.result?.tools ?? [];
    const names = tools.map((t) => t.name).sort();
    out[label] = { toolCount: names.length, smartvideoTools: names.filter((x) => x.startsWith('smartvideo')), annotations: Object.fromEntries(tools.filter((t) => t.name.startsWith('smartvideo')).map((t) => [t.name, { readOnlyHint: t.annotations?.readOnlyHint ?? null, sideEffect: t.annotations?.smartvideoSideEffect ?? null }])), calls: {} };
    for (const [l, name, args] of CALLS) out[label].calls[l] = brief(await s.rpc('tools/call', { name, arguments: args }));
    out[label].allNames = names;
  }
  fs.writeFileSync(outFile, JSON.stringify(out, null, 1)); console.log(JSON.stringify(out, (k, v) => (k === 'allNames' ? undefined : v), 1));
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
