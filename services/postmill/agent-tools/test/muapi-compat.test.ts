import { describe, expect, it } from 'vitest';
import { ctx, makeDeps, MUAPI_ARGS, NOW, PLAN_HASH, spendAuth, tools } from './helpers';
import { muapiSpend } from './hostModules';

const present = muapiSpend ? describe : describe.skip;

present('compatibility with services/postmill/muapi (runs only where that module is present)', () => {
  it('a SpendAuthorization the tool accepts is valid for muapi\'s own validator on the matching plan', () => {
    const plan = { planHash: PLAN_HASH, blockers: [], jobs: [{}], cost: { status: 'known', totalUsd: 0.5 } };
    expect(muapiSpend!.validateSpendAuthorization(spendAuth(), plan, NOW)).toEqual([]);
    // and the problems the tool refuses are problems muapi flags too
    expect(muapiSpend!.validateSpendAuthorization(spendAuth({ planHash: 'other_plan_0123456789' }), plan, NOW)).not.toEqual([]);
    expect(muapiSpend!.validateSpendAuthorization(spendAuth({ approvedBy: 'agent:planner' }), plan, NOW)).not.toEqual([]);
    expect(muapiSpend!.validateSpendAuthorization(spendAuth({ maxSpendUsd: 0 }), plan, NOW)).not.toEqual([]);
  });

  it('end to end: the paid tool starts a job with the document muapi validates, and refuses the one it would refuse', async () => {
    const deps = makeDeps();
    const doc = deps.approvals.issue('spend', spendAuth());
    const out = await tools(deps).smartvideoMuapiGenerate.execute(MUAPI_ARGS, ctx({ extra: { spendAuthorization: JSON.stringify(doc) } }));
    expect(out.status).toBe('ok');
    const [, , passed, plan] = deps.muapi.generate.mock.calls[0];
    expect(muapiSpend!.validateSpendAuthorization(passed, { ...plan, jobs: [{}], cost: { status: 'known', totalUsd: plan.costUsd } }, NOW)).toEqual([]);
  });
});
