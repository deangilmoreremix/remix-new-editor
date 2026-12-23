import { describe, expect, it } from 'vitest';
import { performanceSummary, isPurchaseClick, cueReport, cuesInPuck, formFieldAbandonment, fieldComponent, parseFieldComponent, sanitizeEvent, dedupeEvents, visitorSummary, funnel, mergeIntervals, watchedIntervals, retentionCurve, biggestDropOff, ctaPerformance, formReport, scrollDepth, deviceReport, sourceReport, assignVariant, wilson, abReport, recommendations, trackingAllowed, EVENT_KINDS, SERVER_ONLY_KINDS } from '../enhance/analyticsModel.js';

let n = 0;
const ev = (session, kind, ts, extra = {}) => ({ eventId: `e${(n += 1)}`, session, kind, ts, ...extra });

describe('events (VP-091, 092)', () => {
  it('accepts allow-listed browser events only; server-only kinds are refused', () => {
    expect(sanitizeEvent({ eventId: 'abcdef12', session: 'sess1234', kind: 'seek', value: 12.34, device: 'mobile', componentId: 'cta-1' })).toMatchObject({ kind: 'seek', value: 12.3, device: 'mobile' });
    ['booking_confirmed', 'purchase_confirmed', 'lead', 'view'].forEach((kind) => expect(sanitizeEvent({ eventId: 'abcdef12', session: 'sess1234', kind })).toBeNull());
    expect(sanitizeEvent({ eventId: 'x', session: 'sess1234', kind: 'seek' })).toBeNull();
    expect(sanitizeEvent({ eventId: 'abcdef12', session: 'sess1234', kind: 'seek', value: 'NaN', device: 'watch', source: '<script>' })).toMatchObject({ value: null, device: '', source: 'script' });
    expect(SERVER_ONLY_KINDS.every((k) => EVENT_KINDS.includes(k))).toBe(true);
  });
  it('de-duplicates by event id and counts eligible sessions separately from views', () => {
    const rows = [ev('a', 'view', 1), { ...ev('a', 'view', 1), eventId: 'dup' }, ev('b', 'play', 2), ev('c', 'view', 3)];
    const dup = [...rows, rows[0]];
    expect(dedupeEvents(dup)).toHaveLength(4);
    expect(visitorSummary(dup)).toEqual({ views: 3, eligibleSessions: 2, ignoredSessions: 1 });
  });
});

describe('funnel (VP-095, 102)', () => {
  const rows = [
    ev('a', 'view', 1), ev('a', 'play', 2), ev('a', 'progress_50', 3), ev('a', 'complete', 4), ev('a', 'cta_click', 5), ev('a', 'lead', 6),
    ev('b', 'view', 1), ev('b', 'play', 2), ev('b', 'cta_click', 3),
    ev('c', 'view', 1),
    ev('d', 'play', 2), ev('d', 'lead', 3),                       // never viewed: not in the cohort
    ev('e', 'lead', 1), ev('e', 'view', 5),                       // lead BEFORE the view: out of order
  ];
  it('uses one cohort and ordered events', () => {
    const f = funnel(rows);
    expect(f.cohort).toBe(4);
    expect(f.steps.map((s) => s.sessions)).toEqual([4, 2, 1, 1, 1, 1]);
    expect(f.steps[1]).toMatchObject({ rateOfPrevious: 50, rateOfFirst: 50 });
    expect(funnel([]).steps[0]).toMatchObject({ sessions: 0, rateOfFirst: null });
  });
  it('bookings count only integration-confirmed events', () => {
    const f = funnel([ev('a', 'view', 1), ev('a', 'booking_click', 2), ev('b', 'view', 1), ev('b', 'booking_confirmed', 3)], [{ kind: 'view', label: 'v' }, { kind: 'booking_confirmed', label: 'Booked' }]);
    expect(f.steps[1].sessions).toBe(1);
  });
});

