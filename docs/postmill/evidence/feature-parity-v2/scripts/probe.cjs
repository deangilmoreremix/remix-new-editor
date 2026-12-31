// Live HTTP probe of one running backend (:3000). usage: node probe.cjs <treeDir> <routesJson> <label> <outDir> [extraRoutesFromOtherTree...]
// For every route of the UNION route list: GET without auth and with the dev-only auth fixture; every non-GET with the fixture and an
// empty JSON body (and without auth). Records status, content-type and JSON KEY SHAPE (not values).
const fs = require('fs'); const path = require('path'); const { createRequire } = require('module');
const [tree, routesFile, label, outDir] = process.argv.slice(2);
const env = fs.readFileSync(path.join(tree, '.env'), 'utf8'); const secret = env.match(/^JWT_SECRET=(.*)$/m)[1].replace(/^["']|["']$/g, '');
const jwt = createRequire(path.join(tree, 'apps/backend/package.json'))('jsonwebtoken');
const token = jwt.sign({ id: '3135cc02-6cd6-43d0-a1d8-f2e20a8537bc' }, secret, { expiresIn: '1d' }); // dev-only fixture, local throwaway user + secret
const BASE = process.env.PM_BASE || 'http://127.0.0.1:3000'; const ID = '00000000-0000-4000-8000-000000000001';
const SKIP_MUT = /(logout|\/auth\/|\/copilot|\/mcp|public\/stream|\/stripe|\/payments|\/enterprise|\/admin\/|\/user\/me\/delete|\/user\/me$|\/user\/logout|delete-account|\/inngest|\/ai-designer)/;
const SKIP_GET = /(logout|\/copilot|\/mcp|public\/stream|\/inngest|\/ai-designer|\/integrations\/social\/[^/]+$)/;
const fill = (p) => p.replace(/:([A-Za-z_]+)(\([^)]*\))?\??/g, (m, n) => (/^(token|code|jobId|file|group|provider|integration|platform|identifier|name|key|type)$/i.test(n) ? 'x' : ID)).replace(/\{\*\w+\}|\*\w*/g, 'x');
const shape = (v, d = 0) => { if (v === null) return 'null'; if (Array.isArray(v)) { if (!v.length) return ['<empty>']; const u = {}; for (const e of v.slice(0, 3)) u[JSON.stringify(shape(e, d + 1))] = shape(e, d + 1); return ['[]', ...Object.values(u)]; } if (typeof v === 'object') { if (d > 5) return '{...}'; const o = {}; for (const k of Object.keys(v).sort()) o[k] = shape(v[k], d + 1); return o; } return typeof v; };
async function call(method, url, auth, body) {
  const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 10000);
  try {
    const h = { Accept: 'application/json' }; if (auth) { h.auth = token; h.Cookie = `auth=${token}`; } if (body !== undefined) h['Content-Type'] = 'application/json';
    const r = await fetch(BASE + url, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual', signal: ac.signal });
    const ct = (r.headers.get('content-type') || '').split(';')[0]; const text = await r.text(); let sh = null;
    if (ct.includes('json')) { try { sh = shape(JSON.parse(text)); } catch { sh = '<bad json>'; } } else sh = `<${ct || 'none'} ${text.length > 0 ? 'body' : 'empty'}>`;
    return { status: r.status, ct, shape: sh, loc: r.headers.get('location') ? 'redirect' : undefined };
  } catch (e) { return { status: 0, error: e.name === 'AbortError' ? 'timeout' : String(e.message).slice(0, 80) }; } finally { clearTimeout(to); }
}
(async () => {
  const routes = JSON.parse(fs.readFileSync(routesFile, 'utf8')).sort((a, b) => (a.startsWith('GET ') ? 0 : 1) - (b.startsWith('GET ') ? 0 : 1)); /* GETs first, mutations after */ const out = {}; let n = 0;
  for (const rt of routes) {
    const [method, p] = [rt.slice(0, rt.indexOf(' ')), rt.slice(rt.indexOf(' ') + 1)]; const url = fill(p);
    if (method === 'GET') { if (SKIP_GET.test(p)) { out[rt] = { skipped: 'excluded (stream/oauth-connect/mcp)' }; continue; } out[rt] = { noauth: await call('GET', url, false), auth: await call('GET', url, true) }; }
    else { if (SKIP_MUT.test(p)) { out[rt] = { skipped: 'excluded (destructive/auth/stream/payment)' }; continue; } out[rt] = { noauth: await call(method, url, false, {}), auth: await call(method, url, true, {}) }; }
    if (++n % 100 === 0) console.error(label, n, '/', routes.length);
  }
  fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(path.join(outDir, `probe-${label}.json`), JSON.stringify(out, null, 1));
  console.log('probed', Object.keys(out).length);
})();
