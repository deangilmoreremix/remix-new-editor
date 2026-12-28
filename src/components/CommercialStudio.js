import { muapi } from '../lib/muapi.js';
import { apiKeyManager } from '../lib/apiKeyManager.js';
import { saveGeneration } from '../lib/generationHistory.js';
import { mountStudioChrome } from '../lib/studioChrome.js';
import { AuthModal } from './AuthModal.js';
import { createUploadPicker } from './UploadPicker.js';
import { createInlineInstructions } from './InlineInstructions.js';
import { createStudioHeader } from '../lib/thumbnails.js';
import { requireEntitlement } from '../lib/clerkEntitlements.js';
import { openSocialPublish } from '../lib/socialPublishHelpers.js';
import { mountModelSelector, PROVIDER_LOGOS, invertLogos, getProviderStyle, positionModelSelectorDropdown, renderProviderLogoImg } from '../lib/modelSelectorUI.js';
import { createAdvancedControls } from '../lib/studioControls.js';
import { getExtendedModel } from '../lib/modelInputExtensions.js';
import { createActionRow, arrangeActionRow, createAdvancedPanel, createStudioActionBar } from './studio/actionRow.js';
import { createSegmented } from './studio/promptComposer.js';
import { createMarketingAdMode, validateAd, buildAdParams } from './studios/MarketingAdMode.js';
import { createPendingJobTracker } from '../lib/pendingJobs.js';
import { openPromptGallery } from '../lib/promptGalleryIntegration.js';
import { openRecipeModal } from '../lib/recipeIntegration.js';
import { showToast } from '../lib/loading.js';
import { addCaptionButton } from '../lib/editor/captionActions.js';
import { uploadFileToSupabase } from '../lib/uploadService.js';
import { createStudioVideoPagesButton } from './studio/studioVideoPagesButton.js';
import { getAssetsForStudio } from '../data/exampleGalleryAssets.js';
import ExampleGallery from './studios/ExampleGallery.js';

const SCENE_PRESETS = [
  'Studio white background', 'Luxury marble surface', 'Outdoor natural light',
  'Lifestyle kitchen counter', 'Neon tech showroom', 'Wooden table cozy',
  'Minimalist gradient', 'Beach sand and waves', 'Office desk setup',
];

const FORMAT_PRESETS = [
  { name: 'Ad Banner', ar: '16:9' },
  { name: 'Social Post', ar: '1:1' },
  { name: 'Story', ar: '9:16' },
  { name: 'Billboard', ar: '21:9' },
];

