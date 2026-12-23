import { describe, expect, it } from 'vitest';
import { sanitizeCues, MAX_CUES } from '../enhance/interactive.js';
import {
  parseCueText, serializeCues, makeCue, addCue, duplicateCue, deleteCue, updateCue, moveCue, resizeCue, nudgeCue, cueSpan, layoutRows, overlapsOf, cueProblems,
  clampTime, round1, timeFromInput, formatTime, tickStep, nextId, problemCount, MAX_JSON_CHARS,
} from '../enhance/cueModel.js';

const link = { kind: 'link', value: 'https://example.com/book' };
const cta = (o = {}) => ({ id: 'cta-1', type: 'cta', start: 5, end: 9, label: 'Book', action: link, ...o });

describe('parse and serialise (same stored JSON as the player)', () => {
  it('reads empty text, JSON text and an array; says why bad input cannot be edited', () => {
    expect(parseCueText('')).toEqual({ cues: [], error: '' });
    expect(parseCueText('   ')).toEqual({ cues: [], error: '' });
    expect(parseCueText(JSON.stringify([cta()])).cues).toHaveLength(1);
    expect(parseCueText([cta()]).cues).toHaveLength(1);
    expect(parseCueText('[{').error).toMatch(/not valid JSON/);
    expect(parseCueText('{"a":1}').error).toMatch(/must be a list/);
    expect(parseCueText('[1]').error).toMatch(/Item 1 is not a moment/);
    expect(parseCueText('[null]').error).toMatch(/Item 1/);
    expect(parseCueText(`[${' '.repeat(MAX_JSON_CHARS)}]`).error).toMatch(/longer than/);
  });
  it('round-trips: text -> list -> text keeps every property, including ones the editor does not know', () => {
    const stored = JSON.stringify([cta({ clipId: 'a', extra: { deep: [1, 2] } }), { id: 'h1', type: 'hotspot', start: 1, x: 0.25, y: 0.75, label: 'Mug', ariaLabel: 'Open the mug', action: { kind: 'scroll', value: '#lead' } }]);
    const { cues } = parseCueText(stored);
    expect(serializeCues(cues)).toBe(stored);
    expect(JSON.parse(serializeCues(cues))[0].extra).toEqual({ deep: [1, 2] });
  });
  it('an empty list is stored as an empty string; the output passes the real validator unchanged', () => {
    expect(serializeCues([])).toBe('');
    const r = addCue([], 'cta', { at: 3, duration: 60 });
    const out = JSON.parse(serializeCues(r.cues));
    const kept = sanitizeCues(out, { duration: 60 });
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ id: out[0].id, type: 'cta', start: 3, end: 8, label: out[0].label, action: out[0].action });
  });
  it('every type the editor can add is accepted by the validator', () => {
    let cues = [];
    ['cta', 'hotspot', 'form', 'question', 'chapter', 'end'].forEach((t) => { cues = addCue(cues, t, { at: 2, duration: 30 }).cues; });
    expect(cues).toHaveLength(6);
    expect(sanitizeCues(JSON.parse(serializeCues(cues)), { duration: 30 })).toHaveLength(6);
    expect(problemCount(cues, 30)).toBe(0);
  });
});

describe('add, duplicate, delete', () => {
  it('adds at the playhead with a unique id, in time order', () => {
    const cues = addCue([], 'cta', { at: 10, duration: 60 }).cues;
    const r = addCue(cues, 'cta', { at: 2, duration: 60 });
    expect(r.cues.map((c) => c.start)).toEqual([2, 10]);
    expect(new Set(r.cues.map((c) => c.id)).size).toBe(2);
    expect(r.id).toBe('cta-2');
    expect(nextId([{ id: 'cta-1' }, { id: 'cta-3' }], 'cta')).toBe('cta-2');
  });
  it('end screens always start at 0; chapters and forms are single moments (no end)', () => {
    expect(makeCue('end', { at: 20, duration: 60 })).toMatchObject({ start: 0, end: 0 });
    expect(makeCue('chapter', { at: 4, duration: 60 }).end).toBe(0);
    expect(makeCue('form', { at: 4, duration: 60 }).end).toBe(0);
    expect(() => makeCue('weird')).toThrow(/Unknown/);
  });
  it('stops at 24 moments with a visible error and changes nothing', () => {
    let cues = [];
    for (let i = 0; i < MAX_CUES; i++) cues = addCue(cues, 'chapter', { at: i, duration: 100 }).cues;
    expect(cues).toHaveLength(MAX_CUES);
    const r = addCue(cues, 'cta', { at: 1, duration: 100 });
    expect(r.error).toMatch(/at most 24/);
    expect(r.cues).toBe(cues);
    expect(duplicateCue(cues, cues[0].id, 100).error).toMatch(/at most 24/);
  });
  it('duplicates one second later with the same length and a new id, kept inside the clip', () => {
    const cues = [cta({ start: 5, end: 9 })];
    const r = duplicateCue(cues, 'cta-1', 60);
    const copy = r.cues.find((c) => c.id === r.id);
    expect(copy).toMatchObject({ start: 6, end: 10, label: 'Book' });
    expect(copy.action).toEqual(link); expect(copy.action).not.toBe(cues[0].action);
    const late = duplicateCue([cta({ start: 58, end: 60 })], 'cta-1', 60);
    expect(late.cues.find((c) => c.id === late.id)).toMatchObject({ start: 58, end: 60 });
    expect(duplicateCue(cues, 'nope', 60).error).toMatch(/Nothing is selected/);
  });
  it('deletes by id', () => {
    expect(deleteCue([cta(), cta({ id: 'b' })], 'b').map((c) => c.id)).toEqual(['cta-1']);
  });
});

