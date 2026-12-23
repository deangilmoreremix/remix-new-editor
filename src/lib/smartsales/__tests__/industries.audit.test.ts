import { describe, expect, it } from 'vitest';
import { INDUSTRIES, OBJECTIONS } from '../../../data/smartsales/industries.js';
import { buildScenario, quotedPrices, scoreOutcome, startState, step } from '../scenarios';
import type { Difficulty } from '../scenarios';

const WANT = ['Dentists', 'Restaurants', 'Real estate agents', 'Chiropractors', 'Attorneys', 'Accountants', 'Roofing companies', 'HVAC companies', 'Plumbers', 'Electricians', 'Auto dealerships', 'Auto repair businesses', 'Beauty salons', 'Barbershops', 'Fitness centers', 'Personal trainers', 'Medical spas', 'Landscaping companies', 'Cleaning companies', 'E-commerce businesses', 'Hotels', 'Insurance agencies', 'Marketing agencies', 'Coaches', 'Consultants'];
const STAGES = ['opening', 'discovery', 'presentation', 'objection-handling', 'pricing', 'closing'];
const OPEN = 'Hi, thanks for taking my call. I know you are busy, so I will be quick.';
const DISCOVERY = 'I understand that is fair. What are you doing today to bring in new customers, and how is that working for you?';
const VALUE = 'So you can win more customers, we turn your own photos into short explainers, which means fewer unanswered questions and a measurable result.';
const PRICE = 'The investment is $1,600 one-off compared to the cost of one lost customer, so the payback is quick.';

const digits = (s: string) => (s.match(/\$?\d[\d,]*/g) || []).map((d) => d.replace(/[^\d]/g, '')).filter((d) => d.length >= 3);
const words = (s: string) => new Set(s.toLowerCase().match(/[a-z]{6,}/g) || []);

describe('industry library: the 25 verticals', () => {
  it('has exactly the 25 required industries, each reachable by id', () => {
    expect(INDUSTRIES.map((i: { name: string }) => i.name)).toEqual(WANT);
    expect(new Set(INDUSTRIES.map((i: { id: string }) => i.id)).size).toBe(25);
  });

  it('gives every industry a complete scenario, marked as simulated', () => {
    for (const i of INDUSTRIES) {
      const b = i.scenario.hiddenBrief;
      for (const v of [i.description, i.buyer, i.offer, i.scenario.context, i.scenario.goal, i.scenario.openingLine, b.budget, b.decisionMaker, b.realObjection, b.whatGetsYes]) {
        expect(typeof v === 'string' && v.length >= 15, i.id).toBe(true);
      }
      expect(i.painPoints.length, i.id).toBeGreaterThanOrEqual(4);
      expect(i.objections.length, i.id).toBeGreaterThanOrEqual(3);
      expect(i.simulated, i.id).toBe(true);
      expect(['beginner', 'intermediate', 'advanced']).toContain(i.scenario.difficulty);
      expect(STAGES).toContain(i.scenario.stage);
      expect(/\$\d/.test(i.offer), `${i.id} offer carries example project pricing`).toBe(true);
      for (const o of i.objections) expect(OBJECTIONS.some((x: { id: string }) => x.id === o), `${i.id}:${o}`).toBe(true);
    }
  });

  it('spreads the six stages and three difficulty levels across the library', () => {
    expect(new Set(INDUSTRIES.map((i: { scenario: { stage: string } }) => i.scenario.stage))).toEqual(new Set(STAGES));
    expect(new Set(INDUSTRIES.map((i: { scenario: { difficulty: string } }) => i.scenario.difficulty)).size).toBe(3);
  });
});