describe('watching (VP-092, 093)', () => {
  it('counts watched time, not seeks', () => {
    const trace = [{ type: 'play', t: 0 }, { type: 'tick', t: 1 }, { type: 'tick', t: 2 }, { type: 'seek', t: 40 }, { type: 'tick', t: 41 }, { type: 'tick', t: 42 }, { type: 'pause', t: 43 }];
    expect(watchedIntervals(trace)).toEqual([{ from: 0, to: 2 }, { from: 41, to: 43 }]);          // 3..40 was skipped, not watched
    expect(watchedIntervals([{ type: 'play', t: 0 }, { type: 'tick', t: 1 }, { type: 'tick', t: 30 }, { type: 'tick', t: 31 }])).toEqual([{ from: 0, to: 1 }, { from: 30, to: 31 }]);
    expect(watchedIntervals([{ type: 'play', t: 5 }, { type: 'tick', t: 6 }, { type: 'seek', t: 0 }, { type: 'play', t: 0 }, { type: 'tick', t: 1 }, { type: 'tick', t: 2 }, { type: 'tick', t: 3 }, { type: 'tick', t: 4 }, { type: 'tick', t: 5 }, { type: 'tick', t: 5.5 }, { type: 'ended', t: 6 }])).toEqual([{ from: 0, to: 6 }]); // replay merges
    expect(watchedIntervals(null)).toEqual([]);
    expect(mergeIntervals([{ from: 0, to: 5 }, { from: 4, to: 9 }, { from: 20, to: 22 }, { from: 3, to: 3 }])).toEqual([{ from: 0, to: 9 }, { from: 20, to: 22 }]);
  });
  it('builds a retention curve and finds the drop only with enough sessions', () => {
    const full = [{ from: 0, to: 30 }]; const early = [{ from: 0, to: 10 }];
    const sessions = [...Array(15).fill(full), ...Array(15).fill(early)].map((x) => x);
    const curve = retentionCurve(sessions, 30, 10);
    expect(curve.points.map((p) => p.percent)).toEqual([100, 50, 50]);
    expect(biggestDropOff(curve)).toEqual({ at: 10, drop: 50 });
    expect(biggestDropOff(retentionCurve(sessions.slice(0, 5), 30, 10))).toBeNull();
    expect(retentionCurve([], 30)).toEqual({ sessions: 0, points: [] });
  });
});

describe('buttons, forms, scroll, device, source (VP-094..100)', () => {
  it('buttons by stable id and page revision, duplicates removed', () => {
    const rows = [ev('a', 'cue_shown', 1, { componentId: 'b1', revision: 2 }), ev('a', 'cue_click', 2, { componentId: 'b1', revision: 2 }), { ...ev('a', 'cue_click', 2, { componentId: 'b1', revision: 2 }), eventId: rows0 }, ev('b', 'cue_shown', 1, { componentId: 'b1', revision: 2 }), ev('a', 'cta_click', 3, { revision: 1 })];
    const p = ctaPerformance(rows);
    expect(p.find((x) => x.componentId === 'b1')).toMatchObject({ clicks: 2, uniqueSessions: 1, shownSessions: 2, clickRate: 50, revision: 2 });
    expect(p.find((x) => x.componentId === 'page-button').revision).toBe(1);
  });
  it('form conversion uses accepted submissions; abandonment needs a start; no answers anywhere', () => {
    const rows = [ev('a', 'view', 1), ev('a', 'form_start', 2), ev('a', 'lead', 3), ev('b', 'view', 1), ev('b', 'form_start', 2), ev('c', 'view', 1), ev('d', 'view', 1), ev('d', 'form_start', 2)];
    expect(formReport(rows)).toMatchObject({ viewers: 4, started: 3, completed: 1, abandoned: 2, conversionOfViewers: 25, completionOfStarted: 33.3, abandonmentOfStarted: 66.7 });
    expect(JSON.stringify(formReport(rows))).not.toMatch(/@|email/i);
    expect(formReport([])).toMatchObject({ conversionOfViewers: null });
  });
  it('scroll depth over viewers, device and source buckets', () => {
    const rows = [ev('a', 'view', 1, { device: 'mobile', source: 'news / email' }), ev('a', 'scroll_25', 2), ev('a', 'scroll_50', 3), ev('b', 'view', 1, { device: 'desktop' }), ev('c', 'view', 1, { device: 'mobile' })];
    expect(scrollDepth(rows).map((s) => s.percent)).toEqual([33.3, 33.3, 0, 0]);
    expect(deviceReport(rows)).toEqual([{ name: 'mobile', sessions: 2 }, { name: 'desktop', sessions: 1 }]);
    expect(sourceReport(rows)[0]).toEqual({ name: 'Direct or unknown', sessions: 2 });
  });
});

