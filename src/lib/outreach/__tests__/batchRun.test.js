import { describe, it, expect, vi } from 'vitest';
import {
  generationScope, newBatch, restartItems, setStep, setState, rowState, rowText, batchCounts, pendingIds, scopeIds, isResumable, interrupted,
  saveBatch, loadBatch, clearBatch, batchKey, voiceEach, summarizeReasons, carryVariants, publishedVariantsOf, needsSpeechRequest, createDoneFlusher, scopeContacts, subsetNeedsSnapshot, composedFailed, droppedClips, windowChanged,
} from '../batchRun.js';
import { failedProspects, retryPlan, regeneratePlan, retryCostMessage, mergeRetriedLinks } from '../prospectRetry.js';
import { lipsyncContacts, isLipsyncCached, clipKey, introKey, introSeconds } from '../lipsync.js';

// SYNTHETIC contacts and results. Nothing here calls a service.
const people = (n) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, firstName: `P${i}`, company: `Co${i}`, website: `https://co${i}.test` }));
const rowsOf = (statuses) => ({ rows: statuses.map((status, i) => ({ id: `c${i}`, status })) });
const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, dump: () => [...m] }; };

describe('generationScope: who a generation covers', () => {
  const contacts = people(5);
  it('generates only the approved prospects and says who was skipped and why', () => {
    const s = generationScope({ contacts, review: rowsOf(['approved', 'ready', 'approved', 'changed', 'needs-asset']) });
    expect(s.mode).toBe('approved');
    expect(s.ids).toEqual(['c0', 'c2']);
    expect(s.skipped.map((x) => x.id)).toEqual(['c1', 'c3', 'c4']);
    expect(s.skipped.find((x) => x.id === 'c3').reason).toMatch(/changed since you approved/i);
    expect(s.note).toMatch(/2 approved prospects; 3 skipped/);
  });
  it('with nothing approved yet keeps today\'s behaviour (everyone) and says so', () => {
    const s = generationScope({ contacts, review: rowsOf(['ready', 'missing', 'ready', 'failed', 'ready']) });
    expect(s.mode).toBe('all'); expect(s.ids).toHaveLength(5); expect(s.skipped).toEqual([]);
    expect(s.note).toMatch(/No prospect is approved yet/);
  });
  it('before any review exists it is everyone and says so (a first generation)', () => {
    const s = generationScope({ contacts, review: null });
    expect(s.mode).toBe('all'); expect(s.ids).toHaveLength(5); expect(s.note).toMatch(/Nothing is reviewed yet, so every prospect is generated/);
  });
  it('only:null forces everyone even when some are approved', () => {
    expect(generationScope({ contacts, review: rowsOf(['approved', 'ready', 'ready', 'ready', 'ready']), only: null }).ids).toHaveLength(5);
  });
  it('an explicit list is exactly those prospects (retry one, regenerate one); everyone else is "kept as it was"', () => {
    const s = generationScope({ contacts, review: rowsOf(['approved', 'approved', 'approved', 'approved', 'approved']), only: ['c3'] });
    expect(s.mode).toBe('only'); expect(s.ids).toEqual(['c3']); expect(s.skipped).toHaveLength(4);
    expect(s.skipped[0].reason).toMatch(/kept as it was/);
  });
  it('never silently generates zero: approved rows that are no longer contacts fall back to everyone', () => {
    const s = generationScope({ contacts: people(2), review: { rows: [{ id: 'gone', status: 'approved' }, { id: 'c0', status: 'ready' }] } });
    expect(s.mode).toBe('all'); expect(s.ids).toEqual(['c0', 'c1']);
  });
  it('summarizes the reasons in words', () => {
    expect(summarizeReasons([{ reason: 'Not approved yet' }, { reason: 'Not approved yet' }, { reason: 'Failed: try it again first' }])).toBe('2 not approved yet, 1 failed: try it again first');
  });
});

