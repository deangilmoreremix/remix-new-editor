import { describe, expect, it, vi } from 'vitest';
import { ctx, makeDeps, MUAPI_ARGS, NOW, PLAN_HASH, spendAuth, tools } from './helpers';

const withAuth = (a: unknown) => ({ spendAuthorization: JSON.stringify(a) });
const issue = (deps: any, o: any = {}) => deps.approvals.issue('spend', spendAuth(o));

describe('smartvideoMuapiGenerate', () => {
  it('without authorization it plans, starts nothing, and asks the person to authorize this exact plan', async () => {
    const deps = makeDeps();
    const out = await tools(deps).smartvideoMuapiGenerate.execute(MUAPI_ARGS, ctx());
    expect(out).toMatchObject({ status: 'spend_authorization_required', sideEffect: 'paid', executed: false, request: { kind: 'spend', planHash: PLAN_HASH, quotedCostUsd: 0.5 } });
    expect(deps.muapi.plan).toHaveBeenCalledWith({ orgId: 'org_1', userId: 'user_1' }, expect.objectContaining({ model: 'kling-v2', kind: 'video' }));
    expect(deps.muapi.generate).not.toHaveBeenCalled();
  });

  it('fails closed when the price is unknown, even with an authorization (and even one that accepts unpriced jobs)', async () => {
    const deps = makeDeps();
    deps.muapi.plan.mockResolvedValue({ planHash: PLAN_HASH, costUsd: null, blockers: [] });
    const a = issue(deps, { acceptUnpriced: true });
    expect(await tools(deps).smartvideoMuapiGenerate.execute(MUAPI_ARGS, ctx())).toMatchObject({ code: 'price_unknown' });
    expect(await tools(deps).smartvideoMuapiGenerate.execute(MUAPI_ARGS, ctx({ extra: withAuth(a) }))).toMatchObject({ code: 'price_unknown' });
    expect(deps.muapi.generate).not.toHaveBeenCalled();
    expect(deps.approvals.isUsed('spend', a)).toBe(false);
  });

  it('a plan with blockers never runs', async () => {
    const deps = makeDeps();
    deps.muapi.plan.mockResolvedValue({ planHash: PLAN_HASH, costUsd: 0.5, blockers: ['Model is not verified'] });
    const a = issue(deps);
    expect(await tools(deps).smartvideoMuapiGenerate.execute(MUAPI_ARGS, ctx({ extra: withAuth(a) }))).toMatchObject({ code: 'plan_blocked', message: expect.stringContaining('not verified') });
    expect(deps.muapi.generate).not.toHaveBeenCalled();
  });

  it('with a valid, issued authorization it starts exactly one job and says it is not finished', async () => {
    const deps = makeDeps();
    const a = issue(deps, { maxSpendUsd: 0.75 });
    const out = await tools(deps).smartvideoMuapiGenerate.execute(MUAPI_ARGS, ctx({ extra: withAuth(a) }));
    expect(out).toMatchObject({ status: 'ok', executed: true, jobId: 'job_1', finished: false, spendCapUsd: 0.75, planHash: PLAN_HASH });
    expect(out.notice).toMatch(/not finished/);
    expect(deps.muapi.generate).toHaveBeenCalledTimes(1);
    expect(deps.muapi.generate).toHaveBeenCalledWith({ orgId: 'org_1', userId: 'user_1' }, expect.objectContaining({ model: 'kling-v2' }), a, { planHash: PLAN_HASH, costUsd: 0.5, blockers: [] });
  });

  it('one authorization cannot start a second job', async () => {
    const deps = makeDeps();
    const a = issue(deps);
    const t = tools(deps);
    expect((await t.smartvideoMuapiGenerate.execute(MUAPI_ARGS, ctx({ extra: withAuth(a) }))).status).toBe('ok');
    expect(await t.smartvideoMuapiGenerate.execute(MUAPI_ARGS, ctx({ extra: withAuth(a) }))).toMatchObject({ code: 'approval_not_redeemable' });
    expect(deps.muapi.generate).toHaveBeenCalledTimes(1);
  });

  it('refuses when the quote is above what the person authorized, without spending the authorization', async () => {
    const deps = makeDeps();
    deps.muapi.plan.mockResolvedValue({ planHash: PLAN_HASH, costUsd: 2.5, blockers: [] });
    const a = issue(deps, { maxSpendUsd: 1 });
    expect(await tools(deps).smartvideoMuapiGenerate.execute(MUAPI_ARGS, ctx({ extra: withAuth(a) }))).toMatchObject({ code: 'spend_exceeds_authorization' });
    expect(deps.muapi.generate).not.toHaveBeenCalled();
    expect(deps.approvals.isUsed('spend', a)).toBe(false);
  });

  const bad: Array<[string, any]> = [
    ['for a different plan', { planHash: 'other_plan_0123456789' }],
    ['granted by another user', { approvedBy: 'user_2' }],
    ['granted by an automated principal', { approvedBy: 'agent:planner' }],
    ['expired', { expiresAt: new Date(NOW - 5).toISOString() }],
    ['valid for too long', { expiresAt: new Date(NOW + 24 * 3_600_000).toISOString() }],
    ['dated in the future', { approvedAt: new Date(NOW + 3_600_000).toISOString(), expiresAt: new Date(NOW + 3_700_000).toISOString() }],
    ['allowing no spending', { maxSpendUsd: 0 }],
    ['with a negative cap', { maxSpendUsd: -1 }],
    ['allowing no jobs', { maxJobs: 0 }],
    ['allowing a fractional number of jobs', { maxJobs: 1.5 }],
    ['carrying extra fields', { approved: true }],
  ];
  it.each(bad)('refuses an authorization %s', async (_n, mutate) => {
    const deps = makeDeps();
    const doc = { ...spendAuth(), ...mutate };
    deps.approvals.issue('spend', doc);
    const out = await tools(deps).smartvideoMuapiGenerate.execute(MUAPI_ARGS, ctx({ extra: withAuth(doc) }));
    expect(out).toMatchObject({ status: 'refused' });
    expect(['spend_authorization_invalid']).toContain(out.code);
    expect(deps.muapi.generate).not.toHaveBeenCalled();
    expect(deps.approvals.isUsed('spend', doc)).toBe(false);
  });

  it('an authorization for one request cannot be used for another: the plan hash changes with the request', async () => {
    const deps = makeDeps();
    const a = issue(deps);
    deps.muapi.plan.mockImplementation(async (_a: any, r: any) => ({ planHash: r.prompt.includes('costlier') ? 'plan_costlier_0123456789' : PLAN_HASH, costUsd: 0.5, blockers: [] }));
    expect(await tools(deps).smartvideoMuapiGenerate.execute({ ...MUAPI_ARGS, prompt: 'something else, costlier' }, ctx({ extra: withAuth(a) }))).toMatchObject({ code: 'spend_authorization_invalid' });
    expect(deps.muapi.generate).not.toHaveBeenCalled();
  });

  it('rejects unsafe reference URLs before it even builds a plan', async () => {
    const deps = makeDeps();
    const out = await tools(deps).smartvideoMuapiGenerate.execute({ ...MUAPI_ARGS, inputUrls: ['http://169.254.169.254/latest/meta-data'] }, ctx());
    expect(out).toMatchObject({ code: 'unsafe_url' });
    expect(deps.muapi.plan).not.toHaveBeenCalled();
  });

  it('a planning failure is an error, not a start', async () => {
    const deps = makeDeps();
    deps.muapi.plan.mockRejectedValue(new Error('down'));
    expect(await tools(deps).smartvideoMuapiGenerate.execute(MUAPI_ARGS, ctx())).toMatchObject({ status: 'error' });
    expect(deps.muapi.generate).not.toHaveBeenCalled();
  });

  it('if the provider call fails after authorization the failure is reported and the authorization stays spent (no blind retry)', async () => {
    const deps = makeDeps();
    deps.muapi.generate.mockRejectedValue(new Error('timeout'));
    const a = issue(deps);
    expect(await tools(deps).smartvideoMuapiGenerate.execute(MUAPI_ARGS, ctx({ extra: withAuth(a) }))).toMatchObject({ status: 'error' });
    expect(deps.approvals.isUsed('spend', a)).toBe(true);
  });

  it('uses the injected clock, not the real one', async () => {
    const deps = makeDeps({ now: vi.fn(() => NOW + 10 * 60_000) });
    const a = issue(deps, { expiresAt: new Date(NOW + 5 * 60_000).toISOString() });
    expect(await tools(deps).smartvideoMuapiGenerate.execute(MUAPI_ARGS, ctx({ extra: withAuth(a) }))).toMatchObject({ code: 'spend_authorization_invalid' });
  });
});