describe('A/B testing (VP-103)', () => {
  const arms = [{ id: 'a', weight: 1 }, { id: 'b', weight: 1 }];
  it('assignment is stable and roughly follows the weights', () => {
    expect(assignVariant('s1', 'exp', arms)).toBe(assignVariant('s1', 'exp', arms));
    const counts = { a: 0, b: 0 }; for (let i = 0; i < 2000; i += 1) counts[assignVariant(`s${i}`, 'exp', arms)] += 1;
    expect(counts.a).toBeGreaterThan(850); expect(counts.a).toBeLessThan(1150);
    expect(assignVariant('s', 'x', [])).toBeNull();
    const skew = { a: 0, b: 0 }; for (let i = 0; i < 2000; i += 1) skew[assignVariant(`s${i}`, 'exp', [{ id: 'a', weight: 9 }, { id: 'b', weight: 1 }])] += 1;
    expect(skew.a).toBeGreaterThan(1700);
  });
  const mk = (arm, exposures, conversions, prefix) => Array.from({ length: exposures }, (_, i) => [ev(`${prefix}${i}`, 'ab_exposure', 1, { variant: arm }), ...(i < conversions ? [ev(`${prefix}${i}`, 'lead', 2)] : [])]).flat();
  it('names no winner on a small sample', () => {
    const r = abReport([...mk('a', 20, 5, 'x'), ...mk('b', 20, 1, 'y')], { experimentId: 'exp', arms });
    expect(r.winner).toBeNull(); expect(r.note).toMatch(/Not enough data/);
  });
  it('names a winner only when intervals separate with enough data', () => {
    const r = abReport([...mk('a', 400, 120, 'x'), ...mk('b', 400, 40, 'y')], { experimentId: 'exp', arms });
    expect(r.winner).toBe('a'); expect(r.arms[0].interval.low).toBeGreaterThan(r.arms[1].interval.high);
    const close = abReport([...mk('a', 400, 52, 'x'), ...mk('b', 400, 44, 'y')], { experimentId: 'exp', arms });
    expect(close.winner).toBeNull(); expect(close.note).toMatch(/too close/);
    expect(abReport([], { experimentId: 'e', arms: [{ id: 'a', weight: 1 }] }).note).toMatch(/two variants/);
    expect(wilson(0, 0)).toEqual({ low: null, high: null }); expect(wilson(50, 100).low).toBeLessThan(50);
  });
  it('keys the report by experiment: reused arm ids are not pooled, legacy events only when unambiguous', () => {
    const two = [{ id: 'a', weight: 1 }, { id: 'b', weight: 1 }];
    const tag = (rows, experimentId) => rows.map((r) => (r.kind === 'ab_exposure' ? { ...r, experimentId } : r));
    const rows = [...tag(mk('a', 30, 3, 'p'), 'e1'), ...tag(mk('a', 50, 5, 'q'), 'e2'), ...tag(mk('b', 40, 4, 'r'), 'e1')];
    const e1 = abReport(rows, { experimentId: 'e1', arms: two });
    expect(e1.arms.find((a) => a.id === 'a').exposures).toBe(30); expect(e1.arms.find((a) => a.id === 'b').exposures).toBe(40);
    expect(abReport(rows, { experimentId: 'e2', arms: two }).arms.find((a) => a.id === 'a').exposures).toBe(50);
    const legacy = mk('a', 10, 1, 'l');
    const shared = [{ id: 'e1', arms: two }, { id: 'e2', arms: two }];
    expect(abReport(legacy, { experimentId: 'e1', arms: two, experiments: shared }).arms[0].exposures).toBe(0);   // ambiguous: dropped
    const distinct = [{ id: 'e1', arms: two }, { id: 'e2', arms: [{ id: 'x' }, { id: 'y' }] }];
    expect(abReport(legacy, { experimentId: 'e1', arms: two, experiments: distinct }).arms[0].exposures).toBe(10);  // unambiguous: attributed
    expect(abReport(legacy, { experimentId: 'e1', arms: two }).arms[0].exposures).toBe(10);                          // no other experiments known
    expect(sanitizeEvent({ eventId: 'abcdef12', session: 'sess1234', kind: 'ab_exposure', variant: 'a', experimentId: 'e1' }).experimentId).toBe('e1');
  });
  it('conversions before the exposure do not count', () => {
    const rows = [ev('s', 'lead', 0), ev('s', 'ab_exposure', 5, { variant: 'a' })];
    expect(abReport(rows, { experimentId: 'e', arms }).arms.find((a) => a.id === 'a').conversions).toBe(0);
  });
});

