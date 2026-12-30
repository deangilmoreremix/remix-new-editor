import { takeEditVideo } from '../lib/editHandoff.js';
import { muapi } from '../lib/muapi.js';
import { registerGeneration } from '../lib/generationHistory.js';
import { openSocialPublish } from '../lib/socialPublishHelpers.js';
import { apiKeyManager } from '../lib/apiKeyManager.js';
import { mountStudioChrome } from '../lib/studioChrome.js';
import { videoToolsModels } from '../lib/models.js';
import { AuthModal } from './AuthModal.js';
import { createUploadPicker } from './UploadPicker.js';
import { createAttachmentToolbar } from '../lib/attachmentToolbar.js';
import { getCustomThumbnailFromCache, saveCustomThumbnailToCache, clearCustomThumbnailCache, createStudioHeader } from '../lib/thumbnails.js';
import { subscribeToGtmThumbnails } from '../lib/gtmThumbnailBridge.js';
import { createInlineInstructions } from './InlineInstructions.js';
import { mountPersonalizeTrigger, replaceTokensInPrompt } from './personalize/personalizePopover.js';
import { TemplateThumbnailModal, mountThumbnailModal } from './modals/TemplateThumbnailModal.jsx';
import { requireEntitlement } from '../lib/clerkEntitlements.js';
import { mountModelSelector, PROVIDER_LOGOS, invertLogos, getProviderStyle, positionModelSelectorDropdown, renderProviderLogoImg } from '../lib/modelSelectorUI.js';
import { createAdvancedControls } from '../lib/studioControls.js';
import { getExtendedModel } from '../lib/modelInputExtensions.js';
import { getModelById } from '../lib/models.js';
import { addCaptionButton } from '../lib/editor/captionActions.js';
import { openPromptGallery } from '../lib/promptGalleryIntegration.js';
import { openRecipeModal } from '../lib/recipeIntegration.js';
import { showToast } from '../lib/loading.js';
import { createActionRow, arrangeActionRow, createAdvancedPanel, createStudioActionBar } from './studio/actionRow.js';
import { createSegmented } from './studio/promptComposer.js';
import { createMotionPanel } from './studios/MotionPanels.js';

