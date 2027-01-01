// Runtime probe of ONE running backend for findings F2, F3, F4. No LLM, no outbound call. usage: PM_BASE=http://127.0.0.1:3200 node runtime16.cjs <treeDir> <label> <outDir> [path/to/openapi.yml]
const fs = require('fs'); const path = require('path'); const { createRequire } = require('module');
const [tree, label, outDir, openapiFile] = process.argv.slice(2); const BASE = process.env.PM_BASE || 'http://127.0.0.1:3200';
const KEY = 'pm_local_parity_key_0123456789abcdef0123'; // local throwaway fixture key (seeded into the scratch DB only)
const env = fs.readFileSync(path.join(tree, '.env'), 'utf8'); const secret = env.match(/^JWT_SECRET=(.*)$/m)[1].replace(/^["']|["']$/g, '');
const jwt = createRequire(path.join(tree, 'apps/backend/package.json'))('jsonwebtoken');
const token = jwt.sign({ id: '3135cc02-6cd6-43d0-a1d8-f2e20a8537bc' }, secret, { expiresIn: '1d' });
const mcp = async (url, headers) => {
  let sid = null, n = 0;
  const rpc = async (method, params, notify = false) => {
    const r = await fetch(BASE + url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers, ...(sid ? { 'mcp-session-id': sid } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', method, params, ...(notify ? {} : { id: ++n }) }) });
    const s = r.headers.get('mcp-session-id'); if (s) sid = s; const t = await r.text(); let j = null;
    try { j = JSON.parse(t); } catch { const m = t.match(/data: (.*)/); if (m) try { j = JSON.parse(m[1]); } catch {} }
    return { status: r.status, json: j };
  };
  const i = await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'parity', version: '1' } });
  return { status: i.status, serverInfo: i.json?.result?.serverInfo ?? null };
};
(async () => {
  const out = { label, base: BASE };
  out.mcp = await mcp(`/mcp/${KEY}`, {});
  out.mediaMcp = await mcp('/media-mcp', { Authorization: `Bearer ${KEY}` });
  const pub = await fetch(BASE + '/public/v1/integrations', { headers: { Authorization: KEY } }); const pj = pub.ok ? await pub.json() : null;
  out.publicIntegrations = { status: pub.status, identifiers: pj ? pj.map((i) => i.identifier).sort() : null, count: pj ? pj.length : null, keys: pj && pj[0] ? Object.keys(pj[0]).sort() : null };
  const ls = await fetch(BASE + '/integrations/list', { headers: { auth: token, Cookie: `auth=${token}` } }); const lj = ls.ok ? await ls.json() : null;
  out.internalList = { status: ls.status, identifiers: lj ? lj.integrations.map((i) => i.identifier).sort() : null };
  out.listsAgree = !!(pj && lj) && JSON.stringify(out.publicIntegrations.identifiers) === JSON.stringify(out.internalList.identifiers);
  const dj = await fetch(BASE + '/docs-json'); out.docsJson = { status: dj.status };
  if (dj.ok) {
    const d = await dj.json(); const ops = new Set(); for (const [p, v] of Object.entries(d.paths)) for (const m of Object.keys(v)) if (['get', 'post', 'put', 'delete', 'patch'].includes(m)) ops.add(`${m.toUpperCase()} ${p}`);
    out.docsJson.operations = ops.size; out.docsJson.smartvideo = [...ops].filter((o) => /smartvideo/.test(o)).sort();
    if (openapiFile) {
      const YAML = createRequire(path.join(tree, 'package.json'))('yaml'); const y = YAML.parse(fs.readFileSync(openapiFile, 'utf8')); const fops = new Set();
      for (const [p, v] of Object.entries(y.paths)) for (const m of Object.keys(v)) if (['get', 'post', 'put', 'delete', 'patch'].includes(m)) fops.add(`${m.toUpperCase()} ${p}`);
      out.openapiYml = { operations: fops.size, smartvideo: [...fops].filter((o) => /smartvideo/.test(o)).sort(), runtimeOnly: [...ops].filter((o) => !fops.has(o)).sort(), fileOnly: [...fops].filter((o) => !ops.has(o)).sort() };
    }
  }
  fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(path.join(outDir, `runtime16-${label}.json`), JSON.stringify(out, null, 1)); console.log(JSON.stringify(out, null, 1));
})();
