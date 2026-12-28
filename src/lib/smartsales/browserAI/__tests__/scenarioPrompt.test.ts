import { describe, expect, it } from 'vitest';
import { INDUSTRIES } from '../../../../data/smartsales/industries.js';
import { buildScenario, startState, step } from '../../scenarios';
import { buildScenarioSystemPrompt } from '../scenarioPrompt';
import { buildMessages } from '../conversation';

const OPEN = 'Hi, thanks for taking my call. I know you are busy, so I will be quick.';
const GOOD = 'I understand that is fair. What are you doing today to bring in new customers, and how is that working for you?';
const VALUE = 'So you can win more customers, we turn your own photos into short explainers, which means fewer unanswered questions and a measurable result.';
const digits = (s: string) => (s.match(/\$?\d[\d,]*/g) || []).map((d) => d.replace(/[^\d]/g, '')).filter((d) => d.length >= 3);

describe('Local AI customer prompt comes from the shared industry scenario', () => {
  it('differs for every one of the 25 industries and names that industry\'s own offer and problems', () => {
    const prompts = INDUSTRIES.map((i: { id: string }) => {
      const s = buildScenario({ industryId: i.id, objectionId: 'too-expensive', difficulty: 'medium' });
      return { s, p: buildScenarioSystemPrompt(s, startState(s)) };
    });
    expect(new Set(prompts.map((x) => x.p)).size).toBe(25);
    for (const { s, p } of prompts) {
      expect(p).toContain(s.persona.name);
      expect(p).toContain(s.persona.businessName);
      expect(p).toContain(s.vocab.offerShort);
      expect(p).toContain(s.vocab.painLower[0]);
      expect(p).toContain(s.hidden.statedObjection);
    }
  });

  it('holds back the budget, the real reason and the decision-maker until the call earns them', () => {
    for (const i of INDUSTRIES) {
      const s = buildScenario({ industryId: i.id, objectionId: 'too-expensive', difficulty: 'medium' });
      const cold = buildScenarioSystemPrompt(s, startState(s));
      for (const d of digits(i.scenario.hiddenBrief.budget)) expect(cold.includes(d), `${i.id} budget in cold prompt`).toBe(false);
      expect(cold.includes(s.hidden.realReason), `${i.id} real reason in cold prompt`).toBe(false);
      expect(cold.includes(s.hidden.decisionMaker), `${i.id} decision-maker in cold prompt`).toBe(false);
      expect(cold).toMatch(/Do not agree to any meeting/);
    }
  });

  it('adds each secret only after the director sees it earned', () => {
    const s = buildScenario({ industryId: 'dentists', objectionId: 'too-expensive', difficulty: 'easy' });
    let st = startState(s);
    st = step(s, st, OPEN).state;
    st = step(s, st, GOOD).state;
    expect(st.revealed).toBe(true);
    const afterQuestion = buildScenarioSystemPrompt(s, st);
    expect(afterQuestion).toContain(s.hidden.realReason);
    expect(afterQuestion).toContain(s.hidden.decisionMaker);
    expect(afterQuestion.includes('1500'), 'budget still held back before value').toBe(false);
    st = step(s, st, VALUE).state;
    const afterValue = buildScenarioSystemPrompt(s, st);
    expect(afterValue.replace(/[^\d]/g, '')).toContain('1500');
  });

  it('is used as the system message by buildMessages', () => {
    const s = buildScenario({ industryId: 'hotels', objectionId: 'no-budget', difficulty: 'hard' });
    const sys = buildScenarioSystemPrompt(s, startState(s));
    const { messages } = buildMessages({ industry: 'Hotels', objection: 'x', difficulty: 'hard' }, [{ speaker: 'salesperson', text: 'Hello', time: 1 }], { contextTokens: 1024, reserveForReply: 100 }, sys);
    expect(messages[0]).toEqual({ role: 'system', content: sys });
  });
});