describe('recommendations (VP-104) and consent', () => {
  it('says so when there is too little data; never invents a lift', () => {
    expect(recommendations({ funnelReport: { cohort: 5, steps: [] } })[0].id).toBe('sample');
  });
  it('words the play observation as plays per 100 views when only totals exist', () => {
    const f = { cohort: 200, steps: [{ kind: 'play', sessions: 20, rateOfFirst: 10 }] };
    const t = recommendations({ funnelReport: f, totalsOnly: true }).find((x) => x.id === 'low-play').text;
    expect(t).toMatch(/Only 10 plays per 100 views/); expect(t).not.toMatch(/visitors/);
    expect(recommendations({ funnelReport: f }).find((x) => x.id === 'low-play').text).toMatch(/10% of visitors/);
  });
  it('explains observations with their evidence', () => {
    const f = { cohort: 100, steps: [{ kind: 'view', sessions: 100, rateOfFirst: 100 }, { kind: 'play', sessions: 20, rateOfFirst: 20 }] };
    const r = recommendations({ funnelReport: f, forms: { started: 20, abandonmentOfStarted: 70 }, scroll: [{ milestone: 50, percent: 10 }], devices: [{ name: 'mobile', sessions: 80 }, { name: 'desktop', sessions: 20 }] });
    expect(r.map((x) => x.id)).toEqual(expect.arrayContaining(['low-play', 'form-abandon', 'low-scroll', 'mobile-heavy']));
    expect(JSON.stringify(r)).not.toMatch(/increase|lift|%\s*more revenue/i);
    r.forEach((x) => expect(x.evidence).toBeTruthy());
  });
  it('honours Do Not Track and opt-out', () => {
    expect(trackingAllowed({})).toBe(true); expect(trackingAllowed({ doNotTrack: true })).toBe(false); expect(trackingAllowed({ optedOut: true })).toBe(false);
  });
});
const rows0 = 'e-dup-click';

