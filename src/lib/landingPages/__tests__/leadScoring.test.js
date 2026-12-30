import { describe, it, expect } from 'vitest';
import { scoreLead, sanitizeScoreRules, SCORE_LABEL, MAX_RULES } from '../leadScoring.js';
import { sanitizeFormSettings, defaultFormSettings } from '../formSettings.js';

const rules = [
  { id: 'b', type: 'answer_is', field: 'Budget', value: 'Over 5k', points: 20 },
  { id: 't', type: 'answer_contains', field: 'Timeframe', value: 'month', points: 10 },
  { id: 'e', type: 'business_email', points: 15 },
  { id: 'p', type: 'phone_provided', points: 5 },
  { id: 'q', type: 'quote_requested', points: 25 },
];

describe('scoreLead', () => {
  it('adds the rules that fired and says which', () => {
    const r = scoreLead({ BUDGET: 'over 5k', TIMEFRAME: 'Within a month', EMAIL: 'ann@acme.io', PHONE: '+1 555 123 4567', 'WANT A QUOTE': 'Yes' }, rules);
    expect(r.score).toBe(75);
    expect(r.reasons.map((x) => x.ruleId)).toEqual(['b', 't', 'e', 'p', 'q']);
    expect(r.reasons[0].text).toContain('Budget');
  });
  it('does not count webmail as a business domain, or a missing phone', () => {
    const r = scoreLead({ EMAIL: 'ann@gmail.com', PHONE: 'n/a' }, rules);
    expect(r).toEqual({ score: 0, reasons: [] });
  });
  it('clamps the total to 0..100 and a rule to +-50', () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ type: 'field_filled', field: 'Name', points: 999, id: `x${i}` }));
    expect(scoreLead({ NAME: 'A' }, many).score).toBe(100);
    expect(sanitizeScoreRules(many)[0].points).toBe(50);
    expect(scoreLead({ NAME: 'A' }, [{ type: 'field_filled', field: 'Name', points: -40 }]).score).toBe(0);
  });
  it('survives malformed input', () => {
    for (const bad of [null, undefined, 'x', 5, [null, 3, 'a', {}, { type: 'nope', points: 5 }, { type: 'answer_is', points: 5 }, { type: 'business_email', points: 'abc' }, { type: 'business_email', points: 0 }]]) {
      expect(scoreLead({ EMAIL: 'a@b.co' }, bad)).toEqual({ score: 0, reasons: [] });
    }
    expect(scoreLead(null, rules)).toEqual({ score: 0, reasons: [] });
    expect(scoreLead([1, 2], rules).score).toBe(0);
    expect(scoreLead({ BUDGET: { a: 1 }, X: null }, rules).score).toBeGreaterThanOrEqual(0);
  });
  it('caps rule count and dedupes ids', () => {
    const lots = Array.from({ length: 40 }, () => ({ id: 'same', type: 'phone_provided', points: 1 }));
    const clean = sanitizeScoreRules(lots);
    expect(clean).toHaveLength(MAX_RULES);
    expect(new Set(clean.map((r) => r.id)).size).toBe(MAX_RULES);
  });
  it('is stored with the form settings and sanitized there', () => {
    expect(defaultFormSettings().scoreRules).toEqual([]);
    const s = sanitizeFormSettings({ scoreRules: [...rules, { type: 'zzz', points: 4 }] });
    expect(s.scoreRules).toHaveLength(5);
  });
  it('never calls the score a prediction', () => {
    expect(SCORE_LABEL).toBe('Score from your rules');
  });
  it('matches upper-cased stored keys ("YOUR NAME") with differently-cased rule fields, and does not rewrite the answers', () => {
    const r = [{ id: 'n', type: 'field_filled', field: 'name', points: 30 }, { id: 'e', type: 'answer_contains', field: 'EMAIL', value: '@acme.com', points: 40 }];
    const stored = { 'YOUR NAME': 'Maya', 'YOUR EMAIL': 'maya@acme.com' };
    const copy = { ...stored };
    expect(scoreLead(stored, r).score).toBe(70);
    expect(scoreLead(stored, r).reasons).toHaveLength(2);
    expect(stored).toEqual(copy);
  });
});
