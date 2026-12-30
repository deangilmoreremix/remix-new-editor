// src/components/PhotoStudioPage.js
import { createStudioVideoPagesButton } from './studio/studioVideoPagesButton.js';
// AI Photo Studio — 6 categories × 5 styles = 30 product-photography presets.
// Follows the exact pattern of existing studios (vanilla DOM + mountStudioChrome).

import { createStudioHeader } from '../lib/thumbnails.js';
import { mountStudioChrome } from '../lib/studioChrome.js';
import { listBrands, savePhotoshoot, listPhotoshoots, resolveBrandId, generateId } from '../lib/brandStore.js';
import { runPool, shortError } from '../lib/brandUiHelpers.js';
import { animateLink } from '../lib/brandLinks.js';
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
export const RESOLUTIONS = ['1k', '2k', '4k'];
export const DIRECTION_PLACEHOLDER = "Optional direction (e.g. 'autumn tones, single product, no humans')";
export const RESULTS_LIMIT = 24;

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
    category: PHOTO_CATEGORIES[0].id,
    cards: [], // Results: temporary "rendering…" cards first, then saved shots (newest first)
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
    muapiMode: false,
    selectedMuapiModel: null,
  };

  const root = document.createElement('div');
  root.className = 'w-full max-w-3xl mx-auto px-4 py-8 animate-fade-in-up';

  // ---- Header ----
  root.appendChild(createStudioHeader('photo-studio', 'Photo Studio', 'Product photography', 'mb-2'));

  const brandContext = document.createElement('p');
  brandContext.dataset.brandContext = '';
  brandContext.className = 'text-xs text-secondary mb-6';
  const paintBrandContext = () => {
    brandContext.textContent = selectedBrand ? `Brand context: ${selectedBrand.brandName || selectedBrand.url || 'Untitled Brand'}` : '';
    brandContext.hidden = !selectedBrand;
  };
  paintBrandContext();
  root.appendChild(brandContext);

  // ---- Upload + Brand Selector ----
  const uploadRow = document.createElement('div');
  uploadRow.className = 'flex flex-wrap items-center gap-3 mb-6';

  const picker = createUploadPicker({
    anchorContainer: container,
    acceptVideo: false,
    onSelect: ({ url }) => {
      state.productImageUrl = url;
      paintGenerate();
    },
    onClear: () => {
      state.productImageUrl = null;
      paintGenerate();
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
      paintBrandContext();
      loadSavedShots(); // Results follow the brand (or the shots made with none)
    };
    uploadRow.appendChild(brandSelect);
  }

  root.appendChild(uploadRow);

  // ---- User Direction ----
  const directionRow = document.createElement('div');
  directionRow.className = 'mb-6';
  const directionLabel = document.createElement('label');
  directionLabel.className = 'text-xs font-bold text-secondary uppercase tracking-wider block mb-2';
  directionLabel.textContent = 'Direction';
  directionRow.appendChild(directionLabel);
  const directionInput = document.createElement('textarea');
  directionInput.placeholder = DIRECTION_PLACEHOLDER;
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
  const resolutionBtns = document.createElement('div');
  resolutionBtns.className = 'flex gap-2';
  const paintResolution = () => {
    resolutionBtns.querySelectorAll('button').forEach((btn) => {
      const on = btn.dataset.resolution === state.resolution;
      btn.className = `px-4 py-2 rounded-xl text-xs font-bold transition-all border ${on ? 'bg-primary text-black border-primary' : 'bg-white/5 text-white border-white/10 hover:bg-white/10'}`;
      btn.setAttribute('aria-pressed', String(on));
    });
  };
  RESOLUTIONS.forEach((r) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.resolution = r;
    btn.textContent = r;
    btn.onclick = () => { state.resolution = r; paintResolution(); };
    resolutionBtns.appendChild(btn);
  });
  paintResolution();
  resolutionRow.appendChild(resolutionBtns);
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

  // ---- Style picker: category tabs, then multi-select cards. Selection is keyed "<category>/<styleId>" and
  // survives switching tabs. Nothing is preselected. ----
  const selectorRow = document.createElement('div');
  selectorRow.className = 'flex flex-col gap-3 mb-6';
  selectorRow.dataset.stylePicker = '';

  function renderSelectors() {
    selectorRow.innerHTML = '';
    const tabs = document.createElement('div');
    tabs.className = 'flex flex-wrap gap-2';
    PHOTO_CATEGORIES.forEach((category) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.dataset.photoCategory = category.id;
      const on = category.id === state.category;
      tab.className = `px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${on ? 'bg-primary text-black border-primary' : 'bg-white/5 text-white border-white/10 hover:bg-white/10'}`;
      tab.setAttribute('aria-pressed', String(on));
      tab.textContent = category.label;
      tab.onclick = () => { state.category = category.id; renderSelectors(); };
      tabs.appendChild(tab);
    });
    selectorRow.appendChild(tabs);

    const category = PHOTO_CATEGORIES.find((c) => c.id === state.category) || PHOTO_CATEGORIES[0];
    const keys = category.styles.map((st) => `${category.id}/${st.id}`);
    const allOn = keys.every((k) => state.selectedPresets.includes(k));
    const descRow = document.createElement('div');
    descRow.className = 'flex items-center justify-between';
    const desc = document.createElement('p');
    desc.className = 'text-xs text-muted';
    desc.textContent = category.description;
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
    descRow.append(desc, all);
    selectorRow.appendChild(descRow);

    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-2 md:grid-cols-3 gap-2';
    category.styles.forEach((st) => {
      const key = `${category.id}/${st.id}`;
      const on = state.selectedPresets.includes(key);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.photoPreset = key;
      btn.setAttribute('aria-pressed', String(on));
      btn.dataset.helpName = st.label; btn.dataset.helpText = st.prompt; // the style's own prompt is its tooltip
      btn.className = `text-left rounded-xl border p-3 transition-all flex flex-col gap-1 ${on ? 'bg-primary/15 border-primary' : 'bg-white/5 border-white/10 hover:bg-white/10'}`;
      const label = document.createElement('span');
      label.className = 'text-xs font-bold text-white';
      label.textContent = st.label;
      const prompt = document.createElement('span');
      prompt.className = 'text-[10px] text-muted';
      prompt.style.cssText = 'display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;';
      prompt.textContent = st.prompt;
      const aspect = document.createElement('span');
      aspect.className = 'text-[10px] text-secondary uppercase';
      aspect.textContent = st.aspect;
      btn.append(label, prompt, aspect);
      btn.onclick = () => {
        state.selectedPresets = on ? state.selectedPresets.filter((k) => k !== key) : [...state.selectedPresets, key];
        renderSelectors();
        paintGenerate();
      };
      grid.appendChild(btn);
    });
    selectorRow.appendChild(grid);
    paintGenerate();
  }
  root.appendChild(selectorRow);

  // ---- Generate Button ----
  const generateBtn = document.createElement('button');
  generateBtn.className = 'btn-primary-modern w-full mb-6';
  generateBtn.dataset.action = 'generate-shots';
  root.appendChild(generateBtn);

  function paintGenerate() {
    const n = state.selectedPresets.length;
    if (state.loading) generateBtn.textContent = 'Generating…';
    else if (!state.productImageUrl) generateBtn.textContent = 'Upload a product first';
    else generateBtn.textContent = n > 0 ? `Generate ${n} shot${n === 1 ? '' : 's'}` : 'Generate shots';
    generateBtn.disabled = state.loading || !state.productImageUrl || n === 0;
  }

  generateBtn.onclick = async () => {
    if (state.loading || !state.productImageUrl || state.selectedPresets.length === 0) return;
    state.loading = true;
    paintGenerate();

    const brandAtStart = selectedBrand;
    const pairs = state.selectedPresets
      .map((key) => key.split('/'))
      .filter(([cat, style]) => findStyle(cat, style))
      .map(([category, style]) => ({ category, style, tmpId: `tmp-${generateId()}` }));

    // A temporary "rendering…" card for each shot, newest first.
    pairs.forEach(({ category, style, tmpId }) => {
      const { category: categoryMeta, style: styleMeta } = findStyle(category, style);
      state.cards.unshift({ id: tmpId, status: 'running', styleLabel: styleMeta.label, category: categoryMeta.id, aspect: styleMeta.aspect });
    });
    renderResults();

    await runPool(pairs, CONCURRENCY, async ({ category, style, tmpId }) => {
      const { category: categoryMeta, style: styleMeta } = findStyle(category, style);
      const replace = (card) => {
        const i = state.cards.findIndex((c) => c.id === tmpId);
        if (i >= 0) state.cards[i] = card;
        renderResults();
      };
      try {
        let result;
        if (state.muapiMode && state.selectedMuapiModel) {
          const r = await muapi.generateI2I({
            model: state.selectedMuapiModel,
            image_url: state.productImageUrl,
            prompt: state.direction.trim() || undefined,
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
          result = {
            ...r,
            id: generateId(),
            imageUrl: r.url,
            productImageUrl: state.productImageUrl,
            styleLabel: styleMeta.label,
            category: categoryMeta.id,
            styleId: style,
            aspect: styleMeta.aspect,
            resolution: state.resolution,
          };
        } else {
          // Open-Pomelli's photo studio (nano-banana-2-edit), client-side.
          result = await generateProductPhoto({
            productImageUrl: state.productImageUrl,
            logoUrl: brandAtStart?.logoUrl || null,
            brand: brandAtStart,
            category,
            style,
            direction: state.direction.trim(),
            resolution: state.resolution,
          });
          result.styleLabel = result.styleLabel || styleMeta.label;
        }
        if (!result.imageUrl) throw new Error('No image returned');
        result.categoryLabel = categoryMeta.label;
        result.category = categoryMeta.id; // the raw category id, like upstream
        result.direction = state.direction.trim() || null;
        const saved = savePhotoshoot({ ...result, brandId: brandAtStart?.id || null });
        saveGeneration({
          studio: 'image',
          type: 'image',
          url: saved.imageUrl,
          prompt: result.direction || '',
          model: state.muapiMode ? state.selectedMuapiModel : 'brandApi/photo-studio',
          parameters: { category: categoryMeta.label, styleId: style, resolution: state.resolution, muapiMode: state.muapiMode },
        });
        // A brand switch mid-batch must not put another scope's shot into the gallery.
        if ((selectedBrand?.id || null) === (brandAtStart?.id || null)) replace(saved);
        else {
          state.cards = state.cards.filter((c) => c.id !== tmpId);
          renderResults();
        }
      } catch (err) {
        replace({ id: tmpId, status: 'error', styleLabel: styleMeta.label, category: categoryMeta.id, aspect: styleMeta.aspect, error: shortError(err, 100) });
      }
    });

    state.selectedPresets = []; // the batch is done: start the next one clean
    state.loading = false;
    renderSelectors();
    renderResults();
  };

  const pagesRow = document.createElement('div');
  pagesRow.className = 'mb-6 flex';
  pagesRow.appendChild(createStudioVideoPagesButton({ studioId: 'photo-studio', getResult: () => state.cards.find((c) => c.imageUrl)?.imageUrl || '', getAsset: () => ({ type: 'image' }) }));
  root.appendChild(pagesRow);

  // ---- Results (this brand's shots, or the shots made with no brand) ----
  const resultSection = document.createElement('div');
  resultSection.className = 'mb-8';
  resultSection.id = 'photo-result';
  resultSection.dataset.photoHistory = '';
  root.appendChild(resultSection);

  container.appendChild(root);

  function loadSavedShots() {
    const saved = listPhotoshoots(selectedBrand?.id || null).filter((p) => p.imageUrl).slice(0, RESULTS_LIMIT);
    state.cards = [...state.cards.filter((c) => c.status === 'running'), ...saved];
    renderResults();
  }

  function renderResults() {
    resultSection.innerHTML = '';
    const label = document.createElement('div');
    label.className = 'text-xs font-bold text-secondary uppercase tracking-wider mb-3';
    label.textContent = 'Results';
    resultSection.appendChild(label);

    if (state.cards.length === 0) {
      const empty = document.createElement('p');
      empty.dataset.photoEmpty = '';
      empty.className = 'text-sm text-muted';
      empty.textContent = 'No shots yet. Upload a product and pick a style.';
      resultSection.appendChild(empty);
      return;
    }
    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3';
    state.cards.forEach((shot) => {
      const card = document.createElement('div');
      card.dataset.photoshootId = shot.id;
      card.className = 'bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-xl overflow-hidden';
      if (shot.status === 'running' || shot.status === 'error') {
        const box = document.createElement('div');
        box.className = `aspect-square flex items-center justify-center text-[10px] ${shot.status === 'error' ? 'text-red-400' : 'text-yellow-400'}`;
        box.textContent = shot.status === 'error' ? 'error' : 'rendering…';
        card.appendChild(box);
      } else {
        const open = document.createElement('a');
        open.href = shot.imageUrl;
        open.target = '_blank';
        open.rel = 'noreferrer noopener';
        open.dataset.photoOpen = '';
        open.appendChild(createSafeImage(shot.imageUrl, shot.styleLabel || 'Product photo', 'w-full aspect-square object-cover'));
        card.appendChild(open);
      }
      const meta = document.createElement('div');
      meta.className = 'p-2 flex flex-col gap-1';
      const name = document.createElement('div');
      name.className = 'text-[11px] font-bold text-white truncate';
      name.textContent = shot.styleLabel || shot.styleId || 'Photo';
      const cat = document.createElement('div');
      cat.className = 'text-[10px] text-muted';
      cat.textContent = shot.categoryId || shot.category || '';
      meta.append(name, cat);
      if (shot.status === 'error') {
        const err = document.createElement('div');
        err.className = 'text-[10px] text-red-400 break-words';
        err.textContent = shot.error || '';
        meta.appendChild(err);
      } else if (shot.imageUrl) {
        const actions = document.createElement('div');
        actions.className = 'flex flex-wrap items-center gap-2 pt-1';
        actions.appendChild(animateLink(
          { image: shot.imageUrl, sourceType: 'photoshoot', sourceId: shot.id, brandId: selectedBrand?.id },
          { className: 'text-[10px] font-bold text-primary hover:underline', text: 'Animate →' },
        ));
        const dl = document.createElement('a');
        dl.href = shot.imageUrl;
        dl.download = '';
        dl.className = 'text-[10px] text-secondary hover:text-white';
        dl.textContent = 'Download';
        const personalize = document.createElement('button');
        personalize.type = 'button';
        personalize.dataset.photoPersonalize = '';
        personalize.setAttribute('aria-haspopup', 'dialog');
        personalize.className = 'text-[10px] text-secondary hover:text-white';
        personalize.textContent = 'Personalize';
        personalize.addEventListener('click', async () => {
          const { openPersonalization } = await import('../features/personalization/mount.jsx');
          openPersonalization({
            studioId: 'photo-studio',
            studioName: 'Photo Studio',
            mediaUrl: shot.imageUrl,
            mediaType: 'image',
            aspectRatio: shot.aspect || '1:1',
            prompt: shot.direction || state.direction || '',
            title: shot.styleLabel || 'Product photo',
            trigger: personalize,
          });
        });
        actions.append(dl, personalize);
        meta.appendChild(actions);
      }
      card.appendChild(meta);
      grid.appendChild(card);
    });
    resultSection.appendChild(grid);
  }

  renderSelectors();
  loadSavedShots();

  return container;
}