describe('cue click rate when shown and field-level form drop-off', () => {
  let k = 0;
  const e = (session, kind, ts, extra = {}) => ({ eventId: `z${(k += 1)}`, session, kind, ts, ...extra });
  it('divides the visits that clicked a shown cue by the visits it was shown to; null when it was never recorded as shown', async () => {
    const { ctaPerformance } = await import('../enhance/analyticsModel.js');
    const rows = [
      e('s1aaaaaa', 'cue_shown', 1, { componentId: 'cue-c1' }), e('s2aaaaaa', 'cue_shown', 1, { componentId: 'cue-c1' }), e('s3aaaaaa', 'cue_shown', 1, { componentId: 'cue-c1' }), e('s4aaaaaa', 'cue_shown', 1, { componentId: 'cue-c1' }),
      e('s1aaaaaa', 'cue_click', 2, { componentId: 'cue-c1' }), e('s1aaaaaa', 'cue_click', 3, { componentId: 'cue-c1' }), e('s2aaaaaa', 'cue_click', 2, { componentId: 'cue-c1' }),
      e('s9aaaaaa', 'cta_click', 2, { componentId: 'button-1' }),
    ];
    const out = ctaPerformance(rows);
    expect(out.find((x) => x.componentId === 'cue-c1')).toMatchObject({ clicks: 3, uniqueSessions: 2, shownSessions: 4, clickRate: 50 });
    expect(out.find((x) => x.componentId === 'button-1')).toMatchObject({ shownSessions: 0, clickRate: null });
    expect(ctaPerformance([e('s1aaaaaa', 'cue_shown', 1, { componentId: 'cue-z' })])[0]).toMatchObject({ clicks: 0, shownSessions: 1, clickRate: 0 });
  });
  it('reports how far visitors got in each form and where they stopped, counting a sent form as finished', async () => {
    const { formFieldReport } = await import('../enhance/analyticsModel.js');
    const fs = (s, v, ts = 1) => e(s, 'form_start', ts, { componentId: 'form-1', value: v });
    const rows = [
      fs('a1aaaaaa', 1), fs('a2aaaaaa', 1), fs('a2aaaaaa', 2, 2), fs('a3aaaaaa', 1), fs('a3aaaaaa', 2, 2), fs('a3aaaaaa', 3, 3), e('a3aaaaaa', 'lead', 9),
      fs('a4aaaaaa', 1), fs('a4aaaaaa', 2, 2), fs('a4aaaaaa', 3, 3),
      e('b1aaaaaa', 'form_start', 1, { componentId: 'video-form-x', value: 1 }),   // not a page form: left out
    ];
    const r = formFieldReport(rows);
    expect(r.forms).toHaveLength(1);
    expect(r.forms[0]).toMatchObject({ componentId: 'form-1', started: 4, sent: 1, stopped: 3 });
    expect(r.forms[0].fields.map((f) => [f.field, f.reached, f.stoppedHere])).toEqual([[1, 4, 1], [2, 3, 1], [3, 2, 1]]);
    expect(r.forms[0].fields[0].reachedRate).toBe(100);
    // a lead dated a fraction of a second before the first form start (arrival skew) still finishes the form
    const skew = formFieldReport([e('c1aaaaaa', 'form_start', 1000, { componentId: 'form-1', value: 1 }), e('c1aaaaaa', 'lead', 400)]);
    expect(skew.forms[0]).toMatchObject({ sent: 1, stopped: 0 });
    expect(formFieldReport([e('c2aaaaaa', 'form_start', 9000, { componentId: 'form-1', value: 1 }), e('c2aaaaaa', 'lead', 1000)]).forms[0]).toMatchObject({ sent: 0, stopped: 1 });
    expect(formFieldReport([]).forms).toEqual([]);
  });
});

