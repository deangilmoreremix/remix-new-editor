import { muapi } from '../lib/muapi.js';
import { apiKeyManager } from '../lib/apiKeyManager.js';
import { mountStudioChrome } from '../lib/studioChrome.js';
import { avatarModels } from '../lib/models.js';
import { AuthModal } from './AuthModal.js';
import { createUploadPicker } from './UploadPicker.js';
import { uploadMediaFile } from '../lib/editor/upload.js';
import { saveGeneration } from '../lib/generationHistory.js';
import { getCustomThumbnailFromCache, saveCustomThumbnailToCache, clearCustomThumbnailCache, createStudioHeader } from '../lib/thumbnails.js';
import { subscribeToGtmThumbnails } from '../lib/gtmThumbnailBridge.js';
import { mountPersonalizeTrigger, replaceTokensInPrompt } from './personalize/personalizePopover.js';
import { createInlineInstructions } from './InlineInstructions.js';
import { TemplateThumbnailModal, mountThumbnailModal } from './modals/TemplateThumbnailModal.jsx';
import { requireEntitlement } from '../lib/clerkEntitlements.js';
import { openSocialPublish } from '../lib/socialPublishHelpers.js';
import { mountModelSelector, PROVIDER_LOGOS, invertLogos, getProviderStyle, positionModelSelectorDropdown, renderProviderLogoImg } from '../lib/modelSelectorUI.js';
import { createAdvancedControls } from '../lib/studioControls.js';
import { getExtendedModel } from '../lib/modelInputExtensions.js';
import { getAssetsForStudio } from '../data/exampleGalleryAssets.js';
import { addCaptionButton } from '../lib/editor/captionActions.js';
import ExampleGallery from './studios/ExampleGallery.js';
import { openPromptGallery } from '../lib/promptGalleryIntegration.js';
import { openRecipeModal } from '../lib/recipeIntegration.js';
import { showToast } from '../lib/loading.js';
import { createActionRow, arrangeActionRow, createAdvancedPanel, createStudioActionBar } from './studio/actionRow.js';
import { upgradeResultVideo, releaseResultViewer } from './studio/resultViewer.js';

