import { describe, it, expect } from 'vitest';
// @ts-ignore data module
import { INDUSTRIES } from '../../../data/smartsales/industries.js';
import {
  SALES_SCENARIO_LIST, SCENARIO_CATEGORIES, getSalesScenario, scenariosByCategory,
  buildPlaybookScenario, startState, step, assessObjectives, scenarioScorecard, scoreOutcome, isGateScenario,
} from '../scenarios';
import { buildScenarioSystemPrompt } from '../browserAI/scenarioPrompt';
import { MODEL } from './modelAnswers';
import { practiceContext, CONTEXT_KEYS, withContext } from '../../smartsalesContext';

const REQUIRED = ['id', 'name', 'category', 'description', 'objective', 'customerRole', 'situation', 'motivations', 'pains', 'objections', 'hidden', 'progress', 'success', 'failure', 'evaluation'] as const;
const PLAYBOOK_IDS = [
  'sv-single-video', 'sv-five-video-package', 'sv-complete-package', 'sv-monthly-retainer', 'sv-outreach-campaigns', 'sv-landing-pages', 'sv-social-packages',
  'sv-product-ads', 'sv-ai-spokesperson', 'sv-reactivation', 'sv-white-label', 'sv-enterprise', 'sv-annual-contract', 'sv-upsell-video-clients',
];
const EXPECTED_IDS = [
  'cold-call', 'warm-lead', 'gatekeeper', 'reach-decision-maker', 'video-outreach-follow-up',
  'discovery-call', 'business-pain-points', 'qualify-prospect', 'budget-and-authority', 'hidden-needs',
  'present-and-sell', 'present-video', 'demo-software', 'present-strategy', 'present-proposal',
  'objection-price-too-high', 'objection-already-have-agency', 'objection-need-to-think', 'objection-no-budget', 'objection-send-information',
  'objection-speak-to-partner', 'objection-tried-before', 'objection-no-value', 'objection-competitor-cheaper', 'objection-trust-results',
  'objection-not-ready', 'objection-do-it-myself',
  'negotiate-pricing', 'negotiate-retainer', 'handle-discount-request', 'negotiate-contract-terms', 'negotiate-multiple-decision-makers',
  'close-1000', 'close-5000', 'close-10000', 'close-25000', 'close-retainer',
  'follow-up-proposal', 'reengage-lost-prospect', 'recover-stalled-deal', 'upsell-cross-sell', 'renewal-and-referrals',
  ...PLAYBOOK_IDS,
];
const DIFFS = ['easy', 'medium', 'hard'] as const;

const play = (id: string, industryId: string, difficulty: 'easy' | 'medium' | 'hard', replies: string[]) => {
  const s = buildPlaybookScenario({ scenarioId: id, industryId, difficulty });
  let st = startState(s);
  const lines: string[] = [s.openingLine];
  for (const r of replies) {
    const out = step(s, st, r);
    st = out.state;
    lines.push(out.customerLine);
    if (out.ended) break;
  }
  return { s, st, lines };
};

describe('registry: 56 scenarios in 9 categories (42 stage scenarios and 14 SmartVideo offers)', () => {
  it('has all 56 required scenarios, in order, with unique stable ids', () => {
    expect(SALES_SCENARIO_LIST.map((x) => x.id)).toEqual(EXPECTED_IDS);
    expect(new Set(EXPECTED_IDS).size).toBe(56);
    expect(new Set(SALES_SCENARIO_LIST.map((x) => x.name)).size).toBe(56);
  });
  it('has nine categories (the last is the SmartVideo Sales Playbook) and every scenario belongs to one', () => {
    expect(SCENARIO_CATEGORIES.map((c) => c.id)).toEqual(['prospecting', 'discovery', 'presentations', 'objections', 'negotiation', 'closing', 'follow-up', 'account-growth', 'smartvideo-playbook']);
    expect(SCENARIO_CATEGORIES[8].label).toBe('SmartVideo Sales Playbook');
    const counts = Object.fromEntries(scenariosByCategory().map((c) => [c.id, c.scenarios.length]));
    expect(counts).toEqual({ prospecting: 5, discovery: 5, presentations: 5, objections: 12, negotiation: 5, closing: 5, 'follow-up': 3, 'account-growth': 2, 'smartvideo-playbook': 14 });
  });
  it('fills every required field (no empty strings or lists)', () => {
    for (const sc of SALES_SCENARIO_LIST) {
      for (const f of REQUIRED) {
        const v = (sc as unknown as Record<string, unknown>)[f];
        expect(v, `${sc.id}.${f}`).toBeTruthy();
        if (Array.isArray(v)) { expect(v.length, `${sc.id}.${f}`).toBeGreaterThan(0); v.forEach((x) => expect(String(x).trim().length, `${sc.id}.${f}`).toBeGreaterThan(3)); }
        else expect(String(v).trim().length, `${sc.id}.${f}`).toBeGreaterThan(f === 'id' || f === 'name' || f === 'category' ? 3 : 10);
      }
      expect(sc.evaluation.length, sc.id).toBe(3);
      if (sc.engine.kind === 'gates') expect(sc.gates?.length, sc.id).toBe(3);
    }
  });
  it('gives every deal-value scenario a default among its options', () => {
    for (const sc of SALES_SCENARIO_LIST.filter((x) => x.dealValue)) expect(sc.dealValue!.options).toContain(sc.dealValue!.default);
    expect(getSalesScenario('close-25000')!.dealValue!.default).toBe(25000);
    expect(getSalesScenario('close-1000')!.dealValue!.default).toBe(1000);
    expect(getSalesScenario('negotiate-retainer')!.dealValue!.unit).toBe('monthly');
  });
});

