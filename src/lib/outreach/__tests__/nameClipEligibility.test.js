// VO-09 repair A + B: ONE eligibility rule for recorded name clips (voicing, splice, preview, export, publication, cover), and the published-clip
// snapshot that removal / replacement must leave alone until a successful republication. Unit level: synthetic data only.
import { describe, expect, it } from 'vitest';
import { defaultDraft, buildCampaignProject } from '../draft.js';
import { timelineToComposition } from '../../editor/remotion/timelineToComposition.js';
import {
  withClip, withoutClip, usableClips, recordedClips, ineligibleClips, hasUsableClip, clipEligibility, pendingClipChanges, queueRows, queueSummary, nextToRecord,
  spliceNameClips, sharedVideoSeconds, NAME_CLIP_MAX_SECONDS,
} from '../nameClips.js';
import { draftGreetings } from '../mouthGreetings.js';

const SILENCE = 'https://store/silence.wav';
const ann = { id: 'c1', firstName: 'Ann', email: 'a@x.example' };
const bo = { id: 'c2', firstName: 'Bo', email: 'b@x.example' };
const cy = { id: 'c3', firstName: 'Cy', email: 'c@x.example' };
const noName = { id: 'c4', firstName: '', email: 'd@x.example' };
const V = { c1: { url: 'https://store/a.mp3', duration: 2 }, c2: { url: 'https://store/b.mp3', duration: 2 }, c3: { url: 'https://store/c.mp3', duration: 2 } };

function draftWith({ videoSeconds = 20, clips = {}, published = {}, extra = {} } = {}) {
  const d = defaultDraft();
  d.video = { url: 'https://store/rec.webm', duration: videoSeconds, hasAudio: true, type: 'both' };
  d.voice = { ...d.voice, mode: 'clone', cloneVoiceId: 'voice_abc123', consent: { at: '2026-11-15T00:00:00Z', userId: 'u1' }, fallbackUrl: 'https://store/g.mp3', fallbackDuration: 1.8 };
  d.cta = { enabled: true, label: 'Book', url: 'https://cal.com/me' };
  d.contacts = [ann, bo, cy, noName];
  let nc = {};
  for (const [id, secs] of Object.entries(clips)) nc = withClip(nc, d.contacts.find((c) => c.id === id), { url: `https://store/name-${id}-${secs}.webm`, duration: secs });
  d.nameClips = nc;
  d.nameClipsPublished = published;
  Object.assign(d, extra);
  return d;
}

