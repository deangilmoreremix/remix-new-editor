import { describe, expect, it } from 'vitest';
import { personaFromContext } from '../LocalAI';
import { LESSONS } from '../../../data/smartsales/lessons.js';
import { SALES_SCENARIOS } from '../../../data/smartsales/salesScenarios.js';
import { industryIds, objectionIds } from '../../../lib/smartsales/scenarios';

const base = { industry: 'x', objection: 'y', difficulty: 'medium' as const, industryId: industryIds()[0], objectionId: objectionIds()[0] };

describe('Local AI reads the same practice context as Free Practice', () => {
  it('prefills industry, objection and difficulty from known ids', () => {
    const [ind, ind2] = industryIds(); const obj = objectionIds()[3];
    const p = personaFromContext(base, { industryId: ind2, objectionId: obj, difficulty: 'hard' });
    expect(p).toMatchObject({ industryId: ind2, objectionId: obj, difficulty: 'hard' });
    expect(ind).toBeTruthy();
  });
  it('ignores unknown ids and returns null when nothing usable is asked for', () => {
    expect(personaFromContext(base, { industryId: 'nope', objectionId: 'nada', difficulty: 'impossible' })).toBeNull();
    expect(personaFromContext(base, {})).toBeNull();
    expect(personaFromContext(base, null)).toBeNull();
    expect(personaFromContext(base, { industryId: industryIds()[2], objectionId: 'nada' })).toMatchObject({ industryId: industryIds()[2], objectionId: base.objectionId });
  });
  it('a lesson id fills what the context leaves out', () => {
    const l = (LESSONS as unknown as Array<{ id: string; practice: { industry: string; objection: string; difficulty: string } }>)[4];
    const p = personaFromContext(base, { lessonId: l.id });
    expect(p).toMatchObject({ industryId: l.practice.industry, objectionId: l.practice.objection, difficulty: l.practice.difficulty });
  });
  it('the briefing industry is the last fallback; an explicit industry wins', () => {
    const ids = industryIds();
    expect(personaFromContext(base, { difficulty: 'easy' }, { industryId: ids[5] })).toMatchObject({ industryId: ids[5], difficulty: 'easy' });
    expect(personaFromContext(base, { industryId: ids[1], difficulty: 'easy' }, { industryId: ids[5] })).toMatchObject({ industryId: ids[1] });
  });
  it('keeps a known playbook (and its deal value) and drops an unknown one', () => {
    expect(personaFromContext(base, { playbookId: 'not-a-playbook', difficulty: 'hard' })?.playbookId).toBeUndefined();
    const pb = (SALES_SCENARIOS as unknown as Array<{ id: string }>)[0].id;
    expect(personaFromContext(base, { playbookId: pb, dealValue: '5000' })).toMatchObject({ playbookId: pb, dealValue: 5000 });
    const dealless = personaFromContext(base, { difficulty: 'hard', dealValue: '5000' });
    expect(dealless?.dealValue).toBeUndefined();
  });
});
