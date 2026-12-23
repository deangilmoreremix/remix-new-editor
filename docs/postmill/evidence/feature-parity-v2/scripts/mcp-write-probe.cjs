// MCP WRITE-tool probe over /mcp/<local key> (streamable HTTP): campaignCreate, integrationSchedulePostTool (type now / schedule / draft on the Bluesky fixture
// channel and the X fixture channel), reschedulePost, deletePost. Records the response shape and the resulting Post rows (state, releaseId) via psql.
// usage: PM_BASE=http://127.0.0.1:3000 node mcp-write-probe.cjs <label> <outDir> <dbName> <schema>
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const [label, outDir, DB, SCH] = process.argv.slice(2); const KEY = 'pm_local_parity_key_0123456789abcdef0123'; const BASE = process.env.PM_BASE || 'http://127.0.0.1:3000';
let sid = null, n = 0;
const rpc = async (method, params, notify = false) => {
  const r = await fetch(`${BASE}/mcp/${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(sid ? { 'mcp-session-id': sid } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', method, params, ...(notify ? {} : { id: ++n }) }) });
  const s = r.headers.get('mcp-session-id'); if (s) sid = s; const t = await r.text(); let j = null;
  try { j = JSON.parse(t); } catch { const m = t.match(/data: (.*)/); if (m) try { j = JSON.parse(m[1]); } catch {} }
  return { http: r.status, json: j };
};
const shape = (v, d = 0) => { if (v === null) return 'null'; if (Array.isArray(v)) return v.length ? ['[]', shape(v[0], d + 1)] : ['<empty>']; if (typeof v === 'object') { if (d > 4) return '{...}'; const o = {}; for (const k of Object.keys(v).sort()) o[k] = shape(v[k], d + 1); return o; } return typeof v; };
const call = async (name, args) => { const r = await rpc('tools/call', { name, arguments: args }); const res = r.json?.result; const txt = res?.content?.[0]?.text; let p = null; try { p = JSON.parse(txt); } catch {}
  return { http: r.http, isError: res?.isError ?? null, error: r.json?.error?.message?.slice(0, 200), shape: p ? shape(p) : (txt ? `<text ${txt.slice(0, 160).replace(/[a-z0-9]{20,}/g, '<id>')}>` : null), _raw: p }; };
const psql = (q) => execSync(`su postgres -c ${JSON.stringify(`psql -d ${DB} -At -F '|' -c ${JSON.stringify(q)}`)}`).toString().trim();
const posts = (q) => psql(`select state, coalesce("releaseId",''), "integrationId", left(regexp_replace(content,'<[^>]+>','','g'),30) from ${SCH}."Post" where content like '%mcp-write-probe%' and "deletedAt" is null order by content`);
(async () => {
  const out = { label };
  await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'parity-write', version: '1' } }); await rpc('notifications/initialized', {}, true);
  out.campaignCreate = await call('campaignCreate', { name: 'mcp-write-probe campaign' });
  const mk = (type, integrationId, text) => ({ socialPost: [{ integrationId, isPremium: false, date: '2027-02-01T10:00:00Z', shortLink: false, type, postsAndComments: [{ content: `<p>${text}</p>`, attachments: [] }], settings: [] }] });
  for (const [k, args] of Object.entries({ bluesky_now: mk('now', 'int-bluesky', 'mcp-write-probe now bsky'), bluesky_schedule: mk('schedule', 'int-bluesky', 'mcp-write-probe sched bsky'), bluesky_draft: mk('draft', 'int-bluesky', 'mcp-write-probe draft bsky'), x_schedule: mk('schedule', 'int-x', 'mcp-write-probe sched x') })) {
    out['schedule_' + k] = await call('integrationSchedulePostTool', args);
  }
  await new Promise((r) => setTimeout(r, 3000));
  out.postRowsAfterSchedule = posts();
  const lp = await call('listPosts', { startDate: '2027-01-01T00:00:00Z', endDate: '2027-12-31T00:00:00Z' }); out.listPosts = { http: lp.http, isError: lp.isError, shape: lp.shape, count: lp._raw?.count ?? lp._raw?.posts?.length };
  const grp = psql(`select "group" from ${SCH}."Post" where content like '%mcp-write-probe draft bsky%' limit 1`); out.deletePost = grp ? await call('deletePost', { group: grp }) : { skipped: 'no draft group' };
  out.postRowsAfterDelete = posts();
  for (const k of Object.keys(out)) if (out[k] && typeof out[k] === 'object') delete out[k]._raw;
  fs.writeFileSync(path.join(outDir, `mcp-write-${label}.json`), JSON.stringify(out, null, 1)); console.log(JSON.stringify({ rows: out.postRowsAfterSchedule, del: out.deletePost.shape }).slice(0, 600));
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
