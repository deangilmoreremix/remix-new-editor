import { describe, expect, it } from 'vitest';
import { defaultConfig } from './helpers/ohbShape.js';
import { headlineCandidates, headlineSlots, headlineFacts, tidyName, fitText, planHeadline, applyHeadline, undoHeadline, isUserTyped, SLOT_ORDER } from '../enhance/pageHeadlines.js';

const NOW = Date.parse('2026-12-01T10:00:00.000Z');
const puckOf = (id = 'editable-pa-bistro') => defaultConfig(id, { title: 'T' }).puck;
const f = (value) => ({ value });
/** A reviewed profile with the given facts, all ticked. */
function P({ name = 'Luna Trattoria', tagline, description, services = [], products = [], locations = [], offers = [], ratings = [], approve = true, extra = {} } = {}) {
  const ok = approve;
  const fields = ['business.name'];
  const business = { name: f(name) };
  if (tagline) { business.tagline = f(tagline); fields.push('business.tagline'); }
  if (description) { business.description = f(description); fields.push('business.description'); }
  const item = (coll) => (x, i) => ({ id: `${coll}${i}`, approved: ok, ...(typeof x === 'string' ? { name: x } : x) });
  return { business, approvedFields: ok ? fields : [], services: services.map(item('s')), products: products.map(item('p')), locations: locations.map(item('l')), offers: offers.map(item('o')), ratings: ratings.map(item('r')), testimonials: [], faqs: [], assets: [], videos: [], contacts: [], ...extra };
}
const texts = (r, slot) => r.slots[slot].candidates.map((c) => c.text);
const all = (r) => SLOT_ORDER.flatMap((s) => (r.slots[s]?.candidates || []));

