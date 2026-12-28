import { describe, expect, it } from 'vitest';
import { normalizeFields, visibleFields, validateAnswers, stepsOf, profileFields, QUALIFICATION_PRESETS, scoreLead, sanitizeAttribution, sourceBucket, isDuplicateSubmission, newSubmissionId, SUBMISSION_ID_RE } from '../enhance/formRules.js';
import { categorizeTemplate, categorizeAll, DESIGN_CATEGORIES, sanitizePackages, formatPrice, checkoutHref, sanitizeAfterSubmit, thankYouText, countdownState, sanitizeCalculator, runCalculator, makeAcknowledgment, ACK_NOTICE } from '../enhance/sales.js';
import { TEMPLATES } from '../templates.js';

const FIELDS = normalizeFields([
  { key: 'name', label: 'Name', type: 'text', required: true },
  { key: 'email', label: 'Email', type: 'email', required: true },
  { key: 'project', label: 'Project type', type: 'select', required: true, options: [{ label: 'Home', value: 'home' }, { label: 'Business', value: 'biz' }] },
  { key: 'company', label: 'Company', type: 'text', required: true, showIf: { key: 'project', op: 'equals', value: 'biz' } },
  { key: 'size', label: 'Team size', type: 'text', required: true, showIf: { key: 'company', op: 'exists' } },
  { key: 'bad', label: 'Bad rule', type: 'text', showIf: { key: 'later', op: 'equals', value: 'x' } },
  { key: 'later', label: 'Later', type: 'text' },
]);

describe('conditional fields (VP-069)', () => {
  it('drops rules that point at later or unknown fields', () => {
    expect(FIELDS.find((f) => f.key === 'bad').showIf).toBeUndefined();
    expect(normalizeFields([{ key: 'a', label: 'A', type: 'select', options: [] }])).toEqual([]);
    expect(normalizeFields('x')).toEqual([]);
    expect(normalizeFields([{ key: 'a', label: 'A' }, { key: 'a', label: 'dup' }])).toHaveLength(1);
  });
  it('shows fields by current answers; chained hidden fields stay hidden', () => {
    expect(visibleFields(FIELDS, { project: 'home' }).map((f) => f.key)).not.toContain('company');
    expect(visibleFields(FIELDS, { project: 'home', company: 'X' }).map((f) => f.key)).not.toContain('size');
    expect(visibleFields(FIELDS, { project: 'biz', company: 'Acme' }).map((f) => f.key)).toEqual(expect.arrayContaining(['company', 'size']));
  });
  it('validates only visible required fields and drops hidden answers (server rule)', () => {
    const home = validateAnswers(FIELDS, { name: 'Ann', email: 'ann@x.co', project: 'home', company: 'Stale Co' });
    expect(home.ok).toBe(true); expect(home.clean).not.toHaveProperty('company');
    const biz = validateAnswers(FIELDS, { name: 'Ann', email: 'ann@x.co', project: 'biz' });
    expect(biz.errors).toEqual({ company: 'Company is required' });
    expect(validateAnswers(FIELDS, { name: 'Ann', email: 'nope', project: 'home' }).errors.email).toMatch(/valid email/);
    expect(validateAnswers(FIELDS, { name: 'Ann', email: 'a@b.co', project: 'moon' }).errors.project).toMatch(/options/);
  });
});

