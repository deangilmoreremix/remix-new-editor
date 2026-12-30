// src/components/CampaignWizard.js
// New campaign — goal + optional direction -> 4 concepts (port of Open-Pomelli's campaigns/new form).
// The concepts, platform picker and asset generation live on the campaign page (CampaignPage.js).

import { navigate } from '../lib/brandNavigation.js';
import { friendlyApiError } from '../lib/brandUiHelpers.js';
import { mountStudioChrome } from '../lib/studioChrome.js';
import { getBrand, resolveBrandId, rememberBrandId, saveCampaign, generateId } from '../lib/brandStore.js';
import { CAMPAIGN_GOALS, generateCampaignConcepts } from '../lib/campaignGenerator.js';
import { spaLink } from '../lib/brandLinks.js';
import { mountContentPlan } from './bizintel/content/mountContentPlan';
import { profileFromBrand } from '../lib/bizintel/content/profileFromBrand';

export const DEFAULT_GOAL = 'product-launch';
export const DIRECTION_PLACEHOLDER = 'e.g. focus on the new pricing tier, target indie devs, summer angle';

export function CampaignWizard(params = {}) {
  const container = document.createElement('div');
  container.className = 'w-full h-full overflow-y-auto bg-app-bg custom-scrollbar';
  mountStudioChrome(container, { currentRoute: 'campaign', title: 'Campaign Studio' });

  const brandId = resolveBrandId(params);
  const brand = getBrand(brandId);
  if (brand) rememberBrandId(brand.id);

  if (!brand) {
    const empty = document.createElement('div');
    empty.className = 'flex flex-col items-center justify-center h-full text-center px-4';
    empty.innerHTML = `
      <h2 class="text-xl font-bold text-white mb-2">Brand not found</h2>
      <p class="text-secondary text-sm mb-4">Select a brand first to create a campaign.</p>
      <button class="btn-primary-modern" data-nav="brand">Back to Brand Studio</button>
    `;
    empty.querySelector('button[data-nav]').onclick = () => navigate('brand');
    container.appendChild(empty);
    return container;
  }

  const state = { goal: DEFAULT_GOAL, direction: '', loading: false, error: '' };

  const root = document.createElement('div');
  root.className = 'w-full max-w-3xl mx-auto px-4 py-8 animate-fade-in-up';

  // ---- Header ----
  const header = document.createElement('div');
  header.className = 'flex items-start gap-3 mb-6';
  const titles = document.createElement('div');
  titles.className = 'flex-1';
  const h1 = document.createElement('h1');
  h1.className = 'text-2xl md:text-3xl font-black text-white tracking-tight';
  h1.textContent = 'New campaign';
  const sub = document.createElement('p');
  sub.className = 'text-secondary text-sm mt-1';
  sub.dataset.forBrand = '';
  sub.textContent = `For ${brand.brandName || brand.url || 'Untitled Brand'}`; // scraped text: set as text, not markup
  titles.append(h1, sub);
  header.appendChild(titles);
  header.appendChild(spaLink('brand-dna', { id: brand.id }, { className: 'text-xs text-secondary hover:text-white transition-colors whitespace-nowrap', text: '← Back to DNA' }));
  root.appendChild(header);

  // Content plan (suggestions built from the brand profile, no outside calls).
  const planHost = document.createElement('div');
  planHost.className = 'mb-6';
  planHost.innerHTML = '<button type="button" class="btn-secondary-modern" aria-expanded="false" data-action="toggle-content-plan">Content plan (suggestions)</button><div data-content-plan class="mt-4" hidden></div>';
  const planToggle = planHost.querySelector('[data-action="toggle-content-plan"]');
  const planBody = planHost.querySelector('[data-content-plan]');
  let planMounted = false;
  planToggle.onclick = () => {
    const open = planBody.hidden;
    planBody.hidden = !open;
    planToggle.setAttribute('aria-expanded', String(open));
    if (open && !planMounted) { planMounted = true; mountContentPlan(planBody, { profile: profileFromBrand(brand), accent: '#d9ff00' }); }
  };
  root.appendChild(planHost);

  // ---- Goal ----
  const goalSection = document.createElement('div');
  goalSection.className = 'mb-6';
  const goalLabelEl = document.createElement('label');
  goalLabelEl.className = 'text-xs font-bold text-secondary uppercase tracking-wider block mb-3';
  goalLabelEl.textContent = 'Goal';
  goalSection.appendChild(goalLabelEl);
  const goalGrid = document.createElement('div');
  goalGrid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
  goalGrid.setAttribute('role', 'radiogroup');
  const goalCards = [];
  CAMPAIGN_GOALS.forEach((g) => {
    const card = document.createElement('div');
    card.className = 'bg-card-bg/90 backdrop-blur-xl border rounded-xl p-4 cursor-pointer hover:bg-white/[0.06] transition-all';
    card.dataset.goal = g.value;
    card.setAttribute('role', 'radio');
    card.tabIndex = 0;
    const name = document.createElement('div');
    name.className = 'text-sm font-bold text-white';
    name.textContent = g.label;
    const desc = document.createElement('div');
    desc.className = 'text-xs text-muted mt-0.5';
    desc.textContent = g.description || '';
    card.append(name, desc);
    const pick = () => { state.goal = g.value; paintGoals(); };
    card.onclick = pick;
    card.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
    goalCards.push(card);
    goalGrid.appendChild(card);
  });
  goalSection.appendChild(goalGrid);
  root.appendChild(goalSection);
  function paintGoals() {
    goalCards.forEach((c) => {
      const on = c.dataset.goal === state.goal;
      c.classList.toggle('border-primary', on);
      c.classList.toggle('border-white/10', !on);
      c.setAttribute('aria-checked', String(on));
      c.setAttribute('aria-pressed', String(on));
    });
  }
  paintGoals();

  // ---- Direction ----
  const dirSection = document.createElement('div');
  dirSection.className = 'mb-6';
  const dirLabel = document.createElement('label');
  dirLabel.className = 'text-xs font-bold text-secondary uppercase tracking-wider block mb-2';
  dirLabel.textContent = 'Custom direction (optional)';
  const direction = document.createElement('textarea');
  direction.rows = 3;
  direction.maxLength = 2000;
  direction.placeholder = DIRECTION_PLACEHOLDER;
  direction.dataset.direction = '';
  direction.className = 'w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder:text-muted focus:outline-none focus:border-primary/50 transition-colors resize-none';
  direction.oninput = () => { state.direction = direction.value; };
  dirSection.append(dirLabel, direction);
  root.appendChild(dirSection);

  // ---- Submit ----
  const errorBox = document.createElement('div');
  errorBox.className = 'hidden mb-4 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200';
  errorBox.setAttribute('role', 'alert');
  root.appendChild(errorBox);

  const submit = document.createElement('button');
  submit.type = 'button';
  submit.dataset.action = 'generate-concepts';
  submit.className = 'btn-primary-modern';
  submit.textContent = 'Generate 4 concepts';
  submit.onclick = async () => {
    if (state.loading) return;
    state.loading = true;
    state.error = '';
    errorBox.classList.add('hidden');
    submit.disabled = true;
    submit.textContent = 'Generating concepts…';
    try {
      const prompt = state.direction.trim();
      const concepts = (await generateCampaignConcepts(brand, state.goal, prompt)).map((c, index) => ({ ...c, index }));
      const campaign = saveCampaign({
        id: generateId(),
        brandId: brand.id,
        goal: state.goal,
        direction: prompt || null,
        concepts,
        createdAt: new Date().toISOString(),
      });
      navigate('campaign-page', { campaignId: campaign.id });
    } catch (err) {
      state.error = friendlyApiError(err);
      errorBox.textContent = state.error;
      errorBox.classList.remove('hidden');
    } finally {
      state.loading = false;
      submit.disabled = false;
      submit.textContent = 'Generate 4 concepts';
    }
  };
  root.appendChild(submit);

  container.appendChild(root);
  return container;
}
