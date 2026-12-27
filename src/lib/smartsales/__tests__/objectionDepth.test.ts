import { describe, it, expect } from 'vitest';
// @ts-ignore data module
import { INDUSTRIES, OBJECTIONS } from '../../../data/smartsales/industries.js';
import {
  SALES_SCENARIO_LIST, allCombinations, buildScenario, buildPlaybookScenario, getObjection, startState, step, scenarioScorecard, objectionDepth,
  type Scenario,
} from '../scenarios';

interface Obj { id: string; label: string; rebuttal: string; question: string; variants: string[]; questions: string[]; questionThemes: string[]; keyIdeas: string[]; followUps: { empathy: string[]; discovery: string[]; value: string[] } }
const OBJS = OBJECTIONS as Obj[];

const run = (s: Scenario, replies: string[]) => {
  let st = startState(s);
  const lines: string[] = [];
  const branches: string[] = [];
  for (const r of replies) { const out = step(s, st, r); st = out.state; lines.push(out.customerLine); branches.push(out.branch); if (out.ended) break; }
  return { st, lines, branches };
};

describe('every objection has depth: variants, discovery questions, themes, key ideas and its own follow-ups', () => {
  it('has 12 objections', () => { expect(OBJS).toHaveLength(12); });
  it.each(OBJS.map((o) => o.id))('%s has 2-3 stated-line variants and 2-3 discovery questions', (id) => {
    const o = OBJS.find((x) => x.id === id)!;
    expect(o.variants.length).toBeGreaterThanOrEqual(2);
    expect(o.variants.length).toBeLessThanOrEqual(3);
    expect(new Set([o.label, ...o.variants]).size).toBe(o.variants.length + 1);
    expect(o.questions.length).toBeGreaterThanOrEqual(2);
    expect(o.questions.length).toBeLessThanOrEqual(3);
    expect(o.questions[0]).toBe(o.question);
    expect(new Set(o.questions).size).toBe(o.questions.length);
    for (const l of [...o.variants, ...o.questions]) expect(l.length).toBeGreaterThan(15);
  });
  it.each(OBJS.map((o) => o.id))('%s: every question matches one of its themes and the rebuttal uses its key ideas', (id) => {
    const o = OBJS.find((x) => x.id === id)!;
    const re = (src: string) => new RegExp(src, 'i');
    expect(o.questionThemes.length).toBeGreaterThanOrEqual(2);
    expect(o.keyIdeas.length).toBeGreaterThanOrEqual(2);
    for (const q of o.questions) expect(o.questionThemes.some((t) => re(t).test(q)), `${id}: ${q}`).toBe(true);
    const ideas = o.keyIdeas.filter((k) => re(k).test(o.rebuttal));
    expect(ideas.length, `${id} rebuttal`).toBeGreaterThanOrEqual(1);
    // the three question themes and two rebuttal ideas are not the same pattern
    expect(new Set(o.questionThemes).size).toBe(o.questionThemes.length);
  });
  it.each(OBJS.map((o) => o.id))('%s has its own customer follow-up lines, and no unresolved placeholders', (id) => {
    const o = OBJS.find((x) => x.id === id)!;
    for (const k of ['empathy', 'discovery', 'value'] as const) {
      expect(o.followUps[k].length, `${id}.${k}`).toBeGreaterThanOrEqual(2);
      for (const l of o.followUps[k]) expect(l.replace(/\{(pain|cust|biz|offer|day|label|budget|company)\}/g, '')).not.toMatch(/[{}]/);
    }
  });
  it('picks a stated line from the seed, deterministically, and uses more than one wording across industries', () => {
    const seen = new Set<string>();
    for (const c of allCombinations()) {
      const s = buildScenario(c);
      const obj = getObjection(c.objectionId)!;
      expect([obj.label, ...obj.variants]).toContain(s.hidden.statedObjection);
      if (s.hidden.statedObjection !== obj.label) { seen.add(s.hidden.statedObjection); expect(s.openingLine).toContain(s.hidden.statedObjection); }
      expect(buildScenario(c).hidden.statedObjection).toBe(s.hidden.statedObjection);
    }
    expect(seen.size).toBeGreaterThanOrEqual(12);
  });
});

