import { describe, expect, it, vi } from 'vitest';
import { sanitizeCues, cuesFor, migrateLegacyCue, activeCues, chaptersOf, currentChapter, seekTarget, parseVtt, activeTranscriptIndex, validateBranching, resolveChoice, sanitizePlaylist, nextClip, pipAvailable, togglePip, prefersReducedMotion, qualityOptions, hrefOf, sanitizeAction, questionOptions, answerKeyOf, limitLeadFields, buildAnswerLead } from '../enhance/interactive.js';

const cta = (o = {}) => ({ type: 'cta', start: 5, label: 'Book', action: { kind: 'link', value: 'https://x.example/book' }, ...o });

describe('cues (VP-057..063)', () => {
  it('validates actions, drops unsafe or empty cues and orders by time', () => {
    const cues = sanitizeCues([
      cta({ id: 'b', start: 20 }), cta({ id: 'a', start: 5 }),
      cta({ action: { kind: 'link', value: 'javascript:alert(1)' } }), cta({ label: '' }), { type: 'weird', start: 1 },
      { type: 'hotspot', start: 3, x: 5, y: -1, label: 'Pizza', action: { kind: 'scroll', value: '#lead' } },
      { type: 'chapter', start: 0, label: 'Intro' }, { type: 'end', start: 0, label: 'Thanks', action: { kind: 'link', value: 'https://x.example' } },
    ], { duration: 60 });
    expect(cues.map((c) => c.id)).toContain('a');
    expect(cues.some((c) => c.type === 'weird')).toBe(false);
    expect(cues.filter((c) => c.type === 'cta')).toHaveLength(2);
    expect(cues.find((c) => c.type === 'hotspot')).toMatchObject({ x: 1, y: 0, ariaLabel: 'Pizza' });
    expect(cues.map((c) => c.start)).toEqual([...cues.map((c) => c.start)].sort((x, y) => x - y));
  });
  it('bounds times to the clip and fixes inverted windows; ids stay unique', () => {
    const c = sanitizeCues([cta({ id: 'x', start: 500, end: 2 }), cta({ id: 'x', start: 1 })], { duration: 30 });
    expect(c.find((q) => q.start === 30).end).toBe(0);
    expect(new Set(c.map((q) => q.id)).size).toBe(2);
    expect(sanitizeCues('nope')).toEqual([]);
    expect(sanitizeCues(Array.from({ length: 80 }, (_, i) => cta({ id: `c${i}`, start: i }))).length).toBe(24);
  });
  it('migrates the legacy single button and does not double up', () => {
    const legacy = { viewerCtaAt: 8, viewerCtaLabel: 'Call us', viewerCtaUrl: 'tel:+15125550100' };
    expect(migrateLegacyCue(legacy)[0]).toMatchObject({ id: 'legacy-cta', type: 'cta', start: 8, action: { kind: 'link' } });
    expect(migrateLegacyCue({ viewerCtaAt: 8, viewerCtaLabel: 'Go', viewerCtaUrl: '#lead' })[0].action).toEqual({ kind: 'scroll', value: '#lead' });
    expect(migrateLegacyCue({ viewerCtaAt: 0, viewerCtaLabel: 'x', viewerCtaUrl: 'https://a.example' })).toEqual([]);
    expect(migrateLegacyCue({ viewerCtaAt: 4, viewerCtaLabel: 'x', viewerCtaUrl: 'javascript:1' })).toEqual([]);
    expect(cuesFor(legacy)).toHaveLength(1);
    expect(cuesFor({ ...legacy, viewerCues: [cta({ id: 'new' })] }).map((c) => c.id)).toEqual(['new']);
  });
  it('active cues follow the playhead: seek back removes, end screen only after the end, replay clears it', () => {
    const cues = sanitizeCues([cta({ id: 'one', start: 5, end: 10 }), cta({ id: 'two', start: 12 }), { type: 'end', start: 0, label: 'Next', action: { kind: 'link', value: 'https://x.example/r' } }]);
    expect(activeCues(cues, 4).map((c) => c.id)).toEqual([]);
    expect(activeCues(cues, 6).map((c) => c.id)).toEqual(['one']);
    expect(activeCues(cues, 11).map((c) => c.id)).toEqual([]);
    expect(activeCues(cues, 20).map((c) => c.id)).toEqual(['two']);
    expect(activeCues(cues, 6).map((c) => c.id)).toEqual(['one']);                 // seek back
    expect(activeCues(cues, 60, { ended: true }).map((c) => c.type)).toEqual(['end']);
    expect(activeCues(cues, 0, { ended: false }).some((c) => c.type === 'end')).toBe(false); // replay clears it
  });
  it('chapters are ordered, bounded and seek inside the trimmed window', () => {
    const ch = chaptersOf(sanitizeCues([{ type: 'chapter', start: 30, label: 'Pricing' }, { type: 'chapter', start: 0, label: 'Intro' }, { type: 'chapter', start: 10, label: '' }]));
    expect(ch.map((c) => c.label)).toEqual(['Intro', 'Pricing']);
    expect(currentChapter(ch, 31).label).toBe('Pricing'); expect(currentChapter(ch, 0.5).label).toBe('Intro'); expect(currentChapter([], 3)).toBeNull();
    expect(seekTarget(90, { duration: 60 })).toBeCloseTo(59.9); expect(seekTarget(2, { startAt: 5 })).toBe(5); expect(seekTarget(50, { startAt: 5, endAt: 20 })).toBeCloseTo(19.9);
  });
  it('actions: href building and seek actions', () => {
    expect(hrefOf(sanitizeAction({ kind: 'link', value: 'https://a.example' }))).toBe('https://a.example');
    expect(hrefOf(sanitizeAction({ kind: 'scroll', value: '#form' }))).toBe('#form');
    expect(sanitizeAction({ kind: 'seek', value: '12' })).toEqual({ kind: 'seek', value: '12' });
    expect(sanitizeAction({ kind: 'seek', value: '-3' })).toBeNull(); expect(sanitizeAction({ kind: 'link', value: 'data:x' })).toBeNull(); expect(sanitizeAction(null)).toBeNull();
  });
});

