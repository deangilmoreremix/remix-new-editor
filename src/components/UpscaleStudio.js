import { muapi } from '../lib/muapi.js';
import { registerGeneration } from '../lib/generationHistory.js';
import { openSocialPublish } from '../lib/socialPublishHelpers.js';
import { createStudioVideoPagesButton } from './studio/studioVideoPagesButton.js';
import { apiKeyManager } from '../lib/apiKeyManager.js';
import { mountStudioChrome } from '../lib/studioChrome.js';
import { AuthModal } from './AuthModal.js';
import { createUploadPicker } from './UploadPicker.js';
import { createAttachmentToolbar } from '../lib/attachmentToolbar.js';
import { createInlineInstructions } from './InlineInstructions.js';
import { getCustomThumbnailFromCache, saveCustomThumbnailToCache, clearCustomThumbnailCache, createStudioHeader } from '../lib/thumbnails.js';
import { subscribeToGtmThumbnails } from '../lib/gtmThumbnailBridge.js';
import { TemplateThumbnailModal, mountThumbnailModal } from './modals/TemplateThumbnailModal.jsx';
import { requireEntitlement } from '../lib/clerkEntitlements.js';
import { mountModelSelector, PROVIDER_LOGOS, invertLogos, getProviderStyle, positionModelSelectorDropdown, renderProviderLogoImg } from '../lib/modelSelectorUI.js';
import { openPromptGallery } from '../lib/promptGalleryIntegration.js';
import { openRecipeModal } from '../lib/recipeIntegration.js';
import { showToast } from '../lib/loading.js';
import { createActionRow, arrangeActionRow, createAdvancedPanel, createStudioActionBar } from './studio/actionRow.js';

const UPSCALE_METHODS = [
  { id: 'ai-image-upscaler', name: 'AI Upscaler', description: 'General-purpose AI upscaling', factors: [], provider: 'muapi', provider_name: 'MuAPI' },
  { id: 'topaz-image-upscale', name: 'Topaz Upscale', description: 'Premium Topaz-quality enhancement with 2x/4x/8x factor', factors: ['2', '4', '8'], provider: 'topaz', provider_name: 'Topaz' },
  { id: 'seedvr2-image-upscale', name: 'Seed Upscale', description: 'SeedVR2 high-fidelity upscaling', factors: [], provider: 'bytedance', provider_name: 'ByteDance' },
];

