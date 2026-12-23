// Boots the REAL patched AppModule (no listener, no LLM) with SMARTVIDEO_AGENT_TOOLS_MODULE = the STUB bundle, then drives the tools through
// the REAL LoadToolsService.loadTools() chain (comms gate outside, firewall inside, the hook's checkAuth + requireToolPermission, the
// bundle's own guard) the way the web agent and the approve route do:
//   - a read tool runs; a write tool is PARKED (Redis record), the stub adapter is not touched; it runs once after the approve step
//   - the approve step is what CopilotController.confirmAgentAction does: gate.claimUiPending + gate.executeConfirmed with ui=false
//   - a paid tool is parked, and after approval is still blocked without a SpendAuthorization; a valid one runs once; over the cap refuses
// usage: node gate-proof.cjs <patchedTree> <outFile>
const fs = require('fs'); const path = require('path'); const { createRequire } = require('module');
const [tree, outFile] = process.argv.slice(2);
const be = path.join(tree, 'apps/backend');
for (const line of fs.readFileSync(path.join(tree, '.env'), 'utf8').split('\n')) { const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, ''); }
process.env.TZ = 'UTC'; process.chdir(be);
process.env.DATABASE_URL = process.env.DATABASE_URL.replace(/(:5432\/)pm_[a-z_]+/, '$1pm_bundle_run');
process.env.REDIS_URL = 'redis://127.0.0.1:6390/7';
const reqBe = createRequire(path.join(be, 'package.json'));
const dist = path.join(be, 'dist/apps/backend/src');
require(path.join(dist, 'register-provider-paths.js'));
const chat = path.join(be, 'dist/libraries/nestjs-libraries/src/chat');
const ORG_A = { id: '9f1c0a54-0000-4000-8000-0000000000a1', name: 'Org A' }; const ORG_B = { id: '11111111-0000-4000-8000-0000000000b2', name: 'Org B' };
const USER = { id: '3135cc02-6cd6-43d0-a1d8-f2e20a8537bc' };
const EDITOR = ['media:read', 'posts:read', 'brands:read', 'channels:read', 'media:create', 'posts:create', 'posts:update'];
const VIEWER = ['media:read', 'posts:read', 'brands:read', 'channels:read'];
const mkCtx = (o) => { const m = new Map(Object.entries(o)); return { requestContext: { get: (k) => m.get(k), set: (k, v) => m.set(k, v), has: (k) => m.has(k) } }; };
const uiCtx = (org, permissions, extra = {}) => mkCtx({ organization: JSON.stringify(org), user: JSON.stringify(USER), ui: 'true', access: JSON.stringify({ mode: 'user', role: 'ADMIN', permissions }), ...extra });
const short = (v) => JSON.parse(JSON.stringify(v, (k, x) => (typeof x === 'string' && x.length > 220 ? x.slice(0, 220) + '...' : x)));
(async () => {
  const { NestFactory } = reqBe('@nestjs/core');
  const { AppModule } = require(path.join(dist, 'app.module.js'));
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false, rawBody: true });
  await app.init();
  const { LoadToolsService } = require(path.join(chat, 'load.tools.service.js'));
  const { CommsConfirmationGate } = require(path.join(chat, 'tools/comms-confirmation.gate.js'));
  const lts = app.get(LoadToolsService, { strict: false }); const gate = app.get(CommsConfirmationGate, { strict: false });
  const tools = await lts.loadTools();
  const stub = globalThis.__svStub; const count = (port) => stub.calls.filter((c) => c.port === port).length;
  const out = { steps: [] }; const step = (name, data) => { out.steps.push({ step: name, ...data }); console.log('STEP', name, JSON.stringify(short(data)).slice(0, 600)); };
  const svNames = Object.keys(tools).filter((k) => k.startsWith('smartvideo')).sort();
  step('registered', { totalTools: Object.keys(tools).length, smartvideoTools: svNames, anyPublishTool: svNames.some((n) => /publish|schedule|autopost/i.test(n)) });

  // 1. read tool through the full chain
  const r1 = await tools.smartvideoBusinessProfileList.execute({}, uiCtx(ORG_A, VIEWER));
  step('read tool runs for a viewer', { result: { status: r1.status, returned: r1.returned, name: r1.profiles?.[0]?.businessName }, adapterCalls: count('http:/api/personalization/business-profiles') });
  const r1b = await tools.smartvideoBusinessProfileList.execute({}, uiCtx(ORG_B, VIEWER));
  step('read tool is scoped to the acting org', { orgB_sees: r1b.profiles?.[0]?.businessName });

  // 2. write tool: viewer refused before parking; editor parked; adapter untouched
  let viewerErr = null; try { await tools.smartvideoCampaignCreate.execute({ name: 'Proof campaign' }, uiCtx(ORG_A, VIEWER)); } catch (e) { viewerErr = String(e.message); }
  step('write tool refused for a viewer (RBAC, nothing parked)', { error: viewerErr, adapterCalls: count('postmill.createCampaign') });
  const parked = await tools.smartvideoCampaignCreate.execute({ name: 'Proof campaign' }, uiCtx(ORG_A, EDITOR));
  step('write tool parked for human approval', { needsConfirmation: parked.needsConfirmation, confirmationId: parked.confirmationId, summary: parked.summary, adapterCalls: count('postmill.createCampaign') });

  // 3. another org cannot claim it; the owner approves (what POST /copilot/confirmations/:id does) and it runs exactly once
  const other = await gate.claimUiPending(parked.confirmationId, ORG_B.id, USER.id);
  step('another org cannot claim the parked action', { state: other.state });
  const approveCtx = (id, extra = {}) => mkCtx({ organization: JSON.stringify(ORG_A), user: JSON.stringify(USER), ui: 'false', access: JSON.stringify({ mode: 'user', confirmed: id, role: 'ADMIN', permissions: EDITOR }), ...extra });
  const claim = await gate.claimUiPending(parked.confirmationId, ORG_A.id, USER.id);
  const ran = await gate.executeConfirmed(claim.pending, approveCtx(parked.confirmationId).requestContext);
  await gate.completeUiPending(claim.pending, ran);
  step('after approval the write runs once', { claim: claim.state, result: ran, adapterCalls: count('postmill.createCampaign') });
  const again = await gate.claimUiPending(parked.confirmationId, ORG_A.id, USER.id);
  step('a second approval does not run it again', { state: again.state, adapterCalls: count('postmill.createCampaign') });

  // 4. paid tool
  const PAID = { kind: 'image', model: 'stub-model', prompt: 'a candle' };
  const p1 = await tools.smartvideoMuapiGenerate.execute(PAID, uiCtx(ORG_A, EDITOR));
  step('paid tool parked first (upstream approval)', { needsConfirmation: p1.needsConfirmation, adapterCalls: { plan: count('muapi.plan'), generate: count('muapi.generate') } });
  const c1 = await gate.claimUiPending(p1.confirmationId, ORG_A.id, USER.id);
  const r2 = await gate.executeConfirmed(c1.pending, approveCtx(p1.confirmationId).requestContext);
  step('approved in the UI but no spend authorization: blocked, quoted, nothing started', { result: r2, adapterCalls: { generate: count('muapi.generate') } });
  // The host's approval UI is not wired in the patched backend: simulate it. A SpendAuthorization is minted by the host after the person approves a quote.
  const now = Date.now(); const doc = (o = {}) => ({ maxSpendUsd: 1, maxJobs: 1, approvedBy: USER.id, approvedAt: new Date(now - 1000).toISOString(), expiresAt: new Date(now + 300000).toISOString(), planHash: r2.request.planHash, ...o });
  const issued = stub.approvals.issue('spend', doc());
  const p2 = await tools.smartvideoMuapiGenerate.execute(PAID, uiCtx(ORG_A, EDITOR));
  const c2 = await gate.claimUiPending(p2.confirmationId, ORG_A.id, USER.id);
  const r3 = await gate.executeConfirmed(c2.pending, approveCtx(p2.confirmationId, { spendAuthorization: JSON.stringify(issued) }).requestContext);
  step('with a host-minted SpendAuthorization (SIMULATED host wiring) it runs once, within the cap', { result: r3, adapterCalls: { generate: count('muapi.generate') } });
  const big = stub.approvals.issue('spend', doc({ maxSpendUsd: 500, approvedAt: new Date(now - 900).toISOString() }));
  const p3 = await tools.smartvideoMuapiGenerate.execute(PAID, uiCtx(ORG_A, EDITOR));
  const c3 = await gate.claimUiPending(p3.confirmationId, ORG_A.id, USER.id);
  const r4 = await gate.executeConfirmed(c3.pending, approveCtx(p3.confirmationId, { spendAuthorization: JSON.stringify(big) }).requestContext);
  step('an authorization above the per-call maximum is refused', { result: r4, adapterCalls: { generate: count('muapi.generate') } });

  // 5. free mode: zero paid adapter calls over the whole run so far for the free path
  const before = { plan: count('muapi.plan'), generate: count('muapi.generate'), planBatch: count('muapi.planBatch') };
  const free = await tools.smartvideoBulkGenerationPlan.execute({ mode: 'free', rowKeys: ['a', 'b', 'c'] }, uiCtx(ORG_A, VIEWER));
  const after = { plan: count('muapi.plan'), generate: count('muapi.generate'), planBatch: count('muapi.planBatch') };
  step('free mode plan makes no MuAPI call', { result: { mode: free.mode, paidJobs: free.paidJobs, estimatedCostUsd: free.estimatedCostUsd }, before, after });
  out.adapterCallLog = stub.calls;
  fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
  await app.close().catch(() => {}); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
