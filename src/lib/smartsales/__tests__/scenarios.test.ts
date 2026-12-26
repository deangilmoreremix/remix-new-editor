import { describe, expect, it } from 'vitest';
import { allCombinations, buildScenario, classifyReply, scoreOutcome, startState, step, moodLabel, industryIds, objectionIds } from '../scenarios';
import type { Difficulty, Scenario } from '../scenarios';

const EMPATHY_DISCOVERY = 'I understand, that is fair. What is going on with your numbers right now, and how are you handling it today?';
const VALUE = 'So you can book more patients, we turn your own photos into short explainers, which means fewer unanswered questions on the phone and a measurable result.';
const PRICE = 'The investment is $1,600 one-off compared to the cost of one lost customer, so the payback is quick.';
const ASK = 'Can we book twenty minutes on Thursday to walk through two examples?';
/** A price this industry's customer can approve: the top of their hidden budget, offered as a pilot. */
const priceFor = (s: Scenario) => `The investment is $${s.hidden.budgetMax} for a pilot, compared to the cost of one lost customer, so the payback is quick.`;

function run(s: Scenario, replies: string[]) {
  let st = startState(s);
  const lines: string[] = [];
  const branches: string[] = [];
  for (const r of replies) {
    const res = step(s, st, r);
    st = res.state;
    lines.push(res.customerLine);
    branches.push(res.branch);
    if (res.ended) break;
  }
  return { st, lines, branches };
}

describe('classifier', () => {
  it('labels each intent', () => {
    expect(classifyReply('What are you doing today to get new patients?').intents).toContain('discovery');
    expect(classifyReply('I completely understand, that makes sense.').intents).toContain('empathy');
    expect(classifyReply('That means more booked patients and saves you time.').intents).toContain('value');
    expect(classifyReply('It is $1,600 per month.').intents).toContain('price');
    expect(classifyReply('Can we schedule a call on Tuesday?').intents).toContain('nextStep');
    expect(classifyReply('You have to decide today, last chance.').intents).toContain('pushy');
    expect(classifyReply('ok').intents).toContain('ignore');
    expect(classifyReply('We are great and cheap and fast.', 'We are great and cheap and fast.').intents).toContain('ignore');
  });
  it('does not treat a bare check-in as discovery', () => {
    expect(classifyReply('Does that make sense?').intents).not.toContain('discovery');
  });
});

describe('scenario generator: 25 industries x 12 objections x 3 difficulties', () => {
  const combos = allCombinations();
  it('covers 900 combinations with complete, industry-specific content', () => {
    expect(industryIds()).toHaveLength(25);
    expect(objectionIds()).toHaveLength(12);
    expect(combos).toHaveLength(900);
    const ids = new Set<string>();
    for (const c of combos) {
      const s = buildScenario(c);
      ids.add(s.id);
      expect(s.persona.name.length).toBeGreaterThan(3);
      expect(s.persona.role.length).toBeGreaterThan(2);
      expect(s.persona.businessName.length).toBeGreaterThan(2);
      expect(s.openingLine.length).toBeGreaterThan(20);
      expect(s.hidden.realReason.length).toBeGreaterThan(40);
      expect(s.hidden.budgetText).toMatch(/\$/);
      expect(s.hidden.budgetMin).not.toBeNull();
      expect(s.hidden.statedObjection.length).toBeGreaterThan(5);
      expect(s.hidden.realReason).not.toMatch(/\{|\}|undefined/);
      expect(s.openingLine).not.toMatch(/\{|\}|undefined/);
    }
    expect(ids.size).toBe(900);
  });
  it('is deterministic and varies persona by industry', () => {
    const a = buildScenario({ industryId: 'dentists', objectionId: 'no-time', difficulty: 'easy' });
    const b = buildScenario({ industryId: 'dentists', objectionId: 'no-time', difficulty: 'easy' });
    expect(a).toEqual(b);
    const c = buildScenario({ industryId: 'roofing-companies', objectionId: 'no-time', difficulty: 'easy' });
    expect(c.persona.businessName).not.toBe(a.persona.businessName);
    expect(c.vocab.customerNoun).toBe('homeowner');
    expect(a.vocab.customerNoun).toBe('patient');
  });
  it('lets a good path win and a pushy path lose in every combination', () => {
    for (const c of combos) {
      const s = buildScenario(c);
      const good = run(s, [EMPATHY_DISCOVERY, EMPATHY_DISCOVERY.replace('right now', 'this quarter'), VALUE, priceFor(s), ASK]);
      expect(['booked', 'followup'], s.id).toContain(good.st.outcome);
      const bad = run(s, ['You have to sign today, last chance.', 'Trust me, decide now, you will regret it.']);
      expect(bad.st.outcome, s.id).toBe('lost');
    }
  });
});