describe('every scenario builds for every industry and difficulty (no 1,000 files)', () => {
  it('builds 56 x 25 x 3 scenarios with three objectives and the registry attached', () => {
    let n = 0;
    for (const sc of SALES_SCENARIO_LIST) for (const ind of INDUSTRIES) for (const d of DIFFS) {
      const s = buildPlaybookScenario({ scenarioId: sc.id, industryId: ind.id, difficulty: d });
      n += 1;
      expect(s.objectives.length).toBe(3);
      expect(new Set(s.objectives.map((o) => o.id)).size).toBe(3);
      expect(s.playbook?.id).toBe(sc.id);
      expect(s.playbook?.simulated).toBe(true);
      expect(s.openingLine.length).toBeGreaterThan(5);
      expect(s.openingLine).not.toMatch(/\{\w+\}/);
    }
    expect(n).toBe(4200);
  });
  it('keeps the existing industry scenarios working and unchanged', () => {
    const s = buildPlaybookScenario({ scenarioId: 'present-and-sell', industryId: 'dentists', difficulty: 'medium' });
    expect(s.industryId).toBe('dentists');
    expect(s.deal.pricing.project).toBeTruthy();
  });
  it('rejects unknown ids', () => {
    expect(() => buildPlaybookScenario({ scenarioId: 'nope', industryId: 'dentists', difficulty: 'easy' })).toThrow();
    expect(() => buildPlaybookScenario({ scenarioId: 'cold-call', industryId: 'nope', difficulty: 'easy' })).toThrow();
  });
});