describe('cue click rate (shown vs clicked) and field-level form abandonment (names and counts)', () => {
  const cues = [{ id: 'c1', type: 'cta', label: 'Book now' }, { id: 'h1', type: 'hotspot', label: 'Pricing' }, { id: 'f1', type: 'form', label: 'Your details' }, { id: 'q1', type: 'question', label: 'Which?' }];
  it('reports shown, clicked-when-shown and the rate per cue, null (never a guess) when nothing was shown', () => {
    const rows = [
      ...['a', 'b', 'c', 'd'].map((s) => ev(s, 'cue_shown', 1, { componentId: 'cue-c1' })),
      ev('a', 'cue_click', 2, { componentId: 'cue-c1' }), ev('a', 'cue_click', 3, { componentId: 'cue-c1' }),
      ev('z', 'cue_click', 2, { componentId: 'cue-c1' }),                       // a click with no recorded "shown": counted as a click, not in the rate
      ev('a', 'cue_shown', 1, { componentId: 'cue-h1' }), ev('b', 'cue_shown', 1, { componentId: 'cue-h1' }),
      ev('a', 'cue_shown', 1, { componentId: 'cue-f1' }),
      ev('a', 'cue_shown', 1, { componentId: 'cue-q1' }), ev('a', 'cue_click', 4, { componentId: 'answer-q1' }),
      ev('a', 'cue_click', 5, { componentId: 'cue-orphan' }),
      ev('a', 'cta_click', 5, { componentId: 'video-button' }),                   // a cue button also fires this: not listed on its own when never shown
    ];
    const r = cueReport(rows, { cues });
    const get = (id) => r.find((x) => x.componentId === id);
    expect(get('cue-c1')).toMatchObject({ type: 'cta', label: 'Book now', shown: 4, clickedWhenShown: 1, clicks: 3, clickRate: 25 });
    expect(get('cue-h1')).toMatchObject({ type: 'hotspot', shown: 2, clickedWhenShown: 0, clickRate: 0 });
    expect(get('cue-f1')).toMatchObject({ type: 'form', auto: true, shown: 1 });
    expect(get('cue-q1')).toMatchObject({ type: 'question', shown: 1, clickedWhenShown: 1, clickRate: 100 });
    expect(get('cue-orphan')).toMatchObject({ shown: 0, clicks: 1, clickRate: null });
    expect(get('video-button')).toBeUndefined();
    expect(cueReport([])).toEqual([]);
    expect(cueReport([ev('a', 'view', 1), ev('a', 'play', 2)])).toEqual([]);
  });
  it('lists the legacy timed button when it was shown, and de-duplicates by event id', () => {
    const one = ev('a', 'cue_shown', 1, { componentId: 'video-button' });
    const r = cueReport([one, one, ev('a', 'cta_click', 2, { componentId: 'video-button' }), ev('b', 'cue_shown', 1, { componentId: 'video-button' })]);
    expect(r).toEqual([expect.objectContaining({ componentId: 'video-button', type: 'cta', shown: 2, clickedWhenShown: 1, clickRate: 50 })]);
  });
  it('reads the cue ids and labels from the saved design, tolerating junk', () => {
    const puck = { content: [{ type: 'Hero', props: { viewerCues: JSON.stringify([{ id: 'c1', type: 'cta', label: 'Book', start: 2, action: { kind: 'link', value: 'https://x.io' } }, { type: 'nope' }]) } }], zones: { z: [{ props: { viewerCues: 'not json' } }] } };
    expect(cuesInPuck(puck)).toEqual([{ id: 'c1', type: 'cta', label: 'Book' }]);
    expect(cuesInPuck(null)).toEqual([]);
  });
  it('builds and parses box-name component ids; anything else is not one', () => {
    expect(fieldComponent(2, 'E-mail Address')).toBe('ff-2-e_mail_address');
    expect(fieldComponent(0, 'x')).toBe(''); expect(fieldComponent(1, '9lives')).toBe(''); expect(fieldComponent(1, '')).toBe('');
    expect(parseFieldComponent('ff-2-email')).toEqual({ form: 'form-2', field: 'email' });
    ['form-1', 'ff-1-', 'ff-x-email', 'ff-1-Email', 'ff-1-a@b.co', null].forEach((id) => expect(parseFieldComponent(id)).toBeNull());
  });
  const ff = (s, ts, name, form = 1) => ev(s, 'form_start', ts, { componentId: `ff-${form}-${name}` });
  it('names the LAST box touched by visits that left a started form, with counts; senders are not abandonment', () => {
    const rows = [
      ev('a', 'view', 1), ff('a', 2, 'name'), ff('a', 3, 'email'), ff('a', 4, 'phone'),                    // left at phone
      ev('b', 'view', 1), ff('b', 2, 'name'), ff('b', 3, 'email'),                                          // left at email
      ev('c', 'view', 1), ff('c', 2, 'name'), ff('c', 3, 'email'), ff('c', 4, 'phone'), ff('c', 5, 'email'), // went back: left at email
      ev('d', 'view', 1), ff('d', 2, 'name'), ff('d', 3, 'email'), ev('d', 'lead', 9),                      // sent
      ev('e', 'view', 1), ev('e', 'form_start', 2, { componentId: 'form-1', value: 1 }),                    // only box numbers: not in this report
      ev('x', 'view', 1), ff('x', 2, 'name', 2),                                                            // a second form
    ];
    const r = formFieldAbandonment(rows);
    expect(r.forms.map((f) => f.componentId)).toEqual(['form-1', 'form-2']);
    const f1 = r.forms[0];
    expect(f1).toMatchObject({ visits: 4, sent: 1, left: 3 });
    expect(f1.fields.map((x) => [x.field, x.touched, x.leftHere, x.leftHereRate])).toEqual([['email', 4, 2, 66.7], ['phone', 2, 1, 33.3], ['name', 4, 0, 0]]);
    expect(r.forms[1]).toMatchObject({ visits: 1, left: 1 });
    expect(JSON.stringify(r)).not.toMatch(/@|typed/);
  });
  it('is empty (no invented numbers) when no box-name events exist; a lead just before the first touch still counts as sent', () => {
    expect(formFieldAbandonment([])).toEqual({ forms: [] });
    expect(formFieldAbandonment([ev('a', 'view', 1), ev('a', 'form_start', 2, { componentId: 'form-1', value: 3 })])).toEqual({ forms: [] });
    const skew = formFieldAbandonment([ev('a', 'lead', 1000), ff('a', 1500, 'email')]);
    expect(skew.forms[0]).toMatchObject({ visits: 1, sent: 1, left: 0 });
  });
});

