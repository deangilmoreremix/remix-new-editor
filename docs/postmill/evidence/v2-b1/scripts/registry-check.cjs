// Boots the built backend's AppModule WITHOUT a listener and lists what it registers: Inngest functions (id + triggers) and the provider registry.
// usage: node registry-check.cjs <treeDir> <label> <outFile>   (the tree needs a throwaway .env; env such as SMARTVIDEO_SCALE_TO_ZERO comes from the caller)
// Nothing is executed: no function body runs, no provider is called.
const fs = require('fs'); const path = require('path'); const { createRequire } = require('module');
const [tree, label, outFile] = process.argv.slice(2);
const be = path.join(path.resolve(tree), 'apps/backend');
for (const line of fs.readFileSync(path.join(path.resolve(tree), '.env'), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
process.env.TZ = 'UTC'; process.chdir(be);
const reqBe = createRequire(path.join(be, 'package.json'));
const dist = path.join(be, 'dist/apps/backend/src');
require(path.join(dist, 'register-provider-paths.js'));
(async () => {
  const { NestFactory } = reqBe('@nestjs/core');
  const { AppModule } = require(path.join(dist, 'app.module.js'));
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false, rawBody: true });
  await app.init();
  const res = { label, env: Object.fromEntries(['SMARTVIDEO_SCALE_TO_ZERO', 'SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS', 'SMARTVIDEO_CALENDAR_SHARE', 'USE_INNGEST'].map((k) => [k, process.env[k] ?? null])) };
  const inst = app.getHttpAdapter().getInstance();
  const routes = []; const walk = (stack) => { for (const l of stack || []) { if (l.route) for (const m of Object.keys(l.route.methods || {})) routes.push(`${m.toUpperCase()} ${l.route.path}`); else if (l.handle && l.handle.stack) walk(l.handle.stack); } };
  walk((inst.router || inst._router).stack);
  res.routeCount = new Set(routes).size;
  res.calendarShareRoutes = [...new Set(routes)].filter((r) => /calendar-share/.test(r)).sort();
  const tok = require(path.join(be, 'dist/libraries/nestjs-libraries/src/providers/provider-kernel.token.js')).PROVIDER_KERNEL;
  res.providers = app.get(tok, { strict: false }).listManifests().map((m) => `${m.domain}/${m.providerId}@${m.version}`).sort();
  const { InngestService } = require(path.join(be, 'dist/libraries/nestjs-libraries/src/inngest/inngest.service.js'));
  res.inngest = app.get(InngestService, { strict: false }).getFunctions().map((f) => {
    let cfg; try { cfg = f.getConfig({ baseUrl: new URL('http://x.test'), appPrefix: 'p' }); cfg = Array.isArray(cfg) ? cfg[0] : cfg; } catch (e) { cfg = {}; }
    const id = String(f.opts?.id ?? (typeof f.id === 'function' ? f.id() : f.id));
    return { id, triggers: (cfg?.triggers ?? f.opts?.triggers ?? []).map((t) => (t.cron ? { cron: t.cron } : { event: t.event ?? t.name ?? JSON.stringify(t) })) };
  }).sort((a, b) => a.id.localeCompare(b.id));
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(res, null, 1));
  console.log(label, 'inngest', res.inngest.length, 'providers', res.providers.length, 'routes', res.routeCount);
  await app.close(); process.exit(0);
})().catch((e) => { console.error('FAILED', e.stack || e); process.exit(1); });
