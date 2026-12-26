// Runs the REAL handlers of the restored Inngest functions of one built patched backend, against the local scratch database, with a recording step.
// No Inngest server, no network. Outbound connection attempts (http, https, net.connect to a non-local address, global fetch) are counted and must stay 0.
// usage: SMARTVIDEO_SCALE_TO_ZERO=1 node run-restored.cjs <treeDir> <outJson>
const fs = require('fs'); const path = require('path'); const { createRequire } = require('module');
const [tree, outFile] = process.argv.slice(2);
const be = path.join(tree, 'apps/backend');
for (const line of fs.readFileSync(path.join(tree, '.env'), 'utf8').split('\n')) { const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, ''); }
process.env.TZ = 'UTC'; process.chdir(be);
const outbound = [];
const net = require('net'); const origConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...a) { const o = a[0]; const host = typeof o === 'object' ? o.host : a[1]; const port = typeof o === 'object' ? o.port : o; if (host && !/^(127\.0\.0\.1|localhost|::1)$/.test(String(host)) && port) outbound.push(`${host}:${port}`); return origConnect.apply(this, a); };
const origFetch = global.fetch; global.fetch = (...a) => { outbound.push('fetch ' + String(a[0]).slice(0, 80)); return Promise.reject(new Error('blocked by run-restored')); };
const reqBe = createRequire(path.join(be, 'package.json'));
const dist = path.join(be, 'dist/apps/backend/src');
require(path.join(dist, 'register-provider-paths.js'));
const mkStep = () => { const rec = { steps: [], events: [], sleeps: [] };
  const step = { run: async (n, f) => { rec.steps.push(n); return f(); }, sendEvent: async (n, ev) => { rec.events.push(...[].concat(ev).map((e) => ({ name: e.name, data: e.data }))); return { ids: [] }; }, sleep: async (n, d) => { rec.sleeps.push(d); }, invoke: async () => ({}), waitForEvent: async () => null };
  return { step, rec }; };
(async () => {
  const { NestFactory } = reqBe('@nestjs/core');
  const { AppModule } = require(path.join(dist, 'app.module.js'));
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false, rawBody: true });
  await app.init();
  const { InngestService } = require(path.join(be, 'dist/libraries/nestjs-libraries/src/inngest/inngest.service.js'));
  const fns = app.get(InngestService, { strict: false }).getFunctions();
  const by = {}; for (const f of fns) by[String(f.opts?.id ?? (typeof f.id === 'function' ? f.id() : f.id))] = f;
  const handlerOf = (f) => f.fn ?? f.opts?.fn ?? f['#fn'] ?? Object.values(f).find((v) => typeof v === 'function');
  const { PrismaService } = require(path.join(be, 'dist/libraries/nestjs-libraries/src/database/prisma/prisma.service.js'));
  const prisma = app.get(PrismaService, { strict: false });
  const orgs = await prisma.organization.findMany({ select: { id: true } });
  const subsBefore = await prisma.subscription.count();
  const res = { env: { SMARTVIDEO_SCALE_TO_ZERO: process.env.SMARTVIDEO_SCALE_TO_ZERO ?? null, AGENT_DIGEST_ENABLED: process.env.AGENT_DIGEST_ENABLED ?? null }, orgs: orgs.length, subscriptionsBefore: subsBefore, functions: {} };
  const ids = ['analytics-collection', 'digest-email-daily', 'digest-email-weekly', 'agent-digest', 'payments-expire-canceled', 'payments-renewal-reminders', 'comments-collection', 'comms-matrix-sync'];
  for (const id of ids) {
    const f = by[id]; if (!f) { res.functions[id] = { registered: false }; continue; }
    const { step, rec } = mkStep(); const h = handlerOf(f); let out, err;
    const event = id === 'comments-collection' || id === 'comms-matrix-sync' ? { name: id === 'comments-collection' ? 'comments/sweep' : 'comms/matrix.sweep', data: { organizationId: orgs[0]?.id ?? 'none' } } : { name: 'inngest/scheduled.timer', data: {} };
    try { out = await h({ step, event, runId: 'local-run', attempt: 0 }); } catch (e) { err = String(e.message).slice(0, 300); }
    res.functions[id] = { registered: true, triggers: (() => { try { const c = f.getConfig({ baseUrl: new URL('http://x.test'), appPrefix: 'p' }); return (Array.isArray(c) ? c[0] : c).triggers; } catch { return null; } })(), result: out === undefined ? null : JSON.parse(JSON.stringify(out)), error: err ?? null, steps: rec.steps, eventsSent: rec.events.map((e) => e.name + ' ' + JSON.stringify(e.data)).slice(0, 12), eventCount: rec.events.length };
  }
  res.subscriptionsAfter = await prisma.subscription.count();
  res.outboundAttempts = outbound;
  fs.writeFileSync(outFile, JSON.stringify(res, null, 1)); console.log(JSON.stringify(res, null, 1).slice(0, 6000));
  await app.close(); process.exit(0);
})().catch((e) => { console.error('FAILED', e.stack || e); process.exit(1); });
