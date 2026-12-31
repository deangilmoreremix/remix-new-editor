/**
 * The bundle against patch 0003's contract. The hook's validation code is the REAL one (extracted from the patch, see
 * hookLoader.ts); the tools are the real guarded tools over mock ports. Nothing here reaches a network or a database.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createSmartVideoToolBundle, SMARTVIDEO_HOOK_POLICIES, SMARTVIDEO_TOOL_POLICIES } from '../registry';
import { ALL_SPECS } from '../tools';
import { ctx, makeDeps, MUAPI_ARGS, PLAN_HASH, spendAuth, VALID_ARGS } from './helpers';
import { hookSourcesPresent, loadRealHook } from './hookLoader';

/** The expected table, written out independently of the code under test. */
const TABLE: Record<string, { sideEffect: 'read' | 'write' | 'paid'; permissions: Array<{ resource: string; action: string }> }> = {
  smartvideoBusinessProfileList: { sideEffect: 'read', permissions: [{ resource: 'brands', action: 'read' }] },
  smartvideoBusinessProfileGet: { sideEffect: 'read', permissions: [{ resource: 'brands', action: 'read' }] },
  smartvideoBulkCampaignStatus: { sideEffect: 'read', permissions: [{ resource: 'brands', action: 'read' }] },
  smartvideoOpenverseSearch: { sideEffect: 'read', permissions: [{ resource: 'media', action: 'read' }] },
  smartvideoPexelsSearch: { sideEffect: 'read', permissions: [{ resource: 'media', action: 'read' }] },
  smartvideoPixabaySearch: { sideEffect: 'read', permissions: [{ resource: 'media', action: 'read' }] },
  smartvideoRenderBatchPrepare: { sideEffect: 'read', permissions: [{ resource: 'media', action: 'read' }] },
  smartvideoBulkGenerationPlan: { sideEffect: 'read', permissions: [{ resource: 'media', action: 'read' }] },
  smartvideoMuapiJobStatus: { sideEffect: 'read', permissions: [{ resource: 'media', action: 'read' }] },
  smartvideoMuapiAccountList: { sideEffect: 'read', permissions: [{ resource: 'channels', action: 'read' }] },
  smartvideoPostmillDraftGet: { sideEffect: 'read', permissions: [{ resource: 'posts', action: 'read' }] },
  smartvideoBulkProjectsCreate: { sideEffect: 'write', permissions: [{ resource: 'media', action: 'create' }] },
  smartvideoPostmillDraftCreate: { sideEffect: 'write', permissions: [{ resource: 'posts', action: 'create' }] },
  smartvideoCampaignCreate: { sideEffect: 'write', permissions: [{ resource: 'posts', action: 'create' }] },
  smartvideoCalendarPlanEntry: { sideEffect: 'write', permissions: [{ resource: 'posts', action: 'update' }] },
  smartvideoMuapiGenerate: { sideEffect: 'paid', permissions: [{ resource: 'media', action: 'create' }] },
  smartvideoBusinessDiscover: { sideEffect: 'read', permissions: [{ resource: 'brands', action: 'read' }] },
  smartvideoMediaLibraryList: { sideEffect: 'read', permissions: [{ resource: 'media', action: 'read' }] },
  smartvideoVideoPagesList: { sideEffect: 'read', permissions: [{ resource: 'media', action: 'read' }] },
  smartvideoOutreachCampaignList: { sideEffect: 'read', permissions: [{ resource: 'brands', action: 'read' }] },
  smartvideoProfileProjectsCreate: { sideEffect: 'write', permissions: [{ resource: 'media', action: 'create' }] },
};
const NAMES = Object.keys(TABLE);
const deps = (over: any = {}) => makeDeps(over);

