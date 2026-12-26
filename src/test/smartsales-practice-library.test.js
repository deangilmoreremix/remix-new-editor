// @vitest-environment jsdom
// SmartSales AI industry practice library: data integrity for the 25 simulated verticals and the 12 objections,
// plus the filter/detail/practice behaviour of the vanilla DOM component.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { INDUSTRIES, OBJECTIONS } from '../data/smartsales/industries.js';
import { SmartSalesPracticeLibrary } from '../components/SmartSalesPracticeLibrary.js';

const REQUIRED_INDUSTRY_IDS = [
  'dentists',
  'restaurants',
  'real-estate-agents',
  'chiropractors',
  'attorneys',
  'accountants',
  'roofing-companies',
  'hvac-companies',
  'plumbers',
  'electricians',
  'auto-dealerships',
  'auto-repair-businesses',
  'beauty-salons',
  'barbershops',
  'fitness-centers',
  'personal-trainers',
  'medical-spas',
  'landscaping-companies',
  'cleaning-companies',
  'e-commerce-businesses',
  'hotels',
  'insurance-agencies',
  'marketing-agencies',
  'coaches',
  'consultants',
];

const REQUIRED_OBJECTION_IDS = [
  'too-expensive',
  'no-budget',
  'already-using-another-provider',
  'send-me-information',
  'need-to-think-about-it',
  'need-to-speak-to-my-partner',
  'no-time',
  'bad-previous-experience',
  'concerned-about-results',
  'interested-but-not-ready',
  'dont-understand-the-value',
  'can-i-do-this-myself',
];

const filled = (value) => typeof value === 'string' && value.trim().length > 0;
const normalize = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const industryById = new Map(INDUSTRIES.map((industry) => [industry.id, industry]));
const objectionIds = new Set(OBJECTIONS.map((objection) => objection.id));

describe('practice library data: 25 industries', () => {
  it('has exactly 25 industries with unique kebab-case ids matching the required verticals', () => {
    expect(INDUSTRIES).toHaveLength(25);
    const ids = INDUSTRIES.map((industry) => industry.id);
    expect(new Set(ids).size).toBe(25);
    expect([...ids].sort()).toEqual([...REQUIRED_INDUSTRY_IDS].sort());
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    for (const { id, name } of INDUSTRIES) {
      expect(filled(id)).toBe(true);
      expect(filled(name), `name for ${id}`).toBe(true);
    }
  });

  it('fills every required field, including the hidden brief and a USD price band', () => {
    for (const industry of INDUSTRIES) {
      const where = industry.id;
      expect(filled(industry.name), `name ${where}`).toBe(true);
      expect(filled(industry.description), `description ${where}`).toBe(true);
      expect(filled(industry.buyer), `buyer ${where}`).toBe(true);
      expect(filled(industry.offer), `offer ${where}`).toBe(true);
      expect(industry.offer, `price band ${where}`).toMatch(/\$\d/);
      expect(filled(industry.scenario?.context), `context ${where}`).toBe(true);
      expect(filled(industry.scenario?.goal), `goal ${where}`).toBe(true);
      expect(filled(industry.scenario?.openingLine), `openingLine ${where}`).toBe(true);
      expect(['beginner', 'intermediate', 'advanced'], `difficulty ${where}`).toContain(industry.scenario.difficulty);
      expect(['opening', 'discovery', 'presentation', 'objection-handling', 'pricing', 'closing'], `stage ${where}`)
        .toContain(industry.scenario.stage);
      const brief = industry.scenario.hiddenBrief;
      expect(brief, `hiddenBrief ${where}`).toBeTruthy();
      expect(filled(brief.budget), `budget ${where}`).toBe(true);
      expect(filled(brief.decisionMaker), `decisionMaker ${where}`).toBe(true);
      expect(filled(brief.realObjection), `realObjection ${where}`).toBe(true);
      expect(filled(brief.whatGetsYes), `whatGetsYes ${where}`).toBe(true);
    }
  });

  it('gives every industry 4-6 specific pain points and 3-5 objections that resolve', () => {
    for (const industry of INDUSTRIES) {
      expect(industry.painPoints.length, `painPoints ${industry.id}`).toBeGreaterThanOrEqual(4);
      expect(industry.painPoints.length, `painPoints ${industry.id}`).toBeLessThanOrEqual(6);
      for (const pain of industry.painPoints) expect(filled(pain), `pain ${industry.id}`).toBe(true);
      expect(industry.objections.length, `objections ${industry.id}`).toBeGreaterThanOrEqual(3);
      expect(industry.objections.length, `objections ${industry.id}`).toBeLessThanOrEqual(5);
      expect(new Set(industry.objections).size, `unique objections ${industry.id}`).toBe(industry.objections.length);
      for (const objectionId of industry.objections) {
        expect(objectionIds.has(objectionId), `${industry.id} -> ${objectionId}`).toBe(true);
      }
    }
  });

  it('marks every industry as simulated practice material', () => {
    for (const industry of INDUSTRIES) expect(industry.simulated).toBe(true);
  });
});

