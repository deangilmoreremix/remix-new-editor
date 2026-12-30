import { describe, expect, it } from 'vitest';
import { MARKS, newProgress, stepProgress, resetProgress, completionCredited } from '../enhance/watchProgress.js';
import { playerReport, contactEngagement, engagementWords, funnel, FUNNEL_STEPS, performanceSummary } from '../enhance/analyticsModel.js';

let n = 0;
const ev = (session, kind, ts, extra = {}) => ({ eventId: `t${(n += 1)}`, session, kind, ts, ...extra });

describe('video milestones come from playback, not from seeking (VP-092)', () => {
  const play = (state, times, start = 0, end = 100) => times.flatMap((t) => stepProgress(state, t, start, end));
  it('plain playback credits 25, 50, 75 once each, in order', () => {
    const st = newProgress();
    const times = []; for (let t = 0; t <= 80; t += 0.5) times.push(t);
    expect(play(st, times)).toEqual(['progress_25', 'progress_50', 'progress_75']);
  });
  it('a seek straight past 50% credits nothing (not even 25%)', () => {
    const st = newProgress();
    expect(play(st, [0, 0.5, 1, 60, 60.5, 61])).toEqual([]);
  });
  it('seeking after a view only credits the marks playback walks over next', () => {
    const st = newProgress();
    const got = play(st, [0, 0.5, 1, 49, 49.5, 50.2, 50.7]);
    expect(got).toEqual(['progress_50']);
  });
  it('a jump credits nothing; playback after it credits the mark it walks over (the player keeps one event per visit)', () => {
    const st = newProgress();
    const first = play(st, [24, 24.5, 25.1]); resetProgress(st);
    expect(first).toEqual(['progress_25']);
    expect(play(st, [10, 10.5, 24.6, 25.2])).toEqual(['progress_25']);   // the 10.5 -> 24.6 jump credits nothing; playing on over 25 does
  });
  it('a hidden tab or an unknown length credits nothing and restarts', () => {
    const st = newProgress();
    expect(stepProgress(st, 24.9, 0, 100, { hidden: true })).toEqual([]);
    expect(stepProgress(st, 25.2, 0, 100)).toEqual([]);   // first reading after hiding only sets the position
    expect(stepProgress(newProgress(), 1, 0, 0)).toEqual([]);
  });
  it('respects a trimmed start and end', () => {
    const st = newProgress();
    expect(play(st, [20, 20.5, 21, 21.5, 22, 23, 24, 24.8, 25.2, 26], 20, 40)).toEqual(['progress_25']);
    expect(MARKS.map((m) => m.kind)).toEqual(['progress_25', 'progress_50', 'progress_75']);
  });
  it('finishing counts only when 75% was credited, or when the length is unknown', () => {
    expect(completionCredited((k) => k === 'progress_75', true)).toBe(true);
    expect(completionCredited(() => false, true)).toBe(false);
    expect(completionCredited(() => false, false)).toBe(true);
  });
});

describe('per-player video report: unavailable is never zero (VP-092)', () => {
  const base = [ev('a', 'view', 1), ev('b', 'view', 1), ev('c', 'view', 1)];
  it('a player that played but never reported its position has no milestones', () => {
    const rows = [...base, ev('a', 'play', 2, { componentId: 'embed-vimeo' }), ev('b', 'play', 2), ev('b', 'progress_25', 3), ev('b', 'progress_50', 4)];
    const rep = playerReport(rows);
    const vimeo = rep.find((p) => p.id === 'vimeo');
    expect(vimeo).toMatchObject({ plays: 1, milestones: null });
    const file = rep.find((p) => p.id === 'file');
    expect(file.milestones.map((m) => m.sessions)).toEqual([1, 1, 0, 0]);
    expect(rep.find((p) => p.id === 'youtube')).toBeUndefined();   // never used: not listed
  });
  it('a player that reported watch seconds has real counts (zeros are real)', () => {
    const rows = [...base, ev('a', 'play', 2, { componentId: 'embed-youtube' }), ev('a', 'watch', 3, { componentId: 'embed-youtube', from: 0, to: 5 })];
    expect(playerReport(rows).find((p) => p.id === 'youtube').milestones.map((m) => m.sessions)).toEqual([0, 0, 0, 0]);
  });
  it('plays without a view are not counted', () => {
    expect(playerReport([ev('z', 'play', 2)])).toEqual([]);
  });
});

