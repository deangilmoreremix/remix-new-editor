import { describe, expect, it } from 'vitest';
import { INDUSTRIES } from '../../../data/smartsales/industries.js';
import { DEALS, FLEXIBILITY } from '../../../data/smartsales/industryDeals.js';
import { assessObjectives, buildScenario, industryIds, scenarioScorecard, scoreOutcome, startState, step, STAGES } from '../scenarios';
import type { Difficulty, Scenario, Stage } from '../scenarios';

/** SIMULATED training material throughout: every figure below is invented for role-play. */
const digits = (s: string) => (s.match(/\$?\d[\d,]*/g) || []).map((d) => d.replace(/[^\d]/g, '')).filter((d) => d.length >= 3);
const nums = (t: string) => (t.match(/\$[\d,]+/g) || []).map((x) => Number(x.replace(/[^\d]/g, '')));

const OPEN = 'Hi, thanks for taking my call. I know you are busy, so I will be quick.';
const HEARD = 'I understand, that is fair. What is going on with your numbers right now, and how are you handling it today?';
const HEARD2 = 'That helps. And what have you tried so far to fix it, and how did that go?';
const WHO = 'Who else is involved in the decision?';
const WHEN = 'When would you need this by?';
const PLAIN = 'So you can win more customers, which means a measurable result and fewer unanswered calls.';
const ASK = 'Can we book twenty minutes on Thursday to walk through two examples?';
const valueFor = (s: Scenario) => `So you can win more customers, which means ${s.deal.customer.outcome.toLowerCase()} It is a measurable result because ${s.deal.customer.problem.toLowerCase()}`;
const priceAt = (n: number, extra = 'for a pilot') => `The investment is $${Math.round(n)} ${extra}, compared to the cost of one lost customer.`;

function play(s: Scenario, lines: string[]) {
  let st = startState(s);
  const said: string[] = [];
  const branches: string[] = [];
  for (const r of lines) {
    const res = step(s, st, r);
    st = res.state;
    said.push(res.customerLine);
    branches.push(res.branch);
    if (res.ended) break;
  }
  return { st, said, branches };
}
const build = (industryId: string, difficulty: Difficulty = 'medium', stage?: Stage, objectionId = 'too-expensive') => buildScenario({ industryId, objectionId, difficulty, stage });

