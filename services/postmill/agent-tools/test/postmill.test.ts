import { describe, expect, it, vi } from 'vitest';
import { ctx, identityCreateTool, makeDeps, tools } from './helpers';

const run = (deps: any, name: string, args: unknown, c = ctx()) => tools(deps)[name].execute(args, c);
const DRAFT = { videoUrl: 'https://cdn.example.com/v.mp4', caption: 'Spring sale', projectId: 'p1' };

describe('smartvideoPostmillDraftCreate', () => {
  it('creates a draft only: not scheduled, not published, and says so', async () => {
    const deps = makeDeps();
    const out = await run(deps, 'smartvideoPostmillDraftCreate', DRAFT);
    expect(out).toMatchObject({ status: 'ok', draftId: 'draft_1', state: 'draft', scheduled: false, published: false, videoVerified: false });
    expect(out.notice).toMatch(/could not confirm/);
    const [actor, req] = deps.postmill.createDraft.mock.calls[0];
    expect(actor).toEqual({ orgId: 'org_1', userId: 'user_1' });
    expect(req).toMatchObject({ videoUrl: DRAFT.videoUrl, caption: 'Spring sale', projectId: 'p1' });
    expect(req.idempotencyKey).toMatch(/^[0-9a-f]{32}$/);
    expect(req).not.toHaveProperty('scheduledAt');
    expect(req).not.toHaveProperty('type');
    expect(deps.publisher.submit).not.toHaveBeenCalled();
  });
  it('the same request gives the same idempotency key', async () => {
    const deps = makeDeps();
    await run(deps, 'smartvideoPostmillDraftCreate', DRAFT);
    await run(deps, 'smartvideoPostmillDraftCreate', DRAFT);
    expect(deps.postmill.createDraft.mock.calls[0][1].idempotencyKey).toBe(deps.postmill.createDraft.mock.calls[1][1].idempotencyKey);
  });
  it('refuses a video URL that is not a public https URL', async () => {
    const deps = makeDeps();
    for (const videoUrl of ['http://cdn.example.com/v.mp4', 'https://localhost/v.mp4', 'https://169.254.169.254/v.mp4', 'file:///v.mp4', 'https://192.168.0.2/v.mp4']) {
      expect(await run(deps, 'smartvideoPostmillDraftCreate', { ...DRAFT, videoUrl }), videoUrl).toMatchObject({ status: 'refused', code: 'unsafe_url' });
    }
    expect(deps.postmill.createDraft).not.toHaveBeenCalled();
  });
  it('with a verifier, a URL that is not a finished export is refused, and a verified one is reported as verified', async () => {
    const verify = vi.fn(async (_a: any, url: string) => url.endsWith('done.mp4'));
    const deps = makeDeps({ verifyCompletedVideo: verify });
    expect(await run(deps, 'smartvideoPostmillDraftCreate', { ...DRAFT, videoUrl: 'https://cdn.example.com/random.mp4' })).toMatchObject({ status: 'error', code: 'video_not_completed' });
    expect(deps.postmill.createDraft).not.toHaveBeenCalled();
    expect(await run(deps, 'smartvideoPostmillDraftCreate', { ...DRAFT, videoUrl: 'https://cdn.example.com/done.mp4' })).toMatchObject({ status: 'ok', videoVerified: true });
  });
  it('a failing Postmill call is an error, not a draft', async () => {
    const deps = makeDeps();
    deps.postmill.createDraft.mockRejectedValue(new Error('500'));
    expect(await run(deps, 'smartvideoPostmillDraftCreate', DRAFT)).toMatchObject({ status: 'error' });
  });
});

describe('smartvideoPostmillDraftGet', () => {
  it('returns the draft with its revision, as untrusted content', async () => {
    const out = await run(makeDeps(), 'smartvideoPostmillDraftGet', { draftId: 'draft_1' });
    expect(out).toMatchObject({ status: 'ok', draft: { id: 'draft_1', caption: 'Spring sale', postStatus: 'draft' }, untrustedContent: true });
  });
  it('missing is an error', async () => {
    expect(await run(makeDeps(), 'smartvideoPostmillDraftGet', { draftId: 'nope' })).toMatchObject({ status: 'error', code: 'draft_not_found' });
  });
});

describe('planning tools carry planning metadata only', () => {
  it('campaign create', async () => {
    const deps = makeDeps();
    const out = await run(deps, 'smartvideoCampaignCreate', { name: 'Spring', startDate: '2026-06-01T00:00:00Z', endDate: '2026-06-30T00:00:00Z', tags: ['a'] });
    expect(out).toMatchObject({ status: 'ok', id: 'camp_1', planningOnly: true, scheduled: false, published: false });
    expect(deps.postmill.createCampaign.mock.calls[0][1]).toEqual({ name: 'Spring', startDate: '2026-06-01T00:00:00Z', endDate: '2026-06-30T00:00:00Z', tags: ['a'] });
    for (const f of [deps.postmill.createDraft, deps.publisher.submit, deps.muapi.generate]) expect(f).not.toHaveBeenCalled();
  });
  it('rejects an end before the start', async () => {
    const deps = makeDeps();
    expect(await tools(deps, identityCreateTool).smartvideoCampaignCreate.execute({ name: 'x', startDate: '2026-06-30T00:00:00Z', endDate: '2026-06-01T00:00:00Z' }, ctx())).toMatchObject({ code: 'invalid_arguments' });
    expect(deps.postmill.createCampaign).not.toHaveBeenCalled();
  });
  it('calendar entry becomes a campaign note, never a post', async () => {
    const deps = makeDeps();
    const out = await run(deps, 'smartvideoCalendarPlanEntry', { campaignId: 'camp_1', plannedFor: '2026-07-01T09:00:00Z', title: 'Launch reel', notes: 'Post after the newsletter', channelHint: 'instagram' });
    expect(out).toMatchObject({ status: 'ok', entryId: 'entry_1', planningOnly: true, scheduled: false, published: false });
    expect(out.notice).toMatch(/No post was created or scheduled/);
    expect(deps.postmill.addPlanningEntry).toHaveBeenCalledTimes(1);
    for (const f of [deps.postmill.createDraft, deps.publisher.submit, deps.muapi.generate]) expect(f).not.toHaveBeenCalled();
  });
  it('requires a real date', async () => {
    const deps = makeDeps();
    expect(await tools(deps, identityCreateTool).smartvideoCalendarPlanEntry.execute({ campaignId: 'c', plannedFor: 'next week', title: 't' }, ctx())).toMatchObject({ code: 'invalid_arguments' });
    expect(deps.postmill.addPlanningEntry).not.toHaveBeenCalled();
  });
});