describe('practice library data: 12 objections', () => {
  it('has exactly the 12 required objections with unique ids', () => {
    expect(OBJECTIONS).toHaveLength(12);
    expect(OBJECTIONS.map((objection) => objection.id).sort()).toEqual([...REQUIRED_OBJECTION_IDS].sort());
    expect(new Set(OBJECTIONS.map((objection) => objection.id)).size).toBe(12);
  });

  it('fills the label, hidden reason, rebuttal and next question for every objection', () => {
    for (const objection of OBJECTIONS) {
      expect(filled(objection.label), `label ${objection.id}`).toBe(true);
      expect(filled(objection.why), `why ${objection.id}`).toBe(true);
      expect(filled(objection.rebuttal), `rebuttal ${objection.id}`).toBe(true);
      expect(filled(objection.question), `question ${objection.id}`).toBe(true);
      expect(objection.question.trim().endsWith('?'), `question mark ${objection.id}`).toBe(true);
    }
    expect(new Set(OBJECTIONS.map((objection) => objection.label)).size).toBe(12);
  });

  it('does not restate the same rebuttal idea twice', () => {
    const rebuttals = OBJECTIONS.map((objection) => normalize(objection.rebuttal));
    expect(new Set(rebuttals).size).toBe(12);
  });
});

let mounted;

function mount(onPractice = vi.fn()) {
  const root = SmartSalesPracticeLibrary({ onPractice });
  document.body.appendChild(root);
  mounted.push(root);
  return { root, onPractice };
}

const cards = (root) => [...root.querySelectorAll('[data-practice-card]')];
const cardIds = (root) => cards(root).map((card) => card.dataset.industryId);
const countText = (root) => root.querySelector('[data-practice-count]').textContent;
const emptyState = (root) => root.querySelector('[data-practice-empty]');
const detail = (root) => root.querySelector('[data-practice-detail]');
const filterButton = (root, key, value) => root.querySelector(`button[data-practice-filter="${key}"][data-value="${value}"]`);
const industrySelect = (root) => root.querySelector('select[data-practice-filter="industry"]');
const searchInput = (root) => root.querySelector('[data-practice-search]');