describe('A. one eligibility rule', () => {
  it('a clip fits when its length plus the 0.5 s guard is within the shared recording, and is at most 8 s', () => {
    const d = draftWith({ videoSeconds: 3, clips: { c1: 2.5, c2: 2.6, c3: 1 } });
    expect(clipEligibility(d, ann).eligible).toBe(true); // 2.5 + 0.5 = 3.0 <= 3
    const bad = clipEligibility(d, bo);
    expect(bad).toMatchObject({ eligible: false, code: 'too-long-for-recording' });
    expect(bad.reason).toMatch(/2\.6 s but your shared recording is only 3 s/);
    expect(clipEligibility(d, cy).eligible).toBe(true);
    expect(clipEligibility(d, noName).eligible).toBe(false);
    const long = draftWith({ videoSeconds: 60, clips: { c1: 9 } });
    expect(clipEligibility(long, ann)).toMatchObject({ eligible: false, code: 'over-cap' });
    expect(NAME_CLIP_MAX_SECONDS).toBe(8);
  });

  it('measures the recording like the campaign project does (whole seconds, at least 1)', () => {
    expect(sharedVideoSeconds({ video: { duration: 2.6 } })).toBe(3);
    expect(sharedVideoSeconds({ video: { duration: 0.2 } })).toBe(1);
  });

  it('MIXED: only the clips that fit are usable, the others are listed with a reason, and nobody is dropped', () => {
    const d = draftWith({ videoSeconds: 6, clips: { c1: 2, c2: 5.8, c3: 4 } });
    expect(Object.keys(recordedClips(d))).toEqual(['c1', 'c2', 'c3']);
    expect(Object.keys(usableClips(d))).toEqual(['c1', 'c3']);
    expect(ineligibleClips(d)).toMatchObject([{ contactId: 'c2', name: 'Bo', code: 'too-long-for-recording' }]);
  });

  it('voicing: an ineligible clip does NOT exclude the prospect from generating the AI greeting (the review finding)', () => {
    const d = draftWith({ videoSeconds: 3, clips: { c1: 1.5, c2: 4 } });
    // the same predicate OutreachStudio uses: voiced unless a usable clip stands in for the greeting
    const voiced = d.contacts.filter((c) => d.voice.lipsync || !hasUsableClip(d, c)).map((c) => c.id);
    expect(voiced).toEqual(['c2', 'c3', 'c4']); // c1 has a usable clip; c2 (clip too long) is still voiced
  });

  it('lip-sync switches every clip off, and nobody is called ineligible for it', () => {
    const d = draftWith({ clips: { c1: 2 }, extra: { voice: { ...draftWith().voice, lipsync: true } } });
    expect(usableClips(d)).toEqual({});
    expect(ineligibleClips(d)).toEqual([]);
  });

  it('the splice uses the same rule: the clips that fit are spliced with a slot as long as the longest of THEM', () => {
    const d = draftWith({ videoSeconds: 6, clips: { c1: 2, c2: 5.8, c3: 4 } });
    const p = buildCampaignProject(d, { variants: V, nameSilenceUrl: SILENCE, now: 1000 });
    const intro = p.tracks.flatMap((t) => t.items).find((i) => i.id.startsWith('outreach-name-'));
    expect(Object.keys(intro.aiPerContact.variants)).toEqual(['c1', 'c3']);
    const voice = p.tracks.find((t) => t.id.startsWith('track-voiceover')).items[0];
    expect(Object.keys(voice.tts.variants).sort()).toEqual(['c1', 'c2', 'c3']); // c2 keeps its AI greeting; c1 and c3 are silenced
    expect(voice.tts.variants.c2.url).toBe(V.c2.url);
    expect(voice.tts.variants.c1.nameClip).toBe(true);
    // the exact same set is what the preview and the export draw
    const url = (c) => timelineToComposition(p, { profile: { id: c.id } }).layers.filter((l) => l.kind === 'video').sort((a, b) => a.from - b.from)[0].src;
    expect(url(ann)).toBe('https://store/name-c1-2.webm');
    expect(url(cy)).toBe('https://store/name-c3-4.webm');
    expect(url(bo)).toBe('https://store/rec.webm'); // the shared recording plays for the prospect whose clip does not fit
  });

  it('recording too short for the LONGEST clip: the long clip is out, the shorter ones still play (before: the whole splice was rejected)', () => {
    const d = draftWith({ videoSeconds: 3, clips: { c1: 2.5, c2: 4 } });
    const res = spliceNameClips([{ id: 'track-video-x', type: 'video', items: [{ id: 'outreach-video-x', type: 'video', src: 'https://store/rec.webm', left: 0, width: 100 }] }], d, { id: 'x', videoSeconds: 3, T: 3, silenceUrl: SILENCE });
    expect(res.applied).toEqual(['c1']);
    expect(res.slot).toBe(2.5);
  });

  it('recording too short for EVERY clip: nothing is spliced, with an honest reason, and every prospect keeps the AI greeting', () => {
    const d = draftWith({ videoSeconds: 2, clips: { c1: 2, c2: 3 } });
    const res = spliceNameClips([], d, { id: 'x', videoSeconds: 2, T: 2, silenceUrl: SILENCE });
    expect(res.applied).toEqual([]);
    expect(res.skipped).toMatch(/No recorded clip fits/);
    const voiced = d.contacts.filter((c) => !hasUsableClip(d, c)).map((c) => c.id);
    expect(voiced).toEqual(['c1', 'c2', 'c3', 'c4']);
  });

  it('greeting cover: a prospect whose clip is ineligible gets the ordinary cover (their voice is the AI greeting); an eligible one does not', () => {
    const d = draftWith({ videoSeconds: 6, clips: { c1: 2, c2: 5.8 }, extra: { greetingCover: { nameCard: { on: false }, mode: 'freeze', still: { url: 'https://store/still.jpg', src: 'https://store/rec.webm', at: 0.5 } } } });
    const p = buildCampaignProject(d, { variants: V, nameSilenceUrl: SILENCE, now: 1000 });
    const freeze = p.tracks.find((t) => t.id === 'track-greeting-freeze').items[0];
    expect(freeze.endByContact.c1).toBe(0); // eligible clip: no cover
    expect(freeze.endByContact.c2).toBeGreaterThan(0.5); // ineligible clip: the AI greeting plays, so it is covered
  });

  it('mouth check: the ineligible prospect is checked (they hear the synthetic greeting), the eligible one is not', () => {
    const d = draftWith({ videoSeconds: 6, clips: { c1: 2, c2: 5.8 } });
    const g = draftGreetings(d, { lookup: () => ({ url: 'https://store/x.mp3', duration: 2 }) });
    expect(g.skipped).toBe(1);
  });

  it('the queue says so in words, per prospect, and "next to record" offers the ineligible clip again', () => {
    const d = draftWith({ videoSeconds: 6, clips: { c1: 2, c2: 5.8, c3: 1 } });
    const rows = queueRows(d);
    const bad = rows.find((r) => r.contactId === 'c2');
    expect(bad).toMatchObject({ state: 'recorded', eligible: false });
    expect(bad.outcome).toMatch(/not used: Bo hears the AI greeting/);
    expect(bad.outcome).toMatch(/shorter clip/);
    expect(queueSummary(rows).ineligible).toBe(1);
    expect(nextToRecord(rows, '').contactId).toBe('c2');
  });
});

