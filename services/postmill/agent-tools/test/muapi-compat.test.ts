import { describe, expect, it } from 'vitest';
import { ctx, makeDeps, MUAPI_ARGS, NOW, PLAN_HASH, spendAuth, tools, USER } from './helpers';
import { muapiApproval, muapiSpend } from './hostModules';

const present = muapiSpend && muapiApproval ? describe : describe.skip;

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

  it('end to end: an approval minted by muapi\'s Publish Now is what the publish tool accepts, and muapi still accepts it afterwards', async () => {
    const content = {
      tenantId: 'org_1', postId: 'draft_1', asset: { type: 'video', url: 'https://cdn.example.com/v.mp4' },
      copy: { master: 'Spring sale', platforms: {} }, destinations: [{ id: 'd1', platform: 'instagram', enabled: true }],
    };
    const deps = makeDeps();
    deps.publisher.describe.mockResolvedValue({ postId: 'draft_1', platforms: ['instagram'], contentHash: muapiApproval!.computeContentHash(content), status: 'draft', caption: 'Spring sale' });
    const approval = deps.approvals.issue('publish', muapiApproval!.createPublishNowApproval(content, { approvedBy: USER, nowMs: NOW, signature: 'host-signature' }));
    const out = await tools(deps).smartvideoPostmillPublish.execute({ draftId: 'draft_1', integrationIds: ['int_1'] }, ctx({ extra: { publishApproval: JSON.stringify(approval) } }));
    expect(out.status).toBe('ok');
    const passed = deps.publisher.submit.mock.calls[0][2];
    await expect(muapiApproval!.assertValidApproval(passed, content, { source: 'agent_tool' }, { nowMs: NOW, verifyApproval: async () => true })).resolves.toBeUndefined();
    // the same approval, if the content changed, is refused by the tool and by muapi
    const edited = { ...content, copy: { master: 'Edited after approval', platforms: {} } };
    const deps2 = makeDeps();
    deps2.publisher.describe.mockResolvedValue({ postId: 'draft_1', platforms: ['instagram'], contentHash: muapiApproval!.computeContentHash(edited), status: 'draft', caption: 'Edited' });
    deps2.approvals.issue('publish', approval);
    expect(await tools(deps2).smartvideoPostmillPublish.execute({ draftId: 'draft_1', integrationIds: ['int_1'] }, ctx({ extra: { publishApproval: JSON.stringify(approval) } }))).toMatchObject({ code: 'approval_invalid' });
    await expect(muapiApproval!.assertValidApproval(approval, edited, { source: 'agent_tool' }, { nowMs: NOW, verifyApproval: async () => true })).rejects.toThrow();
  });
});