describe('transcript (VP-062)', () => {
  const vtt = 'WEBVTT\n\n1\n00:00:01.500 --> 00:00:03.000 align:start\n<v Joe>Hello &amp; welcome</v>\n\n00:01:05.000 --> 00:01:07.000\nSecond <b>line</b>\nmore\n\nNOTE comment\n\nbroken --> block';
  it('parses cues, strips tags, and tolerates junk', () => {
    expect(parseVtt(vtt)).toEqual([{ t: 1.5, text: 'Hello & welcome' }, { t: 65, text: 'Second line more' }]);
    expect(parseVtt('')).toEqual([]); expect(parseVtt(null)).toEqual([]);
    expect(activeTranscriptIndex(parseVtt(vtt), 70)).toBe(1); expect(activeTranscriptIndex(parseVtt(vtt), 0)).toBe(-1);
  });
});

describe('branching and playlists (VP-065, VP-066)', () => {
  const clip = (id, extra = {}) => ({ id, title: id, url: `https://cdn.example/${id}.mp4`, choices: [], ...extra });
  it('accepts a bounded acyclic graph and resolves choices', () => {
    const r = validateBranching({ start: 'a', nodes: [clip('a', { choices: [{ label: 'Buy', to: 'b' }, { label: 'Learn', to: 'c' }] }), clip('b'), clip('c', { choices: [{ label: 'Start over', to: 'a', restart: true }] })] });
    expect(r.errors).toEqual([]); expect(r.valid).toBe(true);
    expect(resolveChoice(r.graph, 'a', 1).id).toBe('c');
    expect(resolveChoice(r.graph, 'a', 9).id).toBe('a');    // unknown choice -> stay
    expect(resolveChoice(null, 'a', 0)).toBeNull();
  });
  it('rejects loops, orphans, dead ends, too many nodes/choices and unplayable clips', () => {
    expect(validateBranching({ start: 'a', nodes: [clip('a', { choices: [{ label: 'x', to: 'b' }] }), clip('b', { choices: [{ label: 'back', to: 'a' }] })] }).errors.join()).toMatch(/loop/);
    expect(validateBranching({ start: 'a', nodes: [clip('a'), clip('z')] }).errors.join()).toMatch(/cannot be reached/);
    expect(validateBranching({ start: 'a', nodes: [clip('a', { choices: [{ label: 'x', to: 'nope' }] })] }).errors.join()).toMatch(/leads nowhere/);
    expect(validateBranching({ start: 'a', nodes: [clip('a', { url: 'http://x/a.mp4' })] }).errors.join()).toMatch(/playable https/);
    expect(validateBranching({ start: 'a', nodes: [clip('a', { url: 'https://x/a.jpg' })] }).valid).toBe(false);
    expect(validateBranching({ start: 'n0', nodes: Array.from({ length: 14 }, (_, i) => clip(`n${i}`)) }).errors.join()).toMatch(/at most 12/);
    expect(validateBranching({ start: 'a', nodes: [clip('a', { choices: Array.from({ length: 6 }, (_, i) => ({ label: `c${i}`, to: 'a' })) })] }).errors.join()).toMatch(/more than 4/);
    expect(validateBranching({ start: 'a', nodes: [clip('a', { choices: [{ label: 'again', to: 'b', restart: true }] }), clip('b')] }).errors.join()).toMatch(/first clip/);
    expect(validateBranching(null).valid).toBe(false);
  });
  it('playlist keeps playable https clips in order', () => {
    const l = sanitizePlaylist([{ url: 'https://x/a.mp4', title: 'A' }, { url: 'http://x/b.mp4' }, { url: 'https://x/c.webm', title: 'C' }]);
    expect(l.map((c) => c.title)).toEqual(['A', 'C']); expect(nextClip(l, 0)).toBe(1); expect(nextClip(l, 1)).toBe(-1);
  });
});