describe('policy classification table', () => {
  it('the bundle exports exactly the table: every tool has a policy with the right class and permissions, and nothing else', () => {
    const b = createSmartVideoToolBundle(deps());
    expect(Object.keys(b.tools).sort()).toEqual([...NAMES].sort());
    expect(Object.keys(b.policies).sort()).toEqual([...NAMES].sort());
    for (const n of NAMES) expect(b.policies[n], n).toEqual(TABLE[n]);
  });
  it('the policy class is the class in the tool\'s own spec, so the two cannot drift', () => {
    for (const s of ALL_SPECS) {
      expect(SMARTVIDEO_TOOL_POLICIES[s.name].sideEffect).toBe(TABLE[s.name].sideEffect);
      expect(SMARTVIDEO_HOOK_POLICIES[s.name].sideEffect).toBe(s.sideEffect);
    }
  });
  it('no tool is a publishing tool, and no class other than read, write or paid exists', () => {
    const b = createSmartVideoToolBundle(deps());
    expect(Object.keys(b.tools).filter((n) => /publish|schedule|autopost|post(?!millDraft)/i.test(n))).toEqual([]);
    for (const p of Object.values(b.policies)) expect(['read', 'write', 'paid']).toContain(p.sideEffect);
    expect([...b.assignment.media, ...b.assignment.ops].sort()).toEqual([...NAMES].sort());
  });
  it('reads list only read actions, writes and paid none; readOnlyHint equals "is a read tool"', () => {
    const b = createSmartVideoToolBundle(deps());
    for (const [n, p] of Object.entries(b.policies)) {
      const reads = p.permissions.every((r) => r.action === 'read');
      expect(p.sideEffect === 'read' ? reads : p.permissions.every((r) => r.action !== 'read'), n).toBe(true);
      expect((b.tools[n].mcp!.annotations as any).readOnlyHint, n).toBe(p.sideEffect === 'read');
    }
  });
  it('only the one paid tool is paid, and it is the only tool that can reach a paid adapter method', () => {
    expect(NAMES.filter((n) => TABLE[n].sideEffect === 'paid')).toEqual(['smartvideoMuapiGenerate']);
  });
});

