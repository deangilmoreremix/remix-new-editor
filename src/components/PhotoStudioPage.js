// src/components/PhotoStudioPage.js
import { createStudioVideoPagesButton } from './studio/studioVideoPagesButton.js';
// AI Photo Studio — 6 categories × 5 styles = 30 product-photography presets.
// Follows the exact pattern of existing studios (vanilla DOM + mountStudioChrome).

import { createStudioHeader } from '../lib/thumbnails.js';
import { mountStudioChrome } from '../lib/studioChrome.js';
import { listBrands, savePhotoshoot, listPhotoshoots, resolveBrandId } from '../lib/brandStore.js';
import { navigate } from '../lib/brandNavigation.js';
import { PHOTO_CATEGORIES, findStyle, generateProductPhoto } from '../lib/photoStudio.js';
import { createUploadPicker } from './UploadPicker.js';
import { createSafeImage } from '../lib/security.js';
import { showToast, createLoadingOverlay } from '../lib/loading.js';
import { muapi } from '../lib/muapi.js';
import { videoSettings } from '../lib/videoSettings.js';
import { saveGeneration } from '../lib/generationHistory.js';
import { i2iModels, v2vModels } from '../lib/models.js';

const CONCURRENCY = 2;
const RESOLUTIONS = ['1k', '2k', '4k'];