describe('browser features are detected, not assumed (VP-067, 068, 133)', () => {
  it('PiP hides when unsupported and toggles on a gesture when supported', async () => {
    expect(pipAvailable({ pictureInPictureEnabled: false })).toBe(false);
    expect(pipAvailable({})).toBe(false);
    const video = { requestPictureInPicture: vi.fn().mockResolvedValue({}) };
    const doc = { pictureInPictureEnabled: true, pictureInPictureElement: null, exitPictureInPicture: vi.fn().mockResolvedValue() };
    expect(pipAvailable(doc, video)).toBe(true);
    expect(await togglePip(video, doc)).toBe(true);
    expect(await togglePip({ ...video, disablePictureInPicture: true }, doc)).toBe(false);
    expect(await togglePip(video, { ...doc, pictureInPictureElement: {} })).toBe(false);   // exits
    expect(doc.exitPictureInPicture).toHaveBeenCalled();
    expect(await togglePip({ requestPictureInPicture: () => Promise.reject(new Error('NotAllowed')) }, doc)).toBe(false);
  });
  it('reduced motion and quality options', () => {
    expect(prefersReducedMotion({ matchMedia: () => ({ matches: true }) })).toBe(true);
    expect(prefersReducedMotion({})).toBe(false); expect(prefersReducedMotion(undefined)).toBe(false);
    expect(qualityOptions(undefined)).toEqual([]); expect(qualityOptions([{ height: 720 }])).toEqual([]);
    expect(qualityOptions([{ height: 360 }, { height: 720 }]).map((q) => q.label)).toEqual(['360p', '720p']);
  });
});

describe('question answers (VP-064)', () => {
  const q = (o = {}) => ({ id: 'q', type: 'question', start: 1, label: 'Which fits you best?', ...o });
  it('keeps old question cues as they were and adds answer settings only when given', () => {
    const [plain] = sanitizeCues([q({ action: { kind: 'seek', value: '4' } })]);
    expect(plain).toMatchObject({ type: 'question', label: 'Which fits you best?', action: { kind: 'seek', value: '4' }, answer: 'text' });
    expect(plain.choices).toBeUndefined(); expect(plain.consent).toBeUndefined();
    const [rich] = sanitizeCues([q({ choices: ['A', ' A ', 'B', '', 'C', 'D', 'E', 'F', 'G'], consent: 'OK to contact me' })]);
    expect(rich.choices).toEqual(['A', 'B', 'C', 'D', 'E', 'F']); expect(rich).toMatchObject({ answer: 'choice', consent: 'OK to contact me' });
    expect(sanitizeCues([q({ answer: 'none' })])[0].answer).toBe('none');
    expect(questionOptions({ choices: 'Yes|No' }).choices).toEqual(['Yes', 'No']);
  });
  it('builds a lead the endpoint accepts: safe key, string values of 500 characters at most, no more than 12 keys', () => {
    expect(answerKeyOf('Which fits you best?')).toBe('Which fits you best');
    expect(answerKeyOf('???')).toBe('Answer'); expect(answerKeyOf('x'.repeat(200)).length).toBeLessThanOrEqual(64);
    const out = limitLeadFields({ 'ok key': 'a'.repeat(900), 'bad/key': 'x', n: 5, ...Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`k${i}`, 'v'])) });
    expect(out['ok key'].length).toBe(500); expect(out['bad/key']).toBeUndefined(); expect(out.n).toBeUndefined();
    expect(Object.keys(out).length).toBe(12);
    Object.keys(limitLeadFields({ a: 'x' })).forEach((k) => expect(k).toMatch(/^[A-Za-z0-9 _.-]{1,64}$/));
  });
  it('refuses an empty answer, a choice that is not offered and a missing consent; sends nothing else', () => {
    const cue = sanitizeCues([q({ choices: ['Service', 'Product'], consent: 'OK to contact me' })])[0];
    expect(buildAnswerLead(cue, { answer: '' }).error).toBeTruthy();
    expect(buildAnswerLead(cue, { answer: 'Other', consent: true }).error).toBeTruthy();
    expect(buildAnswerLead(cue, { answer: 'Service', consent: false }).error).toBeTruthy();
    expect(buildAnswerLead(cue, { answer: 'Service', consent: true }).fields).toEqual({ 'Which fits you best': 'Service', Consent: 'Yes', message: 'Video question: Which fits you best?' });
    expect(buildAnswerLead({ type: 'cta' }, { answer: 'x' }).error).toBeTruthy();
    expect(buildAnswerLead(sanitizeCues([q({ answer: 'none' })])[0], { answer: 'x' }).error).toBeTruthy();
  });
});