describe('selecting an industry changes the call', () => {
  const play = (industryId: string, difficulty: Difficulty = 'medium') => {
    const s = buildScenario({ industryId, objectionId: 'too-expensive', difficulty });
    let st = startState(s);
    const lines: string[] = [s.openingLine];
    for (const r of [OPEN, DISCOVERY, VALUE, PRICE]) {
      const res = step(s, st, r);
      st = res.state;
      lines.push(res.customerLine);
    }
    return { s, st, lines };
  };

  it('gives each industry its own persona, opening and customer vocabulary', () => {
    const calls = INDUSTRIES.map((i: { id: string }) => play(i.id));
    expect(new Set(calls.map((c) => c.s.openingLine)).size).toBeGreaterThanOrEqual(24);
    expect(new Set(calls.map((c) => c.s.persona.businessName)).size).toBeGreaterThanOrEqual(20);
    expect(new Set(calls.map((c) => c.lines.join('|'))).size, 'whole conversations differ').toBe(25);
    // the customer talks about this industry's own problems, not another's
    for (const c of calls) {
      const spoken = words(c.lines.join(' '));
      const own = INDUSTRIES.find((i: { id: string }) => i.id === c.s.industryId)!;
      const hits = own.painPoints.filter((p: string) => [...words(p)].some((w) => spoken.has(w))).length;
      expect(hits, c.s.industryId).toBeGreaterThan(0);
    }
  });

  it('does not reveal the hidden brief before the salesperson earns it', () => {
    for (const i of INDUSTRIES) {
      const s = buildScenario({ industryId: i.id, objectionId: i.objections[0], difficulty: 'medium' });
      let st = startState(s);
      const early = [s.openingLine];
      // a first line with no question, then a bare pitch with no empathy: nothing earned yet
      for (const r of [OPEN, 'We make videos for businesses like yours.']) {
        const res = step(s, st, r);
        st = res.state;
        early.push(res.customerLine);
      }
      const said = early.join(' ').toLowerCase();
      const b = i.scenario.hiddenBrief;
      for (const d of digits(b.budget)) expect(said.includes(d), `${i.id} leaked budget ${d}`).toBe(false);
      for (const secret of [b.realObjection, b.whatGetsYes, b.decisionMaker, s.hidden.realReason]) {
        expect(said.includes(secret.toLowerCase().slice(0, 40)), `${i.id} leaked "${secret.slice(0, 40)}"`).toBe(false);
      }
      expect(st.revealed, i.id).toBe(false);
    }
  });

  it('shares the industry budget only after value, and it is that industry\'s budget', () => {
    for (const i of INDUSTRIES) {
      const s = buildScenario({ industryId: i.id, objectionId: 'too-expensive', difficulty: 'easy' });
      let st = startState(s);
      const lines: string[] = [];
      const stretch = `The investment is $${Math.round((s.hidden.budgetMax as number) * 1.1)} for the pilot.`;
      for (const r of [OPEN, DISCOVERY, VALUE, stretch]) { const res = step(s, st, r); st = res.state; lines.push(res.customerLine); }
      const said = lines.join(' ');
      const want = digits(i.scenario.hiddenBrief.budget)[0];
      expect(said.replace(/[^\d]/g, '').includes(want), `${i.id} shares its own budget ${want}`).toBe(true);
      expect(s.hidden.budgetMin, i.id).not.toBeNull();
      expect(st.budgetShared, i.id).toBe(true);
    }
  });

  it('reads as spoken English: pain points are worked in as clauses and acronyms keep their case', () => {
    for (const i of INDUSTRIES) {
      for (const o of i.objections) {
        const s = buildScenario({ industryId: i.id, objectionId: o, difficulty: 'medium' });
        let st = startState(s);
        const lines = [s.openingLine, s.hidden.realReason];
        for (const r of [OPEN, DISCOVERY, VALUE, PRICE]) {
          const res = step(s, st, r);
          st = res.state;
          lines.push(res.customerLine);
        }
        for (const l of lines) {
          expect(/\bo[A-Z]{2,}\b|\be[A-Z]{2}\b/.test(l), `${i.id}/${o}: acronym lowercased in "${l}"`).toBe(false);
          expect(/dealing with [a-z-]+ [a-z]+s? (?:drop|sit|get|go|need|take|cost|come)\b/.test(l), `${i.id}/${o}: clause used as a noun in "${l}"`).toBe(false);
          expect(/(?<!\.)\.\.(?!\.)|\s,|\s\.|undefined|\{\w+\}/.test(l), `${i.id}/${o}: stray punctuation or placeholder in "${l}"`).toBe(false);
        }
      }
    }
  });
});

describe('scoring and coaching depend on the industry', () => {
  const callWith = (industryId: string, lines: string[]) => {
    const s = buildScenario({ industryId, objectionId: 'too-expensive', difficulty: 'medium' });
    let st = startState(s);
    for (const r of lines) st = step(s, st, r).state;
    return { s, st, ...scoreOutcome(s, st) };
  };

  it('reads quoted prices in dollars, thousands and k', () => {
    expect(quotedPrices('It is $1,600, or $2.5k a month, or $5k up front.')).toEqual([1600, 2500, 5000]);
    expect(quotedPrices('No numbers here.')).toEqual([]);
  });

  it('scores the very same pitch differently because each industry has its own hidden budget', () => {
    const results = INDUSTRIES.map((i: { id: string }) => callWith(i.id, [OPEN, DISCOVERY, VALUE, 'The investment is $1,600 for the pilot.']));
    const fit = results.filter((r) => r.reasons.some((x) => /fit what a/.test(x)));
    const over = results.filter((r) => r.reasons.some((x) => /far above/.test(x)));
    expect(fit.length, 'some industries could approve $1,600').toBeGreaterThan(0);
    expect(fit.length, 'but not all of them').toBeLessThan(25);
    expect(new Set(results.map((r) => r.score)).size, 'scores are not one number').toBeGreaterThan(1);
    expect(fit.length + over.length).toBeLessThanOrEqual(25);
  });

  it('penalises a price far above the budget, naming that industry\'s range', () => {
    for (const i of INDUSTRIES) {
      const r = callWith(i.id, [OPEN, DISCOVERY, VALUE, 'The investment is $90,000 for the pilot.']);
      const line = r.reasons.find((x) => /far above/.test(x));
      expect(line, `${i.id} over-priced`).toBeDefined();
      expect(line).toMatch(/could approve \(\$[\d,]+-\$[\d,]+\)/);
    }
  });

  it('rewards speaking about this industry\'s own problems, and not another industry\'s', () => {
    const dentists = INDUSTRIES.find((i: { id: string }) => i.id === 'dentists')!;
    const aboutDentists = 'Many practices tell me new-patient calls drop whenever the front desk is short-staffed.';
    const here = callWith('dentists', [OPEN, DISCOVERY, aboutDentists]);
    const there = callWith('restaurants', [OPEN, DISCOVERY, aboutDentists]);
    expect(dentists.painPoints.some((p: string) => /calls drop/.test(p))).toBe(true);
    expect(here.reasons.some((x) => /spoke about a problem this/.test(x))).toBe(true);
    expect(there.reasons.some((x) => /spoke about a problem this/.test(x))).toBe(false);
  });
});

