// SmartSalesPracticeLibrary.js — SmartSales AI industry practice library.
//
// Contract (kept stable so SmartSalesPage.js and the content modules can be built independently):
//   export function SmartSalesPracticeLibrary({ onPractice } = {}) -> HTMLElement
//     `onPractice({ industryId, objectionId, difficulty, stage })` is called when the learner starts a scenario.
// Data lives in src/data/smartsales/industries.js (INDUSTRIES, OBJECTIONS).
import { INDUSTRIES, OBJECTIONS } from '../data/smartsales/industries.js';

const DIFFICULTIES = ['beginner', 'intermediate', 'advanced'];
const DIFFICULTY_LABELS = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };
const STAGES = [
  ['opening', 'Opening'],
  ['discovery', 'Discovery'],
  ['presentation', 'Presentation'],
  ['objection-handling', 'Objection handling'],
  ['pricing', 'Pricing'],
  ['closing', 'Closing'],
];
const STAGE_LABELS = Object.fromEntries(STAGES);
const INDUSTRY_BY_ID = new Map(INDUSTRIES.map((industry) => [industry.id, industry]));
const OBJECTION_BY_ID = new Map(OBJECTIONS.map((objection) => [objection.id, objection]));
const SIMULATED_NOTE = 'Practice scenario — simulated prospect, not a real business.';
const STYLE_ID = 'smartsales-practice-library-styles';

