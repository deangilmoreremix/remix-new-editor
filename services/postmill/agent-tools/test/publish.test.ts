import { describe, expect, it } from 'vitest';
import { ctx, makeDeps, NOW, PUBLISH_ARGS, publishApproval, TARGET, tools } from './helpers';

const withApproval = (a: unknown) => ({ publishApproval: JSON.stringify(a) });
const issue = (deps: any, o: any = {}) => deps.approvals.issue('publish', publishApproval(o));

describe('smartvideoPostmillPublish', () => {
  it('without approval it returns approval_required and sends nothing', async () => {
    const deps = makeDeps();
    const out = await tools(deps).smartvideoPostmillPublish.execute(PUBLISH_ARGS, ctx());
    expect(out).toMatchObject({ status: 'approval_required', sideEffect: 'publish', executed: false, request: { kind: 'publish', postId: 'draft_1', platforms: ['instagram'], contentHash: TARGET.contentHash } });
    expect(out.request.summary).toContain('Spring sale');
    expect(out.message).toMatch(/cannot approve it yourself/);
    expect(deps.publisher.submit).not.toHaveBeenCalled();
    expect(deps.publisher.describe).toHaveBeenCalledWith({ orgId: 'org_1', userId: 'user_1' }, { draftId: 'draft_1', integrationIds: ['int_1'] });
  });

  it('asks for approval in comms mode too (the upstream YES/NO gate is in addition, not instead)', async () => {
    expect(await tools(makeDeps()).smartvideoPostmillPublish.execute(PUBLISH_ARGS, ctx({ mode: 'comms' }))).toMatchObject({ status: 'approval_required' });
  });

  it('has no schedule argument: publishing is Publish Now only', async () => {
    const deps = makeDeps();
    const out = await tools(deps, (d: any) => d).smartvideoPostmillPublish.execute({ ...PUBLISH_ARGS, publishAt: '2026-07-01T09:00:00Z' }, ctx());
    expect(out).toMatchObject({ status: 'refused', code: 'invalid_arguments' });
    expect(deps.publisher.submit).not.toHaveBeenCalled();
  });

  it('with a valid, issued, signed approval it submits once and does not claim the post is live', async () => {
    const deps = makeDeps();
    const approval = issue(deps);
    const out = await tools(deps).smartvideoPostmillPublish.execute(PUBLISH_ARGS, ctx({ extra: withApproval(approval) }));
    expect(out).toMatchObject({ status: 'ok', executed: true, submissionId: 'sub_1', submissionState: 'submitted', publishConfirmed: false });
    expect(out.notice).toMatch(/not confirmed live/);
    expect(deps.publisher.submit).toHaveBeenCalledTimes(1);
    expect(deps.publisher.submit).toHaveBeenCalledWith({ orgId: 'org_1', userId: 'user_1' }, { draftId: 'draft_1', integrationIds: ['int_1'], idempotencyKey: TARGET.contentHash }, approval);
  });

  it('an approval is single use: replaying it is refused', async () => {
    const deps = makeDeps();
    const approval = issue(deps);
    const t = tools(deps);
    const c = () => ctx({ extra: withApproval(approval) });
    expect((await t.smartvideoPostmillPublish.execute(PUBLISH_ARGS, c())).status).toBe('ok');
    expect(await t.smartvideoPostmillPublish.execute(PUBLISH_ARGS, c())).toMatchObject({ status: 'refused', code: 'approval_not_redeemable' });
    expect(deps.publisher.submit).toHaveBeenCalledTimes(1);
  });

  const refusals: Array<[string, any]> = [
    ['granted by a different user', { approvedBy: 'user_2' }],
    ['granted by an automated principal', { approvedBy: 'agent:publisher' }],
    ['for a different post', { postId: 'draft_2' }],
    ['for different content (the post changed after approval)', { contentHash: 'other_hash_0123456789' }],
    ['not covering the platform', { platforms: ['tiktok'] }],
    ['covering no platform', { platforms: [] }],
    ['unsigned (agent tools need a host-signed Publish Now)', { signature: undefined }],
    ['expired', { expiresAt: new Date(NOW - 1).toISOString() }],
    ['dated in the future', { approvedAt: new Date(NOW + 3_600_000).toISOString(), expiresAt: new Date(NOW + 3_700_000).toISOString() }],
    ['valid for too long', { expiresAt: new Date(NOW + 24 * 3_600_000).toISOString() }],
    ['with its dates the wrong way round', { approvedAt: new Date(NOW + 1000).toISOString() , expiresAt: new Date(NOW + 500).toISOString() }],
    ['for another action (schedule)', { action: 'schedule' }],
    ['carrying extra fields', { approved: true }],
  ];
  it.each(refusals)('refuses an approval that is %s', async (_n, mutate) => {
    const deps = makeDeps();
    const doc = { ...publishApproval(), ...mutate };
    deps.approvals.issue('publish', doc);
    const out = await tools(deps).smartvideoPostmillPublish.execute(PUBLISH_ARGS, ctx({ extra: withApproval(doc) }));
    expect(out).toMatchObject({ status: 'refused', code: 'approval_invalid' });
    expect(deps.publisher.submit).not.toHaveBeenCalled();
    expect(deps.approvals.isUsed('publish', doc)).toBe(false);
  });

  it('refuses a well-formed approval the host never issued (forged context)', async () => {
    const deps = makeDeps();
    const out = await tools(deps).smartvideoPostmillPublish.execute(PUBLISH_ARGS, ctx({ extra: withApproval(publishApproval()) }));
    expect(out).toMatchObject({ code: 'approval_not_redeemable' });
    expect(deps.publisher.submit).not.toHaveBeenCalled();
  });

  it('an approval for one post and content cannot publish another post, or changed content', async () => {
    const deps = makeDeps();
    const approval = issue(deps);
    deps.publisher.describe.mockImplementation(async (_a: any, r: any) => ({ ...TARGET, postId: r.draftId, contentHash: r.draftId === 'draft_3' ? 'edited_hash_0123456789' : TARGET.contentHash }));
    const t = tools(deps);
    for (const draftId of ['draft_2', 'draft_3']) {
      expect(await t.smartvideoPostmillPublish.execute({ ...PUBLISH_ARGS, draftId }, ctx({ extra: withApproval(approval) })), draftId).toMatchObject({ status: 'refused', code: 'approval_invalid' });
    }
    deps.publisher.describe.mockImplementation(async () => ({ ...TARGET, platforms: ['instagram', 'tiktok'] }));
    expect(await t.smartvideoPostmillPublish.execute({ ...PUBLISH_ARGS, integrationIds: ['int_1', 'int_2'] }, ctx({ extra: withApproval(approval) }))).toMatchObject({ code: 'approval_invalid', message: expect.stringContaining('tiktok') });
    expect(deps.publisher.submit).not.toHaveBeenCalled();
    expect(deps.approvals.isUsed('publish', approval)).toBe(false);
  });

  it('a draft that does not exist or is not a draft is not published, no approval is requested, and none is spent', async () => {
    const deps = makeDeps();
    const approval = issue(deps);
    const t = tools(deps);
    const c = () => ctx({ extra: withApproval(approval) });
    deps.publisher.describe.mockResolvedValueOnce(null);
    expect(await t.smartvideoPostmillPublish.execute(PUBLISH_ARGS, c())).toMatchObject({ status: 'error', code: 'draft_not_found' });
    deps.publisher.describe.mockResolvedValueOnce({ ...TARGET, status: 'published' });
    expect(await t.smartvideoPostmillPublish.execute(PUBLISH_ARGS, c())).toMatchObject({ status: 'error', code: 'draft_not_publishable' });
    deps.publisher.describe.mockResolvedValueOnce({ ...TARGET, platforms: [] });
    expect(await t.smartvideoPostmillPublish.execute(PUBLISH_ARGS, c())).toMatchObject({ status: 'error', code: 'no_destinations' });
    deps.publisher.describe.mockResolvedValueOnce(null);
    expect(await t.smartvideoPostmillPublish.execute(PUBLISH_ARGS, ctx())).toMatchObject({ status: 'error', code: 'draft_not_found' }); // not even asked for approval
    expect(deps.publisher.submit).not.toHaveBeenCalled();
    expect(deps.approvals.isUsed('publish', approval)).toBe(false);
  });

  it('if the publish flow fails after approval, the failure is an error and the approval stays spent', async () => {
    const deps = makeDeps();
    deps.publisher.submit.mockRejectedValue(new Error('boom'));
    const approval = issue(deps);
    const out = await tools(deps).smartvideoPostmillPublish.execute(PUBLISH_ARGS, ctx({ extra: withApproval(approval) }));
    expect(out).toMatchObject({ status: 'error' });
    expect(deps.approvals.isUsed('publish', approval)).toBe(true);
  });

  it('validates the arguments before anything else happens', async () => {
    const deps = makeDeps();
    const t = tools(deps, (d: any) => d);
    expect(await t.smartvideoPostmillPublish.execute({ ...PUBLISH_ARGS, integrationIds: [] }, ctx())).toMatchObject({ code: 'invalid_arguments' });
    expect(deps.publisher.describe).not.toHaveBeenCalled();
  });
});