function VideoToolsCatalogStudio() {
  const container = document.createElement('div');
  container.className = 'w-full h-full flex flex-col items-center bg-app-bg overflow-y-auto p-4 md:p-6 relative';
  mountStudioChrome(container, { currentRoute: 'videotools' });

  let selectedModel = videoToolsModels[0];
  let nativeAudio = false;
  let uploadedVideoUrl = null;
  let uploadedVideoAssetId = null;
  let lastOutputUrl = null;
  let prompt = '';
  let customThumbnailUrl = getCustomThumbnailFromCache('videotools-studio');
  // GTM Boost → "Make Thumbnail" saves the image for this studio; keep the
  // in-memory copy in sync so the next generation uses it.
  subscribeToGtmThumbnails(({ imageUrl }) => { customThumbnailUrl = imageUrl; }, { studioId: 'videotools-studio' });
  let dynamicControls = null;
  let dynamicControlsContainer = null;

  // Header with hero banner
  const header = document.createElement('div');
  header.className = 'animate-fade-in-up text-center w-full';
  header.appendChild(createStudioHeader('videotools', 'Video Tools', 'Upscale, extend, translate, clean up and enhance videos'));
  container.appendChild(header);

  // Model selector
  const modelWrapper = document.createElement('div');
  modelWrapper.className = 'relative z-50 mt-4 mb-4 flex flex-col items-center gap-2 animate-fade-in-up';
  modelWrapper.style.animationDelay = '0.1s';

const triggerBtn = document.createElement('button');
  triggerBtn.type = 'button';
  triggerBtn.dataset.tour = 'model'; // guided tours (src/lib/tours)
  triggerBtn.className = 'flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all border bg-white/5 text-secondary border-white/10 hover:bg-white/10';
  const updateTrigger = () => {
    const provider = selectedModel.provider || 'muapi';
    const logoUrl = PROVIDER_LOGOS[provider];
    if (logoUrl) {
      triggerBtn.innerHTML = `<div class="w-4 h-4 rounded flex items-center justify-center overflow-hidden bg-white/5 shrink-0">${renderProviderLogoImg(provider, '', 'w-full h-full object-contain', invertLogos.includes(provider) ? 'invert' : '')}</div><span class="truncate">${selectedModel.name}</span><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="text-muted shrink-0"><polyline points="6 9 12 15 18 9"/></svg>`;
    } else {
      const style = getProviderStyle(provider);
      triggerBtn.innerHTML = `<div class="w-4 h-4 bg-primary rounded flex items-center justify-center shadow-lg shadow-primary/20 shrink-0"><span class="text-[8px] font-black text-black">${style.text}</span></div><span class="truncate">${selectedModel.name}</span><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="text-muted shrink-0"><polyline points="6 9 12 15 18 9"/></svg>`;
    }
  };
  updateTrigger();

  const dropdown = document.createElement('div');
  dropdown.className = 'fixed z-[200] bg-card-bg border border-white/10 rounded-2xl shadow-3xl p-2 opacity-0 pointer-events-none transition-all duration-200 scale-95 origin-bottom';
  dropdown.style.width = 'calc(100vw - 2rem)';
  dropdown.style.maxWidth = '480px';
  dropdown.style.maxHeight = '70vh';
  dropdown.style.minHeight = '350px';

  let _modelSelectorOutsideClickHandler = null;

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
        models: videoToolsModels,
        selectedModelId: selectedModel.id,
        showProviderName: true,
        onSelectModel: (model) => {
          selectedModel = model;
          updateTrigger();
          updateFormVisibility();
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
  container.appendChild(modelWrapper);

  // Form card
  const formCard = document.createElement('div');
  formCard.className = 'w-full max-w-3xl bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-[1.5rem] md:rounded-[2rem] p-4 md:p-6 flex flex-col gap-4 shadow-3xl animate-fade-in-up';
  formCard.style.animationDelay = '0.2s';

  // Video upload
  const videoUploadGroup = document.createElement('div');
  videoUploadGroup.className = 'flex flex-col gap-2';
  const videoLabel = document.createElement('label');
  videoLabel.className = 'text-sm font-bold text-secondary';
  videoLabel.textContent = 'Source Video';
  videoUploadGroup.appendChild(videoLabel);

  const videoPicker = createUploadPicker({
    anchorContainer: container,
    acceptVideo: true,
    muapiStudio: true,
    studioId: 'video-tools-studio',
    onSelect: ({ url, assetId }) => { 
      uploadedVideoUrl = url; 
      uploadedVideoAssetId = assetId || null;
    },
    onClear: () => { uploadedVideoUrl = null; uploadedVideoAssetId = null; },
  });
  // Upload + stock buttons sit side by side with a hint, not stacked.
  const sourceRow = document.createElement('div');
  sourceRow.className = 'flex items-center gap-2';
  sourceRow.dataset.videoSourceRow = '';
  videoUploadGroup.appendChild(sourceRow);
  sourceRow.appendChild(videoPicker.trigger);

  const pexelsVideoBtn = document.createElement('button');
  pexelsVideoBtn.type = 'button';
  pexelsVideoBtn.className = 'w-10 h-10 shrink-0 rounded-xl border transition-all flex items-center justify-center bg-white/5 border-white/10 hover:bg-white/10 hover:border-primary/40 group relative overflow-hidden';
  pexelsVideoBtn.title = 'Browse stock videos from Pexels';
  pexelsVideoBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-secondary group-hover:text-primary"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>';
  pexelsVideoBtn.onclick = async () => {
    const { browsePexelsVideos } = await import('../lib/studioPexels.js');
    browsePexelsVideos({
      title: 'Select Source Video',
      studioName: 'Video Tools Studio',
      button: pexelsVideoBtn,
      attribution: 'pexels-tools-attribution',
      onRemove: () => videoPicker.clear(),
      onSelect: (asset) => {
        uploadedVideoUrl = asset.video_files?.[0]?.link || asset.url || asset.original;
        // Pexels videos are not Asset Library rows — drop any previously
        // picked asset identity so a stale id is never resolved.
        uploadedVideoAssetId = null;
        const attrContainer = document.getElementById('pexels-tools-attribution');
        if (attrContainer) {
          attrContainer.innerHTML = '';
          import('../lib/attributionChip.js').then(mod => mod.renderAttributionChip(asset, attrContainer));
        }
      }
    });
  };
  sourceRow.appendChild(pexelsVideoBtn);
  const sourceHint = document.createElement('span');
  sourceHint.className = 'text-xs text-white/40';
  sourceHint.textContent = 'Upload a video or pick a stock clip';
  sourceRow.appendChild(sourceHint);

  formCard.appendChild(videoUploadGroup);

  const editVideo = takeEditVideo('videotools');
  if (editVideo) {
    uploadedVideoUrl = editVideo.url;
    sourceHint.textContent = `Ready: ${editVideo.name}`;
  }

  const pexelsToolsAttr = document.createElement('div');
  pexelsToolsAttr.id = 'pexels-tools-attribution';
  pexelsToolsAttr.className = 'mt-1';
  formCard.appendChild(pexelsToolsAttr);

  container.appendChild(videoPicker.panel);

  // Prompt input (for models that support it)
  const promptGroup = document.createElement('div');
  promptGroup.className = 'flex flex-col gap-2 hidden';
  const promptLabel = document.createElement('label');
  promptLabel.className = 'text-sm font-bold text-secondary';
  promptLabel.textContent = 'Prompt (optional)';
  promptGroup.appendChild(promptLabel);
  const promptInput = document.createElement('textarea');
  promptInput.className = 'w-full bg-white/5 border border-white/10 rounded-xl p-3 text-white placeholder-white/30 focus:border-primary focus:outline-none resize-none';
  promptInput.rows = 3;
  promptInput.placeholder = 'Describe the transformation you want...';
  promptInput.setAttribute('aria-label', 'Video processing prompt');
   promptInput.oninput = (e) => { prompt = e.target.value; };
   promptGroup.appendChild(promptInput);

   // Attachment toolbar for video tool references
   const videoToolsAttachmentState = { images: [], videos: [], audios: [] };
   const attachmentToolbar = createAttachmentToolbar({
     container: promptGroup,
     getTextarea: () => promptInput,
     acceptStartFrame: false,
     acceptEndFrame: false,
     acceptAudio: false,
     onUpload: async (key, file) => {
       try {
         // MuAPI-bound reference: validated by the shared adapter and stored in
         // the permanent Asset Library; resolved at generation time.
         const { ingestStudioUpload, describeMuapiUploadError } = await import('../lib/muapiStudioMedia.js');
         const stored = await ingestStudioUpload(file, { studioId: 'video-tools-studio', uploadToMuapi: false });
         videoToolsAttachmentState[key] = videoToolsAttachmentState[key] || [];
         videoToolsAttachmentState[key].push({ url: stored.url, assetId: stored.assetId });
         showToast('Reference uploaded', 'success');
       } catch (err) {
        const { describeMuapiUploadError } = await import('../lib/muapiStudioMedia.js');
        showToast(await describeMuapiUploadError(err), 'error');
       }
     },
   });

    // Enhancement tools overflow menu (GTM Boost, Recipes, Prompts)
    const enhanceMenu = document.createElement('div');
    enhanceMenu.className = 'overflow-menu shrink-0';
    enhanceMenu.innerHTML = `
      <button type="button" class="overflow-menu__trigger" data-tooltip="More tools" aria-label="More enhancement tools">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/></svg>
      </button>
      <div class="overflow-menu__panel">
        <button type="button" class="overflow-menu__item" data-enhance="gtm">🎯 GTM Boost</button>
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
        if (action === 'gtm') {
          import('../lib/uiIntegration.js').then(({ openGTMPromptModal }) => {
            openGTMPromptModal('video-tools-studio', (prompt) => {
              promptInput.value = prompt;
              promptInput.dispatchEvent(new Event('input', { bubbles: true }));
              promptInput.focus();
            }, { basePrompt: promptInput.value });
          }).catch((err) => console.error('[VideoToolsStudio] GTM Boost failed:', err));
        } else if (action === 'recipe') {
          openRecipeModal({
            studio: 'video'
          }).catch((err) => console.error('[Recipe] open failed:', err));
        } else if (action === 'prompts') {
          openPromptGallery({
            appTheme: 'video-tools',
            onSelect: (prompt) => {
              const ta = document.querySelector('textarea') || document.querySelector('[data-prompt]');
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

    // Close overflow menu when clicking outside
    const closeEnhanceMenu = (e) => {
      if (!enhanceMenu.contains(e.target)) {
        enhanceMenu.classList.remove('is-open');
      }
    };
    window.addEventListener('click', closeEnhanceMenu);

    promptGroup.appendChild(enhanceMenu);
    formCard.appendChild(promptGroup);
    const actionRow = createActionRow();
    const personalizeHandle = mountPersonalizeTrigger({ controlsContainer: actionRow, getTextarea: () => promptInput, appId: 'video-tools' });

  // Dynamic model-specific advanced controls
  dynamicControlsContainer = document.createElement('div');
  dynamicControlsContainer.className = 'flex flex-col gap-3';
  formCard.appendChild(dynamicControlsContainer);

  function buildDynamicControls() {
    if (!dynamicControlsContainer) return;
    if (dynamicControls) dynamicControls.destroy();
    dynamicControls = null; // a model with no settings must not send the previous ones
    const model = getExtendedModel(selectedModel);
    if (!model || !model.inputs || Object.keys(model.inputs).length === 0) {
      dynamicControlsContainer.classList.add('hidden');
      return;
    }
    dynamicControlsContainer.classList.remove('hidden');
    dynamicControls = createAdvancedControls({
      model,
      container: dynamicControlsContainer,
      exclude: new Set(['video_url', 'prompt']),
    });
  }
  buildDynamicControls();

  // Thumbnail studio button — next to creation controls, GTM Boost styling
  const thumbBtn = document.createElement('button');
  thumbBtn.type = 'button';
  thumbBtn.textContent = '🖼 Thumbnail';
  thumbBtn.title = 'Generate a custom thumbnail';
  thumbBtn.className = 'btn-action-secondary shrink-0';
  thumbBtn.addEventListener('click', () => {
    const modal = new TemplateThumbnailModal({
      appTheme: 'video-tools-studio',
      layout: 'panel',
      studioId: 'videotools-studio',
      studioName: 'Video Tools Studio',
      aspectRatio: '16:9',
      outputType: 'video',
      onApply: ({ imageUrl }) => {
        customThumbnailUrl = imageUrl;
        saveCustomThumbnailToCache('videotools-studio', imageUrl);
      },
      onClear: () => {
        customThumbnailUrl = null;
        clearCustomThumbnailCache('videotools-studio');
      },
    });
    mountThumbnailModal(modal);
    modal.open();
  });
  // Action row — unified Image Studio layout (Thumbnail · Advanced · Tools · Personalize)
  const advanced = createAdvancedPanel({ id: 'vt-advanced-btn', elements: [dynamicControlsContainer] });
  arrangeActionRow(actionRow, { thumbnail: thumbBtn, advanced: advanced.button, personalize: personalizeHandle?.button });

  // Generate button
  const genBtn = document.createElement('button');
genBtn.type = 'button';
  genBtn.className = 'btn-primary-modern w-full px-[14px] py-2 min-h-[40px] text-[13px] font-bold rounded-2xl inline-flex items-center justify-center gap-1.5 transition-all';
  genBtn.textContent = 'Process Video';
  genBtn.setAttribute('aria-label', 'Process video');
  formCard.appendChild(createStudioActionBar({ row: actionRow, generate: genBtn }));
  formCard.appendChild(advanced.panel);

   // Native audio toggle
   const nativeAudioRow = document.createElement('div');
   nativeAudioRow.className = 'flex items-center justify-between px-2';
   nativeAudioRow.innerHTML = `
     <label class="text-xs font-bold text-secondary uppercase tracking-wider">Native Audio</label>
     <button id="vt-native-audio-btn" class="relative h-7 w-12 rounded-full transition bg-white/10 border border-white/10" data-native-audio="false">
       <span class="absolute top-1 h-5 w-5 rounded-full bg-white transition left-1" id="vt-native-audio-knob"></span>
     </button>
   `;
    formCard.appendChild(nativeAudioRow);
    container.appendChild(formCard);
     const vtNativeAudioBtn = nativeAudioRow.querySelector('#vt-native-audio-btn');
    const vtNativeAudioKnob = nativeAudioRow.querySelector('#vt-native-audio-knob');
    if (vtNativeAudioBtn && vtNativeAudioKnob) {
      vtNativeAudioBtn.onclick = () => {
        nativeAudio = !nativeAudio;
        vtNativeAudioBtn.setAttribute('data-native-audio', String(nativeAudio));
        vtNativeAudioBtn.style.background = nativeAudio ? 'var(--cyan)' : '';
        vtNativeAudioBtn.style.borderColor = nativeAudio ? 'var(--cyan)' : '';
        vtNativeAudioKnob.style.left = nativeAudio ? 'calc(100% - 22px)' : '4px';
      };
    }

  // Instructions
  const inlineInstructions = createInlineInstructions('videotools');
  inlineInstructions.classList.add('w-full', 'mt-6');
  container.appendChild(inlineInstructions);

  // Result area
  const resultArea = document.createElement('div');
  resultArea.className = 'w-full mt-6 hidden';
  resultArea.setAttribute('role', 'status');
  resultArea.setAttribute('aria-live', 'polite');
  container.appendChild(resultArea);

  // Helper functions


  function updateFormVisibility() {
    // Show/hide prompt based on model
    const supportsPrompt = selectedModel.hasPrompt;
    promptGroup.classList.toggle('hidden', !supportsPrompt);

    // Show/hide native audio toggle based on model
    const supportsNativeAudio = selectedModel.inputs?.native_audio;
    nativeAudioRow.classList.toggle('hidden', !supportsNativeAudio);
    if (!supportsNativeAudio) nativeAudio = false;
  }

  // Generate button handler
  genBtn.onclick = async () => {
    if (!(await requireEntitlement())) return;
    if (!uploadedVideoUrl && selectedModel.videoField) {
      alert('Upload a source video first');
      return;
    }
    const apiKey = apiKeyManager.getMuapiKey();
    if (!apiKey) { 
      AuthModal(() => genBtn.click()); 
      return; 
    }

    genBtn.disabled = true;
    genBtn.innerHTML = '<span class="animate-spin inline-block mr-2">&#9711;</span> Processing...';

    try {
      // Resolve the source video + attachments to FRESH MuAPI URLs through
      // the shared adapter (permanent asset references only).
        const { resolveMuapiMediaRef, resolveMuapiMediaRefs } = await import('../lib/muapiStudioMedia.js');
        const sourceVideoUrl = await resolveMuapiMediaRef({ url: uploadedVideoUrl, assetId: uploadedVideoAssetId });
        const attachmentImages = videoToolsAttachmentState.images?.length
          ? await resolveMuapiMediaRefs(videoToolsAttachmentState.images)
          : [];
        const attachmentVideos = videoToolsAttachmentState.videos?.length
          ? await resolveMuapiMediaRefs(videoToolsAttachmentState.videos)
          : [];
        const attachmentAudios = videoToolsAttachmentState.audios?.length
          ? await resolveMuapiMediaRefs(videoToolsAttachmentState.audios)
          : [];

        const params = { 
          model: selectedModel.id,
          [selectedModel.videoField]: sourceVideoUrl,
          thumbnail_url: customThumbnailUrl || undefined,
          webhook_url: undefined,
          signal: undefined,
        };

        const activeProfile = (() => { try { return JSON.parse(localStorage.getItem('remix_contact_profiles') || '[]').find((p) => p.id === localStorage.getItem('remix_selected_contact_id')) || null; } catch { return null; } })();
        if (prompt && selectedModel.hasPrompt) {
          params.prompt = replaceTokensInPrompt(prompt, activeProfile);
        }
        if (dynamicControls) {
          Object.assign(params, dynamicControls.getPayload({}));
        }

        // Merge attachment URLs from the unified toolbar.
        if (attachmentImages.length) {
          params.reference_images = attachmentImages;
        }
        if (attachmentVideos.length) {
          params.reference_videos = attachmentVideos;
        }
        if (attachmentAudios.length) {
          params.reference_audios = attachmentAudios;
        }

       const result = await muapi.processVideoTool(params);
       if (result?.url) {
         lastOutputUrl = result.url;
         registerGeneration('videotools', 'video', result.url, { prompt: params.prompt || '', model: selectedModel?.id || '' });
         resultArea.classList.remove('hidden');
         resultArea.innerHTML = `
           <div class="bg-card-bg/80 border border-white/10 rounded-2xl p-4">
             <video controls class="w-full rounded-xl mb-3" src="${result.url}"></video>
             <a href="${result.url}" download class="block w-full btn-secondary-modern py-2.5 rounded-xl font-bold text-sm text-center hover:shadow-glow transition-all">Download Video</a>
             <button type="button" class="publish-social-btn block w-full mt-2 bg-gradient-to-r from-[#6d5efc] to-[#a855f7] text-white py-2.5 rounded-xl font-bold text-sm text-center hover:shadow-glow transition-all">Publish to Social</button>
           </div>
         `;
          const publishBtn = resultArea.querySelector('.publish-social-btn');
           if (publishBtn) publishBtn.onclick = () => openSocialPublish({ mediaUrl: lastOutputUrl, mediaType: 'video' });
           if (/\.(mp4|webm|mov|avi|mkv|m4v|ogv)(\?.*)?$/i.test(result.url) || result.url.startsWith('blob:')) {
             const captionBtn = document.createElement('button');
             captionBtn.type = 'button';
             captionBtn.textContent = '💬 Add AI Captions';
             captionBtn.className = 'block w-full bg-white/10 hover:bg-white/20 text-white py-2.5 rounded-xl font-bold text-sm border border-white/10 transition-all mt-3';
             captionBtn.onclick = () => {
               addCaptionButton({
                 videoUrl: result.url,
                 appTheme: 'video-tools-studio',
                 onComplete: (captionedUrl) => {
                   registerGeneration('videotools', 'video', captionedUrl, { prompt: 'Captioned video', model: selectedModel?.id || '', parameters: { captions: true } });
                   const vid = resultArea.querySelector('video');
                   if (vid) vid.src = captionedUrl;
                   const dl = resultArea.querySelector('a[download]');
                   if (dl) dl.href = captionedUrl;
                   showToast('Preview updated with captions');
                 },
               });
             };
             resultArea.appendChild(captionBtn);
           }
         }
       } catch (err) {
      alert(`Error: ${err.message}`);
    } finally {
      genBtn.disabled = false;
      genBtn.textContent = 'Process Video';
    }
  };

  updateFormVisibility();
  return container;
}

/**
 * Video Tools. The existing tools plus upstream's Recast and Motion Control
 * studios as extra tabs on the same page (`?mode=recast` / `?mode=control`).
 */
export function VideoToolsStudio() {
  const root = document.createElement('div');
  root.className = 'w-full h-full flex flex-col bg-app-bg overflow-hidden relative';

  const bar = document.createElement('div');
  bar.className = 'flex items-center justify-center gap-3 px-4 py-2 border-b border-white/5 bg-app-bg shrink-0 z-20';
  const body = document.createElement('div');
  body.className = 'flex-1 min-h-0 relative';

  const tools = VideoToolsCatalogStudio();
  tools.classList.add('absolute', 'inset-0');
  const hosts = {};
  const panels = {};
  for (const mode of ['recast', 'control']) {
    const host = document.createElement('div');
    host.className = 'absolute inset-0 overflow-y-auto custom-scrollbar hidden p-4 md:p-6';
    host.dataset.motionHost = mode;
    hosts[mode] = host;
  }
  body.append(tools, hosts.recast, hosts.control);

  const show = (mode) => {
    tools.classList.toggle('hidden', mode !== 'tools');
    for (const [key, host] of Object.entries(hosts)) host.classList.toggle('hidden', key !== mode);
    if (hosts[mode] && !panels[mode]) {
      panels[mode] = createMotionPanel(mode === 'control' ? 'motion-control' : 'recast');
      hosts[mode].appendChild(panels[mode]);
    }
    try {
      const url = new URL(window.location.href);
      if (mode === 'tools') url.searchParams.delete('mode'); else url.searchParams.set('mode', mode);
      window.history.replaceState({}, '', url);
    } catch { /* ignore */ }
  };

  const toggle = createSegmented(
    [{ value: 'tools', label: 'Tools' }, { value: 'recast', label: 'Recast' }, { value: 'control', label: 'Motion control' }],
    'tools',
    show,
  );
  toggle.setAttribute('data-tour', 'mode'); // guided tours (src/lib/tours)
  bar.appendChild(toggle);
  root.append(bar, body);

  const initial = new URLSearchParams(window.location.search).get('mode');
  if (initial === 'recast' || initial === 'control') { toggle.setValue(initial); show(initial); }
  return root;
}