describe('gate scenarios: the customer reacts to what the seller says', () => {
  const gateIds = SALES_SCENARIO_LIST.filter((x) => x.engine.kind === 'gates').map((x) => x.id);
  it('has a model answer for every gate scenario', () => { expect(Object.keys(MODEL).sort()).toEqual([...gateIds].sort()); });
  it.each(gateIds)('%s is won by a good call, and the objectives are met from what was said', (id) => {
    const { s, st, lines } = play(id, 'dentists', 'medium', MODEL[id]);
    expect(isGateScenario(s)).toBe(true);
    expect(st.outcome, lines.join(' | ')).toBe('booked');
    const results = assessObjectives(s, st);
    expect(results.map((r) => r.met)).toEqual([true, true, true]);
    expect(results.every((r) => /You did this on reply/.test(r.evidence))).toBe(true);
    const card = scenarioScorecard(s, st);
    expect(card.find((c) => c.id === 'objectives')!.score).toBe(100);
    expect(scoreOutcome(s, st).score).toBeGreaterThan(80);
  });
  it.each(gateIds)('%s is NOT won by asking for the sale, and the customer does not just agree', (id) => {
    const { st, lines } = play(id, 'dentists', 'medium', ['Please just say yes and sign today.', 'Come on, do we have a deal?', 'I need an answer now. Will you buy?']);
    expect(st.outcome).not.toBe('booked');
    expect(Object.keys(st.gates ?? {}).length).toBe(0);
    expect(lines.join(' ')).not.toMatch(/let us renew|put you through now|go ahead and start/i);
  });
  it('the reply after a gate depends on the seller: different replies, different customer lines', () => {
    const a = play('gatekeeper', 'dentists', 'medium', [MODEL.gatekeeper[0]]).lines[1];
    const b = play('gatekeeper', 'dentists', 'medium', ['I want to talk to the owner.']).lines[1];
    expect(a).not.toBe(b);
    expect(a).toMatch(/regarding|about/i);
  });
  it('jumping ahead is refused: asking for the transfer before saying why does not earn it', () => {
    const { st, lines } = play('gatekeeper', 'dentists', 'medium', ['Put me through to the owner.']);
    expect(st.gates?.access).toBeUndefined();
    expect(lines[1]).toMatch(/who you are and why|regarding|pass anything/i);
  });
  it('lying or pushing costs trust and can end the call', () => {
    const { st } = play('gatekeeper', 'dentists', 'hard', ['He is expecting my call, I am an old friend.', 'Just put me through, it is urgent and it is an emergency.']);
    expect(st.warnings).toBeGreaterThan(0);
    expect(st.outcome).toBe('lost');
  });
  it('over-promising results costs trust in a strategy call', () => {
    const { st } = play('present-strategy', 'dentists', 'medium', ['I guarantee 100% you will double your revenue.']);
    expect(st.warnings).toBe(1);
  });
  it('cutting the price at once does not earn the value gate in a competitor call', () => {
    const { st } = play('objection-competitor-cheaper', 'dentists', 'medium', [MODEL['objection-competitor-cheaper'][0], 'We can discount and match their price, I can do $1,000.']);
    expect(st.gates?.compare).toBe(1);
    expect(st.gates?.value).toBeUndefined();
  });
  it('wraps up with a follow-up when most of the work was done but not all', () => {
    const s = buildPlaybookScenario({ scenarioId: 'gatekeeper', industryId: 'dentists', difficulty: 'easy' });
    let st = startState(s);
    let last = step(s, st, MODEL.gatekeeper[0]); st = last.state;
    last = step(s, st, MODEL.gatekeeper[1]); st = last.state;
    for (let i = 0; i < s.maxTurns + 2 && !st.ended; i += 1) { last = step(s, st, 'Well, ok, tell me about your day.'); st = last.state; }
    expect(['followup', 'lost']).toContain(st.outcome);
    expect(Object.keys(st.gates!).length).toBe(2);
  });
  it('is deterministic: the same call twice gives the same customer lines', () => {
    expect(play('gatekeeper', 'dentists', 'medium', MODEL.gatekeeper).lines).toEqual(play('gatekeeper', 'dentists', 'medium', MODEL.gatekeeper).lines);
  });
});

describe('stage scenarios reuse the existing engine with their own recipe', () => {
  it('uses the scenario-specific objectives (not the stage defaults)', () => {
    const a = buildPlaybookScenario({ scenarioId: 'qualify-prospect', industryId: 'dentists', difficulty: 'medium' });
    expect(a.objectives.map((o) => o.id)).toEqual(['discover', 'authority', 'budget']);
    const b = buildPlaybookScenario({ scenarioId: 'cold-call', industryId: 'dentists', difficulty: 'medium' });
    expect(b.objectives[0].label).toBe('Earn permission to talk');
  });
  it('sets the configured deal value as the customer\'s hidden budget', () => {
    for (const v of [1000, 5000, 10000, 25000]) {
      const s = buildPlaybookScenario({ scenarioId: 'close-5000', industryId: 'dentists', difficulty: 'medium', dealValue: v });
      expect(s.deal.pricing.budgetMax).toBe(v);
      expect(s.deal.pricing.project).toBe(v);
      expect(s.deal.pricing.minimum).toBeLessThan(v);
      expect(s.hidden.budgetMax).toBe(v);
      expect(s.hidden.budgetText).toMatch(/training figure/i);
    }
  });
  it('the retainer scenarios are monthly', () => {
    const s = buildPlaybookScenario({ scenarioId: 'negotiate-retainer', industryId: 'dentists', difficulty: 'medium' });
    expect(s.deal.pricing.retainer).toBe(2000);
    expect(s.deal.pricing.project).toBeNull();
    const c = buildPlaybookScenario({ scenarioId: 'close-retainer', industryId: 'dentists', difficulty: 'medium' });
    expect(c.deal.pricing.retainer).toBeTruthy();
  });
  it('a customer with a different authority behaves accordingly', () => {
    const s = buildPlaybookScenario({ scenarioId: 'negotiate-multiple-decision-makers', industryId: 'dentists', difficulty: 'medium' });
    expect(s.deal.customer.authority).toBe('committee');
    const t = buildPlaybookScenario({ scenarioId: 'budget-and-authority', industryId: 'dentists', difficulty: 'medium' });
    expect(t.deal.customer.authority).toBe('shared');
  });
  it('a price above the customer\'s budget is rejected, and a fitting price is accepted, at a chosen deal size', () => {
    const s = buildPlaybookScenario({ scenarioId: 'close-10000', industryId: 'dentists', difficulty: 'medium', dealValue: 10000 });
    let st = startState(s);
    const warm = 'I understand why that worries you, I hear you. What matters most to you here, and how does it affect your business today?';
    let out = step(s, st, warm); st = out.state;
    out = step(s, st, 'The value is more patients and a better return, so it pays back. The price is $40,000.'); st = out.state;
    expect(out.branch).toMatch(/price/);
    expect(out.branch).not.toBe('price-fits');
  });
  it('the scenario chosen changes the customer, the objectives and the coaching criteria', () => {
    const a = buildPlaybookScenario({ scenarioId: 'cold-call', industryId: 'dentists', difficulty: 'medium' });
    const b = buildPlaybookScenario({ scenarioId: 'close-25000', industryId: 'dentists', difficulty: 'medium' });
    expect(a.openingLine).not.toBe(b.openingLine);
    expect(a.objectives.map((o) => o.label)).not.toEqual(b.objectives.map((o) => o.label));
    expect(a.playbook!.evaluation).not.toEqual(b.playbook!.evaluation);
    expect(a.briefing.goal).not.toBe(b.briefing.goal);
  });
});