const STYLES = `
.smartsales-practice-library {
  --ssl-ink: #fafafa;
  --ssl-muted: #8a8a94;
  --ssl-line: #27272a;
  --ssl-panel: #141414;
  --ssl-field: #141414;
  --ssl-accent: #d9ff00;
  display: flex;
  flex-direction: column;
  gap: 14px;
  color: var(--ssl-ink);
  font-size: 0.875rem;
  line-height: 1.5;
}
.smartsales-practice-library *,
.smartsales-practice-library *::before,
.smartsales-practice-library *::after { box-sizing: border-box; }
.smartsales-practice-library button,
.smartsales-practice-library input,
.smartsales-practice-library select { font: inherit; color: inherit; }
.smartsales-practice-library :focus-visible { outline: 2px solid var(--ssl-accent); outline-offset: 2px; }
.ssl-head { display: flex; flex-direction: column; gap: 2px; }
.ssl-title { margin: 0; font-size: 1.15rem; letter-spacing: -0.01em; }
.ssl-subtitle { margin: 0; color: var(--ssl-muted); }
.ssl-sim {
  margin: 0;
  padding: 8px 11px;
  border: 1px solid rgba(245, 197, 66, 0.45);
  border-radius: 10px;
  background: rgba(245, 197, 66, 0.08);
  color: #fbbf24;
  font-size: 0.78rem;
  font-weight: 600;
}
.ssl-filters {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--ssl-line);
  border-radius: 14px;
  background: var(--ssl-panel);
}
.ssl-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.ssl-field label,
.ssl-group legend {
  padding: 0;
  color: var(--ssl-muted);
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}
.ssl-field input,
.ssl-field select {
  width: 100%;
  min-width: 0;
  padding: 9px 10px;
  border: 1px solid var(--ssl-line);
  border-radius: 10px;
  background: var(--ssl-field);
}
.ssl-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
  grid-column: 1 / -1;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.ssl-group legend { margin-bottom: 2px; }
.ssl-toggles {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-height: 128px;
  overflow-y: auto;
  padding: 1px;
}
.ssl-toggles-open { max-height: none; overflow: visible; }
.ssl-toggle {
  padding: 6px 11px;
  border: 1px solid var(--ssl-line);
  border-radius: 999px;
  background: transparent;
  font-size: 0.8rem;
  cursor: pointer;
}
.ssl-toggle:hover { border-color: var(--ssl-accent); }
.ssl-toggle[aria-pressed="true"] {
  border-color: var(--ssl-accent);
  background: var(--ssl-accent);
  color: var(--ssl-accent);
  font-weight: 700;
}
.ssl-reset {
  grid-column: 1 / -1;
  justify-self: start;
  padding: 8px 13px;
  border: 1px solid var(--ssl-line);
  border-radius: 999px;
  background: transparent;
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
}
.ssl-reset:hover { border-color: var(--ssl-accent); color: #fafafa; }
.ssl-count { margin: 0; color: var(--ssl-muted); font-size: 0.8rem; }
.ssl-status:empty { display: none; }
.ssl-status { margin: 0; color: var(--ssl-accent); font-size: 0.8rem; font-weight: 700; }
.ssl-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(232px, 1fr));
  gap: 12px;
}
.ssl-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 14px;
  border: 1px solid var(--ssl-line);
  border-radius: 14px;
  background: var(--ssl-panel);
}
.ssl-card[data-selected="true"] { border-color: var(--ssl-accent); box-shadow: 0 0 0 1px var(--ssl-accent); }
.ssl-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.ssl-card-name { margin: 0; font-size: 0.98rem; }
.ssl-badge {
  flex: none;
  padding: 2px 8px;
  border: 1px solid var(--ssl-line);
  border-radius: 999px;
  color: var(--ssl-muted);
  font-size: 0.68rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  white-space: nowrap;
}
.ssl-card-desc { margin: 0; color: var(--ssl-muted); font-size: 0.8rem; }
.ssl-card-buyer { margin: 0; color: #a1a1aa; font-size: 0.78rem; }
.ssl-card-meta { margin: 0; color: var(--ssl-muted); font-size: 0.72rem; }
.ssl-select {
  margin-top: auto;
  padding: 9px 12px;
  border: 1px solid var(--ssl-accent);
  border-radius: 10px;
  background: transparent;
  color: #d9ff00;
  font-size: 0.8rem;
  font-weight: 800;
  cursor: pointer;
}
.ssl-select:hover { background: rgba(217, 255, 0, 0.14); }
.ssl-empty {
  padding: 18px;
  border: 1px dashed var(--ssl-line);
  border-radius: 14px;
  color: var(--ssl-muted);
  text-align: center;
}
.ssl-empty p { margin: 0 0 10px; }
.ssl-empty button {
  padding: 8px 13px;
  border: 1px solid var(--ssl-line);
  border-radius: 999px;
  background: transparent;
  font-weight: 700;
  cursor: pointer;
}
.ssl-detail {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--ssl-line);
  border-radius: 16px;
  background: var(--ssl-panel);
}
.ssl-detail-empty { margin: 0; color: var(--ssl-muted); }
.ssl-detail-head { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.ssl-detail-title { margin: 0; font-size: 1.1rem; }
.ssl-block { display: flex; flex-direction: column; gap: 3px; }
.ssl-block-title {
  margin: 0;
  color: var(--ssl-muted);
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}
.ssl-block-text { margin: 0; }
.ssl-pains { margin: 0; padding-left: 18px; display: grid; gap: 3px; }
.ssl-opening {
  margin: 0;
  padding: 10px 12px;
  border-left: 3px solid var(--ssl-accent);
  border-radius: 0 10px 10px 0;
  background: rgba(217, 255, 0, 0.1);
  font-style: italic;
}
.ssl-goal { color: var(--ssl-muted); font-size: 0.8rem; }
.ssl-detail-group { grid-column: auto; }
.ssl-start {
  align-self: flex-start;
  padding: 11px 18px;
  border: 0;
  border-radius: 12px;
  background: var(--ssl-accent);
  color: #050505;
  font-size: 0.9rem;
  font-weight: 900;
  cursor: pointer;
}
.ssl-start:hover { filter: brightness(1.08); }
.ssl-view { display: flex; flex-direction: column; gap: 14px; }
.ssl-view[hidden] { display: none; }
.ssl-tabs { display: flex; flex-wrap: wrap; gap: 8px; }
.ssl-tab {
  padding: 7px 14px;
  border: 1px solid var(--ssl-line);
  border-radius: 999px;
  background: transparent;
  color: var(--ssl-muted);
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
}
.ssl-tab:hover { border-color: var(--ssl-muted); }
.ssl-tab[aria-selected="true"] { border-color: var(--ssl-accent); background: rgba(217, 255, 0, 0.12); color: var(--ssl-accent); }
.ssl-scenarios-note { margin: 0; color: var(--ssl-muted); font-size: 0.8rem; }
@media (max-width: 560px) {
  .ssl-filters { grid-template-columns: 1fr; }
  .ssl-grid { grid-template-columns: 1fr; }
  .ssl-detail { padding: 13px; }
  .ssl-start { align-self: stretch; }
}
`;

const el = (tag, className = '', text = undefined) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

let instanceCount = 0;

function ensureStyles(root) {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = STYLES;
  root.appendChild(style);
}

