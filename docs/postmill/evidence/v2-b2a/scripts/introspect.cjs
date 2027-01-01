// Runtime introspection of ONE built Postmill backend (tree = pristine upstream OR patched), no listener, no LLM calls.
// usage: node introspect.cjs <treeDir> <label> <outDir> [--supervisor-off]
// Boots the real Nest AppModule from apps/backend/dist (as main.ts does, minus listen), then dumps:
//   routes (express router stack), providers (ProviderKernel.listManifests), inngest functions (getConfig), agent logic
//   (LoadToolsService.loadTools + agent(), each specialist builder, instructions under several request contexts).
const fs = require('fs'); const path = require('path'); const { createRequire } = require('module');
const [tree, label, outDir] = process.argv.slice(2);
const supervisorOff = process.argv.includes('--supervisor-off');
const be = path.join(tree, 'apps/backend');
// env: tree .env (local throwaway), never printed
for (const line of fs.readFileSync(path.join(tree, '.env'), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
process.env.TZ = 'UTC'; process.chdir(be);
if (supervisorOff) process.env.AGENT_SUPERVISOR_ENABLED = 'false';
const reqBe = createRequire(path.join(be, 'package.json'));
const dist = path.join(be, 'dist/apps/backend/src');
require(path.join(dist, 'register-provider-paths.js'));
const nlReq = createRequire(path.join(tree, 'libraries/nestjs-libraries/package.json'));
const z = nlReq('zod');
const norm = (s) => (typeof s === 'string' ? s.replace(/Date \(UTC\): \d{4}-\d\d-\d\d \d\d:\d\d:\d\d/g, 'Date (UTC): <now>') : s);
const js = (schema) => { if (!schema) return null; try { return z.toJSONSchema(schema, { unrepresentable: 'any', io: 'input' }); } catch (e) { try { return z.toJSONSchema(schema, { unrepresentable: 'any' }); } catch (e2) { return { __error: String(e2.message).slice(0, 200) }; } } };
const mkCtx = (o) => ({ get: (k) => o[k], set() {}, has: (k) => k in o });
const ctxs = {
  plain: mkCtx({}),
  ui_user: mkCtx({ ui: 'true', access: JSON.stringify({ mode: 'user' }) }),
  mcp: mkCtx({ access: JSON.stringify({ mode: 'mcp', scopes: ['mcp:read', 'mcp:posts:write'] }) }),
  comms: mkCtx({ access: JSON.stringify({ mode: 'comms' }), thread: 't1' }),
  comms_pending: mkCtx({ access: JSON.stringify({ mode: 'comms' }), thread: 't1', pendingConfirmation: JSON.stringify({ toolId: 'schedulePostTool', summary: 'Schedule X' }) }),
  agui_view: mkCtx({ 'ag-ui': JSON.stringify({ context: [{ description: 'v', value: JSON.stringify({ view: 'calendar', calendarWeek: '2026-W50', visiblePostIds: ['a'], selectedCampaignId: 'c' }) }] }) }),
};
const instr = async (agent) => {
  const out = {};
  for (const [k, rc] of Object.entries(ctxs)) {
    try {
      let v = agent.getInstructions ? await agent.getInstructions({ requestContext: rc }) : agent.instructions;
      if (typeof v === 'function') v = await v({ requestContext: rc });
      out[k] = norm(typeof v === 'string' ? v : JSON.stringify(v));
    } catch (e) { out[k] = `__error: ${String(e.message).slice(0, 200)}`; }
  }
  return out;
};
const toolRow = (key, t) => ({
  key, id: t.id, description: norm(t.description), inputSchema: js(t.inputSchema), outputSchema: js(t.outputSchema),
  mcp: t.mcp ?? null, hasExecute: typeof t.execute === 'function', requestContextSchema: t.requestContextSchema ? js(t.requestContextSchema) : null,
});
(async () => {
  const { NestFactory } = reqBe('@nestjs/core');
  const { AppModule } = require(path.join(dist, 'app.module.js'));
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false, rawBody: true });
  await app.init();
  const res = { label, tree, env: { SMARTVIDEO_SCALE_TO_ZERO: process.env.SMARTVIDEO_SCALE_TO_ZERO ?? null, SMARTVIDEO_SSO: process.env.SMARTVIDEO_SSO ?? null, SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS: process.env.SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS ?? null, SMARTVIDEO_AGENT_TOOLS_MODULE: process.env.SMARTVIDEO_AGENT_TOOLS_MODULE ?? null, AGENT_SUPERVISOR_ENABLED: process.env.AGENT_SUPERVISOR_ENABLED ?? null } };
  // ---- routes
  const inst = app.getHttpAdapter().getInstance();
  const routes = [];
  const walk = (stack, prefix) => { for (const l of stack || []) { if (l.route) { for (const mth of Object.keys(l.route.methods || {})) routes.push(`${mth.toUpperCase()} ${prefix}${l.route.path}`); } else if (l.handle && l.handle.stack) walk(l.handle.stack, prefix); } };
  walk((inst.router || inst._router).stack, '');
  res.routes = [...new Set(routes)].sort();
  // ---- providers
  const providersMod = nlReq.resolve ? null : null;
  const kernelTok = require(path.join(be, 'dist/libraries/nestjs-libraries/src/providers/provider-kernel.token.js')).PROVIDER_KERNEL;
  const kernel = app.get(kernelTok, { strict: false });
  res.providers = kernel.listManifests().map((m) => `${m.domain}/${m.providerId}@${m.version}`).sort();
  // ---- inngest
  try {
    const { InngestService } = require(path.join(be, 'dist/libraries/nestjs-libraries/src/inngest/inngest.service.js'));
    const fns = app.get(InngestService, { strict: false }).getFunctions();
    res.inngest = fns.map((f) => { let cfg; try { cfg = f.getConfig({ baseUrl: new URL('http://x.test'), appPrefix: 'p' }); cfg = Array.isArray(cfg) ? cfg[0] : cfg; } catch (e) { cfg = { __error: String(e.message) }; }
      const id = String(f.opts?.id ?? (typeof f.id === 'function' ? f.id() : f.id)); return { id, triggers: cfg?.triggers ?? f.opts?.triggers ?? null, concurrency: cfg?.concurrency ?? null, rateLimit: cfg?.rateLimit ?? null, retries: cfg?.steps?.step?.retries ?? null }; }).sort((a, b) => a.id.localeCompare(b.id));
  } catch (e) { res.inngest = { __error: String(e.stack).slice(0, 600) }; }
  // ---- agent logic
  const ldir = path.join(be, 'dist/libraries/nestjs-libraries/src/chat');
  const { LoadToolsService } = require(path.join(ldir, 'load.tools.service.js'));
  const lts = app.get(LoadToolsService, { strict: false });
  const tools = await lts.loadTools();
  res.agentLogic = { toolKeys: Object.keys(tools).sort(), tools: Object.keys(tools).sort().map((k) => toolRow(k, tools[k])) };
  const names = (a) => { try { return Object.keys(a.listTools ? a.listTools() : a.tools || {}); } catch { return Object.keys(a.tools || {}); } };
  const agentRow = async (a) => ({ id: a.id, name: a.name, description: a.description ?? (a.getDescription ? a.getDescription() : null), toolKeys: Object.keys((a.listTools ? await a.listTools({ requestContext: ctxs.ui_user }) : a.tools) ?? {}).sort(), hasModelFn: typeof a.model, hasMemory: !!a.memory, instructions: await instr(a) });
  const sup = await lts.agent();
  res.agentLogic.top = await agentRow(sup);
  res.agentLogic.supervisorEnabled = process.env.AGENT_SUPERVISOR_ENABLED !== 'false';
  const sub = sup.agents ?? (sup.listAgents ? await sup.listAgents() : {});
  res.agentLogic.subagentKeys = Object.keys(sub || {}).sort();
  res.agentLogic.specialists = {};
  for (const [k, a] of Object.entries(sub || {})) res.agentLogic.specialists[k] = await agentRow(a);
  const consts = {};
  for (const f of ['content', 'media', 'analytics', 'ops']) { try { const m = require(path.join(ldir, `agents/${f}.agent.js`)); for (const [n, v] of Object.entries(m)) if (Array.isArray(v)) consts[n] = v; } catch {} }
  res.agentLogic.toolNameConstants = consts;
  res.agentLogic.supervisorToolNames = require(path.join(ldir, 'load.tools.service.js')).SUPERVISOR_TOOL_NAMES;
  // firewall + comms gate wiring evidence (real classes, real wrap): is every non-readOnly tool parked in comms mode, is every tool firewalled
  try {
    const gateSrc = fs.readFileSync(path.join(tree, 'libraries/nestjs-libraries/src/chat/tools/comms-confirmation.gate.ts'), 'utf8');
    const fwSrc = fs.readFileSync(path.join(tree, 'libraries/nestjs-libraries/src/ai/governance/tool-firewall.service.ts'), 'utf8');
    const sha = (s) => require('crypto').createHash('sha256').update(s).digest('hex');
    res.agentLogic.guards = { gateSourceSha256: sha(gateSrc), firewallSourceSha256: sha(fwSrc),
      outwardTools: Object.entries(tools).filter(([k, t]) => !(t?.mcp?.annotations?.readOnlyHint === true)).map(([k]) => k).sort(),
      readOnlyTools: Object.entries(tools).filter(([k, t]) => t?.mcp?.annotations?.readOnlyHint === true).map(([k]) => k).sort() };
    const fw = app.get(require(path.join(be, 'dist/libraries/nestjs-libraries/src/ai/governance/tool-firewall.service.js')).ToolFirewallService, { strict: false });
    res.agentLogic.guards.firewallDefaults = { clean: fw.check('x', { a: 1 }), ctrl: fw.check('x', 'a\u0000b'), big: fw.check('x', 'a'.repeat(300000)), opts: Object.fromEntries(Object.entries(fw._options || {}).map(([k, v]) => [k, v instanceof Array ? v.map(String) : v])) };
  } catch (e) { res.agentLogic.guards = { __error: String(e.message) }; }
  // ---- MCP scopes (exposed tool list == loadTools keys; annotations above)
  res.mcp = { exposedTools: Object.keys(tools).sort(), mcpAgents: ['postmill', ...Object.keys(sub || {}).sort()] };
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, `introspect-${label}.json`), JSON.stringify(res, null, 1));
  console.log('wrote', label, 'routes', res.routes.length, 'providers', res.providers.length, 'inngest', Array.isArray(res.inngest) ? res.inngest.length : res.inngest, 'tools', res.agentLogic.toolKeys.length);
  await app.close(); process.exit(0);
})().catch((e) => { console.error('FAILED', e.stack || e); process.exit(1); });
