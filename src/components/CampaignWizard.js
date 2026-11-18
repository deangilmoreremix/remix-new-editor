// src/components/CampaignWizard.js
// Campaign Studio — goal picker → concept generation → platform-specific assets.
// Follows the exact pattern of existing studios (vanilla DOM + mountStudioChrome).

import { navigate } from '../lib/brandNavigation.js';
import { mountStudioChrome } from '../lib/studioChrome.js';
import { getBrand, resolveBrandId, rememberBrandId, saveCampaign, saveAsset } from '../lib/brandStore.js';
import { CAMPAIGN_GOALS, generateCampaignConcepts, generateAssetForConcept } from '../lib/campaignGenerator.js';
import { generateId } from '../lib/brandStore.js';
import { PLATFORMS, isRecommendedPlatform } from '../lib/platforms.js';
import { createSafeImage } from '../lib/security.js';
import { showToast, createLoadingOverlay } from '../lib/loading.js';
import { saveGeneration } from '../lib/generationHistory.js';
import { mountContentPlan } from './bizintel/content/mountContentPlan';
import { profileFromBrand } from '../lib/bizintel/content/profileFromBrand';

const CONCURRENCY = 3;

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

  // ---- State ----
  const state = {
    step: 'goal',
    goal: '',
    direction: '',
    concepts: [],
    selectedConcept: null,
    selectedPlatforms: [],
    assets: [],
    assetStatus: {},
    loading: false,
    error: null,
  };

  const root = document.createElement('div');
  root.className = 'w-full max-w-3xl mx-auto px-4 py-8 animate-fade-in-up';

  // ---- Header ----
  const header = document.createElement('div');
  header.className = 'flex items-center gap-3 mb-6';
  header.innerHTML = `
    <div class="flex-1">
      <h1 class="text-2xl md:text-3xl font-black text-white tracking-tight">Campaign Studio</h1>
      <p class="text-secondary text-sm mt-1">${brand.brandName || 'Untitled Brand'} · ${brand.industry || 'General'}</p>
    </div>
    <button class="btn-secondary-modern" data-action="back">Back to Brand</button>
  `;
  root.appendChild(header);

  // Content plan (suggestions built from the brand profile, no outside calls).
  const planHost = document.createElement('div');
  planHost.className = 'mb-8';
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

  // ---- Error Banner ----
  const errorBanner = document.createElement('div');
  errorBanner.className = 'mb-6 hidden';
  root.appendChild(errorBanner);

  // ---- Step: Goal Picker ----
  const goalSection = document.createElement('div');
  goalSection.className = 'mb-8';

  const goalLabel = document.createElement('label');
  goalLabel.className = 'text-xs font-bold text-secondary uppercase tracking-wider block mb-3';
  goalLabel.textContent = 'Campaign Goal';
  goalSection.appendChild(goalLabel);

  const goalGrid = document.createElement('div');
  goalGrid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4';

  // The goal stays visible after it is picked, so it can be changed (and a direction added)
  // before generating. Changing it starts a new campaign.
  const goalCards = [];
  CAMPAIGN_GOALS.forEach(g => {
    const card = document.createElement('div');
    card.className = 'bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-xl p-4 cursor-pointer hover:bg-white/[0.06] hover:border-white/10 transition-all';
    card.dataset.goal = g.value;
    card.innerHTML = `
      <div class="text-sm font-bold text-white">${escapeHtml(g.label)}</div>
      <div class="text-xs text-muted mt-0.5">${escapeHtml(g.description || '')}</div>
    `;
    card.onclick = () => {
      if (state.goal !== g.value) {
        state.goal = g.value;
        state.concepts = [];
        state.selectedConcept = null;
        state.assets = [];
        state.campaignId = null;
        renderConcepts();
        renderAssets();
      }
      state.step = 'concepts';
      render();
    };
    goalCards.push(card);
    goalGrid.appendChild(card);
  });

  goalSection.appendChild(goalGrid);

  const directionRow = document.createElement('div');
  directionRow.className = 'flex gap-2';
  const directionInput = document.createElement('input');
  directionInput.type = 'text';
  directionInput.placeholder = 'Optional direction or theme...';
  directionInput.className = 'flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm placeholder:text-muted focus:outline-none focus:border-primary/50 transition-colors';
  directionInput.oninput = () => { state.direction = directionInput.value; };
  directionRow.appendChild(directionInput);
  goalSection.appendChild(directionRow);

  root.appendChild(goalSection);

  // ---- Step: Concepts ----
  const conceptSection = document.createElement('div');
  conceptSection.className = 'mb-8';

  const conceptHeader = document.createElement('div');
  conceptHeader.className = 'flex items-center justify-between mb-4';
  conceptHeader.innerHTML = `
    <div>
      <h2 class="text-lg font-bold text-white">Concepts</h2>
      <p class="text-xs text-muted mt-1">4 on-brand concepts generated for your goal.</p>
    </div>
    <button class="btn-primary-modern" data-action="generate-concepts">Generate Concepts</button>
  `;
  conceptSection.appendChild(conceptHeader);

  const conceptList = document.createElement('div');
  conceptList.className = 'flex flex-col gap-3';
  conceptSection.appendChild(conceptList);

  root.appendChild(conceptSection);

  // ---- Step: Assets ----
  const assetSection = document.createElement('div');
  assetSection.className = 'mb-8';

  const assetHeader = document.createElement('div');
  assetHeader.className = 'flex items-center justify-between mb-4';
  assetHeader.innerHTML = `
    <div>
      <h2 class="text-lg font-bold text-white">Assets</h2>
      <p class="text-xs text-muted mt-1">Platform-specific creatives for the selected concept.</p>
    </div>
    <button class="btn-primary-modern" data-action="generate-assets">Generate Assets</button>
  `;
  assetSection.appendChild(assetHeader);

  const platformRow = document.createElement('div');
  platformRow.className = 'flex flex-wrap gap-2 mb-4';
  assetSection.appendChild(platformRow);

  const assetStatusRow = document.createElement('div');
  assetStatusRow.className = 'flex flex-col gap-2 mb-4';
  assetSection.appendChild(assetStatusRow);

  const assetGrid = document.createElement('div');
  assetGrid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
  assetSection.appendChild(assetGrid);

  root.appendChild(assetSection);

  container.appendChild(root);

  // ---- Actions ----
  header.querySelector('button[data-action="back"]').onclick = () => {
    navigate('brand-dna', { id: brand.id });
  };

  conceptHeader.querySelector('button[data-action="generate-concepts"]').onclick = async () => {
    if (!state.goal) return;
    state.loading = true;
    state.error = null;
    conceptHeader.querySelector('button[data-action="generate-concepts"]').disabled = true;
    conceptHeader.querySelector('button[data-action="generate-concepts"]').textContent = 'Generating…';

    const overlay = createLoadingOverlay('Generating campaign concepts...');
    container.appendChild(overlay);

    try {
      // Open-Pomelli's campaign generator, run client-side through MuAPI.
      const concepts = await generateCampaignConcepts(brand, state.goal, state.direction || '');
      state.concepts = concepts.map((c, index) => ({ ...c, index }));
      // Regenerating for the same goal updates this campaign instead of saving another one.
      state.campaignId = state.campaignId || generateId();
      // Persist the campaign so the campaign page and asset editor can open it later.
      saveCampaign({
        id: state.campaignId,
        brandId: brand.id,
        goal: state.goal,
        direction: state.direction || '',
        concepts: state.concepts,
        createdAt: new Date().toISOString(),
      });
      renderConcepts();
    } catch (err) {
      state.error = String(err);
      showToast(state.error, 'error');
    } finally {
      state.loading = false;
      conceptHeader.querySelector('button[data-action="generate-concepts"]').disabled = false;
      conceptHeader.querySelector('button[data-action="generate-concepts"]').textContent = 'Generate Concepts';
      overlay.remove();
    }
  };

  assetHeader.querySelector('button[data-action="generate-assets"]').onclick = async () => {
    if (!state.selectedConcept || state.selectedPlatforms.length === 0) return;
    state.loading = true;
    state.error = null;
    state.assetStatus = {};
    assetHeader.querySelector('button[data-action="generate-assets"]').disabled = true;
    assetHeader.querySelector('button[data-action="generate-assets"]').textContent = 'Generating…';

    const overlay = createLoadingOverlay('Generating platform assets...');
    container.appendChild(overlay);
    renderAssetStatus();

    try {
      const queue = [...state.selectedPlatforms];
      const results = [];
      const errors = [];

      while (queue.length > 0) {
        const batch = queue.splice(0, CONCURRENCY);
        const batchResults = await Promise.allSettled(
          batch.map(async (platform) => {
            const platformMeta = PLATFORMS.find(p => p.id === platform) || PLATFORMS[0];
            state.assetStatus[platform] = { status: 'running', label: platformMeta.label };
            renderAssetStatus();

            try {
              const asset = await generateAssetForConcept(brand, state.selectedConcept, platform);
              asset.campaignId = state.campaignId || brand.id;
              saveAsset(asset);
              state.assetStatus[platform] = { status: 'done', label: platformMeta.label };
              renderAssetStatus();

              if (asset.imageUrl) {
                saveGeneration({
                  studio: 'campaign',
                  type: 'image',
                  url: asset.imageUrl,
                  prompt: state.direction || asset.headline || '',
                  model: 'brandApi/campaign-asset',
                  parameters: { platform, campaignId: state.campaignId, conceptIndex: state.selectedConcept.index },
                });
              }

              return asset;
            } catch (err) {
              state.assetStatus[platform] = { status: 'error', label: platformMeta.label, error: String(err) };
              renderAssetStatus();
              throw err;
            }
          })
        );

        for (const r of batchResults) {
          if (r.status === 'fulfilled') {
            results.push(r.value);
          } else {
            errors.push(r.reason);
          }
        }
      }

      state.assets = results;
      renderAssets();
      if (results.length > 0 && !assetSection.querySelector('[data-view-campaign]')) {
        const view = document.createElement('button');
        view.className = 'btn-secondary-modern mt-4';
        view.dataset.viewCampaign = '';
        view.textContent = 'View campaign';
        view.onclick = () => navigate('campaign-page', { campaignId: state.campaignId });
        assetSection.appendChild(view);
      }

      if (errors.length > 0) {
        showToast(`${errors.length} platform(s) failed`, 'error');
      }
      if (results.length > 0) {
        showToast(`Generated ${results.length} assets`, 'success');
      }
    } catch (err) {
      state.error = String(err);
      showToast(state.error, 'error');
    } finally {
      state.loading = false;
      overlay.remove();
      updateGenerateLabel(); // "Generate N" again, disabled when nothing is ticked
    }
  };

  function renderConcepts() {
    conceptList.innerHTML = '';
    state.concepts.forEach((concept, idx) => {
      const card = document.createElement('div');
      card.className = 'bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-xl p-5 cursor-pointer hover:bg-white/[0.06] hover:border-white/10 transition-all';
      const row = (label, value, valueCls = 'text-secondary') => (value
        ? `<div class="text-[10px] text-muted uppercase tracking-wider mb-1">${label}</div><div class="text-xs ${valueCls} mb-3">${escapeHtml(value)}</div>`
        : '');
      card.innerHTML = `
        <div class="flex items-start justify-between mb-2">
          <div class="text-sm font-bold text-white">${escapeHtml(concept.title || `Concept ${idx + 1}`)}</div>
          <button class="text-[10px] font-bold text-primary uppercase tracking-wider" data-action="select-concept" data-index="${idx}">Select</button>
        </div>
        ${row('Hook', concept.hook, 'text-white italic')}
        ${row('Key message', concept.key_message || concept.body)}
        ${row('CTA', concept.cta, 'text-white')}
        ${row('Tone', concept.tone_notes || concept.rationale)}
        ${row('Visual', concept.visual_direction)}
      `;
      conceptList.appendChild(card);
    });

    conceptList.querySelectorAll('button[data-action="select-concept"]').forEach(btn => {
      btn.onclick = () => {
        const index = parseInt(btn.dataset.index, 10);
        state.selectedConcept = { ...state.concepts[index], index };
        state.step = 'assets';
        renderPlatforms();
        render(); // reveal the platform + asset section
        conceptList.querySelectorAll('button[data-action="select-concept"]').forEach((b, i) => {
          b.textContent = i === index ? 'Selected' : 'Select';
        });
        assetSection.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      };
    });
  }

  function updateGenerateLabel() {
    const btn = assetHeader.querySelector('button[data-action="generate-assets"]');
    if (!btn || state.loading) return;
    const n = state.selectedPlatforms.length;
    btn.textContent = n > 0 ? `Generate ${n}` : 'Generate Assets';
    btn.disabled = n === 0;
    const count = assetSection.querySelector('[data-selected-count]');
    if (count) count.textContent = `${n} selected`;
  }

  function renderPlatforms() {
    platformRow.innerHTML = '';
    // The platforms the model recommended for this concept start ticked (the rest are one click away).
    const recommended = state.selectedConcept?.recommended_platforms || [];
    state.selectedPlatforms = PLATFORMS.filter((p) => isRecommendedPlatform(p, recommended)).map((p) => p.id);
    PLATFORMS.forEach(p => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.dataset.platform = p.id;
      const paint = () => {
        const on = state.selectedPlatforms.includes(p.id);
        chip.className = `px-3 py-1.5 border rounded-lg text-xs font-bold transition-colors ${on ? 'bg-primary text-black border-primary' : 'bg-white/5 text-white border-white/10 hover:bg-white/10'}`;
      };
      chip.textContent = p.label;
      chip.onclick = () => {
        const idx = state.selectedPlatforms.indexOf(p.id);
        if (idx >= 0) state.selectedPlatforms.splice(idx, 1);
        else state.selectedPlatforms.push(p.id);
        paint();
        updateGenerateLabel();
      };
      paint();
      platformRow.appendChild(chip);
    });
    if (!assetSection.querySelector('[data-selected-count]')) {
      const count = document.createElement('div');
      count.dataset.selectedCount = '';
      count.className = 'text-xs text-muted mb-4';
      platformRow.after(count);
    }
    updateGenerateLabel();
  }

  function renderAssetStatus() {
    assetStatusRow.innerHTML = '';
    Object.entries(state.assetStatus).forEach(([platformId, status]) => {
      const row = document.createElement('div');
      row.className = 'flex items-center gap-3 text-xs';
      const statusColors = { running: 'text-yellow-400', done: 'text-green-400', error: 'text-red-400', queued: 'text-muted' };
      const statusIcons = { running: '⏳', done: '✅', error: '❌', queued: '○' };
      row.innerHTML = `
        <span class="font-bold text-white w-32">${status.label}</span>
        <span class="${statusColors[status.status] || 'text-muted'}">${statusIcons[status.status] || '○'} ${status.status}</span>
        ${status.error ? `<span class="text-red-400 truncate">${escapeHtml(status.error)}</span>` : ''}
      `;
      assetStatusRow.appendChild(row);
    });
  }

  function renderAssets() {
    assetGrid.innerHTML = '';
    state.assets.forEach(asset => {
      const card = document.createElement('div');
      card.className = 'bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-xl overflow-hidden';

      if (asset.imageUrl) {
        const img = createSafeImage(asset.imageUrl, asset.format, 'w-full h-40 object-cover');
        card.appendChild(img);
      }

      const body = document.createElement('div');
      body.className = 'p-4';
      body.innerHTML = `
        <div class="text-xs font-bold text-white mb-1">${escapeHtml(PLATFORMS.find((p) => p.id === asset.platform)?.label || asset.platform)}</div>
        <div class="text-xs text-secondary mb-2">${asset.format}</div>
        ${asset.headline ? `<div class="text-xs text-white font-bold mb-1">${escapeHtml(asset.headline)}</div>` : ''}
        ${asset.body ? `<div class="text-xs text-secondary mb-2">${escapeHtml(asset.body)}</div>` : ''}
        ${asset.cta ? `<div class="text-[10px] text-primary font-bold uppercase tracking-wider">${escapeHtml(asset.cta)}</div>` : ''}
      `;
      card.appendChild(body);

      const actions = document.createElement('div');
      actions.className = 'flex gap-2 px-4 pb-4';
      actions.innerHTML = `
        <button class="btn-secondary-modern flex-1" data-asset-edit="${escapeHtml(asset.id)}">Edit</button>
        <button class="btn-secondary-modern flex-1" data-asset-animate="${escapeHtml(asset.id)}">Animate</button>
      `;
      actions.querySelector('[data-asset-edit]').onclick = () => navigate('asset-edit', { id: asset.id, brandId: brand.id });
      actions.querySelector('[data-asset-animate]').onclick = () => {
        if (!asset.imageUrl) return showToast('This asset has no image to animate', 'error');
        try { sessionStorage.setItem('storyboard_animate_frame', JSON.stringify({ imageUrl: asset.imageUrl, sourceType: 'asset', sourceId: asset.id })); } catch { /* storage unavailable */ }
        navigate('animate');
      };
      card.appendChild(actions);
      assetGrid.appendChild(card);
    });
  }

  function render() {
    goalCards.forEach((c) => {
      const on = c.dataset.goal === state.goal;
      c.classList.toggle('border-primary', on);
      c.classList.toggle('border-white/10', !on);
      c.setAttribute('aria-pressed', String(on));
    });
    conceptSection.style.display = state.step === 'concepts' || state.step === 'assets' ? '' : 'none';
    assetSection.style.display = state.step === 'assets' ? '' : 'none';

    if (state.error) {
      errorBanner.className = 'mb-6 bg-red-900/30 border border-red-500/40 rounded-xl p-4';
      errorBanner.innerHTML = `
        <div class="text-xs font-bold text-red-400 mb-1">Error</div>
        <div class="text-xs text-red-300">${escapeHtml(state.error)}</div>
      `;
      errorBanner.classList.remove('hidden');
    } else {
      errorBanner.className = 'mb-6 hidden';
      errorBanner.innerHTML = '';
    }
  }

  render();

  return container;
}

function escapeHtml(text) {
  if (text == null) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