export function SmartSalesPracticeLibrary({ onPractice = null, mountScenarios = null } = {}) {
  const uid = `sspl-${++instanceCount}`;
  const root = el('div', 'smartsales-practice-library');
  root.dataset.smartsalesPracticeLibrary = '';
  ensureStyles(root);

  const state = {
    search: '',
    industryId: 'all',
    difficulty: '',
    stage: '',
    objectionId: '',
    selectedIndustryId: '',
    objectionChoice: '',
    difficultyChoice: '',
  };

  const head = el('div', 'ssl-head');
  head.appendChild(el('h2', 'ssl-title', 'Industry practice library'));
  head.appendChild(el('p', 'ssl-subtitle', 'Pick a vertical, hear how the prospect opens, then practise the whole call.'));
  root.appendChild(head);

  const banner = el('p', 'ssl-sim', SIMULATED_NOTE);
  banner.dataset.practiceSimulatedNote = '';
  root.appendChild(banner);

  const filters = el('div', 'ssl-filters');
  filters.dataset.practiceFilters = '';

  const searchId = `${uid}-search`;
  const searchField = el('div', 'ssl-field');
  const searchLabel = el('label', '', 'Search industries');
  searchLabel.htmlFor = searchId;
  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.id = searchId;
  searchInput.placeholder = 'Name, buyer or pain point';
  searchInput.autocomplete = 'off';
  searchInput.dataset.practiceSearch = '';
  searchField.append(searchLabel, searchInput);
  filters.appendChild(searchField);

  const industryFieldId = `${uid}-industry`;
  const industryField = el('div', 'ssl-field');
  const industryLabel = el('label', '', 'Industry');
  industryLabel.htmlFor = industryFieldId;
  const industrySelect = document.createElement('select');
  industrySelect.id = industryFieldId;
  industrySelect.dataset.practiceFilter = 'industry';
  const allOption = document.createElement('option');
  allOption.value = 'all';
  allOption.textContent = `All ${INDUSTRIES.length} industries`;
  industrySelect.appendChild(allOption);
  for (const industry of INDUSTRIES) {
    const option = document.createElement('option');
    option.value = industry.id;
    option.textContent = industry.name;
    industrySelect.appendChild(option);
  }
  industryField.append(industryLabel, industrySelect);
  filters.appendChild(industryField);

  const addToggleGroup = (legend, filterKey, options) => {
    const fieldset = el('fieldset', 'ssl-group');
    fieldset.appendChild(el('legend', '', legend));
    const wrap = el('div', 'ssl-toggles');
    for (const [value, label] of options) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ssl-toggle';
      button.textContent = label;
      button.dataset.practiceFilter = filterKey;
      button.dataset.value = value;
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', () => {
        const key = filterKey === 'difficulty' ? 'difficulty' : filterKey === 'stage' ? 'stage' : 'objectionId';
        state[key] = state[key] === value ? '' : value;
        if (key === 'objectionId') state.objectionChoice = '';
        render();
      });
      wrap.appendChild(button);
    }
    fieldset.appendChild(wrap);
    filters.appendChild(fieldset);
  };

  addToggleGroup('Difficulty', 'difficulty', DIFFICULTIES.map((level) => [level, DIFFICULTY_LABELS[level]]));
  addToggleGroup('Sales stage', 'stage', STAGES);
  addToggleGroup('Objection type', 'objection', OBJECTIONS.map((objection) => [objection.id, objection.label]));

  const resetButton = el('button', 'ssl-reset', 'Reset filters');
  resetButton.type = 'button';
  resetButton.dataset.practiceReset = '';
  filters.appendChild(resetButton);

  const resetFilters = () => {
    state.search = '';
    state.industryId = 'all';
    state.difficulty = '';
    state.stage = '';
    state.objectionId = '';
    state.objectionChoice = '';
    state.difficultyChoice = '';
    searchInput.value = '';
    render();
  };

  searchInput.addEventListener('input', () => {
    state.search = searchInput.value;
    render();
  });
  industrySelect.addEventListener('change', () => {
    state.industryId = industrySelect.value;
    render();
  });
  resetButton.addEventListener('click', resetFilters);

  root.appendChild(filters);

  const count = el('p', 'ssl-count');
  count.dataset.practiceCount = '';
  count.setAttribute('aria-live', 'polite');
  root.appendChild(count);

  const status = el('p', 'ssl-status');
  status.dataset.practiceStatus = '';
  status.setAttribute('aria-live', 'polite');
  root.appendChild(status);

  const grid = el('div', 'ssl-grid');
  grid.dataset.practiceGrid = '';
  root.appendChild(grid);

  const empty = el('div', 'ssl-empty');
  empty.dataset.practiceEmpty = '';
  empty.hidden = true;
  empty.appendChild(el('p', '', 'No practice scenarios match those filters.'));
  const emptyReset = el('button', '', 'Clear filters');
  emptyReset.type = 'button';
  emptyReset.dataset.practiceEmptyReset = '';
  emptyReset.addEventListener('click', resetFilters);
  empty.appendChild(emptyReset);
  root.appendChild(empty);

  const detail = el('section', 'ssl-detail');
  detail.id = `${uid}-detail`;
  detail.dataset.practiceDetail = '';
  root.appendChild(detail);

  function matches(industry) {
    if (state.industryId !== 'all' && industry.id !== state.industryId) return false;
    if (state.difficulty && industry.scenario.difficulty !== state.difficulty) return false;
    if (state.stage && industry.scenario.stage !== state.stage) return false;
    if (state.objectionId && !industry.objections.includes(state.objectionId)) return false;
    const query = state.search.trim().toLowerCase();
    if (!query) return true;
    return [industry.name, industry.description, industry.buyer, industry.offer, ...industry.painPoints]
      .join(' ')
      .toLowerCase()
      .includes(query);
  }

  function resolvedObjectionId(industry) {
    if (industry.objections.includes(state.objectionChoice)) return state.objectionChoice;
    if (industry.objections.includes(state.objectionId)) return state.objectionId;
    return industry.objections[0];
  }

  function resolvedDifficulty(industry) {
    if (DIFFICULTY_LABELS[state.difficultyChoice]) return state.difficultyChoice;
    if (DIFFICULTY_LABELS[state.difficulty]) return state.difficulty;
    return industry.scenario.difficulty;
  }

  function updateFilterUI() {
    industrySelect.value = state.industryId;
    for (const button of filters.querySelectorAll('button[data-practice-filter]')) {
      const key = button.dataset.practiceFilter;
      let active = false;
      if (key === 'difficulty') active = state.difficulty === button.dataset.value;
      else if (key === 'stage') active = state.stage === button.dataset.value;
      else active = state.objectionId === button.dataset.value;
      button.setAttribute('aria-pressed', String(active));
    }
  }

  function syncSelection() {
    for (const card of grid.querySelectorAll('[data-practice-card]')) {
      const selected = card.dataset.industryId === state.selectedIndustryId;
      if (selected) card.dataset.selected = 'true';
      else delete card.dataset.selected;
      const button = card.querySelector('[data-practice-select]');
      if (!button) continue;
      button.setAttribute('aria-expanded', String(selected));
      button.textContent = selected ? 'Hide scenario' : 'View scenario';
    }
    renderDetail();
  }

  function selectIndustry(id) {
    const opening = state.selectedIndustryId !== id;
    state.selectedIndustryId = opening ? id : '';
    state.objectionChoice = '';
    state.difficultyChoice = '';
    syncSelection();
    if (opening) {
      const title = detail.querySelector('[data-practice-detail-title]');
      if (title) title.focus();
    }
  }

  function detailSection(title, text) {
    const block = el('div', 'ssl-block');
    block.appendChild(el('h3', 'ssl-block-title', title));
    block.appendChild(el('p', 'ssl-block-text', text));
    return block;
  }

  function syncDetailToggles(industry) {
    const objectionId = resolvedObjectionId(industry);
    for (const button of detail.querySelectorAll('[data-practice-objection]')) {
      button.setAttribute('aria-pressed', String(button.dataset.practiceObjection === objectionId));
    }
    const difficulty = resolvedDifficulty(industry);
    for (const button of detail.querySelectorAll('[data-practice-difficulty]')) {
      button.setAttribute('aria-pressed', String(button.dataset.practiceDifficulty === difficulty));
    }
    const badge = detail.querySelector('.ssl-detail-head .ssl-badge');
    if (badge) badge.textContent = `${DIFFICULTY_LABELS[difficulty]} · ${STAGE_LABELS[industry.scenario.stage]}`;
  }

  function renderDetail() {
    detail.replaceChildren();
    const industry = INDUSTRY_BY_ID.get(state.selectedIndustryId);
    if (!industry) {
      detail.removeAttribute('aria-labelledby');
      const hint = el('p', 'ssl-detail-empty', 'Choose an industry card to see the buyer, pain points, opening line and objections.');
      hint.dataset.practiceDetailEmpty = '';
      detail.appendChild(hint);
      return;
    }

    const titleId = `${uid}-detail-title`;
    detail.setAttribute('aria-labelledby', titleId);

    const detailHead = el('div', 'ssl-detail-head');
    const title = el('h2', 'ssl-detail-title', industry.name);
    title.id = titleId;
    title.tabIndex = -1;
    title.dataset.practiceDetailTitle = '';
    detailHead.appendChild(title);
    detailHead.appendChild(el('span', 'ssl-badge', `${DIFFICULTY_LABELS[resolvedDifficulty(industry)]} · ${STAGE_LABELS[industry.scenario.stage]}`));
    detail.appendChild(detailHead);

    const note = el('p', 'ssl-sim', SIMULATED_NOTE);
    note.dataset.practiceSimulatedNote = '';
    detail.appendChild(note);

    detail.appendChild(detailSection('Buyer', industry.buyer));

    const painBlock = el('div', 'ssl-block');
    painBlock.appendChild(el('h3', 'ssl-block-title', 'Pain points'));
    const painList = el('ul', 'ssl-pains');
    for (const pain of industry.painPoints) painList.appendChild(el('li', '', pain));
    painBlock.appendChild(painList);
    detail.appendChild(painBlock);

    detail.appendChild(detailSection('What SmartVideo does for them', industry.offer));
    detail.appendChild(detailSection('Scenario', industry.scenario.context));

    const openingBlock = el('div', 'ssl-block');
    openingBlock.appendChild(el('h3', 'ssl-block-title', 'The prospect opens with'));
    const quote = document.createElement('blockquote');
    quote.className = 'ssl-opening';
    quote.dataset.practiceOpening = '';
    quote.textContent = `“${industry.scenario.openingLine}”`;
    openingBlock.appendChild(quote);
    openingBlock.appendChild(el('p', 'ssl-block-text ssl-goal', `Your goal: ${industry.scenario.goal}`));
    detail.appendChild(openingBlock);

    const objectionField = el('fieldset', 'ssl-group ssl-detail-group');
    objectionField.appendChild(el('legend', '', 'Choose the objection to handle'));
    const objectionWrap = el('div', 'ssl-toggles ssl-toggles-open');
    const chosenObjection = resolvedObjectionId(industry);
    for (const objectionId of industry.objections) {
      const objection = OBJECTION_BY_ID.get(objectionId);
      if (!objection) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ssl-toggle ssl-objection';
      button.dataset.practiceObjection = objectionId;
      button.setAttribute('aria-pressed', String(objectionId === chosenObjection));
      button.textContent = objection.label;
      button.title = objection.why;
      button.addEventListener('click', () => {
        state.objectionChoice = objectionId;
        syncDetailToggles(industry);
      });
      objectionWrap.appendChild(button);
    }
    objectionField.appendChild(objectionWrap);
    detail.appendChild(objectionField);

    const difficultyField = el('fieldset', 'ssl-group ssl-detail-group');
    difficultyField.appendChild(el('legend', '', 'Run it at this level'));
    const difficultyWrap = el('div', 'ssl-toggles ssl-toggles-open');
    const chosenDifficulty = resolvedDifficulty(industry);
    for (const level of DIFFICULTIES) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ssl-toggle';
      button.dataset.practiceDifficulty = level;
      button.setAttribute('aria-pressed', String(level === chosenDifficulty));
      button.textContent = DIFFICULTY_LABELS[level];
      button.addEventListener('click', () => {
        state.difficultyChoice = level;
        syncDetailToggles(industry);
      });
      difficultyWrap.appendChild(button);
    }
    difficultyField.appendChild(difficultyWrap);
    detail.appendChild(difficultyField);

    const start = document.createElement('button');
    start.type = 'button';
    start.className = 'ssl-start';
    start.dataset.practiceStart = '';
    start.textContent = 'Practise this call';
    start.addEventListener('click', () => {
      if (typeof onPractice !== 'function') return;
      const payload = {
        industryId: industry.id,
        objectionId: resolvedObjectionId(industry),
        difficulty: resolvedDifficulty(industry),
        stage: state.stage || industry.scenario.stage,
      };
      onPractice(payload);
      status.textContent = `Starting a ${payload.difficulty} role-play for ${industry.name}.`;
    });
    detail.appendChild(start);
  }

  function buildCard(industry) {
    const card = el('article', 'ssl-card');
    card.dataset.practiceCard = '';
    card.dataset.industryId = industry.id;
    if (industry.id === state.selectedIndustryId) card.dataset.selected = 'true';

    const cardHead = el('div', 'ssl-card-head');
    cardHead.appendChild(el('h3', 'ssl-card-name', industry.name));
    cardHead.appendChild(el('span', 'ssl-badge', DIFFICULTY_LABELS[industry.scenario.difficulty] || industry.scenario.difficulty));
    card.appendChild(cardHead);

    card.appendChild(el('p', 'ssl-card-desc', industry.description));

    const buyer = el('p', 'ssl-card-buyer');
    buyer.appendChild(el('strong', '', 'Buyer: '));
    buyer.appendChild(document.createTextNode(industry.buyer));
    card.appendChild(buyer);

    card.appendChild(el('p', 'ssl-card-meta', `${industry.objections.length} objections · ${STAGE_LABELS[industry.scenario.stage]} focus`));

    const select = document.createElement('button');
    select.type = 'button';
    select.className = 'ssl-select';
    select.dataset.practiceSelect = industry.id;
    select.setAttribute('aria-expanded', String(industry.id === state.selectedIndustryId));
    select.setAttribute('aria-controls', detail.id);
    select.textContent = industry.id === state.selectedIndustryId ? 'Hide scenario' : 'View scenario';
    select.addEventListener('click', () => selectIndustry(industry.id));
    card.appendChild(select);

    return card;
  }

  function render() {
    const visible = INDUSTRIES.filter(matches);
    if (state.selectedIndustryId && !visible.some((industry) => industry.id === state.selectedIndustryId)) {
      state.selectedIndustryId = '';
      state.objectionChoice = '';
      state.difficultyChoice = '';
    }
    grid.replaceChildren(...visible.map(buildCard));
    grid.hidden = visible.length === 0;
    empty.hidden = visible.length > 0;
    count.textContent = `${visible.length} of ${INDUSTRIES.length} industries`;
    updateFilterUI();
    renderDetail();
  }

  // Two views: the 25 industries (above) and the 40 sales scenarios (the shared React view, mounted the first time it is opened).
  const industriesView = el('div', 'ssl-view');
  industriesView.dataset.sslView = 'industries';
  industriesView.append(filters, count, status, grid, empty, detail);
  const scenariosView = el('div', 'ssl-view');
  scenariosView.dataset.sslView = 'scenarios';
  scenariosView.hidden = true;
  const tabs = el('div', 'ssl-tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Library view');
  const makeTab = (id, label) => {
    const b = el('button', 'ssl-tab', label);
    b.type = 'button';
    b.id = `${uid}-tab-${id}`;
    b.setAttribute('role', 'tab');
    return b;
  };
  const tabIndustries = makeTab('industries', 'Industries (25)');
  const tabScenarios = makeTab('scenarios', 'Sales scenarios (40)');
  tabs.append(tabIndustries, tabScenarios);
  let scenariosMounted = false;
  function setView(view) {
    const sc = view === 'scenarios';
    tabIndustries.setAttribute('aria-selected', String(!sc));
    tabScenarios.setAttribute('aria-selected', String(sc));
    industriesView.hidden = sc;
    scenariosView.hidden = !sc;
    if (sc && !scenariosMounted) {
      scenariosMounted = true;
      if (typeof mountScenarios === 'function') {
        Promise.resolve(mountScenarios(scenariosView)).catch(() => {
          scenariosMounted = false;
          scenariosView.replaceChildren(el('p', 'ssl-scenarios-note', 'Could not load the sales scenarios. Reload the page to try again.'));
        });
      } else {
        scenariosView.replaceChildren(el('p', 'ssl-scenarios-note', 'The sales scenarios open from the SmartSales AI studio.'));
      }
    }
  }
  tabIndustries.addEventListener('click', () => setView('industries'));
  tabScenarios.addEventListener('click', () => setView('scenarios'));
  root.append(tabs, industriesView, scenariosView);
  setView('industries');

  render();
  return root;
}