describe('the run record: per-prospect rows, pause and resume persistence', () => {
  const contacts = people(4);
  const flags = { site: true, voice: true, lipsync: true };
  const scope = { mode: 'approved', ids: ['c0', 'c1', 'c2'], skipped: [{ id: 'c3', reason: 'Not approved yet' }] };
  const fresh = () => newBatch({ id: 'r1', campaignId: 'camp', scope, contacts, flags, now: 1 });

  it('has one row per prospect with the steps this campaign does (lip-sync only when on) and skipped rows with their reason', () => {
    const b = fresh();
    expect(b.items).toHaveLength(4);
    expect(b.items[0].steps).toEqual({ site: 'wait', voice: 'wait', lipsync: 'wait', thumb: 'wait' });
    expect(rowState(b.items[3])).toBe('skipped'); expect(rowText(b.items[3])).toBe('Skipped: Not approved yet');
    const noSync = newBatch({ id: 'r2', scope, contacts, flags: { site: false, voice: true, lipsync: false } });
    expect(noSync.items[0].steps).toMatchObject({ site: 'na', lipsync: 'na' });
  });
  it('rows move through voicing, lip-sync, ready, cached and failed', () => {
    let b = fresh();
    b = setStep(b, 'c0', 'site', 'work'); expect(rowText(b.items[0])).toBe('Capturing background\u2026');
    b = setStep(b, 'c0', 'site', 'done'); b = setStep(b, 'c0', 'voice', 'work'); expect(rowText(b.items[0])).toBe('Voicing greeting\u2026');
    b = setStep(b, 'c0', 'voice', 'done'); b = setStep(b, 'c0', 'lipsync', 'work'); expect(rowText(b.items[0])).toBe('Lip-syncing\u2026');
    b = setStep(b, 'c0', 'lipsync', 'done'); b = setStep(b, 'c0', 'thumb', 'done'); expect(rowState(b.items[0])).toBe('ready');
    for (const k of ['site', 'voice', 'lipsync', 'thumb']) b = setStep(b, 'c1', k, 'cached');
    expect(rowState(b.items[1])).toBe('cached');
    b = setStep(b, 'c2', 'voice', 'failed', 'MuAPI said no');
    expect(rowState(b.items[2])).toBe('failed'); expect(rowText(b.items[2])).toMatch(/Failed \(voicing greeting\): MuAPI said no/);
    expect(batchCounts(b)).toMatchObject({ total: 4, ready: 1, cached: 1, failed: 1, skipped: 1 });
  });
  it('a skipped prospect can never be changed by a step update', () => {
    const b = setStep(fresh(), 'c3', 'voice', 'work');
    expect(b.items[3].steps).toEqual({});
  });
  it('retrying one prospect restarts only that row; the others keep their state', () => {
    let b = fresh();
    for (const id of ['c0', 'c1']) for (const k of ['site', 'voice', 'lipsync', 'thumb']) b = setStep(b, id, k, 'done');
    b = setStep(b, 'c2', 'voice', 'failed', 'x');
    const before = JSON.stringify(b.items.filter((i) => i.id !== 'c2'));
    const r = restartItems(b, ['c2'], flags);
    expect(JSON.stringify(r.items.filter((i) => i.id !== 'c2'))).toBe(before);
    expect(r.items[2].steps.voice).toBe('wait'); expect(r.items[2].error).toBe('');
    expect(r.mode).toBe('only');
  });
  it('persists ids and statuses only (no media, no links) and a reload offers Resume for a paused or interrupted run', () => {
    const storage = memory();
    let b = setStep(fresh(), 'c0', 'voice', 'done');
    b = setStep(b, 'c1', 'voice', 'work');
    expect(saveBatch(storage, 'owner', b)).toBe(true);
    const raw = storage.dump()[0][1];
    expect(raw).not.toMatch(/https?:|blob:|\.mp3|\.mp4|@/);
    expect(raw.length).toBeLessThan(3000);
    const back = loadBatch(storage, 'owner', 'camp');
    expect(back.items).toHaveLength(4);
    expect(isResumable(back)).toBe(true);
    const after = interrupted(back);                           // the tab closed mid-run: nothing is running any more
    expect(after.state).toBe('paused');
    expect(after.items[1].steps.voice).toBe('wait');           // mid-step goes back to waiting
    expect(after.items[0].steps.voice).toBe('done');           // finished work is kept
    expect(pendingIds(after)).toEqual(['c0', 'c1', 'c2']);     // c0 still has later steps; the skipped one is never pending
    expect(scopeIds(after)).toEqual(['c0', 'c1', 'c2']);
    expect(loadBatch(storage, 'someone-else', 'camp')).toBeNull(); // per owner
    clearBatch(storage, 'owner', 'camp');
    expect(loadBatch(storage, 'owner', 'camp')).toBeNull();
    expect(batchKey('o', 'c')).toBe('outreach-batch-run:o:c');
  });
  it('a finished or stopped run is not offered Resume; a corrupt record is ignored', () => {
    const done = setState(fresh(), 'complete');
    expect(isResumable(done)).toBe(false);
    expect(isResumable(setState(fresh(), 'stopped'))).toBe(false);
    const s = memory(); s.setItem(batchKey('o', 'camp'), '{not json'); expect(loadBatch(s, 'o', 'camp')).toBeNull();
    s.setItem(batchKey('o', 'camp'), JSON.stringify({ v: 2, items: [] })); expect(loadBatch(s, 'o', 'camp')).toBeNull();
  });
  it('a resumed run does not downgrade finished steps (resume skips completed work)', () => {
    let b = setStep(fresh(), 'c0', 'voice', 'done');
    b = { ...setState(b, 'running'), resumed: true };
    expect(setStep(b, 'c0', 'voice', 'cached').items[0].steps.voice).toBe('done');
    expect(setStep(b, 'c0', 'voice', 'failed', 'x').items[0].steps.voice).toBe('failed'); // a real failure is still shown
  });
  it('holds 500 prospects in a few tens of KB', () => {
    const many = people(500);
    const b = newBatch({ id: 'big', campaignId: 'c', scope: { mode: 'all', ids: many.map((c) => c.id), skipped: [] }, contacts: many, flags });
    expect(JSON.stringify(b).length).toBeLessThan(90000);
  });
});