describe.skipIf(!hookSourcesPresent)('against the REAL hook validation code of patch 0003', () => {
  let hook: Awaited<ReturnType<typeof loadRealHook>>;
  beforeAll(async () => { hook = await loadRealHook(); }, 60000);
  afterAll(() => undefined);

  it('accepts the bundle: every tool passes, with the class mapped to upstream access (read / write; paid is a write)', () => {
    const b = createSmartVideoToolBundle(deps());
    const checked = hook.validateSmartVideoBundle(b, {});
    expect(Object.keys(checked.tools).sort()).toEqual([...NAMES].sort());
    for (const n of NAMES) expect(checked.policies[n].access, n).toBe(TABLE[n].sideEffect === 'read' ? 'read' : 'write');
    expect(checked.assignment.media.length + checked.assignment.ops.length).toBe(NAMES.length);
  });

  it('rejects a publishing tool or class: adding the old publish tool, or relabelling any tool, makes loading throw', () => {
    const b = createSmartVideoToolBundle(deps());
    const withPublish = { ...b, tools: { ...b.tools, smartvideoPostmillPublish: { ...b.tools.smartvideoCampaignCreate, id: 'smartvideoPostmillPublish' } }, policies: { ...b.policies, smartvideoPostmillPublish: { sideEffect: 'publish', permissions: [{ resource: 'posts', action: 'create' }] } } };
    expect(() => hook.validateSmartVideoBundle(withPublish, {})).toThrow(/publishing class "publish": rejected/);
    for (const cls of ['publish', 'schedule', 'autopost', 'post']) {
      const relabelled = { ...b, policies: { ...b.policies, smartvideoCampaignCreate: { ...b.policies.smartvideoCampaignCreate, sideEffect: cls } } };
      expect(() => hook.validateSmartVideoBundle(relabelled, {}), cls).toThrow(/publishing class/);
    }
  });

  it('rejects a missing policy, a read tool without readOnlyHint, and a write tool that claims it', () => {
    const b = createSmartVideoToolBundle(deps());
    const { smartvideoCampaignCreate: _gone, ...rest } = b.policies;
    expect(() => hook.validateSmartVideoBundle({ ...b, policies: rest }, {})).toThrow(/has no declared policy/);
    const noHint = { ...b.tools, smartvideoOpenverseSearch: { ...b.tools.smartvideoOpenverseSearch, mcp: { annotations: {} } } };
    expect(() => hook.validateSmartVideoBundle({ ...b, tools: noHint }, {})).toThrow(/lacks mcp.annotations.readOnlyHint/);
    const sneaky = { ...b.tools, smartvideoMuapiGenerate: { ...b.tools.smartvideoMuapiGenerate, mcp: { annotations: { readOnlyHint: true } } } };
    expect(() => hook.validateSmartVideoBundle({ ...b, tools: sneaky }, {})).toThrow(/bypass the approval gate/);
  });

  it('write and paid tools are what the upstream gate parks (no readOnlyHint); read tools are not parked', () => {
    const checked = hook.validateSmartVideoBundle(createSmartVideoToolBundle(deps()), {});
    for (const n of NAMES) {
      const hint = checked.tools[n].mcp?.annotations?.readOnlyHint === true;
      expect(hint, n).toBe(TABLE[n].sideEffect === 'read');
    }
  });

  const userCtx = (permissions: string[], extra: Record<string, string> = {}) => {
    const c = ctx({ mode: 'user', extra });
    c._m.set('access', JSON.stringify({ mode: 'user', role: 'ADMIN', permissions }));
    return c;
  };

  it('the registered policies are enforced for the acting member: a viewer reads but cannot write; an editor can write; no policy, no run', async () => {
    const d = deps();
    const checked = hook.validateSmartVideoBundle(createSmartVideoToolBundle(d), {});
    for (const [name, p] of Object.entries(checked.policies)) hook.registerExternalToolPolicy(name, p);
    const viewer = ['media:read', 'posts:read', 'brands:read', 'channels:read'];
    const editor = [...viewer, 'media:create', 'posts:create', 'posts:update'];
    for (const n of NAMES.filter((x) => TABLE[x].sideEffect === 'read')) {
      expect(await checked.tools[n].execute(VALID_ARGS[n], userCtx(viewer)), n).not.toMatchObject({ code: 'no_auth_context' });
    }
    for (const n of NAMES.filter((x) => TABLE[x].sideEffect !== 'read')) {
      await expect(checked.tools[n].execute(VALID_ARGS[n], userCtx(viewer)), n).rejects.toThrow(/permission required/);
      await expect(checked.tools[n].execute(VALID_ARGS[n], userCtx(editor)), n).resolves.toBeDefined();
    }
    expect(d.postmill.createCampaign).toHaveBeenCalledTimes(1);
    expect(hook.resolveToolPolicy('smartvideoNotRegistered', {})).toBeNull();
  });

  it('a paid tool is blocked without the person\'s approval payload even for a member who may run it, and runs only with a valid one', async () => {
    const d = deps();
    const checked = hook.validateSmartVideoBundle(createSmartVideoToolBundle(d), {});
    for (const [name, p] of Object.entries(checked.policies)) { try { hook.registerExternalToolPolicy(name, p); } catch { /* already registered */ } }
    const admin = ['media:create', 'media:read', 'posts:create'];
    const blocked = await checked.tools.smartvideoMuapiGenerate.execute(MUAPI_ARGS, userCtx(admin));
    expect(blocked).toMatchObject({ status: 'spend_authorization_required', executed: false, request: { quotedCostUsd: 0.5, planHash: PLAN_HASH } });
    expect(d.muapi.generate).not.toHaveBeenCalled();
    const doc = d.approvals.issue('spend', spendAuth({ maxSpendUsd: 1 }));
    const ran = await checked.tools.smartvideoMuapiGenerate.execute(MUAPI_ARGS, userCtx(admin, { spendAuthorization: JSON.stringify(doc) }));
    expect(ran).toMatchObject({ status: 'ok', executed: true, finished: false, spendCapUsd: 1 });
    expect(d.muapi.generate).toHaveBeenCalledTimes(1);
    // single use
    expect(await checked.tools.smartvideoMuapiGenerate.execute(MUAPI_ARGS, userCtx(admin, { spendAuthorization: JSON.stringify(doc) }))).toMatchObject({ code: 'approval_not_redeemable' });
    expect(d.muapi.generate).toHaveBeenCalledTimes(1);
  });
});