describe('move, resize and clamp to the duration', () => {
  it('rounds to 0.1 s and clamps times into the clip', () => {
    expect(round1(1.26)).toBe(1.3);
    expect(clampTime(-4, 60)).toBe(0); expect(clampTime(99, 60)).toBe(60); expect(clampTime('x', 60)).toBe(0); expect(clampTime(99, 0)).toBe(99); expect(clampTime(999999, 0)).toBe(86400);
  });
  it('move keeps the length and stops at the end of the clip instead of shortening the window', () => {
    const cues = [cta({ start: 5, end: 9 })];
    expect(moveCue(cues, 'cta-1', 20, 60)[0]).toMatchObject({ start: 20, end: 24 });
    expect(moveCue(cues, 'cta-1', 59, 60)[0]).toMatchObject({ start: 56, end: 60 });
    expect(moveCue(cues, 'cta-1', -3, 60)[0]).toMatchObject({ start: 0, end: 4 });
    expect(moveCue(cues, 'cta-1', 2.04, 60)[0]).toMatchObject({ start: 2, end: 6 });
  });
  it('move of an open-ended cue changes only the start; end screens do not move', () => {
    expect(moveCue([cta({ end: 0 })], 'cta-1', 12, 60)[0]).toMatchObject({ start: 12, end: 0 });
    const end = [{ id: 'e', type: 'end', start: 0, label: 'Bye' }];
    expect(moveCue(end, 'e', 30, 60)).toBe(end);
  });
  it('resize cannot cross the other edge, keeps 0.1 s, and stays inside the clip', () => {
    const cues = [cta({ start: 5, end: 9 })];
    expect(resizeCue(cues, 'cta-1', 'end', 4, 60)[0].end).toBe(5.1);
    expect(resizeCue(cues, 'cta-1', 'end', 500, 60)[0].end).toBe(60);
    expect(resizeCue(cues, 'cta-1', 'start', 10, 60)[0].start).toBe(8.9);
    expect(resizeCue(cues, 'cta-1', 'start', -1, 60)[0].start).toBe(0);
    expect(resizeCue([{ id: 'c', type: 'chapter', start: 3, label: 'x' }], 'c', 'end', 9, 60)[0].end).toBeUndefined();   // chapters have no window
  });
  it('without a known duration times are limited to a day only', () => {
    expect(moveCue([cta()], 'cta-1', 500, 0)[0].start).toBe(500);
    expect(moveCue([cta()], 'cta-1', 99999, 0)[0].start).toBeLessThanOrEqual(86400);
  });
  it('keyboard nudges move by 0.1 s without float drift, or 1 s, and resize the end', () => {
    let cues = [cta({ start: 5, end: 9 })];
    for (let i = 0; i < 3; i++) cues = nudgeCue(cues, 'cta-1', 0.1, 'move', 60);
    expect(cues[0]).toMatchObject({ start: 5.3, end: 9.3 });
    expect(nudgeCue(cues, 'cta-1', -1, 'move', 60)[0].start).toBe(4.3);
    expect(nudgeCue(cues, 'cta-1', 0.1, 'end', 60)[0].end).toBe(9.4);
    expect(nudgeCue(cues, 'cta-1', 0.1, 'start', 60)[0].start).toBe(5.4);
    expect(nudgeCue([cta({ end: 0 })], 'cta-1', 0.1, 'end', 60)[0].end).toBe(6.1);   // an open cue gets an end 1 s after its start first
    expect(nudgeCue(cues, 'zzz', 0.1, 'move', 60)).toBe(cues);
  });
  it('updateCue clamps typed times and drops an end that is not after the start', () => {
    const cues = [cta({ start: 5, end: 9 })];
    expect(updateCue(cues, 'cta-1', { start: 70 }, 60)[0].start).toBe(59.9);
    expect(updateCue(cues, 'cta-1', { end: 3 }, 60)[0].end).toBe(0);
    expect(updateCue(cues, 'cta-1', { end: 999 }, 60)[0].end).toBe(60);
    expect(updateCue(cues, 'cta-1', { label: 'New' }, 60)[0]).toMatchObject({ label: 'New', start: 5, end: 9 });
    expect(updateCue([cta({ id: 'a', start: 9 }), cta({ id: 'b', start: 20 })], 'b', { start: 1 }, 60).map((c) => c.id)).toEqual(['b', 'a']);
  });
});