describe('funnel counts booking clicks as a click step (VP-102)', () => {
  it('views -> plays -> 50% -> complete -> button or booking click -> lead, each only after the step before', () => {
    const rows = [
      ev('a', 'view', 1), ev('a', 'play', 2), ev('a', 'progress_50', 3), ev('a', 'complete', 4), ev('a', 'booking_click', 5), ev('a', 'lead', 6),
      ev('b', 'view', 1), ev('b', 'play', 2), ev('b', 'cta_click', 3),
      ev('c', 'view', 1), ev('c', 'booking_click', 2),
      ev('d', 'view', 1),
    ];
    const f = funnel(rows);
    expect(f.cohort).toBe(4);
    expect(f.steps.map((s) => s.sessions)).toEqual([4, 2, 1, 1, 1, 1]);
    expect(FUNNEL_STEPS[4].label).toMatch(/booking/i);
    expect(f.steps[5].rateOfFirst).toBe(25);
  });
});

describe('personal link activity (VP-101)', () => {
  const rows = [
    ev('s1', 'view', 10, { contactId: 'linkAAAA1' }), ev('s1', 'play', 11, { contactId: 'linkAAAA1' }), ev('s1', 'progress_25', 12, { contactId: 'linkAAAA1' }), ev('s1', 'progress_50', 13, { contactId: 'linkAAAA1' }),
    ev('s1', 'cta_click', 14, { contactId: 'linkAAAA1', componentId: 'button-1' }), ev('s1', 'booking_click', 15, { contactId: 'linkAAAA1' }), ev('s1', 'lead', 16, { contactId: 'linkAAAA1' }),
    ev('s2', 'view', 20, { contactId: 'linkBBBB2' }),
    ev('s3', 'play', 30, { contactId: 'linkCCCC3' }),   // no view: not opened
    ev('s4', 'view', 40),                                // the generic page: no link
  ];
  it('visited / played / milestones / clicks / lead per link, from events only', () => {
    const e = contactEngagement(rows);
    expect(Object.keys(e).sort()).toEqual(['linkAAAA1', 'linkBBBB2']);
    expect(e.linkAAAA1).toMatchObject({ visits: 1, played: true, milestones: [25, 50], ctaClicks: 1, bookingClicks: 1, leadSubmitted: true });
    expect(e.linkBBBB2).toMatchObject({ visits: 1, played: false, milestones: [], leadSubmitted: false });
  });
  it('words describe the LINK, never a named person watching', () => {
    const e = contactEngagement(rows);
    const text = engagementWords(e.linkAAAA1);
    expect(text).toMatch(/link opened/i); expect(text).toMatch(/video played on this link/); expect(text).toMatch(/reached 25%, 50%/); expect(text).toMatch(/booking link click/); expect(text).toMatch(/form sent/);
    expect(engagementWords(undefined)).toBe('Link not opened yet');
    expect(`${text} ${engagementWords(e.linkBBBB2)}`).not.toMatch(/watched/i);
  });
});

describe('headline numbers count a reload once (VP-091)', () => {
  it('two plays in the same visit are one play; completion rate is of plays', () => {
    const rows = [ev('a', 'view', 1), ev('a', 'play', 2), { ...ev('a', 'play', 9) }, ev('a', 'complete', 10), ev('b', 'view', 1), ev('b', 'play', 3)];
    expect(performanceSummary(rows)).toMatchObject({ uniqueVisitors: 2, videoPlays: 2, completes: 1, completionRate: 50 });
  });
});
