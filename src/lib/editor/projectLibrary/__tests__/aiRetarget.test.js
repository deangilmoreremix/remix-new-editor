import { describe, it, expect } from 'vitest';
import { sectionContext, suggestInput, aiRecommendations, aiLabels, aiPlan, planText } from '../retarget/aiRetarget.js';

const STATE = { timelineSeconds: 100, tracks: [
  { type: 'video', items: [{ id: 'a', name: 'Roof repair', left: 0, width: 50 }, { id: 'b', name: 'Kitchens', left: 50, width: 50 }] },
  { type: 'text', items: [{ id: 't', type: 'smart-text', text: 'Free roof inspection', start: 5, end: 20 }] }] };
const MAP = [{ id: 'a', title: 'Roof repair', start: 0, end: 50, interest: null }, { id: 'b', title: 'Kitchens', start: 50, end: 100, interest: { type: 'product', label: 'Kitchens' } }];
const INTERESTS = [{ interest: 'Roof repair', interest_type: 'service', sessions: 5, decayed_score: 210, high_interest_sessions: 2, contact_id: 'c1', viewer_hash: 'h' }];

describe('aiRetarget', () => {
  it('sends only counts and the owner\'s own labels, never ids or contact fields', () => {
    const ctx = sectionContext(STATE, MAP);
    expect(ctx[0]).toMatchObject({ id: 'a', clipNames: ['Roof repair'], onScreenText: ['Free roof inspection'] });
    const json = JSON.stringify(suggestInput({ interests: INTERESTS, segments: { returning_viewers: 2, viewer_hash: 'x' }, sections: ctx, projectName: 'Roofing' }));
    expect(json).not.toMatch(/contact_id|viewer_hash":"h|c1/);
    expect(JSON.parse(json).topics[0]).toEqual({ interest: 'Roof repair', interestType: 'service', sessions: 5, highInterestSessions: 2 });
  });
  it('maps AI suggestions to the normal brief, takes the counts from real data, and drops invented topics', () => {
    const out = { suggestions: [
      { interest: 'Roof repair', interestType: 'bogus', title: 'Roof next steps', why: 'w', suggestedMessage: 'Show the process', ctaPurpose: 'nope', ctaText: 'Book' },
      { interest: 'Invented topic', interestType: 'topic', title: 'x', why: '', suggestedMessage: 'x', ctaPurpose: 'contact', ctaText: '' }] };
    const cards = aiRecommendations(out, { project: { projectId: 'p', projectName: 'N' }, interests: INTERESTS });
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ ai: true, interestType: 'service', observed: '5 viewing sessions showed interest in "Roof repair".' });
    expect(cards[0].followup).toMatchObject({ originalProjectId: 'p', interest: 'Roof repair', ctaPurpose: 'learn_more', suggestedMessage: 'Show the process', service: 'Roof repair' });
  });
  it('labels only unlabeled sections that exist', () => {
    expect(aiLabels({ sections: [{ id: 'a', interestType: 'service', label: ' Roof repair ' }, { id: 'b', interestType: 'topic', label: 'Other' }, { id: 'zz', interestType: 'topic', label: 'Ghost' }] }, MAP)).toEqual([{ id: 'a', type: 'service', label: 'Roof repair' }]);
  });
  it('keeps plan ids that exist and renders readable text', () => {
    const plan = aiPlan({ script: 'Hi', keep: ['a', 'zz'], cut: ['b', 'a'], reorder: ['b', 'a'], cta: 'Book now' }, MAP);
    expect(plan).toMatchObject({ keep: ['a'], cut: ['b'], reorder: ['b', 'a'] });
    expect(planText(plan)).toBe('Script: Hi\nKeep: Roof repair\nLeave out: Kitchens\nCall to action: Book now');
  });
});