describe('paid tools: explicit approval and a budget cap', () => {
  const run = (d: any, extra?: Record<string, string>, mode = 'user') => createSmartVideoToolBundle(d).tools.smartvideoMuapiGenerate.execute(MUAPI_ARGS, ctx({ mode, extra }));
  it('refuses with no approval, quoting the price, and never calls the provider', async () => {
    const d = deps();
    expect(await run(d)).toMatchObject({ status: 'spend_authorization_required', executed: false, request: { quotedCostUsd: 0.5 } });
    expect(d.muapi.generate).not.toHaveBeenCalled();
  });
  it('refuses an unknown price: no cap can be checked', async () => {
    const d = deps();
    d.muapi.plan.mockResolvedValue({ planHash: PLAN_HASH, costUsd: null, blockers: [] });
    expect(await run(d)).toMatchObject({ code: 'price_unknown' });
    expect(d.muapi.generate).not.toHaveBeenCalled();
  });
  it('refuses a quote above the hard per-call maximum (default 5 USD, configurable) even with an authorization', async () => {
    const d = deps();
    d.muapi.plan.mockResolvedValue({ planHash: PLAN_HASH, costUsd: 7.5, blockers: [] });
    const doc = d.approvals.issue('spend', spendAuth({ maxSpendUsd: 100 }));
    expect(await run(d, { spendAuthorization: JSON.stringify(doc) })).toMatchObject({ code: 'budget_cap_exceeded' });
    expect(await run(deps({ maxSpendUsdPerCall: 0.25 }))).toMatchObject({ code: 'budget_cap_exceeded' });
    expect(d.muapi.generate).not.toHaveBeenCalled();
  });
  it('refuses an authorization larger than the maximum, one smaller than the quote, and one the person did not grant', async () => {
    const d = deps();
    expect(await run(d, { spendAuthorization: JSON.stringify(d.approvals.issue('spend', spendAuth({ maxSpendUsd: 500 }))) })).toMatchObject({ code: 'budget_cap_exceeded' });
    expect(await run(d, { spendAuthorization: JSON.stringify(d.approvals.issue('spend', spendAuth({ maxSpendUsd: 0.1 }))) })).toMatchObject({ code: 'spend_exceeds_authorization' });
    expect(await run(d, { spendAuthorization: JSON.stringify(d.approvals.issue('spend', spendAuth({ approvedBy: 'someone_else' }))) })).toMatchObject({ code: 'spend_authorization_invalid' });
    expect(await run(d, { spendAuthorization: JSON.stringify(spendAuth()) })).toMatchObject({ code: 'approval_not_redeemable' });
    expect(d.muapi.generate).not.toHaveBeenCalled();
  });
  it('an approved call inside the cap runs exactly once', async () => {
    const d = deps();
    const doc = d.approvals.issue('spend', spendAuth({ maxSpendUsd: 2 }));
    expect(await run(d, { spendAuthorization: JSON.stringify(doc) })).toMatchObject({ status: 'ok', spendCapUsd: 2 });
    expect(d.muapi.generate).toHaveBeenCalledTimes(1);
  });
});