const chooseIndustry = (root, id) => {
  const select = industrySelect(root);
  select.value = id;
  select.dispatchEvent(new Event('change', { bubbles: true }));
};
const typeSearch = (root, value) => {
  const input = searchInput(root);
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
const openCard = (root, id) => root.querySelector(`[data-practice-select="${id}"]`).click();

beforeEach(() => {
  document.body.innerHTML = '';
  mounted = [];
});

describe('practice library UI: filters', () => {
  it('renders all 25 industries as cards with the simulated label and a full industry select', () => {
    const { root } = mount();
    expect(cards(root)).toHaveLength(25);
    expect(cardIds(root).sort()).toEqual([...REQUIRED_INDUSTRY_IDS].sort());
    expect(countText(root)).toBe('25 of 25 industries');
    expect(emptyState(root).hidden).toBe(true);
    expect(root.textContent).toContain('Practice scenario — simulated prospect, not a real business.');
    const options = [...industrySelect(root).options].map((option) => option.value);
    expect(options).toHaveLength(26);
    expect(options.slice(1).sort()).toEqual([...REQUIRED_INDUSTRY_IDS].sort());
  });

  it('narrows to a single vertical from the industry select', () => {
    const { root } = mount();
    chooseIndustry(root, 'roofing-companies');
    expect(cardIds(root)).toEqual(['roofing-companies']);
    expect(countText(root)).toBe('1 of 25 industries');
    expect(industrySelect(root).value).toBe('roofing-companies');
  });

  it('searches industry copy, combines with the select and shows the empty state for a dead combination', () => {
    const { root } = mount();
    typeSearch(root, 'invisalign');
    expect(cardIds(root)).toEqual(['dentists']);

    chooseIndustry(root, 'plumbers');
    expect(cards(root)).toHaveLength(0);
    expect(emptyState(root).hidden).toBe(false);
    expect(emptyState(root).textContent).toContain('No practice scenarios match those filters.');

    typeSearch(root, '');
    expect(cardIds(root)).toEqual(['plumbers']);
    expect(emptyState(root).hidden).toBe(true);
  });

  it('filters by difficulty, exposes aria-pressed and clears on a second press', () => {
    const { root } = mount();
    const expected = INDUSTRIES.filter((industry) => industry.scenario.difficulty === 'beginner')
      .map((industry) => industry.id)
      .sort();
    expect(expected.length).toBeGreaterThan(0);
    expect(expected.length).toBeLessThan(25);

    const beginner = filterButton(root, 'difficulty', 'beginner');
    beginner.click();
    expect(beginner.getAttribute('aria-pressed')).toBe('true');
    expect(filterButton(root, 'difficulty', 'advanced').getAttribute('aria-pressed')).toBe('false');
    expect(cardIds(root).sort()).toEqual(expected);
    expect(countText(root)).toBe(`${expected.length} of 25 industries`);

    beginner.click();
    expect(beginner.getAttribute('aria-pressed')).toBe('false');
    expect(cards(root)).toHaveLength(25);
  });

  it('filters by sales stage', () => {
    const { root } = mount();
    const expected = INDUSTRIES.filter((industry) => industry.scenario.stage === 'pricing')
      .map((industry) => industry.id)
      .sort();
    expect(expected.length).toBeGreaterThan(0);
    expect(expected.length).toBeLessThan(25);

    const pricing = filterButton(root, 'stage', 'pricing');
    pricing.click();
    expect(pricing.getAttribute('aria-pressed')).toBe('true');
    expect(cardIds(root).sort()).toEqual(expected);
  });

  it('filters to the industries whose scenario includes the chosen objection', () => {
    const { root } = mount();
    const expected = INDUSTRIES.filter((industry) => industry.objections.includes('too-expensive'))
      .map((industry) => industry.id)
      .sort();
    expect(expected.length).toBeGreaterThan(0);
    expect(expected.length).toBeLessThan(25);

    const objection = filterButton(root, 'objection', 'too-expensive');
    objection.click();
    expect(objection.getAttribute('aria-pressed')).toBe('true');
    expect(cardIds(root).sort()).toEqual(expected);
  });

  it('combines difficulty and stage filters', () => {
    const { root } = mount();
    const expected = INDUSTRIES.filter((industry) => industry.scenario.difficulty === 'intermediate'
      && industry.scenario.stage === 'closing').map((industry) => industry.id).sort();
    expect(expected.length).toBeGreaterThan(0);
    expect(expected.length).toBeLessThan(25);

    filterButton(root, 'difficulty', 'intermediate').click();
    filterButton(root, 'stage', 'closing').click();
    expect(cardIds(root).sort()).toEqual(expected);
    expect(countText(root)).toBe(`${expected.length} of 25 industries`);
  });

  it('shows the empty state for a search with no match and clears filters from it', () => {
    const { root } = mount();
    typeSearch(root, 'no-such-vertical-zzz');
    expect(cards(root)).toHaveLength(0);
    expect(emptyState(root).hidden).toBe(false);

    root.querySelector('[data-practice-empty-reset]').click();
    expect(cards(root)).toHaveLength(25);
    expect(emptyState(root).hidden).toBe(true);
    expect(searchInput(root).value).toBe('');
    expect(countText(root)).toBe('25 of 25 industries');
  });

  it('resets every filter and toggle from the reset button', () => {
    const { root } = mount();
    chooseIndustry(root, 'hotels');
    filterButton(root, 'difficulty', 'beginner').click();
    filterButton(root, 'stage', 'pricing').click();
    filterButton(root, 'objection', 'too-expensive').click();
    typeSearch(root, 'direct booking');

    root.querySelector('[data-practice-reset]').click();
    expect(cards(root)).toHaveLength(25);
    expect(industrySelect(root).value).toBe('all');
    expect(searchInput(root).value).toBe('');
    for (const toggle of root.querySelectorAll('button[data-practice-filter]')) {
      expect(toggle.getAttribute('aria-pressed')).toBe('false');
    }
    expect(countText(root)).toBe('25 of 25 industries');
  });
});

describe('practice library UI: detail card and practice payload', () => {
  it('shows the buyer, pain points, offer, scenario, opening line and objections for a vertical', () => {
    const { root } = mount();
    const industry = industryById.get('dentists');
    chooseIndustry(root, 'dentists');
    openCard(root, 'dentists');

    const panel = detail(root);
    expect(panel.querySelector('[data-practice-detail-title]').textContent).toBe('Dentists');
    expect(panel.textContent).toContain(industry.buyer);
    for (const pain of industry.painPoints) expect(panel.textContent).toContain(pain);
    expect(panel.textContent).toContain(industry.offer);
    expect(panel.textContent).toContain(industry.scenario.context);
    expect(panel.querySelector('[data-practice-opening]').textContent).toContain(industry.scenario.openingLine);
    expect(panel.textContent).toContain('Practice scenario — simulated prospect, not a real business.');

    const objections = [...panel.querySelectorAll('[data-practice-objection]')];
    expect(objections.map((button) => button.dataset.practiceObjection)).toEqual(industry.objections);
    expect(panel.querySelector('[data-practice-start]').textContent).toBe('Practise this call');
  });

  it('opens and closes a card, keeping aria-expanded honest', () => {
    const { root } = mount();
    chooseIndustry(root, 'plumbers');
    const button = root.querySelector('[data-practice-select="plumbers"]');
    button.click();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(detail(root).querySelector('[data-practice-detail-title]').textContent).toBe('Plumbers');

    button.click();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(detail(root).querySelector('[data-practice-detail-empty]')).not.toBeNull();
  });

  it('fires onPractice with the chosen industry, objection, difficulty and stage', () => {
    const { root, onPractice } = mount();
    const industry = industryById.get('dentists');
    chooseIndustry(root, 'dentists');
    openCard(root, 'dentists');

    const objections = [...detail(root).querySelectorAll('[data-practice-objection]')];
    const chosen = objections[1];
    chosen.click();
    expect(chosen.getAttribute('aria-pressed')).toBe('true');
    expect(objections[0].getAttribute('aria-pressed')).toBe('false');

    const advanced = detail(root).querySelector('[data-practice-difficulty="advanced"]');
    advanced.click();
    expect(advanced.getAttribute('aria-pressed')).toBe('true');

    detail(root).querySelector('[data-practice-start]').click();
    expect(onPractice).toHaveBeenCalledTimes(1);
    expect(onPractice).toHaveBeenCalledWith({
      industryId: 'dentists',
      objectionId: chosen.dataset.practiceObjection,
      difficulty: 'advanced',
      stage: industry.scenario.stage,
    });
    expect(root.querySelector('[data-practice-status]').textContent).toContain('Dentists');
  });

  it('preselects a matching objection filtered in the toolbar', () => {
    const { root, onPractice } = mount();
    const industry = industryById.get('chiropractors');
    filterButton(root, 'objection', 'already-using-another-provider').click();
    chooseIndustry(root, 'chiropractors');
    openCard(root, 'chiropractors');

    const pressed = detail(root).querySelector('[data-practice-objection][aria-pressed="true"]');
    expect(pressed.dataset.practiceObjection).toBe('already-using-another-provider');

    detail(root).querySelector('[data-practice-start]').click();
    expect(onPractice).toHaveBeenCalledWith(expect.objectContaining({
      industryId: 'chiropractors',
      objectionId: 'already-using-another-provider',
      difficulty: industry.scenario.difficulty,
    }));
  });

  it('labels every filter control and keeps toggles keyboard-operable buttons', () => {
    const { root } = mount();
    const searchLabel = root.querySelector(`label[for="${searchInput(root).id}"]`);
    expect(searchLabel).not.toBeNull();
    const selectLabel = root.querySelector(`label[for="${industrySelect(root).id}"]`);
    expect(selectLabel).not.toBeNull();

    for (const toggle of root.querySelectorAll('button[data-practice-filter]')) {
      expect(toggle.tagName).toBe('BUTTON');
      expect(['true', 'false']).toContain(toggle.getAttribute('aria-pressed'));
    }
    for (const legend of root.querySelectorAll('.ssl-filters fieldset > legend')) {
      expect(legend.textContent.trim().length).toBeGreaterThan(0);
    }
  });
});

describe('SmartSalesPracticeLibrary: the second view, the 40 sales scenarios', () => {
  const tab = (root, name) => [...root.querySelectorAll('[role="tab"]')].find((b) => b.textContent.startsWith(name));

  it('opens on the 25 industries, and the scenarios view is hidden and has loaded nothing yet', () => {
    const mountScenarios = vi.fn();
    const root = SmartSalesPracticeLibrary({ onPractice: vi.fn(), mountScenarios });
    document.body.appendChild(root);
    expect(tab(root, 'Industries').getAttribute('aria-selected')).toBe('true');
    expect(tab(root, 'Sales scenarios').getAttribute('aria-selected')).toBe('false');
    expect(root.querySelector('[data-ssl-view="industries"]').hidden).toBe(false);
    expect(root.querySelector('[data-ssl-view="scenarios"]').hidden).toBe(true);
    expect(root.querySelectorAll('[data-practice-card]').length).toBe(25);
    // Nothing is mounted (and nothing is imported or requested) until the customer opens the view.
    expect(mountScenarios).not.toHaveBeenCalled();
    root.remove();
  });

  it('mounts the scenario view once, on first open, into its own host, and keeps the industries intact', async () => {
    const mountScenarios = vi.fn(async (host) => { host.dataset.mounted = 'yes'; });
    const root = SmartSalesPracticeLibrary({ onPractice: vi.fn(), mountScenarios });
    document.body.appendChild(root);
    tab(root, 'Sales scenarios').click();
    await Promise.resolve();
    const view = root.querySelector('[data-ssl-view="scenarios"]');
    expect(view.hidden).toBe(false);
    expect(root.querySelector('[data-ssl-view="industries"]').hidden).toBe(true);
    expect(mountScenarios).toHaveBeenCalledTimes(1);
    expect(mountScenarios.mock.calls[0][0]).toBe(view);
    expect(view.dataset.mounted).toBe('yes');
    tab(root, 'Industries').click();
    tab(root, 'Sales scenarios').click();
    expect(mountScenarios).toHaveBeenCalledTimes(1);
    expect(root.querySelectorAll('[data-practice-card]').length).toBe(25);
    root.remove();
  });

  it('says so when the scenarios cannot load, and when the host gives no way to open them', async () => {
    const failing = SmartSalesPracticeLibrary({ mountScenarios: vi.fn(async () => { throw new Error('offline'); }) });
    document.body.appendChild(failing);
    tab(failing, 'Sales scenarios').click();
    await new Promise((r) => setTimeout(r, 0));
    expect(failing.querySelector('[data-ssl-view="scenarios"]').textContent).toMatch(/Could not load the sales scenarios/);
    failing.remove();
    const bare = SmartSalesPracticeLibrary({});
    document.body.appendChild(bare);
    tab(bare, 'Sales scenarios').click();
    expect(bare.querySelector('[data-ssl-view="scenarios"]').textContent).toMatch(/open from the SmartSales AI studio/);
    bare.remove();
  });

  it('the Start practice button has dark text on its lime background (it was lime on lime)', () => {
    const root = SmartSalesPracticeLibrary({});
    document.body.appendChild(root);
    const css = document.getElementById('smartsales-practice-library-styles')?.textContent || '';
    root.remove();
    const rule = css.match(/\.ssl-start \{[^}]*\}/)?.[0] || '';
    expect(rule).toMatch(/background: var\(--ssl-accent\)/);
    expect(rule).toMatch(/color: #050505/);
  });
});