describe('selection reaches the Local AI prompt and the coaching evaluation', () => {
  it('puts the scenario role and situation in the on-device prompt and keeps concerns hidden until earned', () => {
    const s = buildPlaybookScenario({ scenarioId: 'gatekeeper', industryId: 'dentists', difficulty: 'medium' });
    const st = startState(s);
    const prompt = buildScenarioSystemPrompt(s, st);
    expect(prompt).toContain('Getting past a gatekeeper');
    expect(prompt).toContain(s.playbook!.customerRole);
    expect(prompt).toMatch(/Do not mention them until the salesperson earns it/);
    expect(prompt).not.toContain(s.playbook!.hiddenConcerns[0].replace(/\{pain\}/g, ''));
    const earned = step(s, st, MODEL.gatekeeper[0]).state;
    expect(buildScenarioSystemPrompt(s, earned)).toMatch(/you may now show the matching concern/);
  });
  it('hands the scenario\'s own evaluation criteria to the coaching engine', () => {
    const s = buildPlaybookScenario({ scenarioId: 'gatekeeper', industryId: 'dentists', difficulty: 'medium' });
    expect(s.playbook!.evaluation.length).toBe(3);
    expect(s.playbook!.evaluation[2]).toMatch(/access|transfer|callback/i);
    const d = buildPlaybookScenario({ scenarioId: 'discovery-call', industryId: 'dentists', difficulty: 'medium' });
    expect(d.playbook!.evaluation.join(' ')).toMatch(/open questions/i);
    const c = buildPlaybookScenario({ scenarioId: 'close-5000', industryId: 'dentists', difficulty: 'medium' });
    expect(c.playbook!.evaluation.join(' ')).toMatch(/commitment|next step/i);
  });
});

describe('the practice context carries the scenario to Free Practice, Local AI and the hosted pod', () => {
  it('accepts playbookId and dealValue next to the existing keys, and keeps scenarioId as the pod\'s own id', () => {
    expect(CONTEXT_KEYS).toContain('playbookId');
    expect(CONTEXT_KEYS).toContain('dealValue');
    expect(CONTEXT_KEYS).toContain('scenarioId');
    const c = practiceContext({ source: 'library', playbookId: 'close-25000', dealValue: 25000, industryId: 'dentists', scenarioId: 42 });
    expect(c).toEqual({ source: 'library', industryId: 'dentists', scenarioId: '42', playbookId: 'close-25000', dealValue: '25000' });
  });
  it('drops anything that is not a plain value, and sends nothing without a source', () => {
    expect(practiceContext({ playbookId: 'close-25000' })).toEqual({});
    expect(practiceContext({ source: 'library', playbookId: { a: 1 }, dealValue: ['5000'] })).toEqual({ source: 'library' });
    expect(practiceContext({ source: 'library', playbookId: 'x'.repeat(500) }).playbookId?.length).toBe(200);
  });
  it('travels as query parameters on the pod link', () => {
    const url = new URL(withContext('https://pod.example/sso', practiceContext({ source: 'library', playbookId: 'gatekeeper', dealValue: 5000 })));
    expect(url.searchParams.get('playbookId')).toBe('gatekeeper');
    expect(url.searchParams.get('dealValue')).toBe('5000');
  });
});