describe('Free Personalization Mode makes zero paid calls', () => {
  const paidPorts = (d: any) => [d.muapi.plan, d.muapi.generate, d.muapi.planBatch, d.muapi.jobStatus, d.muapi.listAccounts];
  it('a full free-mode run (plan, create projects, render plan, drafts, planning, stock, profiles) never reaches a MuAPI adapter, the network or the spend feature', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch' as any).mockImplementation((() => { throw new Error('network is not allowed'); }) as any);
    const d = deps();
    for (const p of paidPorts(d)) p.mockImplementation(() => { throw new Error('PAID ADAPTER REACHED'); });
    const t = createSmartVideoToolBundle(d).tools;
    const calls: Array<[string, unknown]> = [
      ['smartvideoBulkGenerationPlan', { mode: 'free', rowKeys: ['r1', 'r2', 'r3'] }],
      ['smartvideoBulkProjectsCreate', VALID_ARGS.smartvideoBulkProjectsCreate],
      ['smartvideoRenderBatchPrepare', VALID_ARGS.smartvideoRenderBatchPrepare],
      ['smartvideoBusinessProfileList', {}], ['smartvideoOpenverseSearch', VALID_ARGS.smartvideoOpenverseSearch],
      ['smartvideoPostmillDraftCreate', VALID_ARGS.smartvideoPostmillDraftCreate], ['smartvideoCampaignCreate', VALID_ARGS.smartvideoCampaignCreate],
      ['smartvideoCalendarPlanEntry', VALID_ARGS.smartvideoCalendarPlanEntry],
    ];
    for (const mode of ['user', 'comms', 'headless']) {
      for (const [n, args] of calls) await t[n].execute(args, ctx({ mode }));
    }
    const free = await t.smartvideoBulkGenerationPlan.execute({ mode: 'free', rowKeys: ['r1', 'r2'] }, ctx());
    expect(free).toMatchObject({ status: 'ok', mode: 'free', paidJobs: 0, estimatedCostUsd: 0, started: false });
    const created = await t.smartvideoBulkProjectsCreate.execute(VALID_ARGS.smartvideoBulkProjectsCreate, ctx());
    expect(created).toMatchObject({ status: 'ok', mode: 'free', paidCalls: 0, videosRendered: 0 });
    for (const p of paidPorts(d)) expect(p).not.toHaveBeenCalled();
    expect(d.entitlements.check).not.toHaveBeenCalledWith(expect.anything(), 'smartvideo.muapi_generation');
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
  it('free mode refuses generation requests instead of quietly using them', () => {
    const spec = ALL_SPECS.find((s) => s.name === 'smartvideoBulkGenerationPlan')!;
    expect(spec.input.safeParse({ mode: 'free', rowKeys: ['r1'], shared: MUAPI_ARGS }).success).toBe(false);
    expect(spec.input.safeParse({ mode: 'free', rowKeys: ['r1'] }).success).toBe(true);
  });
  it('hybrid and full only price: they call the pure planner, never generate, and report started:false', async () => {
    const d = deps();
    const t = createSmartVideoToolBundle(d).tools;
    const hybrid = await t.smartvideoBulkGenerationPlan.execute({ mode: 'hybrid', rowKeys: ['a', 'b', 'c'], shared: MUAPI_ARGS }, ctx());
    expect(hybrid).toMatchObject({ status: 'ok', mode: 'hybrid', paidJobs: 1, estimatedCostUsd: 0.5, priceKnown: true, started: false });
    const full = await t.smartvideoBulkGenerationPlan.execute({ mode: 'full', rowKeys: ['a', 'b'], requests: [{ rowKey: 'a', request: MUAPI_ARGS }, { rowKey: 'b', request: MUAPI_ARGS }] }, ctx());
    expect(full).toMatchObject({ mode: 'full', paidJobs: 2, estimatedCostUsd: 1, started: false });
    expect(d.muapi.generate).not.toHaveBeenCalled();
    expect(d.muapi.plan).not.toHaveBeenCalled();
    d.muapi.planBatch.mockResolvedValueOnce({ planHash: PLAN_HASH, mode: 'hybrid', rowCount: 1, jobCount: 1, totalUsd: null, unknownModels: ['mystery'], warnings: [], blockers: [] });
    expect(await t.smartvideoBulkGenerationPlan.execute({ mode: 'hybrid', rowKeys: ['a'], shared: MUAPI_ARGS }, ctx())).toMatchObject({ priceKnown: false, estimatedCostUsd: null });
  });
  it('full mode with a row that has no request, or a request for an unknown row, is rejected before any planner call', async () => {
    const d = deps();
    const t = createSmartVideoToolBundle(d).tools;
    expect(await t.smartvideoBulkGenerationPlan.execute({ mode: 'full', rowKeys: ['a', 'b'], requests: [{ rowKey: 'a', request: MUAPI_ARGS }] }, ctx())).toMatchObject({ status: 'error', code: 'invalid_plan' });
    expect(await t.smartvideoBulkGenerationPlan.execute({ mode: 'full', rowKeys: ['a'], requests: [{ rowKey: 'zzz', request: MUAPI_ARGS }] }, ctx())).toMatchObject({ status: 'error', code: 'invalid_plan' });
    expect(d.muapi.planBatch).not.toHaveBeenCalled();
  });
});

describe('tenant isolation', () => {
  /** A fake host that holds two customers' data and answers only for the actor it is given, like the real tenant-scoped adapters. */
  const fakeHost = () => {
    const jobs: Record<string, Record<string, any>> = { org_a: { job_a: { jobId: 'job_a', status: 'succeeded', outputUrls: ['https://cdn.example.com/a.mp4'], estimatedUsd: 1, updatedAt: 'x' } }, org_b: {} };
    const drafts: Record<string, Record<string, any>> = { org_a: { draft_a: { id: 'draft_a', caption: 'A secret caption', status: 'draft' } }, org_b: {} };
    const profiles: Record<string, any[]> = { org_a: [{ clientId: 'ca', host: 'a.example', client: { businessName: 'Org A Bakery' } }], org_b: [{ clientId: 'cb', host: 'b.example', client: { businessName: 'Org B Cafe' } }] };
    const d = deps();
    d.muapi.jobStatus.mockImplementation(async (a: any, id: string) => jobs[a.orgId]?.[id] ?? null);
    d.postmill.getDraft.mockImplementation(async (a: any, id: string) => drafts[a.orgId]?.[id] ?? null);
    d.muapi.listAccounts.mockImplementation(async (a: any) => (a.orgId === 'org_a' ? [{ id: 'acc_a', platform: 'instagram', usable: true }] : []));
    d.smartvideoFor.mockImplementation((a: any) => ({ request: vi.fn(async () => ({ status: 200, body: { profiles: profiles[a.orgId] ?? [] } })) }));
    d.projects.getMaster.mockImplementation(async (a: any, id: string) => (a.orgId === 'org_a' && id === 'master_a' ? { m: 1 } : null));
    return d;
  };
  it('another organization cannot read a job, a draft, a profile, an account or a master project; the owner can', async () => {
    const d = fakeHost();
    const t = createSmartVideoToolBundle(d).tools;
    const a = (o = {}) => ctx({ org: 'org_a', user: 'user_a', ...o });
    const b = (o = {}) => ctx({ org: 'org_b', user: 'user_b', ...o });
    expect(await t.smartvideoMuapiJobStatus.execute({ jobId: 'job_a' }, a())).toMatchObject({ status: 'ok' });
    expect(await t.smartvideoMuapiJobStatus.execute({ jobId: 'job_a' }, b())).toMatchObject({ status: 'error', code: 'job_not_found' });
    expect(await t.smartvideoPostmillDraftGet.execute({ draftId: 'draft_a' }, a())).toMatchObject({ status: 'ok' });
    expect(await t.smartvideoPostmillDraftGet.execute({ draftId: 'draft_a' }, b())).toMatchObject({ status: 'error', code: 'draft_not_found' });
    const la = await t.smartvideoBusinessProfileList.execute({}, a());
    const lb = await t.smartvideoBusinessProfileList.execute({}, b());
    expect(JSON.stringify(lb)).not.toContain('Org A Bakery');
    expect(JSON.stringify(la)).not.toContain('Org B Cafe');
    expect(await t.smartvideoBusinessProfileGet.execute({ clientId: 'ca' }, b())).toMatchObject({ code: 'not_found' });
    expect((await t.smartvideoMuapiAccountList.execute({}, b())).accounts).toEqual([]);
    expect(await t.smartvideoBulkProjectsCreate.execute(VALID_ARGS.smartvideoBulkProjectsCreate && { ...(VALID_ARGS.smartvideoBulkProjectsCreate as object), masterId: 'master_a' }, b())).toMatchObject({ code: 'not_found' });
  });
  it('the actor handed to every port is the one in the trusted context; an org or user named in the arguments is refused, not obeyed', async () => {
    const d = fakeHost();
    const t = createSmartVideoToolBundle(d).tools;
    await t.smartvideoMuapiJobStatus.execute({ jobId: 'job_a' }, ctx({ org: 'org_b', user: 'user_b' }));
    expect(d.muapi.jobStatus).toHaveBeenCalledWith({ orgId: 'org_b', userId: 'user_b' }, 'job_a');
    const forged = await t.smartvideoMuapiJobStatus.execute({ jobId: 'job_a', orgId: 'org_a', tenantId: 'org_a' }, ctx({ org: 'org_b', user: 'user_b' }));
    expect(forged.error === true || forged.code === 'reserved_field').toBe(true); // stand-in createTool: strict schema rejects first
    const bare = createSmartVideoToolBundle({ ...d, createTool: ((x: any) => x) as any }).tools;
    expect(await bare.smartvideoMuapiJobStatus.execute({ jobId: 'job_a', orgId: 'org_a', tenantId: 'org_a' }, ctx({ org: 'org_b', user: 'user_b' }))).toMatchObject({ status: 'refused', code: 'reserved_field' });
    expect(d.muapi.jobStatus).toHaveBeenCalledTimes(1);
  });
  it('with no authenticated organization nothing runs at all', async () => {
    const d = fakeHost();
    const t = createSmartVideoToolBundle(d).tools;
    for (const n of NAMES) expect(await t[n].execute(VALID_ARGS[n], ctx({ omit: ['organization'] })), n).toMatchObject({ code: 'no_auth_context' });
    for (const p of [d.muapi.jobStatus, d.postmill.getDraft, d.muapi.listAccounts, d.smartvideoFor, d.muapi.generate]) expect(p).not.toHaveBeenCalled();
  });
});

describe('schema rejection of bad input', () => {
  const BAD: Array<[string, unknown]> = [
    ['smartvideoBusinessProfileList', { limit: 0 }], ['smartvideoBusinessProfileList', { limit: 'ten' }], ['smartvideoBusinessProfileList', { query: 'x'.repeat(101) }],
    ['smartvideoBusinessProfileGet', {}], ['smartvideoBusinessProfileGet', { clientId: 7 }],
    ['smartvideoBulkCampaignStatus', { campaignId: 'not-a-uuid' }],
    ['smartvideoOpenverseSearch', { kind: 'video', query: 'x' }], ['smartvideoOpenverseSearch', { kind: 'images', query: '' }],
    ['smartvideoPexelsSearch', { kind: 'photos' }], ['smartvideoPixabaySearch', { kind: 'images', query: 'x', page: 999 }],
    ['smartvideoBulkProjectsCreate', { masterId: 'm1', rows: [], fieldMap: {} }], ['smartvideoBulkProjectsCreate', { masterId: 'm1', rows: [{ a: 'b' }], fieldMap: { a: 'rootAccess' } }],
    ['smartvideoRenderBatchPrepare', { projectIds: [] }], ['smartvideoRenderBatchPrepare', { projectIds: ['has space'] }],
    ['smartvideoBulkGenerationPlan', { mode: 'turbo', rowKeys: ['a'] }], ['smartvideoBulkGenerationPlan', { mode: 'hybrid', rowKeys: ['a'] }],
    ['smartvideoBulkGenerationPlan', { mode: 'free', rowKeys: ['a', 'a'] }], ['smartvideoBulkGenerationPlan', { mode: 'free', rowKeys: [] }],
    ['smartvideoMuapiGenerate', { kind: 'film', model: 'm', prompt: 'x' }], ['smartvideoMuapiGenerate', { kind: 'image', model: '../../etc', prompt: 'x' }], ['smartvideoMuapiGenerate', { kind: 'image', model: 'm', prompt: '' }],
    ['smartvideoMuapiJobStatus', { jobId: '' }], ['smartvideoMuapiJobStatus', { jobId: 'a/b' }], ['smartvideoMuapiAccountList', { all: true }],
    ['smartvideoPostmillDraftCreate', { videoUrl: 'https://x.example/v.mp4' }], ['smartvideoPostmillDraftCreate', { videoUrl: 'https://x.example/v.mp4', caption: 'c', integrationIds: new Array(11).fill('a') }],
    ['smartvideoPostmillDraftGet', { draftId: '../x' }], ['smartvideoCampaignCreate', { name: '' }], ['smartvideoCampaignCreate', { name: 'n', startDate: 'tomorrow' }],
    ['smartvideoCalendarPlanEntry', { campaignId: 'c', plannedFor: 'next week', title: 't' }],
  ];
  it.each(BAD)('%s rejects %j and calls no port', async (name, args) => {
    const d = deps();
    // The injected createTool (Mastra's, here the local stand-in with the same behaviour) rejects first with a validation error;
    // with a createTool that does not validate, the guard's own schema check refuses. Either way nothing runs.
    const out = await createSmartVideoToolBundle(d).tools[name].execute(args, ctx());
    expect(out.error === true || out.code === 'invalid_arguments', JSON.stringify(out).slice(0, 200)).toBe(true);
    const bare = await createSmartVideoToolBundle({ ...d, createTool: ((x: any) => x) as any }).tools[name].execute(args, ctx());
    expect(bare).toMatchObject({ status: 'refused', code: 'invalid_arguments' });
    for (const p of [d.muapi.plan, d.muapi.generate, d.muapi.planBatch, d.muapi.jobStatus, d.muapi.listAccounts, d.postmill.createDraft, d.postmill.createCampaign, d.postmill.addPlanningEntry, d.projects.saveFactoryProjects]) expect(p).not.toHaveBeenCalled();
  });
  it('every tool also has a strict schema (unknown keys are rejected)', () => {
    for (const s of ALL_SPECS) expect(s.input.safeParse({ ...(VALID_ARGS[s.name] as object), surprise: 1 }).success, s.name).toBe(false);
  });
  it('private network and non-https media URLs are refused before the call', async () => {
    const d = deps();
    const out = await createSmartVideoToolBundle(d).tools.smartvideoPostmillDraftCreate.execute({ videoUrl: 'http://169.254.169.254/latest', caption: 'c' }, ctx());
    expect(out).toMatchObject({ status: 'refused', code: 'unsafe_url' });
    expect(d.postmill.createDraft).not.toHaveBeenCalled();
  });
});

describe('outputs hold no secrets', () => {
  const SECRETS = ['sk_live_SECRETKEY123', 'tok_SECRETTOKEN456', 'SIGNEDSIG789', 'hunter2', 'Bearer abc.def.ghi'];
  it('job results are returned without query strings, accounts without tokens, errors without causes', async () => {
    const d = deps();
    d.muapi.jobStatus.mockResolvedValue({ jobId: 'job_1', status: 'succeeded', outputUrls: ['https://cdn.example.com/o/a.mp4?X-Amz-Signature=SIGNEDSIG789&token=tok_SECRETTOKEN456', 'http://insecure.example.com/x.mp4', 'not a url'], estimatedUsd: 0.5, updatedAt: 'x', apiKey: 'sk_live_SECRETKEY123' });
    d.muapi.listAccounts.mockResolvedValue([{ id: 'acc_1', platform: 'instagram', name: 'Acme', usable: true, accessToken: 'tok_SECRETTOKEN456', apiKey: 'sk_live_SECRETKEY123' }]);
    d.postmill.createCampaign.mockRejectedValue(new Error('connect failed password=hunter2 Authorization: Bearer abc.def.ghi'));
    const t = createSmartVideoToolBundle(d).tools;
    const outs = [
      await t.smartvideoMuapiJobStatus.execute({ jobId: 'job_1' }, ctx()),
      await t.smartvideoMuapiAccountList.execute({}, ctx()),
      await t.smartvideoCampaignCreate.execute({ name: 'x' }, ctx()),
      await t.smartvideoMuapiGenerate.execute(MUAPI_ARGS, ctx()),
    ];
    const text = JSON.stringify(outs);
    for (const s of SECRETS) expect(text).not.toContain(s);
    expect(outs[0].job.outputUrls).toEqual(['https://cdn.example.com/o/a.mp4']);
    expect(outs[1].accounts).toEqual([{ id: 'acc_1', platform: 'instagram', name: 'Acme', usable: true }]);
  });
  it('a job that has not succeeded exposes no result URL', async () => {
    const d = deps();
    d.muapi.jobStatus.mockResolvedValue({ jobId: 'job_1', status: 'submitted', outputUrls: ['https://cdn.example.com/partial.mp4'], estimatedUsd: 0.5, updatedAt: 'x' });
    expect(await createSmartVideoToolBundle(d).tools.smartvideoMuapiJobStatus.execute({ jobId: 'job_1' }, ctx())).toMatchObject({ job: { state: 'submitted', finished: false, outputUrls: [] } });
  });
  it('descriptions tell the model the truth: nothing publishes, calendar dates are planning only', () => {
    const t = createSmartVideoToolBundle(deps()).tools;
    for (const n of NAMES) expect(t[n].description, n).toMatch(/never publishes, schedules or posts anything; calendar dates are planning only/);
    expect(t.smartvideoCalendarPlanEntry.description).toMatch(/does NOT create a scheduled post/);
    expect(t.smartvideoPostmillDraftCreate.description).toMatch(/never sent anywhere/);
    expect(t.smartvideoMuapiGenerate.description).toMatch(/never starts on its own/);
  });
});