describe('overlap handling', () => {
  it('stacks cues that share time on separate rows and reuses a row once it is free', () => {
    const cues = [cta({ id: 'a', start: 0, end: 10 }), cta({ id: 'b', start: 5, end: 15 }), cta({ id: 'c', start: 10, end: 20 }), cta({ id: 'd', start: 16, end: 18 })];
    const { rows, count } = layoutRows(cues, 60);
    expect(rows.a).toBe(0); expect(rows.b).toBe(1); expect(rows.c).toBe(0); expect(rows.d).toBe(1);
    expect(count).toBe(2);
    expect(layoutRows([], 60).count).toBe(1);
  });
  it('a tiny bar still reserves room so it does not hide the next one', () => {
    const cues = [{ id: 'p', type: 'chapter', start: 10, label: 'A' }, { id: 'q', type: 'chapter', start: 10.2, label: 'B' }];
    expect(layoutRows(cues, 100).rows).toEqual({ p: 0, q: 1 });
  });
  it('open-ended cues extend to the end of the clip and end screens are pinned there', () => {
    expect(cueSpan(cta({ end: 0 }), 60)).toMatchObject({ from: 5, to: 60, open: true });
    expect(cueSpan({ id: 'e', type: 'end', start: 0, label: 'x' }, 60)).toMatchObject({ pinned: true, from: 60 });
    expect(cueSpan({ id: 'c', type: 'chapter', start: 7, label: 'x' }, 60)).toMatchObject({ point: true, from: 7, to: 7 });
  });
  it('overlap is allowed, but two forms on screen together are flagged', () => {
    const f = (id, s, e) => ({ id, type: 'form', start: s, end: e, label: 'Guide' });
    const cues = [f('f1', 1, 10), f('f2', 5, 12), f('f3', 20, 25)];
    expect(overlapsOf(cues, 'f1', 60).map((c) => c.id)).toEqual(['f2']);
    expect(cueProblems(cues[0], { duration: 60, cues })[0]).toMatch(/Only the first is shown/);
    expect(cueProblems(cues[2], { duration: 60, cues })).toEqual([]);
    expect(cueProblems(cta(), { duration: 60, cues: [cta(), cta({ id: 'b', start: 6 })] })).toEqual([]);
  });
});

describe('problems come from the real validator', () => {
  it('explains each reason the player would drop a moment', () => {
    expect(cueProblems(cta({ label: '' }))[0]).toMatch(/text people read/);
    expect(cueProblems(cta({ action: { kind: 'link', value: 'javascript:alert(1)' } }))[0]).toMatch(/https:\/\//);
    expect(cueProblems(cta({ action: { kind: 'scroll', value: 'lead' } }))[0]).toMatch(/anchor/);
    expect(cueProblems(cta({ action: undefined }))[0]).toMatch(/Choose where/);
    expect(cueProblems(cta({ action: { kind: 'seek', value: '3' } }))[0]).toMatch(/cannot jump/);
    expect(cueProblems({ id: 'x', type: 'chapter', start: 1, label: '' })[0]).toMatch(/chapter name/);
    expect(cueProblems({ id: 'x', type: 'nope', start: 1 })[0]).toMatch(/not known/);
    expect(cueProblems(cta({ start: 80 }), { duration: 60 })[0]).toMatch(/after the end/);
  });
  it('a moment with no problems is exactly one the validator keeps', () => {
    const ok = [cta(), { id: 'h', type: 'hotspot', start: 2, x: 0.5, y: 0.5, label: 'Look', action: { kind: 'seek', value: '10' } }, { id: 'q', type: 'question', start: 3, label: 'Which?' }, { id: 'e', type: 'end', start: 0, label: 'Bye' }];
    ok.forEach((c) => { expect(cueProblems(c, { duration: 60, cues: ok })).toEqual([]); expect(sanitizeCues([c], { duration: 60 })).toHaveLength(1); });
    const badOnes = [cta({ label: '' }), cta({ action: null }), { id: 'x', type: 'chapter', start: 1 }];
    badOnes.forEach((c) => { expect(cueProblems(c, { duration: 60 }).length).toBeGreaterThan(0); expect(sanitizeCues([c], { duration: 60 })).toHaveLength(0); });
    expect(problemCount([...ok, ...badOnes], 60)).toBe(3);
  });
});

describe('small helpers', () => {
  it('time boxes', () => {
    expect(timeFromInput('')).toBeNull(); expect(timeFromInput('2,55')).toBe(2.6); expect(timeFromInput('abc')).toBeNaN(); expect(timeFromInput(' 4 ')).toBe(4);
  });
  it('formats and ticks', () => {
    expect(formatTime(75.25)).toBe('1:15.3'); expect(formatTime(-2)).toBe('0:00.0'); expect(formatTime(5)).toBe('0:05.0');
    expect(tickStep(30)).toBe(5); expect(tickStep(600)).toBe(120); expect(tickStep(0)).toBeGreaterThan(0);
  });
});
