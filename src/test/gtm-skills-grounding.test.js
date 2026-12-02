import { describe, it, expect } from 'vitest';
import { getRelevantGtmSkills, gtmSkillsFlat } from '../lib/gtmSkillsData.js';
import { gtmContentLibrary } from '../lib/gtmContentLibrary.js';
import { buildGTMInput } from '../lib/gtmResponses.js';

const categoryOf = (id) => gtmSkillsFlat.find((p) => p.id === id)?.category;

describe('GTM skill retrieval matches the options the modal offers', () => {
  // Every role/industry/methodology value the modal can emit must reach the
  // corpus, otherwise the pick silently scores 0 and only generic prompts load.
  it('every modal role retrieves prompts from its own corpus category', () => {
    const expected = {
      sdr: 'sdr',
      ae: 'ae',
      'sales-manager': 'sales-manager',
      revops: 'revops',
      'customer-success': 'csm',
      executive: 'founder',
    };
    for (const opt of gtmContentLibrary.getRoleOptions()) {
      const top = getRelevantGtmSkills({ role: opt.value, limit: 1 })[0];
      expect(categoryOf(top.id), `role ${opt.value}`).toBe(expected[opt.value]);
    }
  });

  it('retail and legal fall back to the closest corpus industry', () => {
    const retail = getRelevantGtmSkills({ industry: 'retail', limit: 1 })[0];
    expect(categoryOf(retail.id)).toBe('ecommerce');
    const legal = getRelevantGtmSkills({ industry: 'legal', limit: 1 })[0];
    expect(categoryOf(legal.id)).toBe('professional-services');
  });
});

describe('buildGTMInput sends human context, not raw slugs', () => {
  const input = buildGTMInput({
    basePrompt: 'Launch teaser for a smart lamp',
    role: 'customer-success',
    industry: 'fintech',
    methodology: 'gap-selling',
    tonality: 'executive',
    appTheme: 'video-studio',
  });

  it('uses labels instead of slugs', () => {
    expect(input).not.toMatch(/Target role: customer-success/);
    expect(input).not.toMatch(/Industry: fintech/);
    expect(input).not.toMatch(/Sales methodology: gap-selling/);
    const role = gtmContentLibrary.getRoleOptions().find((o) => o.value === 'customer-success');
    const ind = gtmContentLibrary.getIndustryOptions().find((o) => o.value === 'fintech');
    expect(input).toContain(`Target role: ${role.label}`);
    expect(input).toContain(`Industry: ${ind.label}`);
  });

  it('includes the role KPI, industry pain points and value drivers', () => {
    const role = gtmContentLibrary.roles['customer-success'];
    const ind = gtmContentLibrary.industries.fintech;
    expect(input).toContain(role.primaryKPI);
    expect(input).toContain(ind.painPoints[0]);
    expect(input).toContain(ind.valueDrivers[0]);
  });

  it('includes methodology elements and tonality guidelines', () => {
    const meth = gtmContentLibrary.methodologies['gap-selling'];
    const tone = gtmContentLibrary.tonalities.executive;
    expect(input).toContain(Object.values(meth.elements)[0]);
    expect(input).toContain(tone.guidelines);
  });

  it('still works with no context selected', () => {
    const bare = buildGTMInput({ basePrompt: 'x', appTheme: 'video-studio' });
    expect(bare).toContain('BASE PROMPT:\nx');
    expect(bare).not.toMatch(/Target role/);
  });
});