describe('voiceEach: one prospect failing is theirs only', () => {
  const profiles = people(4).map((p) => ({ id: p.id, firstName: p.firstName }));
  // A stand-in for voiceForContacts: calls generate once per contact with that contact's line.
  const voiceFor = async ({ contacts, generate }) => {
    const variants = {};
    for (const c of contacts) { const a = await generate(`Hi ${c.firstName}`); variants[c.id] = { url: a.url, duration: a.duration }; }
    return { variants, skipped: [] };
  };
  it('keeps going after a failure, lists the failed prospect with the reason, and voices the rest', async () => {
    const generate = vi.fn(async (line) => { if (line === 'Hi P1') throw new Error('Voice request failed (HTTP 500)'); return { url: `${line}.mp3`, duration: 1 }; });
    const events = [];
    const out = await voiceEach({ text: 'Hi {{firstname}}', contacts: profiles, generate, voiceFor, onContact: (e) => events.push(`${e.id}:${e.status}`) });
    expect(Object.keys(out.variants)).toEqual(['c0', 'c2', 'c3']);
    expect(out.failed).toEqual([{ id: 'c1', name: 'P1', error: 'Voice request failed (HTTP 500)' }]);
    expect(events).toContain('c1:failed'); expect(events).toContain('c3:done');
  });
  it('a failed greeting voice is listed under needs-attention and can be tried again on its own', () => {
    const draft = { background: { mode: 'solid' }, voice: {}, kind: 'greeting', contacts: people(3), voiceErrors: { c1: 'Voice request failed (HTTP 500)', gone: 'x' }, campaign: { links: [{ contactId: 'c0' }] } };
    const f = failedProspects(draft);
    expect(f).toEqual([{ contactId: 'c1', name: 'P1', kinds: ['voice'], reasons: ['Voice request failed (HTTP 500)'] }]);
    const plan = retryPlan(draft, 'c1');
    expect(plan).toMatchObject({ contactId: 'c1', voice: true, lipsync: false, only: ['c1'] });
    expect(retryPlan(draft, 'c0')).toBeNull();
  });
  it('stops on Stop without recording a failure', async () => {
    const ctrl = new AbortController();
    const generate = async (line) => { ctrl.abort(); return { url: `${line}.mp3`, duration: 1 }; };
    await expect(voiceEach({ text: 't', contacts: profiles, generate, voiceFor, signal: ctrl.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('the second prospect with the same line reuses the first one\'s greeting (one request, as the studio\'s voice cache does)', async () => {
    const cache = new Map(); let requests = 0;
    const generate = async (line) => { if (!cache.has(line)) { requests += 1; cache.set(line, { url: `${line}.mp3`, duration: 1 }); } return cache.get(line); };
    const same = [{ id: 'a', firstName: 'Ann' }, { id: 'b', firstName: 'Ann' }, { id: 'c', firstName: 'Bo' }];
    const out = await voiceEach({ text: 't', contacts: same, generate, voiceFor });
    expect(requests).toBe(2); expect(out.variants.a.url).toBe(out.variants.b.url);
  });
});

describe('retry and regenerate: costs and merging', () => {
  it('mergeRetriedLinks leaves every other prospect\'s link, thumbnail and lip-sync result untouched', () => {
    const old = [
      { contactId: 'c0', link: 'L0', thumbnailUrl: 't0', stillUrl: 's0', lipsynced: true, followedUp: true },
      { contactId: 'c1', link: 'L1', thumbnailUrl: 't1', stillUrl: 's1', lipsyncError: 'boom' },
      { contactId: 'c2', link: 'L2', thumbnailUrl: 't2', stillUrl: 's2' },
    ];
    const fresh = [{ contactId: 'c0', link: 'L0b' }, { contactId: 'c1', link: 'L1b', lipsynced: true }, { contactId: 'c2', link: 'L2b' }];
    const merged = mergeRetriedLinks(old, fresh, ['c1']);
    expect(merged[0]).toBe(old[0]); expect(merged[2]).toBe(old[2]);
    expect(merged[1]).toMatchObject({ link: 'L1b', lipsynced: true, thumbnailUrl: 't1', stillUrl: 's1' });
    expect(merged[1].lipsyncError).toBeUndefined();
  });
  it('regeneratePlan works for a prospect that did not fail and is null for a stranger', () => {
    const draft = { kind: 'greeting', voice: { lipsync: true }, contacts: people(2) };
    expect(regeneratePlan(draft, 'c1')).toMatchObject({ contactId: 'c1', voice: true, lipsync: true, only: ['c1'] });
    expect(regeneratePlan(draft, 'nope')).toBeNull();
    expect(regeneratePlan({ ...draft, kind: 'same' }, 'c1')).toMatchObject({ voice: false, lipsync: false });
  });
  it('asks before anything paid and stays silent when everything is reused or free', () => {
    const plan = { name: 'Ann', lipsync: true };
    expect(retryCostMessage(plan, { voiceCached: true, lipsyncCached: false })).toMatch(/one paid lip-sync video request/);
    expect(retryCostMessage(plan, { voiceCached: true, lipsyncCached: true })).toBeNull();       // saved clip: free
    expect(retryCostMessage({ name: 'Ann', lipsync: false }, { voiceCached: false })).toMatch(/paid speech request/);
    expect(retryCostMessage({ name: 'Ann', lipsync: false }, { voiceCached: false, localVoice: true })).toBeNull(); // the free local voice
    expect(retryCostMessage({ name: 'Ann', lipsync: false }, { voiceCached: true })).toBeNull();
    expect(retryCostMessage({ name: 'Ann', lipsync: true }, { voiceCached: true, verb: 'Regenerate' })).toMatch(/^Regenerate Ann again\?/);
  });
});

describe('lipsyncContacts: no duplicate paid calls, only the asked prospects, Pause between jobs', () => {
  const draft = { video: { url: 'https://v.test/rec.mp4', duration: 20 }, voice: { fallbackDuration: 1.5 } };
  const variants = { a: { url: 'a.wav', duration: 1.5 }, b: { url: 'b.wav', duration: 1.5 }, c: { url: 'c.wav', duration: 1.5 }, d: { url: 'a.wav', duration: 1.5 } };
  const deps = { cutIntro: async () => new Blob(['i']), padAudio: async () => new Blob(['p']), copyClip: async (u) => u };
  const upload = async (f) => `https://store.test/${f.name}`;
  const make = () => { const calls = []; return { calls, lipSync: async ({ audio_url }) => { calls.push(audio_url); return { url: `https://muapi.test/${calls.length}.mp4` }; } }; };

  it('everyone: one paid request per DISTINCT greeting (a and d share one), and a second run pays nothing', async () => {
    const m = make(); const cache = {};
    const r1 = await lipsyncContacts({ draft, variants, upload, lipSync: m.lipSync, cache, deps });
    expect(m.calls).toHaveLength(3); expect(r1.paid).toBe(3); expect(Object.keys(r1.clips).sort()).toEqual(['a', 'b', 'c', 'd']);
    const r2 = await lipsyncContacts({ draft, variants, upload, lipSync: m.lipSync, cache, deps });
    expect(m.calls).toHaveLength(3); expect(r2.paid).toBe(0); expect(r2.clips).toEqual(r1.clips);
  });
  it('only:[b] pays for b alone, reuses saved clips for the others and requests nothing for a prospect with no clip', async () => {
    const m = make(); const cache = {};
    cache[introKey(draft.video.url, introSeconds(draft, variants))] = 'https://store.test/intro.mp4';
    cache[clipKey(draft.video.url, introSeconds(draft, variants), 'a.wav')] = 'https://store.test/a-clip.mp4';
    const r = await lipsyncContacts({ draft, variants, upload, lipSync: m.lipSync, cache, deps, only: ['b'] });
    expect(m.calls).toHaveLength(1);
    expect(Object.keys(r.clips).sort()).toEqual(['a', 'b', 'd']);   // a and d from the saved clip, b newly made
    expect(r.failed).toEqual([]);                                      // c was not asked for: nothing is requested or reported for it
  });
  it('only:[] (a retry that was not confirmed for payment) requests nothing at all', async () => {
    const m = make();
    const r = await lipsyncContacts({ draft, variants, upload, lipSync: m.lipSync, cache: {}, deps, only: [] });
    expect(m.calls).toHaveLength(0); expect(r.paid).toBe(0); expect(r.failed).toEqual([]);
  });
  it('isLipsyncCached tells the cost before asking', () => {
    const cache = { [clipKey(draft.video.url, introSeconds(draft, variants), 'a.wav')]: 'x' };
    expect(isLipsyncCached(draft, variants, 'a', cache)).toBe(true);
    expect(isLipsyncCached(draft, variants, 'd', cache)).toBe(true);
    expect(isLipsyncCached(draft, variants, 'b', cache)).toBe(false);
    expect(isLipsyncCached(draft, variants, 'zzz', cache)).toBe(false);
  });
  it('Pause: beforeJob holds the next job; jobs already running finish; resuming continues without repeating a request', async () => {
    const m = make(); let release; let paused = true; const gate = new Promise((r) => { release = r; });
    const events = [];
    const run = lipsyncContacts({
      draft, variants, upload, lipSync: m.lipSync, cache: {}, deps, concurrency: 1,
      beforeJob: async () => { if (m.calls.length === 1 && paused) await gate; },
      onContact: (e) => events.push(`${e.contactIds.join('+')}:${e.status}`),
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(m.calls).toHaveLength(1);           // the first prospect finished, then it held
    paused = false; release();
    const r = await run;
    expect(m.calls).toHaveLength(3); expect(r.failed).toEqual([]);
    expect(events).toEqual(['a+d:work', 'a+d:done', 'b:work', 'b:done', 'c:work', 'c:done']);
  });
  it('a failed job reports that prospect only', async () => {
    let n = 0; const ls = async () => { n += 1; if (n === 2) throw new Error('lip-sync failed'); return { url: 'https://muapi.test/ok.mp4' }; };
    const r = await lipsyncContacts({ draft, variants, upload, lipSync: ls, cache: {}, deps, concurrency: 1 });
    expect(r.failed).toEqual(['b']); expect(r.errors.b).toBe('lip-sync failed'); expect(Object.keys(r.clips).sort()).toEqual(['a', 'c', 'd']);
  });
});

describe('review fixes: a subset run never changes the others', () => {
  const contacts = people(3);
  it('regenerating one prospect after the script changed keeps every other prospect\'s published greeting (cache misses or not)', () => {
    const previous = publishedVariantsOf({ c0: { url: 'https://s/a.mp3', duration: 1, text: 'Hi P0' }, c1: { url: 'https://s/b.mp3', duration: 2, text: 'Hi P1' }, c2: { url: 'blob:x' } });
    expect(previous.c2).toBeUndefined();
    const fresh = { c1: { url: 'https://s/new.mp3', duration: 1 } };            // only the target was voiced with the new settings
    const out = carryVariants({ contacts, onlyIds: new Set(['c1']), variants: fresh, previous });
    expect(out.c0).toBe(previous.c0); expect(out.c1).toBe(fresh.c1); expect(out.c2).toBeUndefined();
    expect(JSON.stringify(out.c0)).toBe(JSON.stringify(previous.c0));
  });
  it('a full run takes only what it voiced', () => {
    expect(carryVariants({ contacts, onlyIds: null, variants: { c0: { url: 'u' } }, previous: { c1: { url: 'old' } } })).toEqual({ c0: { url: 'u' } });
  });
  it('a website-only retry with an uncached greeting needs a speech request (so it must ask); a cached or local one does not', () => {
    const draft = { kind: 'greeting', voice: { mode: 'stock' } };
    const c = contacts[0];
    expect(needsSpeechRequest({ draft, contact: c, line: 'Hi P0', cached: () => null })).toBe(true);
    expect(needsSpeechRequest({ draft, contact: c, line: 'Hi P0', cached: () => ({ url: 'u' }) })).toBe(false);
    expect(needsSpeechRequest({ draft: { ...draft, voice: { mode: 'local' } }, contact: c, line: 'x', cached: () => null })).toBe(false);
    expect(needsSpeechRequest({ draft, contact: c, line: 'x', cached: () => null, clipFree: false })).toBe(false);
    expect(needsSpeechRequest({ draft: { kind: 'same' }, contact: c, line: 'x', cached: () => null })).toBe(false);
    expect(retryCostMessage({ name: 'P0', lipsync: false }, { voiceCached: false })).toMatch(/paid speech request/);
  });
  it('a thumbnail is recorded done only after its urls are saved: a reload mid-loop never finds done without them', () => {
    const disk = { links: [], batch: [] }; const live = [];
    const f = createDoneFlusher({ persist: () => { disk.links = [...live]; }, record: (id) => disk.batch.push(id), every: 10 });
    live.push('url-p0'); f.add('p0');                                   // one thumbnail finished, loop still running
    expect(disk.batch).toEqual([]);                                     // not 'done' yet
    const reloaded = { ...disk };                                       // reload now: nothing is done, nothing half-saved
    expect(reloaded.batch.every((id) => reloaded.links.includes(`url-${id}`))).toBe(true);
    f.flush(); expect(disk.batch).toEqual(['p0']); expect(disk.links).toContain('url-p0'); // saved first, then recorded
    for (let i = 1; i <= 10; i += 1) { live.push(`url-p${i}`); f.add(`p${i}`); }
    expect(disk.batch.every((id) => disk.links.includes(`url-${id}`))).toBe(true);
    expect(disk.batch).toHaveLength(11);
  });
});

describe('review fixes round 2', () => {
  it('a subset capture includes the home page AND the chosen background page of every targeted prospect, and nobody else\'s', async () => {
    const { sitesToCapture } = await import('../draft.js');
    const draft = { background: { fallbackSite: '' }, contacts: [
      { id: 'a', website: 'https://a.example/', backgroundPage: 'https://a.example/about' },
      { id: 'b', website: 'https://b.example/', backgroundPage: 'https://b.example/team' },
      { id: 'c', website: 'https://c.example/' },
    ] };
    expect(sitesToCapture(draft, new Set(['a'])).sort()).toEqual(['https://a.example/', 'page:https://a.example/about']);
    expect(sitesToCapture(draft, new Set(['c']))).toEqual(['https://c.example/']);
    expect(sitesToCapture(draft)).toHaveLength(5); // unchanged for a full run
  });
  it('retrying a failed greeting voice in a lip-sync campaign also redoes the dependent lip-sync, and asks before paying for it', () => {
    const draft = { background: { mode: 'solid' }, kind: 'greeting', voice: { lipsync: true, mode: 'stock' }, contacts: people(2), voiceErrors: { c0: 'voice failed' }, campaign: { links: [] } };
    const plan = retryPlan(draft, 'c0');
    expect(plan).toMatchObject({ voice: true, lipsync: true, only: ['c0'] });
    const ask = retryCostMessage(plan, { voiceCached: false, lipsyncCached: false });
    expect(ask).toMatch(/paid speech request/); expect(ask).toMatch(/paid lip-sync video request/);
    expect(retryPlan({ ...draft, voice: { lipsync: false } }, 'c0')).toMatchObject({ voice: true, lipsync: false });
  });
});

describe('VO-10 A review round 4', () => {
  it('a restarted run resumes only its own targets, not rows of earlier runs', () => {
    const flags = { site: false, voice: true, lipsync: false };
    const b = newBatch({ id: 'b', campaignId: 'k', scope: { ids: ['c0', 'c1', 'c2'], mode: 'all', skipped: [] }, contacts: people(3), flags });
    const r = restartItems(b, ['c2'], flags);
    r.items.find((i) => i.id === 'c1').steps.voice = 'failed';           // an older row that is still unfinished
    expect(scopeIds(r)).toEqual(['c2']);
    expect(pendingIds(r)).toEqual(['c2']);
  });
  it('the published greeting of every other prospect wins over a different cached one', () => {
    const out = carryVariants({ contacts: people(3), onlyIds: new Set(['c0']), variants: { c0: { url: 'new0' }, c1: { url: 'cache1-changed' } }, previous: { c1: { url: 'pub1' }, c2: { url: 'pub2' } } });
    expect(out).toEqual({ c0: { url: 'new0' }, c1: { url: 'pub1' }, c2: { url: 'pub2' } });
  });
  it('done is recorded only after a successful save', () => {
    let ok = false; const rec = [];
    const f = createDoneFlusher({ persist: () => ok, record: (id) => rec.push(id), every: 1 });
    f.add('a'); expect(rec).toEqual([]);                                  // save failed: still pending
    ok = true; f.flush(); expect(rec).toEqual(['a']);
  });
  it('a subset run only prepares its own prospects', () => {
    expect(scopeContacts(people(4), new Set(['c1', 'c3'])).map((c) => c.id)).toEqual(['c1', 'c3']);
    expect(scopeContacts(people(4), null)).toHaveLength(4);
  });
  it('a subset run on a campaign with no recorded greetings stops before spending', () => {
    const links = [{ contactId: 'c0', voiced: true }, { contactId: 'c1', voiced: true }];
    expect(subsetNeedsSnapshot({ contacts: people(2), onlyIds: new Set(['c0']), previous: {}, links, cachedFor: () => false })).toEqual(['c1']);
    expect(subsetNeedsSnapshot({ contacts: people(2), onlyIds: new Set(['c0']), previous: { c1: { url: 'u' } }, links, cachedFor: () => false })).toEqual([]);
    expect(subsetNeedsSnapshot({ contacts: people(2), onlyIds: new Set(['c0']), previous: {}, links, cachedFor: () => true })).toEqual([]);
    expect(subsetNeedsSnapshot({ contacts: people(2), onlyIds: null, previous: {}, links, cachedFor: () => false })).toEqual([]);
  });
  it('another prospect cannot lose its lip-sync clip, or have the shared window change', () => {
    const links = [{ contactId: 'c0', lipsynced: true }, { contactId: 'c1', lipsynced: true }];
    expect(droppedClips({ contacts: people(2), onlyIds: new Set(['c0']), links, clips: { c0: {} } })).toEqual(['c1']);
    expect(droppedClips({ contacts: people(2), onlyIds: new Set(['c0']), links, clips: { c0: {}, c1: {} } })).toEqual([]);
    expect(windowChanged(4, 5)).toBe(true); expect(windowChanged(4, 4)).toBe(false); expect(windowChanged(undefined, 5)).toBe(false);
  });
  it('a composed thumbnail failure is the explicit failed issue only', () => {
    const res = { problems: [{ contactId: 'c1', issues: [{ id: 'failed', level: 'error' }] }, { contactId: 'c2', issues: [{ id: 'contrast', level: 'warn' }] }] };
    expect(composedFailed(res, 'c1')).toBe(true); expect(composedFailed(res, 'c2')).toBe(false); expect(composedFailed(res, 'c0')).toBe(false);
  });
});