describe('branching: responses differ meaningfully by what the rep says', () => {
  const s = buildScenario({ industryId: 'dentists', objectionId: 'too-expensive', difficulty: 'medium' });
  const first = (reply: string) => step(s, startState(s), reply);
  it('different intents produce different customer lines, branches and mood', () => {
    const results = {
      empathyDisc: first(EMPATHY_DISCOVERY),
      pitch: first(VALUE),
      price: first(PRICE),
      ask: first(ASK),
      pushy: first('You have to decide today, last chance, trust me.'),
      ignore: first('ok'),
    };
    const lines = Object.values(results).map((r) => r.customerLine);
    expect(new Set(lines).size).toBe(lines.length);
    expect(new Set(Object.values(results).map((r) => r.branch)).size).toBeGreaterThanOrEqual(6);
    expect(results.empathyDisc.branch).toBe('reveal');
    expect(results.empathyDisc.customerLine).toContain(s.hidden.realReason);
    expect(results.empathyDisc.state.mood).toBeGreaterThan(s.startMood);
    expect(results.pushy.state.mood).toBeLessThan(s.startMood);
    expect(results.ignore.state.mood).toBeLessThan(s.startMood);
    expect(results.pitch.branch).toBe('value-early');
    expect(results.price.branch).toBe('price-early');
    expect(results.ask.branch).toBe('premature-ask');
  });
  it('does not reveal the real reason without acknowledgement on medium/hard', () => {
    const r = first('What are you spending on Google Ads today?');
    expect(r.branch).toBe('discovery-deflect');
    expect(r.state.revealed).toBe(false);
    const hard = buildScenario({ industryId: 'dentists', objectionId: 'too-expensive', difficulty: 'hard' });
    expect(step(hard, startState(hard), 'I understand. Who handles the ads today?').state.revealed).toBe(false);
    expect(step(hard, startState(hard), 'I understand. What does a normal month look like for you?').state.revealed).toBe(true);
  });
  it('shares the hidden budget only after value is established', () => {
    const early = run(s, [EMPATHY_DISCOVERY, 'The price is $1,600 per month.']);
    expect(early.branches[1]).toBe('price-no-value');
    // a price inside the budget is simply accepted; one the customer has to stretch for makes them say what they could approve
    const fits = run(s, [EMPATHY_DISCOVERY, VALUE, PRICE]);
    expect(fits.branches[2]).toBe('price-fits');
    const stretch = run(s, [EMPATHY_DISCOVERY, VALUE, 'The investment is $3,300 for the pilot.']);
    expect(stretch.branches[2]).toBe('price-negotiate');
    expect(stretch.lines[2]).toMatch(/\$1,500/);
  });
  it('ends booked, follow-up or lost with matching customer lines', () => {
    const booked = run(s, [EMPATHY_DISCOVERY, VALUE + ' I understand your worry.', PRICE, ASK]);
    expect(booked.st.outcome).toBe('booked');
    expect(booked.lines.at(-1)).toMatch(/Tuesday|Wednesday|Thursday|Monday|Friday/);
    const hard = buildScenario({ industryId: 'dentists', objectionId: 'too-expensive', difficulty: 'hard' });
    const follow = run(hard, ['I understand. What does a normal month look like for you?', VALUE, 'Could you send an example and I will follow up next week?']);
    expect(['followup', 'booked']).toContain(follow.st.outcome);
    const lost = run(s, ['ok', 'hmm fine', 'sure', 'right', 'yes', 'maybe', 'uh', 'well']);
    expect(lost.st.outcome).toBe('lost');
    expect(moodLabel(lost.st.mood)).toMatch(/hostile|guarded/);
  });
  it('is pure: stepping does not mutate the previous state', () => {
    const st = startState(s);
    const snapshot = JSON.stringify(st);
    step(s, st, EMPATHY_DISCOVERY);
    expect(JSON.stringify(st)).toBe(snapshot);
  });
  it('scores a finished call locally with reasons', () => {
    const r = run(s, [EMPATHY_DISCOVERY, VALUE, PRICE, ASK]);
    const scored = scoreOutcome(s, r.st);
    expect(scored.score).toBeGreaterThanOrEqual(70);
    expect(scored.reasons.length).toBeGreaterThan(2);
    const lost = run(s, ['You have to sign today, last chance.', 'Trust me, decide now.']);
    expect(scoreOutcome(s, lost.st).score).toBeLessThan(40);
  });
});