describe('B. the published clip snapshot', () => {
  const pub = (d) => Object.fromEntries(Object.entries(usableClips(d)).map(([id, c]) => [id, c.url]));

  it('nothing is pending right after publication, and nothing is pending before a campaign has clips', () => {
    const d = draftWith({ clips: { c1: 2 } });
    expect(pendingClipChanges(d)).toEqual([{ contactId: 'c1', kind: 'added' }]);
    d.nameClipsPublished = pub(d);
    expect(pendingClipChanges(d)).toEqual([]);
    expect(queueRows(d)[0].inVideo).toBe(true);
    expect(pendingClipChanges(draftWith())).toEqual([]);
  });

  it('REMOVING a published clip is a pending change; the snapshot is untouched', () => {
    const d = draftWith({ clips: { c1: 2, c2: 3 } });
    d.nameClipsPublished = pub(d);
    const snapshot = { ...d.nameClipsPublished };
    d.nameClips = withoutClip(d.nameClips, ann);
    expect(d.nameClipsPublished).toEqual(snapshot);
    expect(pendingClipChanges(d)).toEqual([{ contactId: 'c1', kind: 'removed' }]);
    const row = queueRows(d)[0];
    expect(row).toMatchObject({ state: 'missing', pendingChange: 'removed', inVideo: false });
    expect(row.outcome).toMatch(/published video still plays your earlier clip/);
    expect(queueSummary(queueRows(d)).pending).toBe(1);
  });

  it('REPLACING a published clip is a pending change; the row says the old clip is still published', () => {
    const d = draftWith({ clips: { c1: 2 } });
    d.nameClipsPublished = pub(d);
    d.nameClips = withClip(d.nameClips, ann, { url: 'https://store/name-new.webm', duration: 2.4 });
    expect(pendingClipChanges(d)).toEqual([{ contactId: 'c1', kind: 'replaced' }]);
    const row = queueRows(d)[0];
    expect(row).toMatchObject({ inVideo: false, pendingChange: 'replaced' });
    expect(row.outcome).toMatch(/still plays your earlier clip/);
  });

  it('a published clip that stops fitting (the recording was replaced by a shorter one) is a pending removal, not silent', () => {
    const d = draftWith({ clips: { c1: 4 } });
    d.nameClipsPublished = pub(d);
    d.video = { ...d.video, duration: 3 };
    expect(pendingClipChanges(d)).toEqual([{ contactId: 'c1', kind: 'removed' }]);
    expect(queueRows(d)[0].outcome).toMatch(/published video still plays your earlier clip/);
  });

  it('republication success: the snapshot becomes the usable set and nothing is pending (what generateCampaign does after publishVideo)', () => {
    const d = draftWith({ clips: { c1: 2, c2: 3 } });
    d.nameClipsPublished = pub(d);
    d.nameClips = withoutClip(withClip(d.nameClips, bo, { url: 'https://store/name-new.webm', duration: 2 }), ann);
    expect(pendingClipChanges(d)).toHaveLength(2);
    d.nameClipsPublished = pub(d);
    expect(pendingClipChanges(d)).toEqual([]);
    expect(d.nameClipsPublished).toEqual({ c2: 'https://store/name-new.webm' });
  });
});