describe('performanceSummary: headline numbers from stored events only (Task 08)', () => {
  const rows = [
    // visit a: view, play, 25/50/75, complete, button, booking click, lead
    ev('a', 'view', 1), ev('a', 'play', 2), ev('a', 'progress_25', 3), ev('a', 'progress_50', 4), ev('a', 'progress_75', 5), ev('a', 'complete', 6),
    ev('a', 'cta_click', 7, { componentId: 'button-1' }), ev('a', 'booking_click', 8, { componentId: 'booking-2' }), ev('a', 'lead', 9),
    // visit b: view, play to 50, purchase click, two button clicks
    ev('b', 'view', 1), ev('b', 'play', 2), ev('b', 'progress_25', 3), ev('b', 'progress_50', 4),
    ev('b', 'cta_click', 5, { componentId: 'purchase-3' }), ev('b', 'cta_click', 6, { componentId: 'button-1' }), ev('b', 'cta_click', 7, { componentId: 'button-1' }),
    // visit c: only a view; reload in the same visit is a second page view of one visitor
    ev('c', 'view', 1), ev('c', 'view', 30),
    // a session with no view at all (an event with no page behind it) is ignored
    ev('z', 'play', 1), ev('z', 'lead', 2),
  ];
  it('counts page views and unique visitors apart, plays, milestones, button / booking / purchase clicks and leads', () => {
    const s = performanceSummary(rows);
    expect(s).toMatchObject({ pageViews: 4, uniqueVisitors: 3, videoPlays: 2, completes: 1, ctaClicks: 3, bookingClicks: 1, purchaseClicks: 1, leads: 1, bookingsConfirmed: 0, purchasesConfirmed: 0 });
    expect(s.milestones.map((m) => [m.percent, m.sessions])).toEqual([[25, 2], [50, 2], [75, 1], [100, 1]]);
    expect([s.playRate, s.completionRate, s.leadConversionRate]).toEqual([66.7, 50, 33.3]);
  });
  it('never turns a booking or purchase CLICK into a booking, purchase or lead', () => {
    const s = performanceSummary([ev('a', 'view', 1), ev('a', 'booking_click', 2), ev('a', 'cta_click', 3, { componentId: 'purchase-1' })]);
    expect(s).toMatchObject({ bookingClicks: 1, purchaseClicks: 1, bookingsConfirmed: 0, purchasesConfirmed: 0, leads: 0, ctaClicks: 0, leadConversionRate: 0 });
    expect(isPurchaseClick({ kind: 'cta_click', componentId: 'purchase-1' })).toBe(true);
    expect(isPurchaseClick({ kind: 'cta_click', componentId: 'button-1' })).toBe(false);
  });
  it('counts integration-confirmed bookings and purchases only from their own kinds, and a repeated event id once', () => {
    const dup = { eventId: 'same', session: 'a', kind: 'view', ts: 1 };
    const s = performanceSummary([dup, { ...dup }, ev('a', 'booking_confirmed', 2), ev('a', 'purchase_confirmed', 3)]);
    expect(s).toMatchObject({ pageViews: 1, bookingsConfirmed: 1, purchasesConfirmed: 1 });
  });
  it('has nothing to divide by when there are no visits: rates are null, not 0 or invented', () => {
    expect(performanceSummary([])).toMatchObject({ pageViews: 0, uniqueVisitors: 0, playRate: null, completionRate: null, leadConversionRate: null });
  });
});