describe('headlineCandidates (VP-015)', () => {
  const puck = puckOf();
  it('finds the three existing text boxes of a design and a limit for each', () => {
    const s = headlineSlots(puck);
    expect(Object.keys(s).sort()).toEqual(['cta', 'headline', 'subheadline']);
    expect(s.headline.limit).toBeGreaterThanOrEqual(48); expect(s.headline.limit).toBeLessThanOrEqual(90);
    expect(s.cta.limit).toBeLessThanOrEqual(28);
  });

  it('writes 3 to 5 candidates per slot from approved facts, each with its formula and a "from" label', () => {
    const r = headlineCandidates(P({ tagline: 'Wood-fired since 1998', description: 'Family kitchen in the old town. We cook everything fresh.', services: ['Dine in', 'Catering'], products: ['Margherita'], locations: [{ city: 'Austin', address: '1 Main St, Austin' }], offers: [{ name: 'Lunch deal', endsAt: '2026-12-31' }] }), puck, { objective: 'bookings', now: NOW });
    for (const slot of SLOT_ORDER) {
      const c = r.slots[slot].candidates;
      expect(c.length).toBeGreaterThanOrEqual(3); expect(c.length).toBeLessThanOrEqual(5);
      c.forEach((x) => { expect(x.formula).toBeTruthy(); expect(x.from).toBeTruthy(); expect(x.fits).toBe(true); expect(x.length).toBeLessThanOrEqual(r.slots[slot].limit); });
    }
    expect(texts(r, 'headline')).toContain('Wood-fired since 1998');
    expect(texts(r, 'headline')).toContain('Dine in — Austin');
    expect(texts(r, 'headline')).toContain('Luna Trattoria — Dine in');
    expect(texts(r, 'cta')).toContain('Book now');
    const tag = r.slots.headline.candidates.find((c) => c.id === 'h-tagline');
    expect(tag.from).toBe('Approved tagline'); expect(tag.sourceKind).toBe('fact');
    expect(r.slots.cta.candidates.find((c) => c.id === 'c-goal-0').sourceKind).toBe('generic');
  });

  it('uses only approved facts: an unapproved tagline, service, location or offer never appears', () => {
    const p = P({ tagline: 'SECRETTAG', services: ['SECRETSERVICE'], locations: [{ city: 'SECRETCITY' }], offers: [{ name: 'SECRETOFFER' }], approve: false });
    p.approvedFields = ['business.name'];
    const r = headlineCandidates(p, puck, { now: NOW });
    expect(JSON.stringify(r)).not.toMatch(/SECRET/);
    expect(texts(r, 'headline')).toEqual(['Luna Trattoria']);
  });

  it('uses a live offer only: expired and not-yet-started offers are ignored', () => {
    const mk = (o) => headlineCandidates(P({ offers: [o] }), puck, { now: NOW });
    expect(texts(mk({ name: 'Spring deal', endsAt: '2026-12-31' }), 'headline')).toContain('Spring deal');
    expect(texts(mk({ name: 'Old deal', endsAt: '2026-01-31' }), 'headline')).not.toContain('Old deal');
    expect(texts(mk({ name: 'Later deal', startsAt: '2027-02-01', endsAt: '2027-03-01' }), 'headline')).not.toContain('Later deal');
    expect(mk({ name: 'Old deal', endsAt: '2026-01-31' }).slots.cta.candidates.some((c) => c.id === 'c-offer')).toBe(false);
  });

  it('uses a rating only when it is published with its count and source', () => {
    const good = { id: 'r1', kind: 'aggregate', value: 4.7, best: 5, reviewCount: 212, sourceName: 'Google' };
    expect(texts(headlineCandidates(P({ ratings: [good] }), puck, { now: NOW }), 'subheadline').join('|')).toMatch(/4\.7 out of 5 · Google \(212\)/);
    for (const bad of [{ ...good, reviewCount: 0 }, { ...good, sourceName: '' }, { ...good, value: 'high' }]) {
      expect(texts(headlineCandidates(P({ ratings: [bad] }), puck, { now: NOW }), 'subheadline').join('|')).not.toMatch(/out of 5/);
    }
  });

  it('never makes a claim: superlatives, rankings, guarantees and invented scarcity are held back with the reason', () => {
    const r = headlineCandidates(P({ tagline: 'The best pizza in town', description: '#1 rated. Guaranteed fresh.', services: ['Limited time catering'], offers: [{ name: 'Only 3 left: bundle' }] }), puck, { now: NOW });
    const joined = JSON.stringify(all(r).map((c) => c.text));
    expect(joined).not.toMatch(/best|#1|guarantee|limited time|only 3 left/i);
    expect(r.held.map((h) => h.reason).join(' ')).toMatch(/"best"/);
    expect(r.held.length).toBeGreaterThanOrEqual(3);
  });

  it('adds no number that is not in the source fact', () => {
    const r = headlineCandidates(P({ tagline: 'Since 1998', services: ['Dine in'], locations: [{ city: 'Austin' }] }), puck, { now: NOW });
    all(r).forEach((c) => { (c.text.match(/\d+/g) || []).forEach((n) => expect('Since 1998').toContain(n)); });
    const none = headlineCandidates(P({ services: ['Dine in'] }), puck, { now: NOW });
    expect(JSON.stringify(all(none).map((c) => c.text))).not.toMatch(/\d/);
  });

  it('with only a name it offers the name and goal wording, and says that more facts would help', () => {
    const r = headlineCandidates(P({}), puck, { now: NOW });
    expect(texts(r, 'headline')).toEqual(['Luna Trattoria']);
    expect(r.note).toMatch(/Approve|Only wording/);
  });

  it('an empty or null profile offers no fact-based text and invents nothing', () => {
    for (const p of [null, undefined, {}, { business: {} }]) {
      const r = headlineCandidates(p, puck, { now: NOW });
      expect(r.slots.headline.candidates).toEqual([]); expect(r.slots.subheadline.candidates).toEqual([]);
      expect(r.slots.cta.candidates.every((c) => c.sourceKind === 'generic')).toBe(true);
      expect(r.note).toMatch(/Approve your business name/);
    }
  });

  it('leaves out slots the design has no text box for', () => {
    const bare = { content: [{ type: 'Footer', props: { id: 'f1' } }], root: { props: {} } };
    expect(headlineCandidates(P({ tagline: 'Hi there' }), bare, { now: NOW }).slots).toEqual({});
  });
});

describe('names: hostile, very long, ALL-CAPS, non-Latin', () => {
  const puck = puckOf();
  it('tidyName cleans markup, tokens and accent markers and whitespace', () => {
    expect(tidyName('  <script>alert(1)</script>Joe {{firstname}}  [[Pizza]] \n\t Co  ')).toBe('Joe Pizza Co');
    expect(tidyName('<b></b>   ')).toBe(''); expect(tidyName('!!! ---')).toBe(''); expect(tidyName('')).toBe(''); expect(tidyName(null)).toBe('');
  });
  it('turns an ALL-CAPS Latin name into Title Case and keeps short words', () => {
    expect(tidyName('ACME PLUMBING AND HEATING')).toBe('Acme Plumbing AND Heating'.replace('AND', 'AND'));
    expect(tidyName("JOE'S PIZZA")).toBe("Joe's Pizza");
    expect(tidyName('ABC PLC')).toBe('ABC PLC');
    expect(tidyName('McDonald Plumbing')).toBe('McDonald Plumbing');
  });
  it('never recases non-Latin or mixed-script names', () => {
    expect(tidyName('北京烤鸭店')).toBe('北京烤鸭店'); expect(tidyName('ПИЦЦА ДЖО')).toBe('ПИЦЦА ДЖО'); expect(tidyName('مطعم النخيل')).toBe('مطعم النخيل');
    expect(tidyName('PIZZA ДЖО')).toBe('PIZZA ДЖО');
  });
  it('shortens a very long name at a word boundary and marks it shortened', () => {
    const long = 'The International Association of Independent Family Owned Plumbing Heating and Air Conditioning Contractors of Greater Austin';
    const r = headlineCandidates(P({ name: long }), puck, { now: NOW });
    const c = r.slots.headline.candidates[0];
    expect(c.shortened).toBe(true); expect(c.length).toBeLessThanOrEqual(r.slots.headline.limit);
    expect(long.startsWith(c.text)).toBe(true); expect(c.text).not.toMatch(/\s$/);
    expect(fitText('x'.repeat(200), 40).text).toHaveLength(40);
  });
  it('does not cut an emoji or a combining sequence in half', () => {
    const t = fitText('Café 👩‍👩‍👧‍👦 Family Dining Place And More Things Here', 12).text;
    expect(t.includes('�')).toBe(false); expect(/[\uD800-\uDBFF]$/.test(t)).toBe(false);
  });
  it('a hostile name cannot inject markup, tokens or accents into any candidate', () => {
    const r = headlineCandidates(P({ name: '<img src=x onerror=alert(1)>{{custom1}}[[Evil]]"><script>x</script>' , services: ['<b>Plumbing</b>'], tagline: '{{firstname|there}} <i>fast</i>' }), puck, { now: NOW });
    all(r).forEach((c) => { expect(c.text).not.toMatch(/[<>]|\{\{|\}\}|\[\[|\]\]/); });
  });
  it('an ALL-CAPS and a non-Latin name give sensible headlines', () => {
    expect(texts(headlineCandidates(P({ name: 'ACME PLUMBING', services: ['Drain cleaning'] }), puck, { now: NOW }), 'headline')).toContain('Acme Plumbing — Drain cleaning');
    expect(texts(headlineCandidates(P({ name: '北京烤鸭店', services: ['外卖'], locations: [{ city: '北京' }] }), puck, { now: NOW }), 'headline')).toEqual(expect.arrayContaining(['外卖 — 北京', '北京烤鸭店 — 外卖', '北京烤鸭店 · 北京', '北京烤鸭店']));
  });
  it('a name that cleans to nothing counts as no name', () => {
    expect(headlineFacts(P({ name: '{{x}}' }), { now: NOW }).name).toBe('');
    expect(texts(headlineCandidates(P({ name: '{{x}}' }), puck, { now: NOW }), 'headline')).toEqual([]);
  });
});

describe('apply and undo', () => {
  const puck = puckOf();
  const base = JSON.parse(JSON.stringify(puck));
  const r = headlineCandidates(P({ tagline: 'Wood-fired since 1998', services: ['Dine in'] }), puck, { now: NOW });
  const c = r.slots.headline.candidates[0];
  const cur = (d, slot) => planHeadline(d, slot, c, {}).old;

  it('writes only the chosen text box and nothing else, then undoes it exactly', () => {
    const a = applyHeadline(puck, 'headline', c, { baseline: base });
    expect(a.applied).toBe(true); expect(a.change.old).toBe(cur(puck, 'headline')); expect(a.change.next).toBe(c.text);
    expect(a.change.from).toBe(c.from);
    const diff = JSON.stringify(a.data).length !== JSON.stringify(puck).length;
    expect(diff).toBe(true);
    const was = JSON.stringify(puck); const hero = (d) => d.content.find((x) => x.type === 'Hero').props;
    expect(hero(a.data).headline).toBe(c.text); expect(hero(a.data).subhead).toBe(hero(puck).subhead);
    expect(JSON.stringify(puck)).toBe(was);   // the input is never mutated
    const u = undoHeadline(a.data, a.change);
    expect(u.restored).toBe(true); expect(JSON.stringify(u.data)).toBe(was);
  });

  it('applies a button label and leaves its link alone', () => {
    const cta = r.slots.cta.candidates[0];
    const a = applyHeadline(puck, 'cta', cta, { baseline: base });
    expect(a.applied).toBe(true);
    const hero = (d) => d.content.find((x) => x.type === 'Hero').props;
    const btn = hero(a.data).buttons?.[0];
    if (btn) { expect(btn.label).toBe(cta.text); expect(btn.url).toBe(hero(puck).buttons[0].url); } else expect(a.change.path).toMatch(/submitLabel|ctaLabel/);
  });

  it('never overwrites text the person typed without confirmation; with confirmation it is one undoable change', () => {
    const typed = JSON.parse(JSON.stringify(puck)); typed.content.find((x) => x.type === 'Hero').props.headline = 'My own words';
    const plan = planHeadline(typed, 'headline', c, { baseline: base });
    expect(plan.userTyped).toBe(true);
    const refused = applyHeadline(typed, 'headline', c, { baseline: base });
    expect(refused.applied).toBe(false); expect(refused.reason).toBe('typed'); expect(refused.data).toBe(typed);
    const ok = applyHeadline(typed, 'headline', c, { baseline: base, confirmed: true });
    expect(ok.applied).toBe(true);
    expect(undoHeadline(ok.data, ok.change).data.content.find((x) => x.type === 'Hero').props.headline).toBe('My own words');
  });

  it('replaces the design starting text and the last applied candidate without asking', () => {
    expect(isUserTyped('Design words', { baseline: 'Design words' })).toBe(false);
    expect(isUserTyped('Applied one', { baseline: 'Design words', lastApplied: 'Applied one' })).toBe(false);
    expect(isUserTyped('Typed', { baseline: 'Design words', lastApplied: 'Applied one' })).toBe(true);
    expect(isUserTyped('', { baseline: 'x' })).toBe(false);
  });

  it('undo does not clobber text edited after applying', () => {
    const a = applyHeadline(puck, 'headline', c, { baseline: base });
    const edited = JSON.parse(JSON.stringify(a.data)); edited.content.find((x) => x.type === 'Hero').props.headline = 'Edited later';
    const u = undoHeadline(edited, a.change);
    expect(u.restored).toBe(false); expect(u.data).toBe(edited);
    expect(undoHeadline(puck, null).restored).toBe(false);
  });

  it('refuses a slot with no text box', () => {
    const bare = { content: [], root: { props: {} } };
    expect(applyHeadline(bare, 'headline', c, {}).reason).toBe('no-box');
  });
});
