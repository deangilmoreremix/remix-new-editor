import { describe, it, expect, vi } from 'vitest';
import {
  collectGreetings, summarizeGreetingChecks, framesWithin, adviceItems, buildAdviceOptions, mouthAdvice, MAX_DISTINCT_GREETINGS,
} from '../../../lib/outreach/mouthCheck.js';
import { draftGreetings } from '../../../lib/outreach/mouthGreetings.js';
import { speakRequest } from '../../../lib/outreach/draft.js';

// SYNTHETIC drafts and results. No real face, voice or audio.
const people = (n) => Array.from({ length: n }, (_, i) => ({ id: String(i), name: `P${i}` }));

describe('collectGreetings: each prospect\'s own greeting, deduped and capped', () => {
  it('groups prospects by identical audio, falls back to the single greeting for the unvoiced, counts the unchecked', () => {
    const voiced = { 'hi a': { url: 'a.mp3', duration: 1.5 }, 'hi b': { url: 'b.mp3', duration: 2 } };
    const lines = { 0: 'hi a', 1: 'hi a', 2: 'hi b', 3: 'hi c' };
    const r = collectGreetings({ contacts: people(4), lineFor: (c) => lines[c.id], lookup: (l) => voiced[l] || null, fallback: { url: 'f.mp3', seconds: 1.2 } });
    expect(r.groups.map((g) => [g.url, g.ids])).toEqual([['a.mp3', ['0', '1']], ['b.mp3', ['2']], ['f.mp3', ['3']]]);
    expect(r.total).toBe(4); expect(r.distinct).toBe(3); expect(r.capped).toBe(false); expect(r.unchecked).toBe(0);
    const none = collectGreetings({ contacts: people(2), lineFor: () => 'x', lookup: () => null });
    expect(none.groups).toEqual([]); expect(none.unchecked).toBe(2);
  });
  it('caps the number of distinct greetings decoded (first ones, in prospect order) and says how many were left', () => {
    const r = collectGreetings({ contacts: people(50), lineFor: (c) => `l${c.id}`, lookup: (l) => ({ url: `${l}.mp3`, duration: 1 }) });
    expect(r.groups).toHaveLength(MAX_DISTINCT_GREETINGS); expect(r.distinct).toBe(50); expect(r.capped).toBe(true); expect(r.notChecked).toBe(38);
    expect(r.groups[0].ids).toEqual(['0']);
    expect(collectGreetings({ contacts: people(5), lineFor: (c) => `l${c.id}`, lookup: (l) => ({ url: `${l}.mp3`, duration: 1 }), cap: 2 }).groups).toHaveLength(2);
  });
  it('with no contacts, or a lookup that throws, only the single greeting is used', () => {
    expect(collectGreetings({ contacts: [], fallback: { url: 'f.mp3', seconds: 2 } }).groups).toEqual([{ url: 'f.mp3', seconds: 2, ids: [], names: [] }]);
    const r = collectGreetings({ contacts: people(2), lineFor: () => { throw new Error('x'); }, fallback: { url: 'f.mp3', seconds: 2 } });
    expect(r.groups[0].ids).toEqual(['0', '1']);
  });
});

describe('draftGreetings: finds the greetings the Voice step and campaign made (draft.voiceCache), without any request', () => {
  const draft = () => {
    const d = { greeting: 'Hi {{firstname}}!', language: 'English', kind: 'greeting', voice: { mode: 'stock', stockVoice: 'Wise_Woman', fallbackUrl: 'fb.mp3', fallbackDuration: 1.4 }, voiceCache: {},
      contacts: [{ id: 'a', firstName: 'Ana' }, { id: 'b', firstName: 'Bo' }, { id: 'c', firstName: 'Ana' }, { id: 'd', firstName: 'Cy' }] };
    d.voiceCache[JSON.stringify(speakRequest(d, 'Hi Ana!'))] = { url: 'ana.mp3', duration: 1.8 };
    d.voiceCache[JSON.stringify(speakRequest(d, 'Hi Bo!'))] = { url: 'bo.mp3', duration: 1.1 };
    return d;
  };
  it('per-prospect greetings by name (same name = same audio), the rest on the fallback', () => {
    const r = draftGreetings(draft());
    expect(r.groups.map((g) => [g.url, g.seconds, g.ids])).toEqual([['ana.mp3', 1.8, ['a', 'c']], ['bo.mp3', 1.1, ['b']], ['fb.mp3', 1.4, ['d']]]);
    expect(r.single).toEqual({ url: 'fb.mp3', seconds: 1.4 }); expect(r.groups[0].names).toEqual(['Ana', 'Ana']);
  });
  it('local voice looks greetings up as spoken, after the respellings', () => {
    const d = draft(); d.voice = { ...d.voice, mode: 'local', localVoice: 'af_heart', speed: 1 }; d.voiceCache = {}; d.voice.respell = { Ana: 'Ah-na' };
    d.voiceCache[JSON.stringify(speakRequest(d, 'Hi Ah-na!'))] = { url: 'local-ana.wav', duration: 2 };
    expect(draftGreetings(d).groups[0]).toMatchObject({ url: 'local-ana.wav', ids: ['a', 'c'] });
  });
  it('blob URLs from a previous session are not used; with no greeting text only the single greeting counts; never mutates the draft', () => {
    const d = draft(); d.voiceCache[JSON.stringify(speakRequest(d, 'Hi Bo!'))] = { url: 'blob:x', duration: 1 };
    expect(draftGreetings(d).groups.map((g) => g.url)).toEqual(['ana.mp3', 'fb.mp3']);
    const copy = JSON.stringify(d); const same = { ...d, greeting: '', kind: 'same' };
    expect(draftGreetings(same).groups).toHaveLength(1); expect(JSON.stringify(d)).toBe(copy);
  });
  it('a draft without any greeting has nothing to check', () => {
    expect(draftGreetings({ greeting: 'Hi {{firstname}}', voice: {}, contacts: [{ id: 'a', firstName: 'A' }] }).groups).toEqual([]);
  });
});