describe('structured deal data: all 25 industries', () => {
  it('has a deal for exactly the 25 library industries, none missing or extra', () => {
    expect(Object.keys(DEALS).sort()).toEqual(industryIds().sort());
    expect(industryIds().length).toBe(25);
  });

  it('keeps every price consistent with the library\'s own offer text, and every floor workable', () => {
    for (const i of INDUSTRIES as Array<{ id: string; offer: string; scenario: { hiddenBrief: { budget: string } } }>) {
      const p = DEALS[i.id].pricing;
      const inOffer = nums(i.offer);
      if (p.project != null) expect(inOffer, `${i.id} project price is in the offer text`).toContain(p.project);
      if (p.retainer != null) expect(inOffer, `${i.id} retainer is in the offer text`).toContain(p.retainer);
      expect(p.project != null || p.retainer != null, `${i.id} sells something`).toBe(true);
      const budget = nums(i.scenario.hiddenBrief.budget);
      expect(p.minimum, `${i.id} floor is under its own opening price`).toBeLessThan((p.project ?? p.retainer) as number);
      expect(p.minimum, `${i.id} floor never exceeds the low end of the customer's budget`).toBeLessThanOrEqual(Math.min(...budget));
      expect(Object.keys(FLEXIBILITY)).toContain(p.flexibility);
      expect(p.payment.length, i.id).toBeGreaterThan(15);
      expect(p.contract.length, i.id).toBeGreaterThan(15);
    }
  });

  it('carries every customer-motivation field, in the customer\'s voice where they are spoken', () => {
    for (const id of industryIds()) {
      const c = DEALS[id].customer;
      for (const k of ['problem', 'outcome', 'motivation', 'urgencySay', 'authoritySay', 'history', 'trust'] as const) expect(c[k].length, `${id}.${k}`).toBeGreaterThan(20);
      expect(['low', 'medium', 'high']).toContain(c.urgency);
      expect(['sole', 'shared', 'committee']).toContain(c.authority);
      expect(c.conditions.length, `${id} conditions`).toBeGreaterThanOrEqual(3);
      for (const k of ['authoritySay', 'urgencySay', 'history', 'trust'] as const) expect(/\b(I|we|our|my|us|me|I.m)\b/i.test(c[k]), `${id}.${k} is in their voice`).toBe(true);
    }
  });

  it('puts the structured deal on every scenario, with the hidden budget and a ceiling that follows the flexibility', () => {
    for (const id of industryIds()) {
      const s = build(id);
      const p = s.deal.pricing;
      expect(s.deal.simulated).toBe(true);
      expect(p.budgetMax, id).not.toBeNull();
      expect(p.ceiling, id).toBe(Math.round((p.budgetMax as number) * (1 + (FLEXIBILITY as Record<string, number>)[p.flexibility])));
      expect(p.ceiling as number, id).toBeGreaterThanOrEqual(p.budgetMax as number);
      expect(s.deal.customer.decisionMaker.length, id).toBeGreaterThan(10);
      expect(s.hidden.decisionMaker, id).toBe(s.deal.customer.decisionMaker);
    }
  });

  it('gives each scenario three distinct objectives for its stage, never leaking the hidden brief', () => {
    for (const id of industryIds()) {
      for (const stage of STAGES) {
        const s = build(id, 'medium', stage);
        expect(s.stage).toBe(stage);
        expect(s.objectives.length).toBe(3);
        expect(new Set(s.objectives.map((o) => o.id)).size, `${id}/${stage} objective ids`).toBe(3);
        expect(new Set(s.objectives.map((o) => o.label)).size, `${id}/${stage} objective labels`).toBe(3);
        expect(s.objectives[2].id).toBe('commit');
        const text = s.objectives.map((o) => `${o.label} ${o.measure}`).join(' ');
        for (const d of digits(s.hidden.budgetText)) expect(text.includes(d), `${id}/${stage} leaks the budget`).toBe(false);
        expect(text.includes(s.hidden.realReason.slice(0, 40)), `${id}/${stage} leaks the real reason`).toBe(false);
        expect(text.includes(s.hidden.realObjection.slice(0, 40)), `${id}/${stage} leaks the real objection`).toBe(false);
      }
    }
  });

  it('uses the library\'s own stage by default, so all six stages are practised across the 25', () => {
    const stages = new Set(industryIds().map((id) => build(id).stage));
    expect(stages).toEqual(new Set(STAGES));
  });
});