describe('steps, profiling, qualification, scoring (VP-070..073)', () => {
  it('groups visible fields into continuous steps', () => {
    const f = normalizeFields([{ key: 'a', label: 'A', step: 2 }, { key: 'b', label: 'B', step: 4 }, { key: 'c', label: 'C' }]);
    expect(stepsOf(f).map((s) => [s.index, s.fields.map((x) => x.key)])).toEqual([[0, ['c']], [1, ['a']], [2, ['b']]]);
    expect(validateAnswers(f.map((x) => ({ ...x, required: true })), {}, { onlyStep: 2 }).errors).toEqual({ a: 'A is required' });
  });
  it('asks a known visitor only for what is missing; anonymous visitors are asked everything', () => {
    const f = normalizeFields([{ key: 'name', label: 'Name' }, { key: 'email', label: 'Email', type: 'email' }, { key: 'company', label: 'Company' }]);
    const known = profileFields(f, { firstname: 'Ann', lastname: 'Lee', company: 'Acme' });
    expect(known.ask.map((x) => x.key)).toEqual(['email']);
    expect(known.known).toEqual([{ key: 'name', value: 'Ann Lee' }, { key: 'company', value: 'Acme' }]);
    expect(profileFields(f, {}).ask).toHaveLength(3);
  });
  it('qualification presets are optional selects', () => {
    Object.values(QUALIFICATION_PRESETS).forEach((p) => { expect(p.required).toBe(false); expect(normalizeFields([p])).toHaveLength(1); });
  });
  it('scores only explicit rules, deterministically, with reasons', () => {
    const rules = [{ id: 'big', key: 'budget', op: 'in', value: ['5k-20k', 'over-20k'], points: 40, reason: 'Budget over $5,000' }, { id: 'soon', key: 'timeframe', op: 'equals', value: 'asap', points: 30 }, { id: 'unsure', key: 'budget', op: 'equals', value: 'unsure', points: -10 }];
    const a = scoreLead(rules, { budget: 'over-20k', timeframe: 'asap' });
    expect(a).toMatchObject({ score: 70, max: 70, band: 'high' }); expect(a.reasons.map((r) => r.id)).toEqual(['big', 'soon']);
    expect(scoreLead(rules, { budget: 'over-20k', timeframe: 'asap' })).toEqual(a);
    expect(scoreLead(rules, {})).toMatchObject({ score: 0, band: 'low', reasons: [] });
    expect(scoreLead(rules, { budget: 'unsure' }).score).toBe(-10);
    expect(scoreLead(null, {}).score).toBe(0);
  });
});

describe('attribution and duplicates (VP-078, 079)', () => {
  it('keeps allow-listed tags and the referring host only', () => {
    expect(sanitizeAttribution({ search: '?utm_source=news&utm_medium=email&utm_campaign=spring&email=a@b.co&utm_term=a@b.co&utm_content=12345678', referrer: 'https://www.news.example/path?name=ann@x.co' })).toEqual({ source: 'news', medium: 'email', campaign: 'spring', referrerHost: 'news.example' });
    expect(sanitizeAttribution({ referrer: 'javascript:1' })).toEqual({}); expect(sanitizeAttribution()).toEqual({});
    expect(sourceBucket({ source: 'news', medium: 'email' })).toBe('news / email'); expect(sourceBucket({ referrerHost: 'a.example' })).toBe('a.example'); expect(sourceBucket({})).toBe('Direct or unknown');
  });
  it('drops retries but keeps a genuine repeat inquiry later', () => {
    const base = { kind: 'lead-form', contactId: null, data: { EMAIL: 'a@b.co' } };
    const recent = [{ ...base, submissionId: 'abc', at: 1_000_000 }];
    expect(isDuplicateSubmission(recent, { ...base, submissionId: 'abc', at: 1_500_000 })).toBe(true);       // same id, even much later
    expect(isDuplicateSubmission(recent, { ...base, at: 1_030_000 })).toBe(true);                             // identical within a minute
    expect(isDuplicateSubmission(recent, { ...base, at: 1_000_000 + 5 * 60_000 })).toBe(false);               // later repeat is real
    expect(isDuplicateSubmission(recent, { ...base, data: { EMAIL: 'c@d.co' }, at: 1_010_000 })).toBe(false);
    expect(isDuplicateSubmission([], base)).toBe(false);
    expect(newSubmissionId()).toMatch(SUBMISSION_ID_RE);
  });
});