describe('the customer follows up on the objection the seller is handling', () => {
  const EASY = (objectionId: string) => buildScenario({ industryId: 'dentists', objectionId, difficulty: 'easy' });
  const ASK1 = 'I understand, that is fair. What is going on with your numbers right now?';
  const ASK2 = 'And how are you handling that today, what does a normal month look like?';
  const VAL = 'So you can book more patients, we turn your own photos into short explainers, which means fewer unanswered questions on the phone.';
  it('answers a second discovery question differently for "too expensive" and "send me information"', () => {
    const a = run(EASY('too-expensive'), [ASK1, ASK2]);
    const b = run(EASY('send-me-information'), [ASK1, ASK2]);
    expect(a.branches).toEqual(b.branches);
    expect(a.lines[1]).not.toBe(b.lines[1]);
    expect(a.lines[1]).toMatch(/costs? us to win|what each|win one/i);
    expect(b.lines[1]).toMatch(/inbox|one page|manager/i);
  });
  it('answers an acknowledgement and a value statement in the voice of the objection', () => {
    const emp = ['I understand, that makes sense. Thank you for telling me.'];
    const e1 = run(EASY('bad-previous-experience'), emp).lines[0];
    const e2 = run(EASY('no-time'), emp).lines[0];
    expect(e1).not.toBe(e2);
    const v1 = run(EASY('bad-previous-experience'), [ASK1, VAL]).lines[1];
    const v2 = run(EASY('can-i-do-this-myself'), [ASK1, VAL]).lines[1];
    expect(v1).not.toBe(v2);
    expect(v1).toMatch(/stages|contract|clip/i);
    expect(v2).toMatch(/hybrid|consistency|footage/i);
  });
  it('is deterministic and does not touch the intent-based branching', () => {
    const s = EASY('too-expensive');
    expect(run(s, [ASK1, ASK2, VAL]).lines).toEqual(run(s, [ASK1, ASK2, VAL]).lines);
    expect(run(s, [ASK1, ASK2, VAL]).branches).toEqual(['reveal', 'discovery', 'value']);
  });
  it('every objection gives a line of its own for a second discovery question, on every difficulty', () => {
    for (const o of OBJS) for (const d of ['easy', 'medium', 'hard'] as const) {
      const s = buildScenario({ industryId: 'roofing-companies', objectionId: o.id, difficulty: d });
      const { lines, branches } = run(s, [ASK1, 'I understand. ' + ASK1.replace('right now', 'this season'), ASK2]);
      const i = branches.lastIndexOf('discovery');
      if (i >= 0) expect(lines[i].length).toBeGreaterThan(20);
    }
  });
});

describe('the Objection handling score rewards the objection\'s own questions and rebuttal idea', () => {
  const s = buildScenario({ industryId: 'dentists', objectionId: 'too-expensive', difficulty: 'easy' });
  const plain = ['I understand, that is fair. What is going on with your numbers right now?', 'And how are you handling that today?'];
  const deep = ['I understand, that is fair. What are you spending right now to win one new customer?', 'And what is one new customer worth to you? If the clip costs less than a single booked job, the question changes to payback, so we could start with one clip.'];
  const score = (replies: string[]) => scenarioScorecard(s, run(s, replies).st).find((c) => c.id === 'objections')!;
  it('scores a seller who asks the objection\'s own themes and uses its rebuttal idea higher', () => {
    const a = score(plain);
    const b = score(deep);
    expect(b.score!).toBeGreaterThan(a.score!);
    expect(b.evidence).toMatch(/themes of this objection/);
    expect(b.evidence).toMatch(/key ideas of the recommended rebuttal/);
    expect(a.evidence).toMatch(/did not ask this objection's own discovery questions/);
    expect(a.evidence).toMatch(/did not use the key idea/);
  });
  it('reads the themes and ideas per objection', () => {
    expect(objectionDepth('too-expensive', deep)).toMatchObject({ themes: 2, ideas: 2 });
    expect(objectionDepth('too-expensive', plain).themes).toBe(0);
    expect(objectionDepth('send-me-information', deep).themes).toBe(0);
    expect(objectionDepth('send-me-information', ['What would you need to see in it to decide? I will keep it to one page about your numbers.']).themes).toBeGreaterThanOrEqual(1);
  });
  it('never gives more than 100 and keeps the old top score for a call that did everything', () => {
    const top = score([...deep.slice(0, 1), deep[1], 'Which part would you like to review first? Let us compare with one booked job.']);
    expect(top.score!).toBeLessThanOrEqual(100);
    expect(top.score!).toBeGreaterThanOrEqual(80);
  });
});

describe('all 12 objections have a dedicated playbook scenario', () => {
  it('has a registry scenario for each objection', () => {
    const covered = new Set(SALES_SCENARIO_LIST.flatMap((x) => (x.engine.kind === 'stage' && x.engine.objectionId ? [x.engine.objectionId] : [])));
    for (const o of OBJS) expect(covered.has(o.id), o.id).toBe(true);
    const objectionCategory = SALES_SCENARIO_LIST.filter((x) => x.category === 'objections' && x.engine.kind === 'stage').map((x) => (x.engine.kind === 'stage' ? x.engine.objectionId : ''));
    expect(objectionCategory).toContain('interested-but-not-ready');
    expect(objectionCategory).toContain('can-i-do-this-myself');
  });
  it.each(['objection-not-ready', 'objection-do-it-myself'])('%s builds for every industry and difficulty with the right objection', (id) => {
    const want = id === 'objection-not-ready' ? 'interested-but-not-ready' : 'can-i-do-this-myself';
    for (const ind of INDUSTRIES) for (const d of ['easy', 'medium', 'hard'] as const) {
      const s = buildPlaybookScenario({ scenarioId: id, industryId: ind.id, difficulty: d });
      expect(s.objectionId).toBe(want);
      expect(s.stage).toBe('objection-handling');
      expect(s.objectives).toHaveLength(3);
      expect(s.playbook!.evaluation).toHaveLength(3);
    }
  });
});