describe('the customer reacts to the actual price, within their own budget', () => {
  it('answers a price below the floor, inside the budget, a stretch and far above differently, in every industry', () => {
    for (const id of industryIds()) {
      const s = build(id);
      const p = s.deal.pricing;
      const max = p.budgetMax as number;
      const ceiling = p.ceiling as number;
      const setup = [HEARD, valueFor(s)];
      const cheap = play(s, [...setup, priceAt(p.minimum * 0.5)]);
      const fits = play(s, [...setup, priceAt(max)]);
      const far = play(s, [...setup, priceAt(max * 3)]);
      expect(cheap.branches[2], `${id} below the floor`).toBe('price-cheap');
      expect(fits.branches[2], `${id} inside the budget`).toBe('price-fits');
      expect(far.branches[2], `${id} far above`).toBe('price-too-high');
      expect(far.said[2], `${id} names what they could approve`).toMatch(/\$[\d,]+/);
      expect(new Set([cheap.said[2], fits.said[2], far.said[2]]).size).toBe(3);
      // a quote strictly between the budget and what they can stretch to is a negotiation (only possible where there is room)
      if (ceiling - max >= 20) {
        const stretch = play(s, [...setup, priceAt(max + Math.floor((ceiling - max) / 2))]);
        expect(stretch.branches[2], `${id} a stretch`).toBe('price-negotiate');
        expect(stretch.said[2]).toMatch(/\$[\d,]+/);
      }
    }
  });

  it('negotiates: a refusal, then a smaller number, ends in agreement; repeating the number does not', () => {
    for (const id of industryIds()) {
      const s = build(id, 'easy');
      const p = s.deal.pricing;
      const max = p.budgetMax as number;
      const over = priceAt(max * 3, 'for the full package');
      const moved = play(s, [HEARD, valueFor(s), over, priceAt(max, 'for a smaller pilot start')]);
      expect(moved.branches[2], id).toBe('price-too-high');
      expect(moved.branches[3], `${id} after moving`).toBe('price-fits');
      expect(moved.st.negotiated, id).toBe(true);
      const stretchTo = max + Math.max(5, Math.floor(((p.ceiling as number) - max) / 2));
      const stuck = play(s, [HEARD, valueFor(s), priceAt(stretchTo), priceAt(stretchTo, 'again, the same figure as I said, for that same start')]);
      if ((p.ceiling as number) - max >= 20) expect(stuck.branches[3], `${id} repeating`).toBe('price-stuck');
      expect(stuck.st.negotiated, id).toBe(false);
    }
  });

  it('does not agree to every proposal: an over-ceiling price blocks the close, in every industry and level', () => {
    for (const id of industryIds()) {
      for (const level of ['easy', 'medium', 'hard'] as const) {
        const s = build(id, level);
        const r = play(s, [HEARD, HEARD2, valueFor(s), priceAt((s.deal.pricing.budgetMax as number) * 3, 'for the full package'), ASK]);
        expect(r.st.outcome, `${id}/${level}`).not.toBe('booked');
        expect(r.branches.at(-1) === 'close-blocked-price' || r.st.outcome === 'lost', `${id}/${level} ${r.branches.at(-1)}`).toBe(true);
      }
    }
  });

  it('books a good call at a fitting price, and names what is missing when a condition is not covered', () => {
    for (const id of industryIds()) {
      const s = build(id, 'medium');
      const price = priceAt(s.deal.pricing.budgetMax as number);
      const good = play(s, [HEARD, HEARD2, valueFor(s), price, ASK]);
      expect(good.st.outcome, id).toBe('booked');
      // the same call with nothing to trust (no sample, pilot or reference anywhere): the customer asks for a condition instead of agreeing
      const noProof = play(s, [HEARD, HEARD2, PLAIN, `The investment is $${s.deal.pricing.budgetMax} compared to the cost of one lost customer.`, 'Shall we book twenty minutes on Thursday?']);
      expect(noProof.branches.at(-1), id).toBe('close-needs-condition');
      expect(noProof.st.outcome, id).toBeNull();
      const named = s.deal.customer.conditions.some((c) => noProof.said.at(-1)!.includes(c));
      expect(named, `${id} names one of its own conditions: "${noProof.said.at(-1)}"`).toBe(true);
    }
  });

  it('in the pricing and closing stages, will not commit before a price has been named', () => {
    for (const stage of ['pricing', 'closing'] as const) {
      const s = build('dentists', 'easy', stage);
      const r = play(s, [HEARD, valueFor(s), ASK]);
      expect(r.branches.at(-1)).toBe('close-needs-price');
      expect(r.st.outcome).toBeNull();
    }
  });
});

describe('hidden information comes out only when the right question is asked', () => {
  it('shares who decides, previous experience, urgency and trust, each once, and only to a customer who feels heard', () => {
    for (const id of industryIds()) {
      const s = build(id, 'medium');
      const c = s.deal.customer;
      // not heard yet: nothing is shared, and nothing hidden leaks
      const cold = play(s, [WHO]);
      expect(cold.said[0].includes(c.authoritySay), `${id} shared authority to a stranger`).toBe(false);
      expect(cold.st.probes).toEqual([]);
      // heard first, then asked
      const warm = play(s, [HEARD, WHO, 'What have you tried before, and how did it go?', WHEN, 'Here is a sample made from your own material, with a pilot and an exit after the first month.']);
      expect(warm.said[1], `${id} authority`).toContain(c.authoritySay);
      expect(warm.said[2], `${id} history`).toContain(c.history);
      expect(warm.said[3], `${id} urgency`).toContain(c.urgencySay);
      expect(warm.said[4], `${id} trust`).toContain(c.trust);
      expect(warm.st.probes).toEqual(expect.arrayContaining(['authority', 'history', 'urgency', 'trust']));
      // each is shared once: asking again does not repeat it
      const again = step(s, warm.st, WHO);
      expect(again.customerLine.includes(c.authoritySay)).toBe(false);
    }
  });
});