export async function CommercialStudio() {
  const container = document.createElement('div');
  container.className = 'w-full h-full flex flex-col items-center bg-app-bg overflow-y-auto p-6 md:p-10 relative';
  mountStudioChrome(container, { currentRoute: 'commercial' });

  let uploadedUrl = null;
  let uploadedType = null; // 'image' | 'video' as reported by the upload picker
  let selectedScene = SCENE_PRESETS[0];
  let selectedFormat = FORMAT_PRESETS[0];
  let selectedModel = 'ai-product-shot';
  let dynamicControls = null;
  let dynamicControlsContainer = null;
  let commercialPrompt = null;
  let _modelSelectorOutsideClickHandler = null;

  const header = document.createElement('div');
  header.className = 'animate-fade-in-up text-center w-full';
  header.appendChild(createStudioHeader('commercial', 'Product Shot Studio', 'Studio-quality product photos from a single image'));
  container.appendChild(header);

  const formCard = document.createElement('div');
  formCard.className = 'w-full bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-[1.5rem] md:rounded-[2.5rem] p-4 md:p-8 flex flex-col gap-5 shadow-3xl animate-fade-in-up';
  formCard.style.animationDelay = '0.15s';

  const modelLabel = document.createElement('label');
  modelLabel.className = 'text-xs font-bold text-secondary uppercase tracking-wider';
  modelLabel.textContent = 'Model';
  formCard.appendChild(modelLabel);

const COMMERCIAL_MODELS = [
    { id: 'ai-product-shot', name: 'Product Shot', provider: 'muapi', provider_name: 'MuAPI' },
    { id: 'ai-product-photography', name: 'Product Photography', provider: 'muapi', provider_name: 'MuAPI' },
  ];

  const modelWrapper = document.createElement('div');
  modelWrapper.className = 'flex flex-col items-center gap-2';

  const triggerBtn = document.createElement('button');
  triggerBtn.type = 'button';
  triggerBtn.dataset.tour = 'model'; // guided tours (src/lib/tours)
  triggerBtn.className = 'flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all border bg-white/5 text-secondary border-white/10 hover:bg-white/10';
  const updateTrigger = () => {
    const model = COMMERCIAL_MODELS.find(m => m.id === selectedModel) || COMMERCIAL_MODELS[0];
    const provider = model.provider || 'muapi';
    const logoUrl = PROVIDER_LOGOS[provider];
    if (logoUrl) {
      triggerBtn.innerHTML = `<div class="w-4 h-4 rounded flex items-center justify-center overflow-hidden bg-white/5 shrink-0">${renderProviderLogoImg(provider, '', 'w-full h-full object-contain', invertLogos.includes(provider) ? 'invert' : '')}</div><span class="truncate">${model.name}</span><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="text-muted shrink-0"><polyline points="6 9 12 15 18 9"/></svg>`;
    } else {
      const style = getProviderStyle(provider);
      triggerBtn.innerHTML = `<div class="w-4 h-4 bg-primary rounded flex items-center justify-center shadow-lg shadow-primary/20 shrink-0"><span class="text-[8px] font-black text-black">${style.text}</span></div><span class="truncate">${model.name}</span><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="text-muted shrink-0"><polyline points="6 9 12 15 18 9"/></svg>`;
    }
  };
  updateTrigger();

  const dropdown = document.createElement('div');
  dropdown.className = 'fixed z-[200] bg-card-bg border border-white/10 rounded-2xl shadow-3xl p-2 opacity-0 pointer-events-none transition-all duration-200 scale-95 origin-bottom';
  dropdown.style.width = 'calc(100vw - 2rem)';
  dropdown.style.maxWidth = '480px';
  dropdown.style.maxHeight = '70vh';
  dropdown.style.minHeight = '350px';

  const closeDropdown = () => {
    dropdown.classList.add('opacity-0', 'pointer-events-none', 'scale-95');
    dropdown.classList.remove('opacity-100', 'pointer-events-auto', 'scale-100');
    if (_modelSelectorOutsideClickHandler) {
      document.removeEventListener('click', _modelSelectorOutsideClickHandler);
      _modelSelectorOutsideClickHandler = null;
    }
  };

  const openDropdown = () => {
    dropdown.classList.remove('opacity-0', 'pointer-events-none', 'scale-95');
    dropdown.classList.add('opacity-100', 'pointer-events-auto', 'scale-100');

    positionModelSelectorDropdown(dropdown, triggerBtn, 6, container);

    if (!dropdown.dataset.populated) {
      dropdown.dataset.populated = 'true';
      mountModelSelector(dropdown, {
        models: COMMERCIAL_MODELS,
        selectedModelId: selectedModel,
        showProviderName: true,
        onSelectModel: (model) => {
          selectedModel = model.id;
          updateTrigger();
          buildDynamicControls();
          closeDropdown();
        },
      });
    }
    if (_modelSelectorOutsideClickHandler) {
      document.removeEventListener('click', _modelSelectorOutsideClickHandler);
      _modelSelectorOutsideClickHandler = null;
    }
    _modelSelectorOutsideClickHandler = (e) => {
      if (!dropdown.contains(e.target) && e.target !== triggerBtn) {
        closeDropdown();
      }
    };
    document.addEventListener('click', _modelSelectorOutsideClickHandler);
  };

  triggerBtn.onclick = (e) => {
    e.stopPropagation();
    if (dropdown.classList.contains('opacity-100')) {
      closeDropdown();
    } else {
      openDropdown();
    }
  };

  modelWrapper.appendChild(triggerBtn);
  modelWrapper.appendChild(dropdown);
  formCard.appendChild(modelWrapper);


  const uploadLabel = document.createElement('label');
  uploadLabel.className = 'text-xs font-bold text-secondary uppercase tracking-wider';
  uploadLabel.textContent = 'Product Media';
  formCard.appendChild(uploadLabel);

  const uploadRow = document.createElement('div');
  uploadRow.className = 'flex items-center gap-4';
  const picker = createUploadPicker({
    anchorContainer: container,
    onSelect: ({ url, type }) => { uploadedUrl = url; uploadedType = type || null; },
    onClear: () => { uploadedUrl = null; uploadedType = null; },
  });
  uploadRow.appendChild(picker.trigger);
  const uploadHint = document.createElement('span');
  uploadHint.className = 'text-sm text-muted';
  uploadHint.textContent = 'Upload product image or video';
  uploadRow.appendChild(uploadHint);
  formCard.appendChild(uploadRow);
  container.appendChild(picker.panel);

  const pexelsBtn = document.createElement('button');
  pexelsBtn.type = 'button';
  pexelsBtn.className = 'w-10 h-10 shrink-0 rounded-xl border transition-all flex items-center justify-center bg-white/5 border-white/10 hover:bg-white/10 hover:border-primary/40 group relative overflow-hidden';
  pexelsBtn.title = 'Browse stock photos from Pexels';
  pexelsBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-secondary group-hover:text-primary"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>';
  pexelsBtn.onclick = async () => {
    const { browsePexelsImages } = await import('../lib/studioPexels.js');
    browsePexelsImages({
      title: 'Select Reference Photo',
      studioName: 'Product Shot Studio',
      button: pexelsBtn,
      attribution: 'pexels-commercial-attribution',
      onRemove: () => picker.clear(),
      onSelect: (asset) => {
        uploadedUrl = asset.src?.large || asset.url || asset.original;
        uploadedType = 'image';
        const attrContainer = document.getElementById('pexels-commercial-attribution');
        if (attrContainer) {
          attrContainer.innerHTML = '';
          import('../lib/attributionChip.js').then(mod => mod.renderAttributionChip(asset, attrContainer));
        }
      }
    });
  };
  uploadRow.appendChild(pexelsBtn);
  const pexelsCommercialAttr = document.createElement('div');
  pexelsCommercialAttr.id = 'pexels-commercial-attribution';
  pexelsCommercialAttr.className = 'mt-1';
  uploadRow.appendChild(pexelsCommercialAttr);

  const sceneLabel = document.createElement('label');
  sceneLabel.className = 'text-xs font-bold text-secondary uppercase tracking-wider';
  sceneLabel.textContent = 'Scene Preset';
  formCard.appendChild(sceneLabel);

  const sceneGrid = document.createElement('div');
  sceneGrid.className = 'flex flex-wrap gap-2';
  sceneGrid.dataset.help = 'scene preset';
  SCENE_PRESETS.forEach(s => {
    const chip = document.createElement('button');
    chip.className = s === selectedScene
      ? 'px-3 py-1.5 rounded-full text-xs font-bold btn-secondary-modern transition-all'
      : 'px-3 py-1.5 rounded-full text-xs font-bold bg-white/5 text-secondary hover:bg-white/10 transition-all';
    chip.textContent = s;
    chip.onclick = () => {
      selectedScene = s;
      sceneGrid.querySelectorAll('button').forEach(b => {
        b.className = b.textContent === s
          ? 'px-3 py-1.5 rounded-full text-xs font-bold btn-secondary-modern transition-all'
          : 'px-3 py-1.5 rounded-full text-xs font-bold bg-white/5 text-secondary hover:bg-white/10 transition-all';
      });
    };
    sceneGrid.appendChild(chip);
  });
  formCard.appendChild(sceneGrid);

  const formatLabel = document.createElement('label');
  formatLabel.className = 'text-xs font-bold text-secondary uppercase tracking-wider';
  formatLabel.textContent = 'Output Format';
  formCard.appendChild(formatLabel);

  const formatRow = document.createElement('div');
  formatRow.className = 'flex gap-2 flex-wrap';
  formatRow.dataset.help = 'ad format';
  FORMAT_PRESETS.forEach(f => {
    const btn = document.createElement('button');
    btn.className = f.name === selectedFormat.name
      ? 'px-4 py-2 rounded-xl text-xs font-bold btn-secondary-modern transition-all'
      : 'px-4 py-2 rounded-xl text-xs font-bold bg-white/5 text-secondary hover:bg-white/10 border border-white/10 transition-all';
    btn.textContent = `${f.name} (${f.ar})`;
    btn.onclick = () => {
      selectedFormat = f;
      formatRow.querySelectorAll('button').forEach(b => {
        const isActive = b.textContent.includes(f.name);
        b.className = isActive
          ? 'px-4 py-2 rounded-xl text-xs font-bold btn-secondary-modern transition-all'
          : 'px-4 py-2 rounded-xl text-xs font-bold bg-white/5 text-secondary hover:bg-white/10 border border-white/10 transition-all';
      });
    };
    formatRow.appendChild(btn);
  });
  formCard.appendChild(formatRow);

  // Dynamic model-specific advanced controls
  dynamicControlsContainer = document.createElement('div');
  dynamicControlsContainer.className = 'flex flex-col gap-3';
  formCard.appendChild(dynamicControlsContainer);

  function buildDynamicControls() {
    if (!dynamicControlsContainer) return;
    if (dynamicControls) dynamicControls.destroy();
    dynamicControls = null; // a model with no settings must not send the previous ones
    const model = getExtendedModel(COMMERCIAL_MODELS.find(m => m.id === selectedModel) || COMMERCIAL_MODELS[0]);
    if (!model || !model.inputs || Object.keys(model.inputs).length === 0) {
      dynamicControlsContainer.classList.add('hidden');
      return;
    }
    dynamicControlsContainer.classList.remove('hidden');
    dynamicControls = createAdvancedControls({
      model,
      container: dynamicControlsContainer,
      exclude: new Set(['image_url', 'prompt', 'aspect_ratio']),
    });
  }
  buildDynamicControls();

  // ── Mode: product shot | ad video (upstream Marketing Studio) ──────────
  // Ad video sends the product (@image1), an optional avatar (@image2),
  // references and a format preset to Seedance 2 omni-reference.
  const adMode = createMarketingAdMode();
  const adScript = document.createElement('textarea');
  adScript.rows = 3;
  adScript.placeholder = 'Describe your ad script... Use @image1 for product, @image2 for avatar.';
  adScript.className = 'hidden w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-primary/50 resize-y';
  adScript.setAttribute('aria-label', 'Ad script');

  // Product shot mode: optional style notes, added to the scene description on
  // generate. Shows what a gallery template (or the Prompts menu) staged.
  const shotNotes = document.createElement('textarea');
  shotNotes.rows = 2;
  shotNotes.placeholder = 'Style notes (optional) — added to the scene description.';
  shotNotes.className = 'w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-primary/50 resize-y';
  shotNotes.setAttribute('aria-label', 'Style notes');
  shotNotes.addEventListener('input', () => { commercialPrompt = shotNotes.value.trim() ? shotNotes.value : null; });

  const shotOnly = [modelLabel, modelWrapper, sceneLabel, sceneGrid, formatLabel, formatRow];
  let mode = 'shot';
  const SHOT_LABEL = 'Generate Product Shot';
  const AD_LABEL = 'Generate Ad Video';
  const applyMode = (v) => {
    mode = v;
    shotOnly.forEach((el) => el.classList.toggle('hidden', v === 'ad'));
    adScript.classList.toggle('hidden', v !== 'ad');
    shotNotes.classList.toggle('hidden', v === 'ad');
    // The example gallery fills whichever prompt box is showing.
    const visible = v === 'ad' ? adScript : shotNotes;
    const hidden = v === 'ad' ? shotNotes : adScript;
    hidden.removeAttribute('data-studio-prompt');
    visible.setAttribute('data-studio-prompt', '');
    adMode.setActive(v === 'ad');
    picker.trigger.title = v === 'ad' ? 'Product image — shows up as @image1' : 'Upload product image or video';
    genBtn.textContent = v === 'ad' ? AD_LABEL : SHOT_LABEL;
    genBtn.setAttribute('aria-label', v === 'ad' ? 'Generate ad video' : 'Generate product shot');
    uploadHint.textContent = v === 'ad' ? 'Upload a product image' : 'Upload product image or video';
  };
  const modeToggle = createSegmented([{ value: 'shot', label: 'Product shot' }, { value: 'ad', label: 'Ad video' }], 'shot', applyMode);
  modeToggle.dataset.commercialMode = '';
  modeToggle.classList.add('self-start');
  formCard.insertBefore(modeToggle, formCard.firstChild);
  shotNotes.setAttribute('data-studio-prompt', '');
  formCard.appendChild(adScript);
  formCard.appendChild(shotNotes);
  formCard.appendChild(adMode.el);

  // Action row — unified Image Studio layout (Advanced)
  const actionRow = createActionRow();
  const advanced = createAdvancedPanel({ id: 'commercial-advanced-btn', elements: [dynamicControlsContainer] });
  let lastResult = { url: '', type: 'image' }; // the latest finished product shot or ad video, for the Video Pages button
  arrangeActionRow(actionRow, { advanced: advanced.button });
  actionRow.appendChild(createStudioVideoPagesButton({ studioId: 'commercial', getResult: () => lastResult.url, getAsset: () => ({ type: lastResult.type }) }));

  const genBtn = document.createElement('button');
 genBtn.type = 'button';
  genBtn.className = 'btn-primary-modern w-full px-[14px] py-2 min-h-[40px] text-[13px] font-bold rounded-2xl inline-flex items-center justify-center gap-1.5 transition-all mt-2';
  genBtn.textContent = 'Generate Product Shot';
  genBtn.setAttribute('aria-label', 'Generate product shot');
  formCard.appendChild(createStudioActionBar({ row: actionRow, generate: genBtn }));
  formCard.appendChild(advanced.panel);

  // Enhancement tools overflow menu (Recipes, Prompts)
  const enhanceMenu = document.createElement('div');
  enhanceMenu.className = 'overflow-menu shrink-0';
  enhanceMenu.innerHTML = `
    <button type="button" class="overflow-menu__trigger" data-tooltip="More tools" aria-label="More enhancement tools">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/></svg>
    </button>
    <div class="overflow-menu__panel">
      <button type="button" class="overflow-menu__item" data-enhance="recipe">📋 Recipes</button>
      <button type="button" class="overflow-menu__item" data-enhance="prompts">📚 Prompts</button>
    </div>
  `;
  const enhanceTrigger = enhanceMenu.querySelector('.overflow-menu__trigger');
  const enhancePanel = enhanceMenu.querySelector('.overflow-menu__panel');
  const enhanceItems = enhanceMenu.querySelectorAll('[data-enhance]');

  function toggleEnhanceMenu() {
    const isOpen = enhanceMenu.classList.contains('is-open');
    enhanceMenu.classList.toggle('is-open', !isOpen);
  }

  enhanceTrigger.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleEnhanceMenu();
  });

  enhanceItems.forEach(item => {
    item.addEventListener('click', () => {
      const action = item.dataset.enhance;
      if (action === 'recipe') {
        openRecipeModal({
          studio: 'commercial'
        }).catch(() => {});
      } else if (action === 'prompts') {
        openPromptGallery({
          appTheme: 'commercial-studio',
          onSelect: (prompt) => {
            commercialPrompt = prompt;
            shotNotes.value = prompt || '';
          }
        }).catch(() => {});
      }
      enhanceMenu.classList.remove('is-open');
    });
  });

  const closeEnhanceMenu = (e) => {
    if (!enhanceMenu.contains(e.target)) {
      enhanceMenu.classList.remove('is-open');
    }
  };
  window.addEventListener('click', closeEnhanceMenu);

  formCard.appendChild(enhanceMenu);
  container.appendChild(formCard);

  const inlineInstructions = createInlineInstructions('commercial');
  inlineInstructions.classList.add('w-full', 'mt-6');
  container.appendChild(inlineInstructions);

  // Deep links and "Create This Style" from the example gallery below.
  try {
    const { consumeAndApply } = await import('../lib/examplesRail.js');
    consumeAndApply('commercial', (staged) => {
      if (staged.model) {
        selectedModel = staged.model;
        buildDynamicControls();
      }
      if (!staged.prompt) return;
      if (staged.params?.mediaType === 'video') {
        // A video demo is an ad: open Ad video mode and fill the script.
        modeToggle.setValue('ad');
        applyMode('ad');
        adScript.value = staged.prompt;
      } else {
        commercialPrompt = staged.prompt;
        shotNotes.value = staged.prompt;
      }
    });
  } catch { /* deep links are optional */ }

  const resultArea = document.createElement('div');
  resultArea.className = 'w-full mt-6 hidden';
  resultArea.setAttribute('role', 'status');
  resultArea.setAttribute('aria-live', 'polite');
  container.appendChild(resultArea);

  // Ad video: product + avatar + references + a format preset → Seedance 2 omni-reference.
  async function runAd() {
    const script = adScript.value;
    const problem = validateAd({ script, productUrl: uploadedUrl, productType: uploadedType });
    if (problem) { showToast(problem, 'error'); return; }
    if (!(await requireEntitlement())) return;
    if (!apiKeyManager.getMuapiKey()) { AuthModal(() => runAd()); return; }

    genBtn.disabled = true;
    genBtn.innerHTML = '<span class="animate-spin inline-block mr-2">&#9711;</span> Making your ad...';
    const pendingJob = createPendingJobTracker('commercial', { prompt: script }, { maxAttempts: 900 });
    try {
      const params = buildAdParams(adMode.state, { script, productUrl: uploadedUrl });
      const res = await muapi.generateMarketingStudioAd({ ...params, onRequestId: pendingJob.onRequestId });
      if (!res?.url) throw new Error('No video URL returned by API');
      resultArea.classList.remove('hidden');
      resultArea.innerHTML = `
        <div class="bg-card-bg/80 border border-white/10 rounded-2xl p-4 animate-fade-in-up">
          <video controls playsinline class="w-full rounded-xl mb-3"></video>
          <div class="flex gap-3">
            <a download class="flex-1 btn-secondary-modern py-2.5 rounded-xl font-bold text-sm text-center hover:shadow-glow transition-all">Download</a>
            <button type="button" class="flex-1 bg-white/10 text-white py-2.5 rounded-xl font-bold text-sm hover:bg-white/20 transition-all regen-btn">Generate Again</button>
            <button type="button" class="caption-studio-btn flex-1 bg-white/10 text-white py-2.5 rounded-xl font-bold text-sm hover:bg-white/20 transition-all">💬 Free Captions</button>
            <button type="button" class="publish-social-btn flex-1 bg-gradient-to-r from-[#6d5efc] to-[#a855f7] text-white py-2.5 rounded-xl font-bold text-sm text-center hover:shadow-glow transition-all">Publish to Social</button>
          </div>
        </div>
      `;
      resultArea.querySelector('video').src = res.url;
      resultArea.querySelector('a[download]').href = res.url;
      resultArea.querySelector('.regen-btn').onclick = () => genBtn.click();
      // What the preview shows: the generated ad, or the captioned version (a blob: URL on this device) after Free Captions.
      let shownUrl = res.url;
      let captionedPublicUrl = null; // the captioned video once uploaded, so Publish needs one upload only
      resultArea.querySelector('.caption-studio-btn').onclick = () => addCaptionButton({
        videoUrl: shownUrl, appTheme: 'commercial-studio',
        onComplete: (captionedUrl) => {
          if (shownUrl !== res.url && shownUrl.startsWith('blob:')) URL.revokeObjectURL(shownUrl); // the earlier captioned render
          shownUrl = captionedUrl; captionedPublicUrl = null;
          resultArea.querySelector('video').src = captionedUrl; resultArea.querySelector('a[download]').href = captionedUrl; showToast('Preview updated with captions');
        },
        onError: (err) => showToast(err?.message || 'Captions failed'),
      });
      resultArea.querySelector('.publish-social-btn').onclick = async () => {
        let mediaUrl = res.url;
        if (shownUrl !== res.url) {
          // The captioned video only exists on this device and the publisher needs a public URL: upload it first, never publish the uncaptioned ad instead.
          try {
            if (!captionedPublicUrl) {
              showToast('Uploading the captioned video…');
              const blob = await (await fetch(shownUrl)).blob();
              const file = new File([blob], `commercial-captioned.${/webm/.test(blob.type) ? 'webm' : 'mp4'}`, { type: blob.type || 'video/mp4' });
              captionedPublicUrl = (await uploadFileToSupabase(file, { category: 'video' })).url;
            }
            mediaUrl = captionedPublicUrl;
          } catch (err) { showToast(`Couldn't upload the captioned video (${err?.message || 'upload failed'}). Download it instead.`, 'error', 5000); return; }
        }
        openSocialPublish({ mediaUrl, mediaType: 'video' });
      };
      lastResult = { url: res.url, type: 'video' };
      saveGeneration({
        studio: 'commercial', type: 'video', url: res.url, prompt: script, model: 'seedance-2-vip-omni-reference',
        parameters: { format: adMode.state.format.name, aspect_ratio: adMode.state.ratio, resolution: adMode.state.res, duration: adMode.state.duration },
      });
      showToast('Ad video generated successfully!', 'success');
    } catch (err) {
      showToast(err.message || 'Marketing generation failed', 'error', 5000);
    } finally {
      pendingJob.finish();
      genBtn.disabled = false;
      genBtn.textContent = AD_LABEL;
    }
  }

  genBtn.onclick = async () => {
    if (mode === 'ad') return runAd();
    if (!(await requireEntitlement())) return;
    if (!uploadedUrl) {
      showToast('Upload a product image or video first', 'error');
      return;
    }
    const apiKey = apiKeyManager.getMuapiKey();
    if (!apiKey) { AuthModal(() => genBtn.click()); return; }

    genBtn.disabled = true;
    genBtn.innerHTML = '<span class="animate-spin inline-block mr-2">&#9711;</span> Generating...';

    const controller = new AbortController();

    try {
      const params = {
        model: selectedModel,
        image_url: uploadedUrl,
        studioType: 'commercial',
        signal: controller.signal,
      };
      if (dynamicControls) {
        Object.assign(params, dynamicControls.getPayload({}));
      }
      const gallerySuffix = commercialPrompt ? `, ${commercialPrompt.trim()}` : '';
      if (selectedModel === 'ai-product-shot') {
        params.scene_description = `${selectedScene}, professional product photography, commercial quality${gallerySuffix}`;
      } else {
        params.prompt = `${selectedScene}, professional product photography, commercial quality${gallerySuffix}`;
        params.aspect_ratio = selectedFormat.ar;
      }
      const result = await muapi.generateI2I(params);
       if (result?.url) {
         lastResult = { url: result.url, type: 'image' };
         resultArea.classList.remove('hidden');
         resultArea.innerHTML = `
           <div class="bg-card-bg/80 border border-white/10 rounded-2xl p-4 animate-fade-in-up">
             <img src="${result.url}" class="w-full rounded-xl mb-3">
             <div class="flex gap-3">
               <a href="${result.url}" download class="flex-1 btn-secondary-modern py-2.5 rounded-xl font-bold text-sm text-center hover:shadow-glow transition-all">Download</a>
               <button class="flex-1 bg-white/10 text-white py-2.5 rounded-xl font-bold text-sm hover:bg-white/20 transition-all regen-btn">Generate Again</button>
               <button type="button" class="publish-social-btn flex-1 bg-gradient-to-r from-[#6d5efc] to-[#a855f7] text-white py-2.5 rounded-xl font-bold text-sm text-center hover:shadow-glow transition-all">Publish to Social</button>
             </div>
           </div>
         `;
         const publishBtn = resultArea.querySelector('.publish-social-btn');
         if (publishBtn) publishBtn.onclick = () => openSocialPublish({ mediaUrl: result.url, mediaType: 'image' });
         resultArea.querySelector('.regen-btn').onclick = () => genBtn.click();
         saveGeneration({
           studio: 'commercial',
           type: 'image',
           url: result.url,
           prompt: `${selectedScene}, professional product photography, commercial quality`,
           model: selectedModel,
           parameters: { scene: selectedScene, format: selectedFormat.ar, ...(dynamicControls ? dynamicControls.getPayload({}) : {}) },
         });
         showToast('Product shot generated successfully!', 'success');
       }
    } catch (err) {
      showToast(`Error: ${err.message}`, 'error');
    } finally {
      genBtn.disabled = false;
      genBtn.textContent = 'Generate Product Shot';
    }
  };

    const galleryAssets = getAssetsForStudio('commercial', { limit: Infinity });
    if (galleryAssets.length > 0) {
      container.appendChild(ExampleGallery({ studioId: 'commercial', assets: galleryAssets, maxCards: 28 }));
    }

    return container;
}