describe('design categories (VP-081..083)', () => {
  it('puts every existing design in exactly one known category', () => {
    const groups = categorizeAll(TEMPLATES);
    expect(Object.values(groups).flat().sort()).toEqual(TEMPLATES.map((t) => t.id).sort());
    expect(Object.keys(groups)).toEqual(DESIGN_CATEGORIES.map((c) => c.id));
    expect(categorizeTemplate({ id: 'puck-pc-septic-long', name: 'x', puckData: { content: [] } })).toBe('vsl');
    expect(categorizeTemplate({ id: 'puck-pc-tub-short', name: 'x: one-screen page', puckData: { content: [] } })).toBe('one-screen');
    expect(groups.vsl.length).toBeGreaterThan(3); expect(groups['one-screen'].length).toBeGreaterThan(3);
  });
});

describe('pricing, checkout, actions (VP-084, 086, 087, 090)', () => {
  it('packages carry only real prices; others read "Contact us"', () => {
    const p = sanitizePackages([{ name: 'Starter', price: '49', currency: 'usd', interval: 'month', features: ['a', 'b'], url: 'https://buy.stripe.com/abc' }, { name: 'Pro', price: 'ask' }, { name: 'Free', price: 0, currency: 'USD' }, { name: '' }, { name: 'NoCur', price: 10 }]);
    expect(p.map((x) => x.name)).toEqual(['Starter', 'Pro', 'Free', 'NoCur']);
    expect(formatPrice(p[0])).toBe('$49 / month'); expect(formatPrice(p[1])).toBe('Contact us'); expect(formatPrice(p[2])).toBe('$0'); expect(formatPrice(p[3])).toBe('Contact us');
    expect(p[0].url).toBe('https://buy.stripe.com/abc'); expect(sanitizePackages('x')).toEqual([]);
  });
  it('checkout links: https, known or approved hosts, no credentials or card data', () => {
    expect(checkoutHref('https://buy.stripe.com/x')).toBe('https://buy.stripe.com/x');
    expect(checkoutHref('https://shop.myshopify.com/cart/1')).toBeTruthy();
    expect(checkoutHref('http://buy.stripe.com/x')).toBe(''); expect(checkoutHref('https://evil.example/pay')).toBe('');
    expect(checkoutHref('https://pay.joes.example/x', { extraHosts: ['joes.example'] })).toBeTruthy();
    expect(checkoutHref('https://u:p@buy.stripe.com/x')).toBe(''); expect(checkoutHref('https://buy.stripe.com/x?card=4242')).toBe(''); expect(checkoutHref('javascript:1')).toBe('');
  });
  it('after-submit actions: no loops, no open redirects, no auto-send', () => {
    const here = 'https://go.example/p/abc12345';
    expect(sanitizeAfterSubmit({ kind: 'redirect', url: 'https://go.example/p/abc12345/' }, { pageUrl: here }).rejected).toMatch(/same page/);
    expect(sanitizeAfterSubmit({ kind: 'redirect', url: 'javascript:1' }).rejected).toMatch(/https/);
    expect(sanitizeAfterSubmit({ kind: 'redirect', url: 'https://thanks.example/ok' }, { pageUrl: here })).toMatchObject({ kind: 'redirect' });
    expect(sanitizeAfterSubmit({ kind: 'email', to: 'x@y.co' }).kind).toBe('message');
    expect(sanitizeAfterSubmit({ kind: 'calendar', url: 'https://calendly.com/x/30' }).kind).toBe('calendar');
    expect(sanitizeAfterSubmit({ kind: 'calendar', url: 'https://evil.example/c' }).kind).toBe('message');
    expect(sanitizeAfterSubmit({ kind: 'scroll', value: '#x y' }).kind).toBe('message');
    expect(thankYouText('Thanks{{ name}}!', { firstname: 'Ann' })).toBe('Thanks, Ann!'); expect(thankYouText('Thanks{{ name}}!', {})).toBe('Thanks!');
  });
});