describe('the three objectives are assessed independently', () => {
  it('meets all three in every stage and every industry when the call is done well', () => {
    for (const id of industryIds()) {
      for (const stage of STAGES) {
        const s = build(id, 'medium', stage);
        const price = `The investment is $${s.deal.pricing.budgetMax} for a pilot, paid by invoice on a month to month basis; does that cover what you need before you decide?`;
        const r = play(s, [HEARD, HEARD2, WHO, valueFor(s), valueFor(s) + ' Here is a sample made from your own material.', price, ASK]);
        const results = assessObjectives(s, r.st);
        expect(results.map((o) => o.id)).toEqual(s.objectives.map((o) => o.id));
        for (const o of results) expect(o.met, `${id}/${stage} ${o.id}: ${o.evidence}`).toBe(true);
      }
    }
  });

  it('marks each objective on its own: a call can win one and miss the other two', () => {
    const s = build('dentists', 'medium', 'discovery');
    expect(s.objectives.map((o) => o.id)).toEqual(['discover', 'authority', 'commit']);
    const onlyAuthority = play(s, [WHO]);
    const r1 = assessObjectives(s, onlyAuthority.st);
    expect(r1.map((o) => o.met)).toEqual([false, false, false]);
    const heardThenWho = play(s, [HEARD, HEARD2, WHO]);
    const r2 = assessObjectives(s, heardThenWho.st);
    expect(r2.find((o) => o.id === 'discover')!.met).toBe(true);
    expect(r2.find((o) => o.id === 'authority')!.met).toBe(true);
    expect(r2.find((o) => o.id === 'commit')!.met).toBe(false);
    for (const o of r2) expect(o.evidence.length).toBeGreaterThan(10);
  });

  it('a closing-stage follow-up is not a close', () => {
    const s = build('dentists', 'easy', 'closing');
    const st = { ...startState(s), outcome: 'followup' as const, ended: true };
    expect(assessObjectives(s, st).find((o) => o.id === 'commit')!.met).toBe(false);
    const open = build('dentists', 'easy', 'opening');
    expect(assessObjectives(open, { ...startState(open), outcome: 'followup' as const, ended: true }).find((o) => o.id === 'commit')!.met).toBe(true);
  });
});