export function UpscaleStudio() {
  const container = document.createElement('div');
  container.className = 'w-full h-full flex flex-col items-center bg-app-bg overflow-y-auto p-6 md:p-10 relative';
  mountStudioChrome(container, { currentRoute: 'upscale' });

  let selectedMethod = UPSCALE_METHODS[0];
  let selectedFactor = selectedMethod.factors[0] || '';
  let uploadedUrl = null;
  let uploadedAssetId = null;
  // Aborts the in-flight upscale. Assigned a fresh controller at handler start
  // (genBtn.onclick) and reset in the finally block.
  let controller = null;
  let lastOutputUrl = null;
  let customThumbnailUrl = getCustomThumbnailFromCache('upscale-studio');
  // GTM Boost → "Make Thumbnail" saves the image for this studio; keep the
  // in-memory copy in sync so the next generation uses it.
  subscribeToGtmThumbnails(({ imageUrl }) => { customThumbnailUrl = imageUrl; }, { studioId: 'upscale-studio' });

  const header = document.createElement('div');
  header.className = 'animate-fade-in-up text-center w-full';
  header.appendChild(createStudioHeader('upscale', 'Upscale Suite', 'Upscale and enhance images up to 4x with AI'));
  container.appendChild(header);

  const methodWrapper = document.createElement('div');
  methodWrapper.className = 'relative z-50 mb-6 flex flex-col items-center gap-2 animate-fade-in-up';
  methodWrapper.style.animationDelay = '0.1s';

const triggerBtn = document.createElement('button');
  triggerBtn.type = 'button';
  triggerBtn.dataset.tour = 'model'; // guided tours (src/lib/tours)
  triggerBtn.className = 'flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all border bg-white/5 text-secondary border-white/10 hover:bg-white/10';
  const updateTrigger = () => {
    const provider = selectedMethod.provider || 'muapi';
    const logoUrl = PROVIDER_LOGOS[provider];
    if (logoUrl) {
      triggerBtn.innerHTML = `<div class="w-4 h-4 rounded flex items-center justify-center overflow-hidden bg-white/5 shrink-0">${renderProviderLogoImg(provider, '', 'w-full h-full object-contain', invertLogos.includes(provider) ? 'invert' : '')}</div><span class="truncate">${selectedMethod.name}</span><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="text-muted shrink-0"><polyline points="6 9 12 15 18 9"/></svg>`;
    } else {
      const style = getProviderStyle(provider);
      triggerBtn.innerHTML = `<div class="w-4 h-4 bg-primary rounded flex items-center justify-center shadow-lg shadow-primary/20 shrink-0"><span class="text-[8px] font-black text-black">${style.text}</span></div><span class="truncate">${selectedMethod.name}</span><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="text-muted shrink-0"><polyline points="6 9 12 15 18 9"/></svg>`;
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
  };

  const openDropdown = () => {
    dropdown.classList.remove('opacity-0', 'pointer-events-none', 'scale-95');
    dropdown.classList.add('opacity-100', 'pointer-events-auto', 'scale-100');

    positionModelSelectorDropdown(dropdown, triggerBtn, 6, container);

    if (!dropdown.dataset.populated) {
      dropdown.dataset.populated = 'true';
      mountModelSelector(dropdown, {
        models: UPSCALE_METHODS,
        selectedModelId: selectedMethod.id,
        showProviderName: true,
        onSelectModel: (model) => {
          selectedMethod = model;
          selectedFactor = selectedMethod.factors[0] || '';
          updateTrigger();
          updateFactorBtns();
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

  methodWrapper.appendChild(triggerBtn);
  methodWrapper.appendChild(dropdown);
  container.appendChild(methodWrapper);

  let _modelSelectorOutsideClickHandler = null;

  const factorRow = document.createElement('div');
  factorRow.className = 'flex flex-wrap gap-2';
  const factorGroup = document.createElement('div');
  factorGroup.className = 'flex flex-col gap-2';
  const factorLabel = document.createElement('label');
  factorLabel.className = 'text-xs font-bold text-secondary uppercase tracking-wider';
  factorLabel.textContent = 'Scale Factor';
  factorGroup.appendChild(factorLabel);
  factorGroup.appendChild(factorRow);

  const formCard = document.createElement('div');
  formCard.className = 'w-full bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-[1.5rem] md:rounded-[2.5rem] p-4 md:p-8 flex flex-col gap-5 shadow-3xl animate-fade-in-up';
  formCard.style.animationDelay = '0.2s';

  const uploadRow = document.createElement('div');
  uploadRow.className = 'flex items-center gap-4';
  const picker = createUploadPicker({
    anchorContainer: container,
    muapiStudio: true,
    studioId: 'upscale-studio',
    onSelect: ({ url, assetId }) => { uploadedUrl = url; uploadedAssetId = assetId || null; },
    onClear: () => { uploadedUrl = null; uploadedAssetId = null; },
  });
  uploadRow.appendChild(picker.trigger);

  const pexelsBtn = document.createElement('button');
  pexelsBtn.type = 'button';
  pexelsBtn.className = 'w-10 h-10 shrink-0 rounded-xl border transition-all flex items-center justify-center bg-white/5 border-white/10 hover:bg-white/10 hover:border-primary/40 group relative overflow-hidden';
  pexelsBtn.title = 'Browse stock photos from Pexels';
  pexelsBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-secondary group-hover:text-primary"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>';
  pexelsBtn.onclick = async () => {
    const { browsePexelsImages } = await import('../lib/studioPexels.js');
    browsePexelsImages({
      title: 'Select Reference Photo',
      studioName: 'Upscale Suite',
      button: pexelsBtn,
      attribution: 'pexels-upscale-attribution',
      onRemove: () => picker.clear(),
      onSelect: async (asset) => {
        const sourceUrl = asset.src?.large || asset.url || asset.original;
        if (!sourceUrl) { showToast('Could not use that item — no image URL', 'error'); return; }
        if (asset.type && asset.type !== 'image') { showToast('Pick a photo, not a video', 'error'); return; }
        // Show it in the studio right away (also sets uploadedUrl via the picker's onSelect).
        picker.setImage(sourceUrl, asset.thumbnail);
        uploadedUrl = sourceUrl;
        uploadedAssetId = null;
        const attrContainer = document.getElementById('pexels-upscale-attribution');
        if (attrContainer) {
          attrContainer.innerHTML = '';
          import('../lib/attributionChip.js').then(mod => mod.renderAttributionChip(asset, attrContainer));
        }
        // Save a permanent copy to the Asset Library, like an upload. If the copy
        // fails the stock URL above still works for upscaling.
        try {
          const res = await fetch(sourceUrl);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const blob = await res.blob();
          const ext = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
          const file = new File([blob], `${asset.provider || 'stock'}-${String(asset.id).replace(/[^\w-]/g, '')}.${ext}`, { type: blob.type || 'image/jpeg' });
          const { ingestStudioUpload } = await import('../lib/muapiStudioMedia.js');
          const stored = await ingestStudioUpload(file, { studioId: 'upscale-studio', uploadToMuapi: false });
          if (uploadedUrl === sourceUrl) { uploadedUrl = stored.url; uploadedAssetId = stored.assetId || null; }
          showToast('Saved to your Asset Library', 'success');
        } catch (err) {
          console.warn('[UpscaleStudio] Could not save stock photo to library:', err);
        }
      }
    });
  };
  uploadRow.appendChild(pexelsBtn);

  const hint = document.createElement('span');
  hint.className = 'text-sm text-muted';
  hint.textContent = 'Upload an image to upscale';
  uploadRow.appendChild(hint);
  formCard.appendChild(uploadRow);

  // Attachment toolbar for upscale references
  const upscalePromptInput = document.createElement('textarea');
  upscalePromptInput.className = 'hidden';
  upscalePromptInput.rows = 1;
  formCard.appendChild(upscalePromptInput);

  const upscaleAttachmentState = { images: [], videos: [], audios: [] };
  const attachmentToolbar = createAttachmentToolbar({
    container: formCard,
    getTextarea: () => upscalePromptInput,
    acceptStartFrame: false,
    acceptEndFrame: false,
    acceptAudio: false,
    onUpload: async (key, file) => {
      try {
        // MuAPI-bound reference: validated by the shared adapter and stored in
        // the permanent Asset Library; resolved at generation time.
        const { ingestStudioUpload, describeMuapiUploadError } = await import('../lib/muapiStudioMedia.js');
        const stored = await ingestStudioUpload(file, { studioId: 'upscale-studio', uploadToMuapi: false });
        upscaleAttachmentState[key] = upscaleAttachmentState[key] || [];
        upscaleAttachmentState[key].push({ url: stored.url, assetId: stored.assetId });
        showToast('Reference uploaded', 'success');
      } catch (err) {
        const { describeMuapiUploadError } = await import('../lib/muapiStudioMedia.js');
        showToast(await describeMuapiUploadError(err), 'error');
      }
    },
  });

  const pexelsUpscaleAttr = document.createElement('div');
  pexelsUpscaleAttr.id = 'pexels-upscale-attribution';
  pexelsUpscaleAttr.className = 'mt-1';
  formCard.appendChild(pexelsUpscaleAttr);

  container.appendChild(picker.panel);

  // Thumbnail studio button — next to creation controls, GTM Boost styling
  const thumbBtn = document.createElement('button');
  thumbBtn.type = 'button';
  thumbBtn.textContent = '🖼 Thumbnail';
  thumbBtn.title = 'Generate a custom thumbnail';
  thumbBtn.className = 'btn-action-secondary shrink-0';
  thumbBtn.addEventListener('click', () => {
    const modal = new TemplateThumbnailModal({
      appTheme: 'upscale-studio',
      layout: 'panel',
      studioId: 'upscale-studio',
      studioName: 'Upscale Suite',
      aspectRatio: '1:1',
      outputType: 'image',
      onApply: ({ imageUrl }) => {
        customThumbnailUrl = imageUrl;
        saveCustomThumbnailToCache('upscale-studio', imageUrl);
      },
      onClear: () => {
        customThumbnailUrl = null;
        clearCustomThumbnailCache('upscale-studio');
      },
    });
    mountThumbnailModal(modal);
    modal.open();
  });
  const actionRow = createActionRow();
  // Action row — unified Image Studio layout (Thumbnail · Advanced · Tools · Personalize)
  const advanced = createAdvancedPanel({ id: 'upscale-advanced-btn', elements: [factorGroup] });
  arrangeActionRow(actionRow, { thumbnail: thumbBtn, advanced: advanced.button });
  actionRow.appendChild(createStudioVideoPagesButton({ studioId: 'upscale', getResult: () => lastOutputUrl || '', getAsset: () => ({ type: 'image' }) }));

  const genBtn = document.createElement('button');
genBtn.type = 'button';
  genBtn.className = 'btn-primary-modern w-full px-[14px] py-2 min-h-[40px] text-[13px] font-bold rounded-2xl inline-flex items-center justify-center gap-1.5 transition-all';
  genBtn.textContent = 'Upscale Image';
  genBtn.setAttribute('aria-label', 'Upscale image');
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
          studio: 'upscale'
        }).catch((err) => console.error('[Recipe] open failed:', err));
      } else if (action === 'prompts') {
        openPromptGallery({
          appTheme: 'upscale-studio',
          onSelect: (prompt) => {
            const ta = document.querySelector('textarea');
            if (ta) {
              ta.value = prompt;
              ta.dispatchEvent(new Event('input', { bubbles: true }));
              ta.focus();
            }
          }
        }).catch((err) => console.error('[PromptGallery] open failed:', err));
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

  const inlineInstructions = createInlineInstructions('upscale');
  inlineInstructions.classList.add('w-full', 'mt-6');
  container.appendChild(inlineInstructions);

  const resultArea = document.createElement('div');
  resultArea.className = 'w-full mt-6 hidden';
  resultArea.setAttribute('role', 'status');
  resultArea.setAttribute('aria-live', 'polite');
  container.appendChild(resultArea);


  function updateFactorBtns() {
    factorRow.innerHTML = '';
    // Only methods whose backend takes `upscale_factor` get the control.
    const hasFactors = selectedMethod.factors.length > 0;
    factorGroup.style.display = hasFactors ? '' : 'none';
    // Close the panel before hiding the only control that can close it.
    if (!hasFactors && !advanced.panel.classList.contains('hidden')) advanced.button.click();
    advanced.button.style.display = hasFactors ? '' : 'none';
    if (!hasFactors) return;
    selectedMethod.factors.forEach(f => {
      const btn = document.createElement('button');
      btn.className = f === selectedFactor
        ? 'px-4 py-2 rounded-lg text-xs font-bold btn-secondary-modern'
        : 'px-4 py-2 rounded-lg text-xs font-bold bg-white/5 text-secondary hover:bg-white/10';
      btn.textContent = `${f}x`;
      btn.onclick = () => { selectedFactor = f; updateFactorBtns(); };
      factorRow.appendChild(btn);
    });
  }

  genBtn.onclick = async () => {
    if (!(await requireEntitlement())) return;
    if (!uploadedUrl) { alert('Upload an image first'); return; }
    const apiKey = apiKeyManager.getMuapiKey();
    if (!apiKey) { AuthModal(() => genBtn.click()); return; }

    controller = new AbortController();

    genBtn.disabled = true;
    genBtn.innerHTML = '<span class="animate-spin inline-block mr-2">&#9711;</span> Upscaling...';

    try {
      // Resolve the source image and every attachment to a FRESH MuAPI URL
      // through the shared adapter (permanent asset references only).
      const { resolveMuapiMediaRef, resolveMuapiMediaRefs } = await import('../lib/muapiStudioMedia.js');
      const sourceUrl = await resolveMuapiMediaRef({ url: uploadedUrl, assetId: uploadedAssetId });
      const attachmentImages = upscaleAttachmentState.images?.length
        ? await resolveMuapiMediaRefs(upscaleAttachmentState.images)
        : [];
      const attachmentVideos = upscaleAttachmentState.videos?.length
        ? await resolveMuapiMediaRefs(upscaleAttachmentState.videos)
        : [];
      const attachmentAudios = upscaleAttachmentState.audios?.length
        ? await resolveMuapiMediaRefs(upscaleAttachmentState.audios)
        : [];

      const params = { model: selectedMethod.id, image_url: sourceUrl, thumbnail_url: customThumbnailUrl || undefined, signal: controller.signal };
      if (selectedFactor) params.upscale_factor = parseInt(selectedFactor);

      // Merge attachment URLs from the unified toolbar.
      if (attachmentImages.length && !params.images_list) {
        params.reference_images = attachmentImages;
      }
      if (attachmentVideos.length) {
        params.reference_videos = attachmentVideos;
      }
      if (attachmentAudios.length) {
        params.reference_audios = attachmentAudios;
      }

      const result = await muapi.generateI2I(params);
      if (result?.url) {
        lastOutputUrl = result.url;
        registerGeneration('upscale', 'image', result.url, {
          prompt: '', model: selectedMethod?.id || '', parameters: { upscale_factor: selectedFactor },
        });
        resultArea.classList.remove('hidden');
        resultArea.innerHTML = `
          <div class="bg-card-bg/80 border border-white/10 rounded-2xl p-4">
            <img src="${result.url}" class="w-full rounded-xl mb-3">
            <a href="${result.url}" download class="block w-full btn-secondary-modern py-2.5 rounded-xl font-bold text-sm text-center hover:shadow-glow transition-all">Download</a>
            <button type="button" class="publish-social-btn block w-full mt-2 bg-gradient-to-r from-[#6d5efc] to-[#a855f7] text-white py-2.5 rounded-xl font-bold text-sm text-center hover:shadow-glow transition-all">Publish to Social</button>
          </div>
        `;
        const publishBtn = resultArea.querySelector('.publish-social-btn');
        if (publishBtn) publishBtn.onclick = () => openSocialPublish({ mediaUrl: lastOutputUrl, mediaType: 'image' });
      }
    } catch (err) {
      alert(`Error: ${err.message}`);
    } finally {
      controller = null;
      genBtn.disabled = false;
      genBtn.textContent = 'Upscale Image';
    }
  };

  updateFactorBtns();
  return container;
}