describe('countdown, calculator, acknowledgment (VP-085, 088, 089)', () => {
  const NOW = Date.parse('2026-12-10T00:00:00Z');
  it('countdown has one real deadline and stays expired', () => {
    expect(countdownState({ enabled: true, endsAt: '2026-12-11T01:02:03Z' }, NOW).parts).toEqual({ days: 1, hours: 1, minutes: 2, seconds: 3 });
    expect(countdownState({ enabled: true, endsAt: '2026-12-09T00:00:00Z' }, NOW).state).toBe('expired');
    expect(countdownState({ enabled: true, endsAt: '2026-12-09T00:00:00Z' }, NOW + 1e12).state).toBe('expired');
    expect(countdownState({ enabled: false, endsAt: '2026-12-11T00:00:00Z' }, NOW).state).toBe('off'); expect(countdownState(undefined, NOW).state).toBe('off');
  });
  const CALC = { inputs: [{ key: 'jobs', label: 'Jobs per month', min: 0, max: 500, default: 40 }, { key: 'hours', label: 'Hours saved per job', min: 0, max: 8, step: 0.5, default: 1 }, { key: 'rate', label: 'Hourly cost', min: 0, max: 200, default: 30 }], result: { label: 'Estimated monthly saving', unit: '$', decimals: 0, expr: { op: 'mul', args: [{ in: 'jobs' }, { in: 'hours' }, { in: 'rate' }] } }, assumptions: ['Based on the numbers you enter. Not a guarantee.'] };
  it('calculator is a typed expression tree with required assumptions', () => {
    const c = sanitizeCalculator(CALC);
    expect(runCalculator(c, {}).value).toBe(1200); expect(runCalculator(c, { jobs: 10, hours: 2, rate: 50 }).value).toBe(1000);
    expect(runCalculator(c, { jobs: 99999 }).inputs.jobs).toBe(500);                // clamped
    expect(runCalculator(c, { jobs: 'abc' }).inputs.jobs).toBe(40);                 // junk -> default
    expect(sanitizeCalculator({ ...CALC, assumptions: [] })).toBeNull();            // an estimate must say what it assumes
    expect(sanitizeCalculator({ ...CALC, result: { ...CALC.result, expr: { op: 'eval', args: [1, 2] } } })).toBeNull();
    expect(sanitizeCalculator({ ...CALC, result: { ...CALC.result, expr: { in: 'unknown' } } })).toBeNull();
    expect(sanitizeCalculator({ ...CALC, result: { ...CALC.result, expr: 'process.exit()' } })).toBeNull();
    const div = sanitizeCalculator({ ...CALC, result: { ...CALC.result, expr: { op: 'div', args: [{ in: 'jobs' }, { in: 'hours' }] } } });
    expect(runCalculator(div, { hours: 0 })).toBeNull();                              // no Infinity
    let deep = 1; for (let i = 0; i < 9; i += 1) deep = { op: 'add', args: [deep, 1] };
    expect(sanitizeCalculator({ ...CALC, result: { ...CALC.result, expr: deep } })).toBeNull();
    expect(runCalculator(null, {})).toBeNull();
  });
  it('acknowledgment needs explicit consent and a name, and never claims to be a signature', () => {
    expect(makeAcknowledgment({ name: 'Ann', consent: false }).ok).toBe(false); expect(makeAcknowledgment({ name: 'A', consent: true }).ok).toBe(false);
    const r = makeAcknowledgment({ name: 'Ann Lee', consent: true, proposalText: 'Scope v2', version: 2, now: NOW });
    expect(r.answers).toMatchObject({ 'ACKNOWLEDGED BY': 'Ann Lee', 'ACKNOWLEDGED AT': '2026-12-10T00:00:00.000Z', 'PROPOSAL VERSION': '2' });
    expect(r.answers['PROPOSAL TEXT ID']).toBe(makeAcknowledgment({ name: 'Bo', consent: true, proposalText: 'Scope v2' }).answers['PROPOSAL TEXT ID']);
    expect(ACK_NOTICE).toMatch(/not a legally binding/);
  });
});
