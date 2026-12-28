// @vitest-environment jsdom
// VP-072 "Form and scoring" panel (and the VP-069 step / show-if controls inside it).
import { describe, it, expect, vi } from 'vitest';
import { qualificationPanel, cleanQualification, questionList } from '../../../components/landingPages/qualificationPanel.js';
import { publicQualification, withQualification } from '../enhance/formRules.js';
import { sanitizeConfig } from '../templates.js';

const mount = (initial) => {
  let stored = initial; const set = vi.fn((q) => { stored = q; });
  const panel = qualificationPanel({ getQualification: () => stored, setQualification: set });
  document.body.replaceChildren(panel); panel.open = true;
  return { panel, set, get: () => stored };
};
const click = (n) => n.dispatchEvent(new MouseEvent('click', { bubbles: true }));
const change = (n, v) => { n.value = v; n.dispatchEvent(new Event('change', { bubbles: true })); };

describe('cleanQualification', () => {
  it('keeps known presets, bounded questions and rules; drops junk', () => {
    const q = cleanQualification({ presets: ['budget', 'bogus', 'budget'], fields: [{ key: 'Team Size!', label: 'Team size', type: 'nope' }, { key: '', label: 'x' }], rules: [{ key: 'budget', op: 'equals', value: 'x', points: 999 }, { key: 'a', op: 'weird', points: 1 }] });
    expect(q.presets).toEqual(['budget']);
    expect(q.fields.map((f) => f.key)).toEqual(['teamsize']);
    expect(q.fields[0].type).toBe('text');
    expect(q.rules).toHaveLength(1);
    expect(q.rules[0].points).toBe(100);
    expect(cleanQualification(null)).toEqual({ presets: [], fields: [], rules: [] });
  });
  it('is kept by sanitizeConfig so it is saved with the page', () => {
    const cfg = sanitizeConfig({ template: 'clean', qualification: { presets: ['budget'], fields: [], rules: [{ key: 'budget', op: 'equals', value: '1k-5k', points: 20 }] } });
    expect(cfg.qualification.presets).toEqual(['budget']);
    expect(cfg.qualification.rules[0].points).toBe(20);
  });
  it('the public copy carries the questions and never the scoring rules', () => {
    const pub = publicQualification({ presets: ['budget'], fields: [], rules: [{ key: 'budget', op: 'equals', value: 'x', points: 50 }] });
    expect(JSON.stringify(pub)).not.toContain('points');
    expect(pub.fields.map((f) => f.key)).toEqual(['budget']);
    expect(withQualification([{ key: 'email', label: 'Email', type: 'email' }], pub).map((f) => f.key)).toEqual(['email', 'budget']);
  });
});

describe('qualificationPanel', () => {
  it('adds and removes a standard question and saves it', () => {
    const { panel, set } = mount(undefined);
    click(panel.querySelector('[data-preset="budget"]'));
    expect(set).toHaveBeenLastCalledWith(expect.objectContaining({ presets: ['budget'] }));
    click(panel.querySelector('[data-preset="budget"]'));
    expect(set).toHaveBeenLastCalledWith(expect.objectContaining({ presets: [] }));
  });
  it('adds a question with a step and an only-show-when rule', () => {
    const { panel, set } = mount(undefined);
    const add = () => [...panel.querySelectorAll('button')].find((b) => b.textContent === '+ Add a question');
    click(add()); click(add());
    expect(panel.querySelectorAll('[data-question]')).toHaveLength(2);
    const second = panel.querySelectorAll('[data-question]')[1];
    change(second.querySelector('select[aria-label="Step"]'), '2');
    const second2 = panel.querySelectorAll('[data-question]')[1];
    change(second2.querySelector('select[aria-label="Only show when this earlier box"]'), 'question1');
    const q = set.mock.calls.at(-1)[0];
    expect(q.fields[1]).toMatchObject({ step: 2, showIf: { key: 'question1', op: 'equals' } });
    expect(q.fields[0].showIf).toBeUndefined();
  });
  it('scores the sample answers by the owner\'s rules only, and shows the reason', () => {
    const { panel } = mount({ presets: ['budget'], fields: [], rules: [{ id: 'r1', key: 'budget', op: 'equals', value: '1k-5k', points: 40, reason: 'Budget fits' }] });
    const prev = () => panel.querySelector('[data-qualification-preview]');
    expect(prev().querySelector('[data-sample-score]').dataset.sampleScore).toBe('0');
    change(prev().querySelector('select'), '1k-5k');
    expect(prev().querySelector('[data-sample-score]').dataset.sampleScore).toBe('40');
    expect(prev().textContent).toContain('+40: Budget fits');
    expect(prev().textContent).toContain('Score from your rules');
  });
  it('lists the questions a rule can use', () => {
    expect(questionList({ presets: ['timeframe'], fields: [{ key: 'a', label: 'A', type: 'text' }] }).map((f) => f.key)).toEqual(['a', 'timeframe']);
  });
});

describe('editing a rule after it was saved once', () => {
  it('keeps every later edit (the controls keep editing the same rule)', () => {
    const { panel, set } = mount({ presets: ['budget'], fields: [], rules: [] });
    click([...panel.querySelectorAll('button')].find((b) => b.textContent === '+ Add a scoring rule'));
    const rule = () => panel.querySelector('[data-rule]');
    change(rule().querySelector('input[aria-label="Rule: value"]'), '1k-5k');
    change(rule().querySelector('input[aria-label="Rule: points"]'), '40');
    change(rule().querySelector('input[aria-label="Rule: reason shown beside the score"]'), 'Budget fits');
    expect(set.mock.calls.at(-1)[0].rules[0]).toMatchObject({ value: '1k-5k', points: 40, reason: 'Budget fits' });
  });
});