export function AvatarStudio() {
  const container = document.createElement('div');
  container.className = 'w-full h-full flex flex-col items-center bg-app-bg overflow-y-auto p-6 md:p-10 relative';
  mountStudioChrome(container, { currentRoute: 'avatar' });

  let selectedModel = avatarModels[0];
  let nativeAudio = false;
  let uploadedVideoUrl = null;
  // 'image' | 'video' as reported by the picker / Pexels; the URL itself can't
  // be trusted (clip.mp4#t=1, extensionless CDN links).
  let uploadedSourceType = null;
  let uploadedAudioUrl = null;
  let prompt = '';
  let customThumbnailUrl = getCustomThumbnailFromCache('avatar-studio');
  // GTM Boost → "Make Thumbnail" saves the image for this studio; keep the
  // in-memory copy in sync so the next generation uses it.
  subscribeToGtmThumbnails(({ imageUrl }) => { customThumbnailUrl = imageUrl; }, { studioId: 'avatar-studio' });
  let dynamicControls = null;
  let dynamicControlsContainer = null;
  let avatarAbortController = null;
  let _modelSelectorOutsideClickHandler = null;

  // Header with hero banner
  const header = document.createElement('div');
  header.className = 'animate-fade-in-up text-center w-full';
  header.appendChild(createStudioHeader('avatar', 'Avatar Studio', 'Create talking avatars and lip sync videos'));
  container.appendChild(header);

  // Model selector
  const modelWrapper = document.createElement('div');
  modelWrapper.className = 'mb-6 flex flex-col items-center gap-2 animate-fade-in-up';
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
        models: avatarModels,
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
  container.appendChild(modelWrapper);
  // On the page container, not the animated wrapper: a transformed parent traps the
  // dropdown's z-index and the form card painted over it.
  container.appendChild(dropdown);

  // Form card
  const formCard = document.createElement('div');
  formCard.className = 'w-full bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-[1.5rem] md:rounded-[2.5rem] p-4 md:p-8 flex flex-col gap-5 shadow-3xl animate-fade-in-up';
  formCard.style.animationDelay = '0.2s';

  // Video/Image upload (for lip sync models)
  const videoUploadGroup = document.createElement('div');
  videoUploadGroup.className = 'flex flex-col gap-2';
  const videoLabel = document.createElement('label');
  videoLabel.className = 'text-sm font-bold text-secondary';
  videoLabel.textContent = 'Source Video/Image';
  videoUploadGroup.appendChild(videoLabel);

  const videoPicker = createUploadPicker({
    anchorContainer: container,
    acceptVideo: true,
    onSelect: ({ url, type }) => {
      uploadedVideoUrl = url;
      uploadedSourceType = type === 'image' || type === 'video' ? type : null;
    },
    onClear: () => { uploadedVideoUrl = null; uploadedSourceType = null; },
  });
  videoUploadGroup.appendChild(videoPicker.trigger);

  const pexelsVideoBtn = document.createElement('button');
  pexelsVideoBtn.type = 'button';
  pexelsVideoBtn.title = 'Browse stock videos/images from Pexels';
  pexelsVideoBtn.className = 'w-10 h-10 shrink-0 rounded-xl border transition-all flex items-center justify-center bg-white/5 border-white/10 hover:bg-white/10 hover:border-primary/40 group relative overflow-hidden';
  pexelsVideoBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-secondary group-hover:text-primary"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 7.76"/></svg>';
  pexelsVideoBtn.onclick = async () => {
    const { browsePexels } = await import('../lib/studioPexels.js');
    browsePexels({
      accept: ['image', 'video'],
      title: 'Select Source Media',
      studioName: 'Avatar Studio',
      button: pexelsVideoBtn,
      onRemove: () => videoPicker.clear(),
      onSelect: (asset) => {
        const isVideo = asset.type === 'video' || !!asset.video_files;
        const url = isVideo
          ? (asset.video_files?.find(f => f.quality === 'hd') || asset.video_files?.[0])?.link || asset.url
          : (asset.src?.large || asset.src?.original || asset.url);
        uploadedVideoUrl = url;
        uploadedSourceType = isVideo ? 'video' : 'image';
      },
    });
  };
  videoUploadGroup.appendChild(pexelsVideoBtn);

  formCard.appendChild(videoUploadGroup);
  container.appendChild(videoPicker.panel);

  // Audio upload (for lip sync models)
  const audioUploadGroup = document.createElement('div');
  audioUploadGroup.className = 'flex flex-col gap-2 hidden';
  const audioLabel = document.createElement('label');
  audioLabel.className = 'text-sm font-bold text-secondary';
  audioLabel.textContent = 'Audio (for lip sync)';
  audioUploadGroup.appendChild(audioLabel);

  const audioTrigger = document.createElement('button');
  audioTrigger.type = 'button';
  audioTrigger.title = 'Upload audio';
  audioTrigger.className = 'w-10 h-10 shrink-0 rounded-xl border transition-all flex items-center justify-center relative overflow-hidden mt-1.5 bg-white/5 border-white/10 hover:bg-white/10 hover:border-primary/40 group';
  const audioIconState = document.createElement('div');
  audioIconState.className = 'flex items-center justify-center w-full h-full';
  audioIconState.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-muted group-hover:text-primary transition-colors"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`;
  audioTrigger.appendChild(audioIconState);

  const audioInput = document.createElement('input');
  audioInput.type = 'file';
  audioInput.accept = 'audio/*';
  audioInput.className = 'hidden';
  audioTrigger.appendChild(audioInput);

  audioTrigger.onclick = (e) => {
    e.stopPropagation();
    audioInput.click();
  };

  audioInput.onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const apiKey = apiKeyManager.getMuapiKey();
    if (!apiKey) {
      AuthModal(() => audioInput.click());
      return;
    }

    try {
      uploadedAudioUrl = await uploadMediaFile(file);
    } catch (err) {
      if (err.message === 'Please sign in and add api credits.') {
        window.alert(err.message);
      } else {
        showToast(`Audio upload failed: ${err.message}`, 'error');
      }
    } finally {
      audioInput.value = '';
    }
  };

  audioUploadGroup.appendChild(audioTrigger);
  formCard.appendChild(audioUploadGroup);

  // Prompt input (for some avatar models)
  const promptGroup = document.createElement('div');
  promptGroup.className = 'flex flex-col gap-2 hidden';
  const promptLabel = document.createElement('label');
  promptLabel.className = 'text-sm font-bold text-secondary';
  promptLabel.textContent = 'Prompt (optional)';
  promptGroup.appendChild(promptLabel);
  const promptInput = document.createElement('textarea');
  promptInput.setAttribute('data-studio-prompt', '');
  promptInput.className = 'w-full bg-white/5 border border-white/10 rounded-xl p-3 text-white placeholder-white/30 focus:border-primary focus:outline-none resize-none';
  promptInput.rows = 2;
  promptInput.placeholder = 'Describe the animation you want...';
  promptInput.setAttribute('aria-label', 'Avatar prompt');
  promptInput.oninput = (e) => {
    prompt = e.target.value;
    // A template (or the Prompts menu) fills this box even when the selected
    // model does not use a prompt; show it so the user can see and edit it.
    if (e.target.value.trim()) promptGroup.classList.remove('hidden');
  };
  promptGroup.appendChild(promptInput);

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
            openGTMPromptModal('avatar-studio', (prompt) => {
              promptInput.value = prompt;
              promptInput.dispatchEvent(new Event('input', { bubbles: true }));
              promptInput.focus();
            }, { basePrompt: promptInput.value });
          }).catch(() => {});
        } else if (action === 'recipe') {
          openRecipeModal({
            studio: 'avatar'
          }).catch(() => {});
        } else if (action === 'prompts') {
          openPromptGallery({
            appTheme: 'avatar-studio',
            onSelect: (prompt) => {
              const ta = document.querySelector('textarea') || document.querySelector('[data-prompt]');
              if (ta) {
                ta.value = prompt;
                ta.dispatchEvent(new Event('input', { bubbles: true }));
                ta.focus();
              }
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
    promptGroup.appendChild(enhanceMenu);
  formCard.appendChild(promptGroup);
  const actionRow = createActionRow();
  const personalizeHandle = mountPersonalizeTrigger({ controlsContainer: actionRow, getTextarea: () => promptInput, appId: 'avatar-studio' });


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
      exclude: new Set(['video_url', 'image_url', 'audio_url', 'prompt']),
    });
  }
  buildDynamicControls();

  // Generate button
  const genBtn = document.createElement('button');
  genBtn.type = 'button';
  genBtn.className = 'btn-primary-modern w-full px-[14px] py-2 min-h-[40px] text-[13px] font-bold rounded-2xl inline-flex items-center justify-center gap-1.5 transition-all';
  genBtn.textContent = 'Generate Avatar Video';
  genBtn.setAttribute('aria-label', 'Generate avatar video');

  // Thumbnail studio button — next to creation controls, GTM Boost styling
  const thumbBtn = document.createElement('button');
  thumbBtn.type = 'button';
  thumbBtn.textContent = '🖼 Thumbnail';
  thumbBtn.title = 'Generate a custom thumbnail';
  thumbBtn.className = 'btn-action-secondary shrink-0';
  thumbBtn.addEventListener('click', () => {
    const modal = new TemplateThumbnailModal({
      appTheme: 'avatar-studio',
      layout: 'panel',
      studioId: 'avatar-studio',
      studioName: 'Avatar Studio',
      aspectRatio: '16:9',
      outputType: 'video',
      onApply: ({ imageUrl }) => {
        customThumbnailUrl = imageUrl;
        saveCustomThumbnailToCache('avatar-studio', imageUrl);
      },
      onClear: () => {
        customThumbnailUrl = null;
        clearCustomThumbnailCache('avatar-studio');
      },
    });
    mountThumbnailModal(modal);
    modal.open();
  });
  // Action row — unified Image Studio layout (Thumbnail · Advanced · Tools · Personalize)
  const advanced = createAdvancedPanel({ id: 'avatar-advanced-btn', elements: [dynamicControlsContainer] });
  arrangeActionRow(actionRow, { thumbnail: thumbBtn, advanced: advanced.button, personalize: personalizeHandle?.button });
  formCard.appendChild(createStudioActionBar({ row: actionRow, generate: genBtn }));
  formCard.appendChild(advanced.panel);

  // Native audio toggle
  const nativeAudioRow = document.createElement('div');
  nativeAudioRow.className = 'flex items-center justify-between px-2';
  nativeAudioRow.innerHTML = `
    <label class="text-xs font-bold text-secondary uppercase tracking-wider">Native Audio</label>
    <button id="avatar-native-audio-btn" class="relative h-7 w-12 rounded-full transition bg-white/10 border border-white/10" data-native-audio="false">
      <span class="absolute top-1 h-5 w-5 rounded-full bg-white transition left-1" id="avatar-native-audio-knob"></span>
    </button>
  `;
  const nativeAudioBtn = nativeAudioRow.querySelector('#avatar-native-audio-btn');
  const nativeAudioKnob = nativeAudioRow.querySelector('#avatar-native-audio-knob');
  if (nativeAudioBtn && nativeAudioKnob) {
    nativeAudioBtn.onclick = () => {
      nativeAudio = !nativeAudio;
      nativeAudioBtn.setAttribute('data-native-audio', String(nativeAudio));
      nativeAudioBtn.style.background = nativeAudio ? 'var(--cyan)' : '';
      nativeAudioBtn.style.borderColor = nativeAudio ? 'var(--cyan)' : '';
      nativeAudioKnob.style.left = nativeAudio ? 'calc(100% - 22px)' : '4px';
    };
  }
  formCard.appendChild(nativeAudioRow);
  container.appendChild(formCard);

  // Instructions
  const inlineInstructions = createInlineInstructions('avatar');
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
    // Show/hide video upload
    // FLUX 3 Avatar lists its inputs (image_url, video_url, audio_url) but has no hasVideo/hasAudio flags.
    const inputs = selectedModel.inputs || {};
    const needsVideo = Boolean(selectedModel.hasVideo || inputs.video_url || inputs.image_url);
    videoUploadGroup.classList.toggle('hidden', !needsVideo);

    // Show/hide audio upload
    const needsAudio = Boolean(selectedModel.hasAudio || inputs.audio_url);
    audioUploadGroup.classList.toggle('hidden', !needsAudio);

    // Show/hide prompt
    // Show the prompt for any model that accepts one (FLUX 3 Avatar has inputs.prompt but no hasPrompt flag).
    const needsPrompt = selectedModel.hasPrompt === true || Boolean(selectedModel.inputs?.prompt);
    // Keep it visible while it holds text, so changing the model does not hide an applied template.
    promptGroup.classList.toggle('hidden', !(needsPrompt || promptInput.value.trim() !== ''));

    // Show/hide native audio toggle based on model
    const supportsNativeAudio = selectedModel.inputs?.native_audio;
    nativeAudioRow.classList.toggle('hidden', !supportsNativeAudio);
    if (!supportsNativeAudio) nativeAudio = false;
  }

  // Generate button handler
  genBtn.onclick = async () => {
    if (!(await requireEntitlement())) return;
    const needsSource = Boolean(selectedModel.hasVideo || selectedModel.inputs?.video_url || selectedModel.inputs?.image_url);
    if (!uploadedVideoUrl && needsSource) {
      showToast('Upload a source video or image first', 'error');
      return;
    }
    if (selectedModel.hasPrompt === true && (!prompt || !prompt.trim())) {
      showToast('Please enter a prompt for this avatar model.', 'error');
      return;
    }
    const apiKey = apiKeyManager.getMuapiKey();
    if (!apiKey) { 
      AuthModal(() => genBtn.click()); 
      return; 
    }

    genBtn.disabled = true;
    genBtn.innerHTML = '<span class="animate-spin inline-block mr-2">&#9711;</span> Generating...';
    avatarAbortController = new AbortController();

    try {
      const activeProfile = (() => { try { return JSON.parse(localStorage.getItem('remix_contact_profiles') || '[]').find((p) => p.id === localStorage.getItem('remix_selected_contact_id')) || null; } catch { return null; } })();
      const params = {
        model: selectedModel.id,
        video_url: uploadedVideoUrl,
        thumbnail_url: customThumbnailUrl || undefined,
        signal: avatarAbortController.signal,
      };

      // Route by the media type the picker reported; only guess from the URL
      // when it didn't say (e.g. an old history entry without a type).
      const sourceType = uploadedSourceType
        || (/\.(mp4|webm|mov|m4v|m3u8)(?:[?#]|$)/i.test(uploadedVideoUrl || '') ? 'video'
          : /\.(png|jpe?g|webp|gif|avif|heic)(?:[?#]|$)/i.test(uploadedVideoUrl || '') ? 'image'
            // Still unknown: a portrait-only model can only mean an image.
            : (selectedModel.inputs?.image_url && !selectedModel.hasVideo && !selectedModel.inputs?.video_url) ? 'image' : null);
      if (sourceType === 'image' && uploadedVideoUrl) {
        // A still is never a video source; models that take a portrait get it as image_url.
        delete params.video_url;
        if (selectedModel.inputs?.image_url) params.image_url = uploadedVideoUrl;
        else if (needsSource) throw new Error('This model needs a source video, not an image.');
      } else if (sourceType === 'video' && uploadedVideoUrl && selectedModel.inputs?.image_url
        && !selectedModel.hasVideo && !selectedModel.inputs?.video_url) {
        // Portrait-only models (e.g. Kling Avatar, InfiniteTalk Image to Video) reject a video source.
        throw new Error('This model needs a still portrait image, not a video.');
      }
      if (uploadedAudioUrl) params.audio_url = uploadedAudioUrl;
      if (prompt) params.prompt = replaceTokensInPrompt(prompt, activeProfile);
      if (dynamicControls) {
        Object.assign(params, dynamicControls.getPayload({}));
      }
      
      const result = await muapi.generateAvatar(params);
      if (result?.url) {
        resultArea.classList.remove('hidden');
        releaseResultViewer(resultArea.__resultViewer); // a new result replaces the last viewer (no leaks)
        resultArea.__resultViewer = null;
        resultArea.innerHTML = `
          <div class="bg-card-bg/80 border border-white/10 rounded-2xl p-4">
            <video controls class="w-full rounded-xl mb-3" src="${result.url}"></video>
            <a href="${result.url}" download class="block w-full btn-secondary-modern py-2.5 rounded-xl font-bold text-sm text-center hover:shadow-glow transition-all">Download Video</a>
            <button type="button" class="publish-social-btn block w-full mt-2 bg-gradient-to-r from-[#6d5efc] to-[#a855f7] text-white py-2.5 rounded-xl font-bold text-sm text-center hover:shadow-glow transition-all">Publish to Social</button>
          </div>
        `;
        // The finished video plays in the shared viewer (the plain <video> above stays if the viewer cannot start).
        resultArea.__resultViewer = upgradeResultVideo(resultArea.querySelector('video'), { url: result.url, autoplay: false, loop: false, label: 'Generated avatar video', holderClass: 'mb-3' });
        const publishBtn = resultArea.querySelector('.publish-social-btn');
        if (publishBtn) publishBtn.onclick = () => openSocialPublish({ mediaUrl: result.url, mediaType: 'video' });
        if (result.url && /\.(mp4|webm|mov|m3u8)/i.test(result.url)) {
          const captionBtn = document.createElement('button');
          captionBtn.type = 'button';
          captionBtn.textContent = '💬 Add AI Captions';
          captionBtn.className = 'w-full bg-white/10 hover:bg-white/20 text-white py-2.5 rounded-xl font-bold text-sm border border-white/10 transition-all mt-3';
          captionBtn.onclick = () => {
            addCaptionButton({
              videoUrl: result.url,
              appTheme: 'avatar-studio',
              onComplete: (captionedUrl) => {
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
        saveGeneration({
          studio: 'avatar',
          type: 'video',
          url: result.url,
          prompt: prompt,
          model: selectedModel.id,
          parameters: { native_audio: nativeAudio },
        });
        showToast('Avatar generated successfully!', 'success');
      }
    } catch (err) {
      showToast(`Error: ${err.message}`, 'error');
    } finally {
      genBtn.disabled = false;
      genBtn.textContent = 'Generate Avatar Video';
      avatarAbortController = null;
    }
  };

  updateFormVisibility();
    const galleryAssets = getAssetsForStudio('avatar', { limit: Infinity });
    if (galleryAssets.length > 0) {
      const gallery = ExampleGallery({ studioId: 'avatar', assets: galleryAssets, maxCards: 28 });
      container.appendChild(gallery);
    }

    // Leaving the studio releases the result viewer (its listeners and mini-player).
    container.cleanup = () => { releaseResultViewer(resultArea.__resultViewer); resultArea.__resultViewer = null; };

    return container;
}