describe('the coaching scorecard reads the structured deal', () => {
  it('scores all nine criteria with evidence, and the scores move with what the salesperson did', () => {
    const s = build('dentists', 'medium');
    const good = play(s, [HEARD, HEARD2, WHO, valueFor(s), priceAt(s.deal.pricing.budgetMax as number, 'for a pilot with a sample first, paid by invoice'), ASK]);
    const bad = play(s, ['You have to sign today, last chance.', 'Trust me, decide now.']);
    const a = scenarioScorecard(s, good.st);
    const b = scenarioScorecard(s, bad.st);
    expect(a.map((x) => x.id)).toEqual(['discovery', 'listening', 'problem', 'value', 'pricing', 'objections', 'negotiation', 'closing', 'objectives']);
    for (const item of a) expect(item.evidence.length, item.id).toBeGreaterThan(10);
    const score = (list: typeof a, id: string) => list.find((x) => x.id === id)!.score;
    for (const id of ['discovery', 'listening', 'problem', 'value', 'objections', 'closing', 'objectives']) {
      expect(score(a, id) as number, id).toBeGreaterThan(score(b, id) as number);
    }
    expect(score(a, 'pricing')).toBe(100);
    expect(score(b, 'pricing')).toBeNull();
    expect(score(a, 'negotiation')).toBeNull();
    expect(score(a, 'objectives')).toBe(100);
  });

  it('shows negotiation as a skill only when the price had to move, and rewards moving', () => {
    const s = build('dentists', 'easy');
    const max = s.deal.pricing.budgetMax as number;
    const stuck = play(s, [HEARD, valueFor(s), priceAt(max * 3, 'for the full package')]);
    const moved = play(s, [HEARD, valueFor(s), priceAt(max * 3, 'for the full package'), priceAt(max, 'for a smaller pilot')]);
    const neg = (st: typeof stuck.st) => scenarioScorecard(s, st).find((x) => x.id === 'negotiation')!.score;
    expect(neg(stuck.st)).toBe(25);
    expect(neg(moved.st)).toBe(100);
  });

  it('scores the debrief differently for the same call in industries with different budgets, floors and flexibility', () => {
    const results = industryIds().map((id) => {
      const s = build(id, 'medium');
      const r = play(s, [HEARD, HEARD2, valueFor(s), priceAt(1600), ASK]);
      return { id, score: scoreOutcome(s, r.st).score, pricing: scenarioScorecard(s, r.st).find((x) => x.id === 'pricing')!.score };
    });
    expect(new Set(results.map((r) => r.pricing)).size, 'the pricing score is not one number').toBeGreaterThan(2);
    expect(new Set(results.map((r) => r.score)).size, 'the overall score is not one number').toBeGreaterThan(1);
  });

  it('charges the seller for giving margin away below the training floor', () => {
    const s = build('dentists', 'easy');
    const r = play(s, [HEARD, valueFor(s), priceAt(s.deal.pricing.minimum - 300)]);
    const scored = scoreOutcome(s, r.st);
    expect(scored.reasons.some((x) => /below the training floor/.test(x))).toBe(true);
    expect(scenarioScorecard(s, r.st).find((x) => x.id === 'pricing')!.score).toBe(50);
  });
});

describe('six stages x three difficulty levels: a representative call for each', () => {
  for (const stage of STAGES) {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      it(`${stage} / ${level}: a good call achieves its objectives, a careless one does not`, () => {
        const industry = (INDUSTRIES as Array<{ id: string; scenario: { stage: string } }>).find((i) => i.scenario.stage === stage)!.id;
        const s = build(industry, level, stage);
        const price = `The investment is $${s.deal.pricing.budgetMax} for a pilot, paid by invoice on a month to month basis; does that cover what you need before you decide?`;
        const good = play(s, [HEARD, HEARD2, WHO, valueFor(s), valueFor(s) + ' Here is a sample made from your own material.', price, ASK]);
        expect(assessObjectives(s, good.st).every((o) => o.met), `${stage}/${level} good: ${JSON.stringify(assessObjectives(s, good.st).map((o) => [o.id, o.met]))}`).toBe(true);
        expect(good.st.outcome).toBe('booked');
        const careless = play(s, [ASK, 'Our service is great and cheap.']);
        expect(assessObjectives(s, careless.st).filter((o) => o.met).length, `${stage}/${level} careless`).toBeLessThan(3);
        expect(careless.st.outcome).not.toBe('booked');
      });
    }
  }
});

describe('backward compatibility', () => {
  it('keeps scenario ids, personas and opening lines exactly as before, so saved sessions still open', () => {
    const s = build('dentists', 'medium');
    expect(s.id).toBe('dentists:too-expensive:medium');
    expect(s.persona.name.length).toBeGreaterThan(3);
    expect(s.openingLine).toBe((INDUSTRIES as Array<{ id: string; scenario: { openingLine: string } }>).find((i) => i.id === 'dentists')!.scenario.openingLine);
    expect(s.hidden.budgetText).toMatch(/\$1,500/);
  });

  it('plays a state saved before the deal fields existed without breaking', () => {
    const s = build('dentists', 'medium');
    const old = startState(s) as Partial<ReturnType<typeof startState>>;
    delete old.probes; delete old.quotes; delete old.counter; delete old.negotiated; delete old.priceRejected;
    const res = step(s, old as ReturnType<typeof startState>, priceAt(2000));
    expect(res.state.quotes).toEqual([2000]);
    expect(Array.isArray(res.state.probes)).toBe(true);
  });
});
