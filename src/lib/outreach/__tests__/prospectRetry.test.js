import { describe, it, expect, vi } from 'vitest';
import { failedProspects, retryPlan, mergeRetriedLinks, retryCostMessage } from '../prospectRetry.js';
import { lipsyncContacts, clipKey, introKey, introSeconds } from '../lipsync.js';
import { cachedVoice, defaultDraft, speakRequest, siteKey } from '../draft.js';

const draftWith = (over = {}) => ({
  ...defaultDraft(),
  video: { url: 'https://cdn.x/rec.mp4', duration: 20, hasAudio: true, type: 'camera' },
  background: { ...defaultDraft().background, mode: 'website', fallbackSite: 'https://fallback.test' },
  voice: { ...defaultDraft().voice, mode: 'stock', stockVoice: 'Wise_Woman', lipsync: true },
  contacts: [
    { id: 'c1', firstName: 'Ann', lastName: 'A', email: 'a@x.co', website: 'https://one.test' },
    { id: 'c2', firstName: 'Bob', lastName: 'B', email: 'b@x.co', website: 'https://two.test' },
    { id: 'c3', firstName: 'Cy', lastName: 'C', email: 'c@x.co', website: 'https://three.test' },
  ],
  siteErrors: { [siteKey('https://one.test')]: 'URL returned an error.' },
  campaign: { id: 'v1', links: [
    { contactId: 'c1', name: 'Ann A', link: 'https://s/watch/v1?c=c1', thumbnailUrl: 't1.gif', stillUrl: 't1.jpg' },
    { contactId: 'c2', name: 'Bob B', link: 'https://s/watch/v1?c=c2', thumbnailUrl: 't2.gif', lipsyncError: 'Lip-sync took too long' },
    { contactId: 'c3', name: 'Cy C', link: 'https://s/watch/v1?c=c3', thumbnailUrl: 't3.gif', followedUpAt: '2026-01-01' },
  ] },
  ...over,
});

describe('which prospects failed', () => {
  it('lists each prospect once, with what went wrong', () => {
    const d = draftWith();
    d.campaign.links[0].lipsyncError = 'No video came back';
    expect(failedProspects(d)).toEqual([
      { contactId: 'c1', name: 'Ann A', kinds: ['site', 'lipsync'], reasons: ['URL returned an error.', 'No video came back'] },
      { contactId: 'c2', name: 'Bob B', kinds: ['lipsync'], reasons: ['Lip-sync took too long'] },
    ]);
  });
  it('ignores website errors when the campaign does not use website backgrounds', () => {
    expect(failedProspects(draftWith({ background: { ...defaultDraft().background, mode: 'recording' } })).map((f) => f.contactId)).toEqual(['c2']);
  });
  it('is empty when nothing failed', () => {
    expect(failedProspects({ ...defaultDraft(), contacts: [], campaign: { id: 'v', links: [{ contactId: 'c1' }] } })).toEqual([]);
  });
});

describe('what trying one prospect again does', () => {
  it('plans only that prospect: the website to capture, and lip-sync while it is on', () => {
    const d = draftWith();
    expect(retryPlan(d, 'c1')).toEqual({ contactId: 'c1', name: 'Ann A', kinds: ['site'], sites: [siteKey('https://one.test')], voice: false, lipsync: false, only: ['c1'] });
    expect(retryPlan(d, 'c2')).toMatchObject({ kinds: ['lipsync'], sites: [], lipsync: true, only: ['c2'] });
  });
  it('has nothing to do for a prospect that did not fail, an unknown one, or lip-sync that was switched off since', () => {
    expect(retryPlan(draftWith(), 'c3')).toBeNull();
    expect(retryPlan(draftWith(), 'nope')).toBeNull();
    expect(retryPlan(draftWith({ voice: { ...defaultDraft().voice, lipsync: false } }), 'c2')).toBeNull();
  });
  it('asks before anything paid, says what it costs and that nobody else is charged, and asks nothing for a free website capture', () => {
    expect(retryCostMessage(retryPlan(draftWith(), 'c1'))).toBeNull();
    // a free website retry still asks if its greeting is not saved (then it must voice it again, which is paid)
    expect(retryCostMessage(retryPlan(draftWith(), 'c1'), { voiceCached: false })).toMatch(/one paid speech request on your MuAPI key/);
    const m = retryCostMessage(retryPlan(draftWith(), 'c2'), { voiceCached: true });
    expect(m).toMatch(/one paid lip-sync video request \(about \$0\.05\)/);
    expect(m).toMatch(/Nobody else is charged/);
    expect(m).not.toMatch(/speech request/);
    expect(retryCostMessage(retryPlan(draftWith(), 'c2'), { voiceCached: false })).toMatch(/one paid speech request.*and one paid lip-sync/);
  });
});