const res = (verdict, reason = 'x') => ({ verdict, reason, coverage: 1, talking: verdict === 'risky', agreement: 0.1, metrics: {}, series: { t: [], mouth: [], speech: [] } });
const item = (verdict, ids, url = `${verdict}${ids[0]}`) => ({ url, seconds: 2, ids, names: ids.map((i) => `P${i}`), result: res(verdict) });

describe('summarizeGreetingChecks: the worst greeting, with counts', () => {
  it('risky beats unknown beats ok; counts greetings and prospects; lists the first affected', () => {
    const items = [item('ok', ['0', '1']), item('risky', ['2', '3', '4']), item('unknown', ['5']), item('risky', ['6', '7', '8', '9'])];
    const s = summarizeGreetingChecks(items, { listMax: 3 });
    expect(s.verdict).toBe('risky'); expect(s.greetings).toEqual({ total: 4, risky: 2, unknown: 1, ok: 1 }); expect(s.prospects).toEqual({ total: 10, risky: 7, unknown: 1, ok: 2 });
    expect(s.affectedNames).toEqual(['P2', 'P3', 'P4']); expect(s.affectedMore).toBe(4); expect(s.affectedIds).toHaveLength(7);
  });
  it('unknown/ok semantics unchanged: all ok is ok, any unknown with no risky is unknown, nothing is nothing', () => {
    expect(summarizeGreetingChecks([item('ok', ['0']), item('ok', ['1'])]).verdict).toBe('ok');
    expect(summarizeGreetingChecks([item('ok', ['0']), item('unknown', ['1'])]).verdict).toBe('unknown');
    expect(summarizeGreetingChecks([])).toBeNull();
  });
  it('framesWithin keeps only the frames inside a shorter greeting window', () => {
    expect(framesWithin([{ t: 0.1 }, { t: 1.9 }, { t: 2.5 }], 2).map((f) => f.t)).toEqual([0.1, 1.9]);
  });
});

describe('advice contract helpers', () => {
  it('buildAdviceOptions keeps only name-card, cover and rerecord-name functions; the paid lip-sync can never be wired', () => {
    const f = () => {};
    expect(Object.keys(buildAdviceOptions({ 'name-card': f, cover: f, 'rerecord-name': f, 'paid-lipsync': f, 'paid-lip-sync': f, other: f, bad: 3 }))).toEqual(['name-card', 'cover', 'rerecord-name']);
    expect(buildAdviceOptions(null)).toEqual({});
  });
  it('adviceItems: nothing unless risky; paid lip-sync is information only; actions pass the affected ids and a throwing handler is contained', () => {
    expect(adviceItems('ok')).toEqual([]);
    const card = vi.fn(); const boom = vi.fn(() => { throw new Error('x'); }); const paid = vi.fn();
    const items = adviceItems('risky', { 'name-card': card, cover: boom, 'paid-lipsync': paid }, { affectedIds: ['a', 'b'] });
    expect(items.map((i) => i.id)).toEqual(mouthAdvice('risky')); expect(items.map((i) => !!i.action)).toEqual([true, true, false, false]);
    expect(items.find((i) => i.id === 'paid-lipsync')).toMatchObject({ informationOnly: true, action: null });
    items[0].action(); expect(card).toHaveBeenCalledWith({ affectedIds: ['a', 'b'] });
    expect(() => items[1].action()).not.toThrow(); expect(boom).toHaveBeenCalled(); expect(paid).not.toHaveBeenCalled();
  });
});
