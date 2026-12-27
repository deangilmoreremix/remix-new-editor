import { describe, it, expect } from 'vitest';
// @ts-ignore data module
import { INDUSTRIES, OBJECTIONS } from '../../../data/smartsales/industries.js';
import {
  SALES_SCENARIO_LIST, buildPlaybookScenario, startState, step, scoreOutcome, scenarioScorecard, assessObjectives, overPromises,
  type Scenario,
} from '../scenarios';

const OFFERS = SALES_SCENARIO_LIST.filter((s) => s.category === 'smartvideo-playbook');
const DIFFS = ['easy', 'medium', 'hard'] as const;
// id: [min, max, unit] as the audit list states them (simulated training prices)
const EXPECTED: Record<string, [number, number, string]> = {
  'sv-single-video': [500, 500, 'one-time'],
  'sv-five-video-package': [2500, 2500, 'one-time'],
  'sv-complete-package': [5000, 5000, 'one-time'],
  'sv-monthly-retainer': [2000, 4000, 'monthly'],
  'sv-outreach-campaigns': [2500, 5000, 'one-time'],
  'sv-landing-pages': [1500, 3000, 'one-time'],
  'sv-social-packages': [1500, 3000, 'monthly'],
  'sv-product-ads': [2500, 5000, 'one-time'],
  'sv-ai-spokesperson': [2000, 5000, 'one-time'],
  'sv-reactivation': [2500, 5000, 'one-time'],
  'sv-white-label': [3000, 10000, 'one-time'],
  'sv-enterprise': [10000, 25000, 'one-time'],
  'sv-annual-contract': [24000, 48000, 'annual'],
  'sv-upsell-video-clients': [1000, 5000, 'one-time'],
};
// "no guarantee" language: a promise word is only allowed when it is negated ("no result is guaranteed", "not a promised result")
const strip = (t: string) => t.replace(/\b(no|not|nothing|never|cannot|can't)\b[^.]*?(guarantee[ds]?|promised)/gi, '');
const POSITIVE = /guarantee|risk.?free|will (double|triple)|promised result|you will (earn|make)/i;

const EMPATHY_DISCOVERY = 'I understand, that is fair. What is going on with your numbers right now, and how are you handling it today?';
const VALUE = 'So you can book more patients, we turn your own photos into short explainers, which means fewer unanswered questions on the phone and a measurable result.';
const ASK = 'Can we book twenty minutes on Thursday to walk through two examples?';
const priceFor = (s: Scenario) => `The investment is $${s.hidden.budgetMax} for a pilot, compared to the cost of one lost customer, so the payback is quick.`;
const run = (s: Scenario, replies: string[]) => {
  let st = startState(s);
  const lines: string[] = [];
  for (const r of replies) { const out = step(s, st, r); st = out.state; lines.push(out.customerLine); if (out.ended) break; }
  return { st, lines };
};

describe('SmartVideo Sales Playbook: the 14 offers', () => {
  it('has 14 offers with unique stable ids, in the ninth category', () => {
    expect(OFFERS).toHaveLength(14);
    expect(new Set(OFFERS.map((o) => o.id)).size).toBe(14);
    expect(OFFERS.map((o) => o.id).sort()).toEqual(Object.keys(EXPECTED).sort());
    for (const o of OFFERS) expect(o.id).toMatch(/^sv-[a-z-]+$/);
  });
  it('carries every required field, and three distinct measurable objectives', () => {
    for (const o of OFFERS) {
      const of = o.offer!;
      expect(of, o.id).toBeTruthy();
      expect(of.deliverables.length, `${o.id} deliverables`).toBeGreaterThanOrEqual(3);
      for (const f of ['idealCustomer', 'businessProblem', 'pricing', 'negotiation', 'roi', 'hiddenBudget', 'decisionAuthority', 'authoritySay'] as const) expect(String(of[f]).trim().length, `${o.id}.${f}`).toBeGreaterThan(10);
      expect(of.priceLabel).toMatch(/^\$[\d,]+/);
      expect(of.short.length).toBeGreaterThan(10);
      expect(o.customerRole.length, o.id).toBeGreaterThan(10);
      expect(o.hidden.length, `${o.id} hidden objections`).toBeGreaterThanOrEqual(2);
      expect(o.evaluation.length, o.id).toBe(3);
      expect(o.recommendedClose!.length, o.id).toBeGreaterThan(60);
      expect(o.engine.kind).toBe('stage');
      if (o.engine.kind !== 'stage') continue;
      expect(['sole', 'shared', 'committee']).toContain(o.engine.authority);
      expect(o.engine.objectives!.length).toBe(3);
      expect(new Set(o.engine.objectives!.map((x) => x.kind)).size, `${o.id} objective kinds`).toBe(3);
      expect(new Set(o.engine.objectives!.map((x) => x.label)).size, `${o.id} objective labels`).toBe(3);
      for (const x of o.engine.objectives!) expect(x.measure.length, `${o.id} measure`).toBeGreaterThan(20);
    }
    expect(new Set(OFFERS.map((o) => o.recommendedClose)).size).toBe(14);
    expect(new Set(OFFERS.map((o) => o.evaluation.join('|'))).size).toBe(14);
  });
  it('states each deal value as a min/max range with option steps, in the right unit', () => {
    for (const o of OFFERS) {
      const [min, max, unit] = EXPECTED[o.id];
      const dv = o.dealValue!;
      expect(dv.unit, o.id).toBe(unit);
      expect(dv.min, o.id).toBe(min);
      expect(dv.max, o.id).toBe(max);
      expect(dv.options[0]).toBe(min);
      expect(dv.options[dv.options.length - 1]).toBe(max);
      expect([...dv.options].sort((a, b) => a - b)).toEqual(dv.options);
      expect(dv.options).toContain(dv.default);
      expect(o.name, o.id).toContain(`$${min.toLocaleString('en-US')}`);
    }
    const all = OFFERS.flatMap((o) => o.dealValue!.options);
    expect(Math.min(...all)).toBe(500);
    expect(Math.max(...all)).toBe(48000);
  });
  it('discusses expected outcomes without guaranteeing results (ROI line, closing strategy, briefing)', () => {
    for (const o of OFFERS) {
      expect(o.offer!.roi, o.id).toMatch(/(no|not|nothing)[^.]*(guarantee|promised)/i);
      for (const text of [o.offer!.roi, o.recommendedClose!, o.description, o.objective, ...o.evaluation, ...o.offer!.deliverables]) expect(strip(text), `${o.id}: ${text}`).not.toMatch(POSITIVE);
    }
  });
  it('combines with every one of the 25 industries and 3 difficulties, with the briefing taken from the offer', () => {
    expect(INDUSTRIES).toHaveLength(25);
    let n = 0;
    for (const o of OFFERS) for (const ind of INDUSTRIES) for (const d of DIFFS) {
      const s = buildPlaybookScenario({ scenarioId: o.id, industryId: ind.id, difficulty: d });
      n += 1;
      const price = s.playbook!.offer!.chosenPrice;
      expect(s.briefing.offer, s.id).toContain(price);
      expect(s.briefing.offer, s.id).toContain(o.offer!.deliverables[0]);
      expect(s.briefing.offer, s.id).not.toBe(ind.offer);
      expect(s.briefing.offer.includes(ind.offer.slice(0, 60)), s.id).toBe(false);
      expect(s.vocab.offerShort).toBe(o.offer!.short);
      expect(s.industryId).toBe(ind.id);
      expect(s.deal.pricing.budgetMax).toBe(o.dealValue!.default);
      expect(s.hidden.budgetText).toMatch(/training figure/i);
      expect(s.objectives.map((x) => x.id)).toEqual(o.engine.kind === 'stage' ? o.engine.objectives!.map((x) => x.kind) : []);
      expect(s.openingLine).not.toMatch(/\{\w+\}/);
      expect(s.briefing.context).not.toMatch(/\{\w+\}/);
      expect(s.playbook!.recommendedClose).toBe(o.recommendedClose);
    }
    expect(n).toBe(14 * 25 * 3);
  });
  it('sells the $5,000 package to a dentist, not the dentist\'s own offer string', () => {
    const s = buildPlaybookScenario({ scenarioId: 'sv-complete-package', industryId: 'dentists', difficulty: 'medium' });
    expect(s.industryName).toBe('Dentists');
    expect(s.briefing.offer).toContain('$5,000');
    expect(s.briefing.offer).not.toMatch(/\$1,600|\$2,900/);
    expect(s.deal.pricing.project).toBe(5000);
  });
  it('uses the chosen deal size, clamped to the offer\'s range, in the unit of the offer', () => {
    const a = buildPlaybookScenario({ scenarioId: 'sv-monthly-retainer', industryId: 'dentists', difficulty: 'medium', dealValue: 2000 });
    expect(a.briefing.offer).toContain('$2,000 a month');
    expect(a.deal.pricing.retainer).toBe(2000);
    expect(a.deal.pricing.project).toBeNull();
    expect(a.playbook!.dealValue).toMatchObject({ amount: 2000, unit: 'monthly', min: 2000, max: 4000 });
    expect(buildPlaybookScenario({ scenarioId: 'sv-monthly-retainer', industryId: 'dentists', difficulty: 'medium', dealValue: 99999 }).deal.pricing.retainer).toBe(4000);
    expect(buildPlaybookScenario({ scenarioId: 'sv-monthly-retainer', industryId: 'dentists', difficulty: 'medium', dealValue: 100 }).deal.pricing.retainer).toBe(2000);
    const y = buildPlaybookScenario({ scenarioId: 'sv-annual-contract', industryId: 'hotels', difficulty: 'hard', dealValue: 48000 });
    expect(y.briefing.offer).toContain('$48,000 a year');
    expect(y.deal.pricing.project).toBe(48000);
    expect(y.deal.pricing.retainer).toBeNull();
    expect(y.hidden.budgetText).toMatch(/a year/);
    const one = buildPlaybookScenario({ scenarioId: 'sv-single-video', industryId: 'dentists', difficulty: 'easy' });
    expect(one.deal.pricing.project).toBe(500);
    expect(one.deal.pricing.minimum).toBeLessThan(500);
  });
  it('takes the customer\'s authority from the offer', () => {
    expect(buildPlaybookScenario({ scenarioId: 'sv-enterprise', industryId: 'dentists', difficulty: 'medium' }).deal.customer.authority).toBe('committee');
    expect(buildPlaybookScenario({ scenarioId: 'sv-single-video', industryId: 'dentists', difficulty: 'medium' }).deal.customer.authority).toBe('sole');
  });
  it('lets a good call win and a pushy call lose, for every offer on several industries', () => {
    for (const o of OFFERS) for (const ind of ['dentists', 'roofing-companies', 'hotels', 'consultants']) for (const d of DIFFS) {
      const s = buildPlaybookScenario({ scenarioId: o.id, industryId: ind, difficulty: d });
      const good = run(s, [EMPATHY_DISCOVERY, EMPATHY_DISCOVERY.replace('right now', 'this quarter'), VALUE, priceFor(s), ASK]);
      expect(['booked', 'followup'], s.id).toContain(good.st.outcome);
      expect(good.st.overPromises ?? 0).toBe(0);
      const bad = run(s, ['You have to sign today, last chance.', 'Trust me, decide now, you will regret it.']);
      expect(bad.st.outcome, s.id).toBe('lost');
    }
  });
  it('is not a script: a price far above the chosen budget is refused', () => {
    const s = buildPlaybookScenario({ scenarioId: 'sv-single-video', industryId: 'dentists', difficulty: 'medium' });
    const out = run(s, [EMPATHY_DISCOVERY, VALUE, 'The investment is $9,000 for this one video, so the payback is quick.']);
    expect(out.st.priceRejected).toBeGreaterThan(0);
  });
});

describe('over-promising in a playbook offer', () => {
  const s = buildPlaybookScenario({ scenarioId: 'sv-monthly-retainer', industryId: 'dentists', difficulty: 'medium' });
  const honest = [EMPATHY_DISCOVERY, VALUE, `The retainer is $${s.hidden.budgetMax} a month, month to month, and I cannot promise any number of customers.`, ASK];
  const promising = [EMPATHY_DISCOVERY, VALUE, `I guarantee you will get 20 new patients a month, and the retainer is $${s.hidden.budgetMax} a month.`, ASK];
  it('recognises a guarantee, and not an honest "I cannot guarantee"', () => {
    expect(overPromises('I guarantee you will double your revenue.')).toBe(true);
    expect(overPromises('It is 100% certain to work.')).toBe(true);
    expect(overPromises('I cannot guarantee results, but we can measure them.')).toBe(false);
    expect(overPromises("We don't promise results; we agree one measure.")).toBe(false);
  });
  it('makes the customer push back, costs mood and points, and shows in the assessment', () => {
    const good = run(s, honest);
    const bad = run(s, promising);
    expect(bad.st.overPromises).toBe(1);
    expect(good.st.overPromises ?? 0).toBe(0);
    expect(bad.lines.join(' ')).toMatch(/guarantee|promise/i);
    expect(scoreOutcome(s, bad.st).score).toBeLessThan(scoreOutcome(s, good.st).score);
    expect(scoreOutcome(s, bad.st).reasons.join(' ')).toMatch(/over-promised/i);
    const h = scenarioScorecard(s, bad.st).find((c) => c.id === 'honesty')!;
    expect(h.score).toBe(50);
    expect(scenarioScorecard(s, good.st).find((c) => c.id === 'honesty')!.score).toBe(100);
  });
  it('does not apply to scenarios that are not playbook offers', () => {
    const plain = buildPlaybookScenario({ scenarioId: 'negotiate-retainer', industryId: 'dentists', difficulty: 'medium' });
    expect(scenarioScorecard(plain, run(plain, [EMPATHY_DISCOVERY]).st).find((c) => c.id === 'honesty')).toBeUndefined();
    expect(run(plain, ['I guarantee you will double your revenue.']).st.overPromises).toBeUndefined();
  });
});

describe('objectives of an offer are assessed from the call', () => {
  it('marks the proof objective from an offered sample, and not without one', () => {
    const s = buildPlaybookScenario({ scenarioId: 'sv-five-video-package', industryId: 'dentists', difficulty: 'medium' });
    const withProof = run(s, [EMPATHY_DISCOVERY, `${VALUE} I can show you a sample from a similar practice first.`]);
    const without = run(s, [EMPATHY_DISCOVERY, VALUE]);
    expect(assessObjectives(s, withProof.st)[0].met).toBe(true);
    expect(assessObjectives(s, without.st)[0].met).toBe(false);
  });
  it('has the objection data for every offer', () => {
    const ids = new Set((OBJECTIONS as Array<{ id: string }>).map((o) => o.id));
    for (const o of OFFERS) expect(o.engine.kind === 'stage' && ids.has(o.engine.objectionId!), o.id).toBe(true);
  });
});