export function PhotoStudioPage() {
  const container = document.createElement('div');
  container.className = 'w-full h-full overflow-y-auto bg-app-bg custom-scrollbar';
  mountStudioChrome(container, { currentRoute: 'photo-studio' });

  const brands = listBrands();
  // ?brandId= (from Brand DNA) or the last-used brand picks the initial brand; the dropdown can change it.
  let selectedBrand = brands.find((b) => b.id === resolveBrandId()) || brands[0] || null;

  // ---- State ----
  const state = {
    productImageUrl: null,
    logoUrl: selectedBrand?.logoUrl || null,
    // Preset keys as 'categoryId/styleId' (6 categories × 5 styles = 30 presets).
    selectedPresets: [],
    resolution: '2k',
    direction: '',
    negativePrompt: '',
    seed: undefined,
    steps: undefined,
    guidanceScale: undefined,
    denoiseStrength: undefined,
    cfgScale: undefined,
    promptExtend: false,
    style: '',
    strength: undefined,
    thumbnailUrl: null,
    loading: false,
    results: [],
    errors: [],
    muapiMode: false,
    selectedMuapiModel: null,
  };

  const root = document.createElement('div');
  root.className = 'w-full max-w-3xl mx-auto px-4 py-8 animate-fade-in-up';

  // ---- Header ----
  root.appendChild(createStudioHeader('photo-studio', 'Photo Studio', 'AI product photography with brand-aware styling.', 'mb-6'));

  // ---- Upload + Brand Selector ----
  const uploadRow = document.createElement('div');
  uploadRow.className = 'flex flex-wrap items-center gap-3 mb-6';

  const picker = createUploadPicker({
    anchorContainer: container,
    acceptVideo: false,
    onSelect: ({ url }) => {
      state.productImageUrl = url;
      render();
    },
    onClear: () => {
      state.productImageUrl = null;
      render();
    },
  });
  uploadRow.appendChild(picker.trigger);
  uploadRow.appendChild(picker.panel);

  if (brands.length > 0) {
    const brandSelect = document.createElement('select');
    brandSelect.className = 'bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-white text-xs focus:outline-none appearance-none cursor-pointer';
    brandSelect.dataset.help = 'photo brand';
    const none = document.createElement('option');
    none.value = '';
    none.textContent = 'No brand logo';
    brandSelect.appendChild(none);
    brands.forEach((b) => {
      const o = document.createElement('option');
      o.value = b.id;
      o.textContent = b.brandName; // scraped text: set as text, not markup
      o.selected = b.id === selectedBrand?.id;
      brandSelect.appendChild(o);
    });
    brandSelect.onchange = () => {
      const b = brands.find(x => x.id === brandSelect.value);
      selectedBrand = b || null; // generation and saved photoshoots follow the dropdown
      state.logoUrl = b?.logoUrl || null;
      renderHistory();
    };
    uploadRow.appendChild(brandSelect);
  }

  root.appendChild(uploadRow);

  // ---- User Direction ----
  const directionRow = document.createElement('div');
  directionRow.className = 'mb-6';
  const directionLabel = document.createElement('label');
  directionLabel.className = 'text-xs font-bold text-secondary uppercase tracking-wider block mb-2';
  directionLabel.textContent = 'Direction (optional)';
  directionRow.appendChild(directionLabel);
  const directionInput = document.createElement('textarea');
  directionInput.placeholder = 'Describe the look, mood, or specific details...';
  directionInput.value = state.direction;
  directionInput.rows = 2;
  directionInput.className = 'w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder:text-muted focus:outline-none focus:border-primary/50 transition-colors resize-none';
  directionInput.oninput = () => { state.direction = directionInput.value; };
  directionRow.appendChild(directionInput);
  root.appendChild(directionRow);

  // ---- Resolution ----
  const resolutionRow = document.createElement('div');
  resolutionRow.className = 'mb-6';
  const resolutionLabel = document.createElement('label');
  resolutionLabel.className = 'text-xs font-bold text-secondary uppercase tracking-wider block mb-2';
  resolutionLabel.textContent = 'Resolution';
  resolutionRow.appendChild(resolutionLabel);
  const resolutionSelect = document.createElement('select');
  resolutionSelect.className = 'bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-white text-xs focus:outline-none appearance-none cursor-pointer';
  RESOLUTIONS.map(r => `<option value="${r}" ${r === '2k' ? 'selected' : ''}>${r}</option>`).join('');
  resolutionSelect.innerHTML = RESOLUTIONS.map(r => `<option value="${r}" ${r === '2k' ? 'selected' : ''}>${r}</option>`).join('');
  resolutionSelect.onchange = () => { state.resolution = resolutionSelect.value; };
  resolutionRow.appendChild(resolutionSelect);
  root.appendChild(resolutionRow);

  // ---- MuAPI Mode + Model Selector ----
  const muapiRow = document.createElement('div');
  muapiRow.className = 'mb-6';

  const muapiModeRow = document.createElement('div');
  muapiModeRow.className = 'flex items-center gap-3 mb-3';
  const muapiLabel = document.createElement('label');
  muapiLabel.className = 'text-xs font-bold text-secondary uppercase tracking-wider';
  muapiLabel.textContent = 'Generation Mode';
  muapiModeRow.appendChild(muapiLabel);

  const modeToggle = document.createElement('button');
  modeToggle.dataset.help = 'photo generation mode';
  modeToggle.type = 'button';
  modeToggle.className = `px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${state.muapiMode ? 'bg-primary text-black border-primary' : 'bg-white/5 text-white border-white/10 hover:bg-white/10'}`;
  modeToggle.textContent = state.muapiMode ? 'Direct MuAPI' : 'Brand API';
  modeToggle.onclick = () => {
    state.muapiMode = !state.muapiMode;
    if (!state.muapiMode) state.selectedMuapiModel = null;
    modeToggle.className = `px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${state.muapiMode ? 'bg-primary text-black border-primary' : 'bg-white/5 text-white border-white/10 hover:bg-white/10'}`;
    modeToggle.textContent = state.muapiMode ? 'Direct MuAPI' : 'Brand API';
    renderMuapiModelSelector();
  };
  muapiModeRow.appendChild(modeToggle);
  muapiRow.appendChild(muapiModeRow);

  const muapiModelWrapper = document.createElement('div');
  muapiModelWrapper.className = 'hidden';
  muapiRow.appendChild(muapiModelWrapper);

  root.appendChild(muapiRow);

  // ---- Advanced MuAPI Controls ----
  const advancedMuapiRow = document.createElement('div');
  advancedMuapiRow.className = 'mb-6 hidden';
  advancedMuapiRow.id = 'photo-advanced-muapi';
  muapiRow.appendChild(advancedMuapiRow);

  // What the picked model declares: only those advanced settings are offered and sent.
  const muapiInputs = () => [...i2iModels, ...v2vModels].find((m) => m.id === state.selectedMuapiModel)?.inputs || {};
  const declaredSetting = (key, value) => (key in muapiInputs() && value !== '' ? value : undefined);

  function renderAdvancedMuapiControls() {
    advancedMuapiRow.innerHTML = '';
    if (!state.muapiMode) {
      advancedMuapiRow.classList.add('hidden');
      return;
    }
    advancedMuapiRow.classList.remove('hidden');

    const card = document.createElement('div');
    card.className = 'bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-xl p-4 flex flex-col gap-3';

    const addField = (label, type, value, onChange, placeholder) => {
      const row = document.createElement('div');
      row.className = 'flex flex-col gap-1';
      const lbl = document.createElement('label');
      lbl.className = 'text-[10px] font-bold text-secondary uppercase tracking-wider';
      lbl.textContent = label;
      row.appendChild(lbl);
      const input = document.createElement('input');
      input.type = type;
      input.value = value || '';
      input.placeholder = placeholder || '';
      input.className = 'w-full bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-white text-xs focus:outline-none focus:border-primary/50';
      input.oninput = (e) => {
        const v = e.target.value;
        onChange(v === '' ? undefined : (type === 'number' ? parseFloat(v) : v));
      };
      row.appendChild(input);
      card.appendChild(row);
    };

    if ('negative_prompt' in muapiInputs()) addField('Negative Prompt', 'text', state.negativePrompt, (v) => { state.negativePrompt = v; }, 'Things to avoid...');
    if ('seed' in muapiInputs()) addField('Seed', 'number', state.seed, (v) => { state.seed = v; }, '-1 for random');
    if ('steps' in muapiInputs()) addField('Steps', 'number', state.steps, (v) => { state.steps = v; }, '20');
    if ('guidance_scale' in muapiInputs()) addField('Guidance Scale', 'number', state.guidanceScale, (v) => { state.guidanceScale = v; }, '7.5');
    if ('denoise_strength' in muapiInputs()) addField('Denoise Strength', 'number', state.denoiseStrength, (v) => { state.denoiseStrength = v; }, '0.7');
    if ('cfg_scale' in muapiInputs()) addField('CFG Scale', 'number', state.cfgScale, (v) => { state.cfgScale = v; }, '0.5');
    if ('style' in muapiInputs()) addField('Style', 'text', state.style, (v) => { state.style = v; }, 'e.g. photorealistic');
    if ('strength' in muapiInputs()) addField('Strength', 'number', state.strength, (v) => { state.strength = v; }, '0.6');

    const extendRow = document.createElement('div');
    extendRow.className = 'flex items-center gap-2';
    const extendLabel = document.createElement('label');
    extendLabel.className = 'text-[10px] font-bold text-secondary uppercase tracking-wider';
    extendLabel.textContent = 'Prompt Extend';
    const extendCheckbox = document.createElement('input');
    extendCheckbox.type = 'checkbox';
    extendCheckbox.checked = state.promptExtend;
    extendCheckbox.className = 'accent-primary';
    extendCheckbox.onchange = (e) => { state.promptExtend = e.target.checked; };
    extendRow.appendChild(extendLabel);
    extendRow.appendChild(extendCheckbox);
    if ('prompt_extend' in muapiInputs()) card.appendChild(extendRow);

    advancedMuapiRow.appendChild(card);
  }

  // Update advanced controls visibility when mode changes
  const origModeToggleOnClick = modeToggle.onclick;
  modeToggle.onclick = () => {
    state.muapiMode = !state.muapiMode;
    if (!state.muapiMode) state.selectedMuapiModel = null;
    modeToggle.className = `px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${state.muapiMode ? 'bg-primary text-black border-primary' : 'bg-white/5 text-white border-white/10 hover:bg-white/10'}`;
    modeToggle.textContent = state.muapiMode ? 'Direct MuAPI' : 'Brand API';
    renderMuapiModelSelector();
    renderAdvancedMuapiControls();
  };

  root.appendChild(muapiRow);

  function renderMuapiModelSelector() {
    muapiModelWrapper.innerHTML = '';
    if (!state.muapiMode) {
      muapiModelWrapper.className = 'hidden';
      return;
    }
    muapiModelWrapper.className = 'mb-4';

    const lbl = document.createElement('label');
    lbl.className = 'text-xs font-bold text-secondary uppercase tracking-wider block mb-2';
    lbl.textContent = 'MuAPI Model (I2I)';
    muapiModelWrapper.appendChild(lbl);

    const select = document.createElement('select');
    select.className = 'w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-white text-xs focus:outline-none appearance-none cursor-pointer';
    const seen = new Set();
    const editModels = [...i2iModels, ...v2vModels].filter(m => {
      if (seen.has(m.id)) return false;
      seen.add(m.id);
      return m.imageField === 'images_list' && m.hasPrompt;
    });
    select.innerHTML = '<option value="">Select a model...</option>' +
      editModels
        .map(m => `<option value="${m.id}" ${m.id === state.selectedMuapiModel ? 'selected' : ''}>${m.name}</option>`)
        .join('');
    select.onchange = () => { state.selectedMuapiModel = select.value || null; renderAdvancedMuapiControls(); };
    muapiModelWrapper.appendChild(select);
  }

  // ---- Preset picker: 6 categories, each with its own 5 styles ----
  const selectorRow = document.createElement('div');
  selectorRow.className = 'flex flex-col gap-4 mb-6';

  const createPresetPicker = () => {
    const wrapper = document.createElement('div');
    wrapper.className = 'flex flex-col gap-4';
    PHOTO_CATEGORIES.forEach((category) => {
      const keys = category.styles.map((st) => `${category.id}/${st.id}`);
      const allOn = keys.every((k) => state.selectedPresets.includes(k));
      const group = document.createElement('div');
      group.dataset.photoCategory = category.id;

      const head = document.createElement('div');
      head.className = 'flex items-center justify-between mb-2';
      const title = document.createElement('div');
      title.innerHTML = `<div class="text-xs font-bold text-secondary uppercase tracking-wider">${category.label}</div><div class="text-[10px] text-muted">${category.description}</div>`;
      const all = document.createElement('button');
      all.type = 'button';
      all.className = 'text-[10px] font-bold text-primary hover:underline';
      all.textContent = allOn ? 'Clear' : 'Select all';
      all.dataset.help = 'photo select all';
      all.onclick = () => {
        state.selectedPresets = allOn
          ? state.selectedPresets.filter((k) => !keys.includes(k))
          : [...new Set([...state.selectedPresets, ...keys])];
        renderSelectors();
      };
      head.appendChild(title);
      head.appendChild(all);
      group.appendChild(head);

      const grid = document.createElement('div');
      grid.className = 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2';
      category.styles.forEach((st) => {
        const key = `${category.id}/${st.id}`;
        const on = state.selectedPresets.includes(key);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.photoPreset = key;
        btn.title = st.prompt;
        btn.dataset.helpName = st.label; btn.dataset.helpText = st.prompt; // the style's own prompt is its tooltip
        btn.className = `px-3 py-2 rounded-xl text-xs font-bold transition-all border ${on ? 'bg-primary text-black border-primary' : 'bg-white/5 text-white border-white/10 hover:bg-white/10'}`;
        btn.textContent = `${st.label} · ${st.aspect}`;
        btn.onclick = () => {
          state.selectedPresets = on ? state.selectedPresets.filter((k) => k !== key) : [...state.selectedPresets, key];
          renderSelectors();
        };
        grid.appendChild(btn);
      });
      group.appendChild(grid);
      wrapper.appendChild(group);
    });
    return wrapper;
  };

  selectorRow.appendChild(createPresetPicker());
  root.appendChild(selectorRow);

  // ---- Generate Button ----
  const generateBtn = document.createElement('button');
  generateBtn.className = 'btn-primary-modern w-full mb-6';
  generateBtn.textContent = 'Generate Product Photos';
  generateBtn.onclick = async () => {
    if (!state.productImageUrl) {
      showToast('Please upload a product image first', 'error');
      return;
    }
    if (state.selectedPresets.length === 0) {
      showToast('Please select at least one photo style', 'error');
      return;
    }

    state.loading = true;
    state.error = null;
    state.results = [];
    state.errors = [];
    generateBtn.disabled = true;
    generateBtn.textContent = 'Generating…';

    const overlay = createLoadingOverlay('Generating product photos...');
    container.appendChild(overlay);

    const selectedPairs = state.selectedPresets
      .map((key) => key.split('/'))
      .filter(([cat, style]) => findStyle(cat, style))
      .map(([category, style]) => ({ category, style }));

    try {
      const queue = [...selectedPairs];
      while (queue.length > 0) {
        const batch = queue.splice(0, CONCURRENCY);
        const batchResults = await Promise.allSettled(
          batch.map(async ({ category, style }) => {
            const { category: categoryMeta, style: styleMeta } = findStyle(category, style);

            if (state.muapiMode && state.selectedMuapiModel) {
              const result = await muapi.generateI2I({
                model: state.selectedMuapiModel,
                image_url: state.productImageUrl,
                prompt: state.direction || undefined,
                negative_prompt: declaredSetting('negative_prompt', state.negativePrompt),
                seed: declaredSetting('seed', state.seed),
                steps: declaredSetting('steps', state.steps),
                guidance_scale: declaredSetting('guidance_scale', state.guidanceScale),
                denoise_strength: declaredSetting('denoise_strength', state.denoiseStrength),
                cfg_scale: declaredSetting('cfg_scale', state.cfgScale),
                prompt_extend: declaredSetting('prompt_extend', state.promptExtend || undefined),
                style: declaredSetting('style', state.style),
                strength: declaredSetting('strength', state.strength),
                // Spelled the way the model lists it (2K, not 2k); left out if it has none.
                resolution: videoSettings({ inputs: muapiInputs() }, { resolution: state.resolution }).resolution,
                thumbnail_url: state.thumbnailUrl || undefined,
                studioType: 'image',
              });

              return {
                ...result,
                imageUrl: result.url,
                styleLabel: styleMeta.label,
                category: categoryMeta.label,
                styleId: style,
                categoryId: category,
                direction: state.direction,
                resolution: state.resolution,
                aspect: '1:1',
                format: 'png',
              };
            }

            // Open-Pomelli's photo studio (nano-banana-2-edit), client-side.
            const result = await generateProductPhoto({
              productImageUrl: state.productImageUrl,
              logoUrl: state.logoUrl || null,
              brand: selectedBrand,
              category,
              style,
              direction: state.direction || '',
              resolution: state.resolution,
            });

            if (state.direction) {
              result.direction = state.direction;
            }
            result.styleLabel = result.styleLabel || styleMeta.label;
            result.category = result.category || categoryMeta.label;

            return result;
          })
        );

        for (const r of batchResults) {
          if (r.status === 'fulfilled') {
            const result = r.value;
            state.results.push(result);
            if (selectedBrand && result.imageUrl) {
              savePhotoshoot({
                ...result,
                brandId: selectedBrand.id,
              });
            }
            if (result.imageUrl) {
              saveGeneration({
                studio: 'image',
                type: 'image',
                url: result.imageUrl,
                prompt: state.direction || result.direction || '',
                model: state.muapiMode ? state.selectedMuapiModel : 'brandApi/photo-studio',
                parameters: {
                  category: result.category,
                  styleId: result.styleId,
                  resolution: state.resolution,
                  muapiMode: state.muapiMode,
                },
              });
            }
          } else {
            state.errors.push(String(r.reason));
          }
        }
      }

      renderResults();
      if (state.results.length > 0) {
        showToast(`Generated ${state.results.length} photos`, 'success');
      }
      if (state.errors.length > 0) {
        showToast(`${state.errors.length} photo(s) failed`, 'error');
      }
    } catch (err) {
      state.error = String(err);
      showToast(state.error, 'error');
    } finally {
      state.loading = false;
      generateBtn.disabled = false;
      generateBtn.textContent = 'Generate Product Photos';
      overlay.remove();
    }
  };
  root.appendChild(generateBtn);
  const pagesRow = document.createElement('div');
  pagesRow.className = 'mb-6 flex';
  pagesRow.appendChild(createStudioVideoPagesButton({ studioId: 'photo-studio', getResult: () => state.results.at(-1)?.imageUrl || '', getAsset: () => ({ type: 'image' }) }));
  root.appendChild(pagesRow);

  // ---- Results ----
  const resultSection = document.createElement('div');
  resultSection.className = 'mb-8';
  resultSection.id = 'photo-result';
  root.appendChild(resultSection);

  // ---- Recent photoshoots for the selected brand (what the brand has made before) ----
  const historySection = document.createElement('div');
  historySection.className = 'mb-8';
  historySection.dataset.photoHistory = '';
  root.appendChild(historySection);

  container.appendChild(root);
  renderHistory();

  function renderSelectors() {
    selectorRow.innerHTML = '';
    selectorRow.appendChild(createPresetPicker());
  }

  // Animate Studio reads this key on load and clears it. A plain /animate href would reload the SPA at the root.
  function animateFrom(imageUrl, source = {}) {
    if (!imageUrl) return;
    try { sessionStorage.setItem('storyboard_animate_frame', JSON.stringify({ imageUrl, ...source })); } catch { /* storage unavailable */ }
    navigate('animate', selectedBrand ? { brandId: selectedBrand.id } : {});
  }

  function renderHistory() {
    historySection.innerHTML = '';
    const shown = new Set(state.results.map((r) => r.id));
    const past = selectedBrand ? listPhotoshoots(selectedBrand.id).filter((p) => p.imageUrl && !shown.has(p.id)).slice(0, 12) : [];
    if (past.length === 0) return;
    const title = document.createElement('div');
    title.className = 'text-xs font-bold text-secondary uppercase tracking-wider mb-3';
    title.textContent = 'Recent photoshoots';
    historySection.appendChild(title);
    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3';
    past.forEach((p) => {
      const card = document.createElement('div');
      card.dataset.photoshootId = p.id;
      card.className = 'bg-[#111]/90 border border-white/10 rounded-xl overflow-hidden';
      card.appendChild(createSafeImage(p.imageUrl, p.styleLabel || 'Photoshoot', 'w-full h-32 object-cover'));
      const body = document.createElement('div');
      body.className = 'p-2 flex flex-col gap-1';
      const label = document.createElement('div');
      label.className = 'text-[10px] font-bold text-white truncate';
      label.textContent = `${p.styleLabel || p.styleId || 'Photo'}${p.aspect ? ` · ${p.aspect}` : ''}`;
      const actions = document.createElement('div');
      actions.className = 'flex gap-1';
      const open = document.createElement('a');
      open.href = p.imageUrl;
      open.target = '_blank';
      open.rel = 'noreferrer noopener';
      open.className = 'btn-secondary-modern text-[10px] flex-1 text-center';
      open.textContent = 'Open';
      const anim = document.createElement('button');
      anim.type = 'button';
      anim.className = 'btn-secondary-modern text-[10px] flex-1';
      anim.textContent = 'Animate';
      anim.onclick = () => animateFrom(p.imageUrl, { sourceType: 'photoshoot', sourceId: p.id });
      actions.appendChild(open);
      actions.appendChild(anim);
      body.appendChild(label);
      body.appendChild(actions);
      card.appendChild(body);
      grid.appendChild(card);
    });
    historySection.appendChild(grid);
  }

  function renderResults() {
    resultSection.innerHTML = '';
    renderHistory();

    state.results.forEach((result, idx) => {
      const card = document.createElement('div');
      card.className = 'bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-2xl overflow-hidden mb-4';

      if (result.imageUrl) {
        const img = createSafeImage(result.imageUrl, 'Generated product photo', 'w-full h-64 md:h-80 object-cover');
        card.appendChild(img);
      }

      const meta = document.createElement('div');
      meta.className = 'p-4 flex items-center justify-between';
      meta.innerHTML = `
        <div>
          <div class="text-xs font-bold text-white">${escapeHtml(result.styleLabel || result.styleId)} · ${escapeHtml(result.category)}</div>
          <div class="text-[10px] text-muted uppercase tracking-wider">${escapeHtml(result.aspect)} · ${escapeHtml(result.resolution || state.resolution)}</div>
        </div>
        <div class="flex gap-2">
          <a href="${escapeHtml(result.imageUrl)}" target="_blank" rel="noreferrer noopener" data-photo-open class="btn-secondary-modern text-xs">Open</a>
          <a href="${escapeHtml(result.imageUrl)}" download class="btn-secondary-modern text-xs">Download</a>
          <button type="button" data-photo-personalize class="btn-secondary-modern text-xs" aria-haspopup="dialog">Personalize</button>
          <button type="button" data-photo-animate class="btn-primary-modern text-xs">Animate →</button>
        </div>
      `;
      // Animate: hand the photo to Animate Studio (it reads this key on load and clears it).
      // A plain /animate href would reload the SPA at the root and never reach #/animate.
      const animateBtn = meta.querySelector('[data-photo-animate]');
      if (animateBtn) {
        animateBtn.addEventListener('click', () => animateFrom(result.imageUrl, { sourceType: 'photoshoot', sourceId: result.id }));
      }
      // Personalize (OpenHiggsBolt photo-studio page): this photo, 1:1.
      const personalizeBtn = meta.querySelector('[data-photo-personalize]');
      if (personalizeBtn && result.imageUrl) {
        personalizeBtn.addEventListener('click', async () => {
          const { openPersonalization } = await import('../features/personalization/mount.jsx');
          openPersonalization({
            studioId: 'photo-studio',
            studioName: 'Photo Studio',
            mediaUrl: result.imageUrl,
            mediaType: 'image',
            aspectRatio: result.aspect || '1:1',
            prompt: result.direction || state.direction || '',
            title: result.styleLabel || 'Product photo',
            trigger: personalizeBtn,
          });
        });
      } else if (personalizeBtn) {
        personalizeBtn.remove();
      }
      card.appendChild(meta);
      resultSection.appendChild(card);
    });

    state.errors.forEach((err, idx) => {
      const errorCard = document.createElement('div');
      errorCard.className = 'bg-red-900/20 border border-red-500/30 rounded-xl p-4 mb-4';
      errorCard.innerHTML = `
        <div class="text-xs font-bold text-red-400 mb-1">Error generating photo ${idx + 1}</div>
        <div class="text-xs text-red-300">${escapeHtml(err)}</div>
      `;
      resultSection.appendChild(errorCard);
    });
  }

  function render() {
    // No-op for now; state changes trigger direct updates
  }

  return container;
}

function escapeHtml(text) {
  if (text == null) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