describe('merging the result back', () => {
  const fresh = [
    { contactId: 'c1', name: 'Ann A', link: 'https://s/watch/v1?c=c1&websiteShotUrl=NEW', site: 'own' },
    { contactId: 'c2', name: 'Bob B', link: 'https://s/watch/v1?c=c2&CHANGED', lipsynced: true },
    { contactId: 'c3', name: 'Cy C', link: 'https://s/watch/v1?c=c3&CHANGED' },
    { contactId: 'c4', name: 'New N', link: 'https://s/watch/v1?c=c4' },
  ];
  it('gives the retried prospect the fresh link (keeping its old thumbnail) and leaves everyone else exactly as they were', () => {
    const d = draftWith();
    const out = mergeRetriedLinks(d.campaign.links, fresh, ['c1']);
    expect(out[0]).toEqual({ thumbnailUrl: 't1.gif', stillUrl: 't1.jpg', contactId: 'c1', name: 'Ann A', link: 'https://s/watch/v1?c=c1&websiteShotUrl=NEW', site: 'own' });
    expect(out[1]).toBe(d.campaign.links[1]); // the very same object: untouched, its lip-sync error still shows
    expect(out[2]).toBe(d.campaign.links[2]); // follow-up mark and thumbnail kept
    expect(out[3]).toBe(fresh[3]); // a contact added since has no old link
  });
  it('clears a lip-sync error that the retry fixed (the fresh link has none)', () => {
    const d = draftWith();
    const out = mergeRetriedLinks(d.campaign.links, fresh, ['c2']);
    expect(out[1].lipsyncError).toBeUndefined();
    expect(out[1].lipsynced).toBe(true);
    expect(out[1].thumbnailUrl).toBe('t2.gif');
  });
  it('copes with no old links', () => {
    expect(mergeRetriedLinks(undefined, fresh, ['c1'])).toEqual(fresh);
    expect(mergeRetriedLinks([], undefined, ['c1'])).toEqual([]);
  });
});

describe('the voice cache peek', () => {
  it('finds a greeting voiced earlier and never makes a request', () => {
    const d = draftWith();
    const key = JSON.stringify(speakRequest(d, 'Hi Ann'));
    d.voiceCache = { [key]: { url: 'https://cdn.x/ann.mp3', duration: 1.4 }, [JSON.stringify(speakRequest(d, 'Hi Bob'))]: { url: 'blob:gone', duration: 1 } };
    expect(cachedVoice(d, 'Hi Ann')).toEqual({ url: 'https://cdn.x/ann.mp3', duration: 1.4 });
    expect(cachedVoice(d, 'Hi Bob')).toBeNull(); // a blob: link stops working when the page closes
    expect(cachedVoice(d, 'Hi Cy')).toBeNull();
  });
});

describe('lip-sync for one prospect only (only)', () => {
  const draft = draftWith();
  const variants = { c1: { url: 'a.mp3', duration: 1 }, c2: { url: 'b.mp3', duration: 1 }, c3: { url: 'c.mp3', duration: 1 } };
  const seconds = introSeconds(draft, variants);
  const mk = (cache) => {
    const upload = vi.fn(async (f) => `https://store/${f.name}`);
    const lipSync = vi.fn(async () => ({ url: 'https://ls/new.mp4' }));
    return { upload, lipSync, run: (only) => lipsyncContacts({ draft, variants, upload, lipSync, cache, only, concurrency: 1, deps: { cutIntro: async () => new Blob(['v']), padAudio: async () => new Blob(['a']), copyClip: async (u) => u } }) };
  };

  it('pays for that prospect alone; the others come from the saved clips and nothing is requested for them', async () => {
    const cache = { [introKey(draft.video.url, seconds)]: 'https://store/intro.mp4', [clipKey(draft.video.url, seconds, 'a.mp3')]: 'https://store/ann-clip.mp4' };
    const m = mk(cache);
    const out = await m.run(['c2']);
    expect(m.lipSync).toHaveBeenCalledTimes(1); // only Bob's greeting; Cy (not saved, not asked) was left alone
    expect(out.paid).toBe(1);
    expect(out.clips).toEqual({ c1: 'https://store/ann-clip.mp4', c2: 'https://ls/new.mp4' });
    expect(out.failed).toEqual([]); // Cy is not "failed" by this retry
    expect(out.errors).toEqual({});
  });

  it('reports only the retried prospect when it fails again, and does not touch the others', async () => {
    const cache = { [introKey(draft.video.url, seconds)]: 'https://store/intro.mp4' };
    const m = mk(cache);
    m.lipSync.mockRejectedValueOnce(new Error('model busy'));
    const out = await m.run(['c2']);
    expect(out.failed).toEqual(['c2']);
    expect(out.errors).toEqual({ c2: 'model busy' });
    expect(m.lipSync).toHaveBeenCalledTimes(1);
  });

  it('without only it still does every greeting (the existing behaviour)', async () => {
    const m = mk({});
    const out = await m.run(undefined);
    expect(m.lipSync).toHaveBeenCalledTimes(3);
    expect(out.failed).toEqual([]);
  });

  it('shares one request between prospects who hear the same greeting', async () => {
    const m = mk({});
    const shared = { c1: { url: 'a.mp3', duration: 1 }, c2: { url: 'a.mp3', duration: 1 }, c3: { url: 'c.mp3', duration: 1 } };
    const out = await lipsyncContacts({ draft, variants: shared, upload: m.upload, lipSync: m.lipSync, cache: {}, only: ['c2'], concurrency: 1, deps: { cutIntro: async () => new Blob(['v']), padAudio: async () => new Blob(['a']), copyClip: async (u) => u } });
    expect(m.lipSync).toHaveBeenCalledTimes(1);
    expect(Object.keys(out.clips).sort()).toEqual(['c1', 'c2']);
  });
});
