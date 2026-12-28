import { muapi } from '../lib/muapi.js';
import { saveGeneration, confirmDeleteGeneration, readStudioHistory, refillStudioHistory } from '../lib/generationHistory.js';
import { createPendingJobTracker, resumePendingJobs } from '../lib/pendingJobs.js';
import { mountStudioChrome } from '../lib/studioChrome.js';
import { apiKeyManager } from '../lib/apiKeyManager.js';
import { uploadMediaFile } from '../lib/editor/upload.js';
import { addCaptionButton } from '../lib/editor/captionActions.js';
import { createSafeVideo } from '../lib/security.js';
import { createAdvancedControls } from '../lib/studioControls.js';
import { allowedByRules } from '../lib/videoSettings.js';
import { createReferenceUpload } from './studio/referenceUpload.js';
import { arrangeActionRow, ADVANCED_ICON } from './studio/actionRow.js';
import { openComposerPopover } from './studio/promptComposer.js';
import { createCostLine } from './studio/costEstimate.js';
import { getContinuationTargetsForEntry, buildVideoToolPayload } from '../lib/videoToolCapabilities.js';
import { getExtendedModel } from '../lib/modelInputExtensions.js';
import { t2vModels, getAspectRatiosForVideoModel, getDurationsForModel, getResolutionsForVideoModel, i2vModels, getAspectRatiosForI2VModel, getDurationsForI2VModel, getResolutionsForI2VModel, v2vModels } from '../lib/models.js';
import { AuthModal } from './AuthModal.js';
import { createUploadPicker } from './UploadPicker.js';
import { createAttachmentToolbar } from '../lib/attachmentToolbar.js';
import { resolvePrefillModel, takePrefillModelName } from '../lib/prefillModel.js';
import { createInlineInstructions } from './InlineInstructions.js';
import { getCustomThumbnailFromCache, saveCustomThumbnailToCache, clearCustomThumbnailCache, createStudioHeader } from '../lib/thumbnails.js';
import { mountPersonalizeTrigger, replaceTokensInPrompt } from './personalize/personalizePopover.js';
import { navigate } from '../lib/router.js';
import { consumeStudioPrefill } from '../lib/studioPrefill.js';
import { takeEditVideo } from '../lib/editHandoff.js';
import { saveGeneratedAsset } from '../lib/assets/assetActions.js';
import { getVideoStudioAsset } from '../lib/personalizerAdapters.js';
import { TemplateThumbnailModal, mountThumbnailModal } from './modals/TemplateThumbnailModal.jsx';
import { requireEntitlement } from '../lib/clerkEntitlements.js';
import { subscribeToGtmThumbnails } from '../lib/gtmThumbnailBridge.js';
import { getGtmContext } from '../lib/gtmContextStore.js';
import { mountUpstreamModelPicker } from './upstream-picker/mountUpstreamModelPicker.jsx';
import { videoModelPickerEntryByVariantId, PROVIDER_LOGOS, invertLogos, getProviderStyle, positionModelSelectorDropdown, renderProviderLogoImg } from '../lib/modelSelectorUI.js';
import { categorizeGenerationError, createAbortAwareGenerateButton, startGenerationProgress, showInlineError, hideInlineError } from '../lib/studioHelpers.js';
import { showToast, createLoadingOverlay, createProgressBar } from '../lib/loading.js';
import { getAssetsForStudio } from '../data/exampleGalleryAssets.js';
import ExampleGallery from './studios/ExampleGallery.js';
import { resolveTemplate, loadTemplatePrompt } from '../lib/showcaseTemplateResolver.js';
import { getAcademyCreateTarget } from '../data/academyStudioAdapters.js';
import { downloadMedia } from '../lib/resultActions/download.js';
import { createResultBar } from './studio/resultBar.js';
import { upgradeResultVideo, releaseResultViewer } from './studio/resultViewer.js';
import { openPromptGallery } from '../lib/promptGalleryIntegration.js';
import { openRecipeModal } from '../lib/recipeIntegration.js';
import { getCharacterReference, saveCharacterReference } from '../lib/characterConsistency.js';
import { openLandingPageFor } from './studio/landingPageAction.js';

export function VideoStudio() {
    const container = document.createElement('div');
    container.className = 'w-full h-full flex flex-col items-center justify-start bg-app-bg relative p-4 md:p-6 overflow-y-auto custom-scrollbar overflow-x-hidden';
  mountStudioChrome(container, { currentRoute: 'video' });

    // --- State ---
    // A model picked on the Text to Video page wins (key is always cleared; unknown names -> default).
    // The Watermark Remover page sends video-to-video tools (e.g. the watermark remover); open those in v2v mode.
    const prefillName = takePrefillModelName();
    const prefillT2V = resolvePrefillModel(t2vModels, prefillName);
    const prefillV2V = prefillT2V ? null : resolvePrefillModel(v2vModels, prefillName);
    const defaultModel = prefillT2V || prefillV2V || t2vModels[0];
    let selectedModel = defaultModel.id;
    let selectedModelName = defaultModel.name;
    let selectedAr = defaultModel.inputs?.aspect_ratio?.default || '16:9';
    let selectedDuration = defaultModel.inputs?.duration?.default || 5;
    let selectedResolution = defaultModel.inputs?.resolution?.default || '';
    let selectedQuality = defaultModel.inputs?.quality?.default || '';
    let lastGenerationId = null;
    let extendTargetId = null;
    const continuationLabel = (id) => (/4k/i.test(id) ? 'Upscale to 4K' : `Extend (${id.replace(/-extend.*$/, '').replace(/^veo3\.1.*/, 'Veo 3.1').replace(/^grok-imagine/, 'Grok Imagine').replace(/^seedance-v2\.0/, 'Seedance 2.0').replace(/^seedance-2-vip/, 'Seedance 2 VIP').replace(/^seedance-2/, 'Seedance 2')})`);
    let lastGenerationModel = null;
    let nativeAudio = false;
    let characterLock = false;
    let autoGenerate = false;
    let dropdownOpen = null;
    let selectedProvider = 'all';
    let _videoStudioOutsideClickHandler = null;
    // Generation lifecycle state. Declared in the component scope because it is
    // both written and read from the generate handler, the prompt-bar reset
    // path, and the finally/cleanup block below.
    let isLoading = false;
    let abortController = null;
    let loadingOverlay = null;
    let progressHandle = null;
    let generationError = null;
    let uploadedImageUrl = null;
    let uploadedImageUrls = []; // every picked reference; used by models that take a list
    let uploadedAudioUrl = null;
    let selectedEffect = '';
    let uploadedEndImageUrl = null;
    let imageMode = false; // false = t2v models, true = i2v models
    let refreshVideoCost = () => {};
    let v2vMode = !!prefillV2V;   // true = video-to-video tools mode
    let uploadedVideoUrl = null;
    let customThumbnailUrl = getCustomThumbnailFromCache('video-studio');
    // GTM Boost → "Make Thumbnail" saves the image for this studio; keep the
    // in-memory copy in sync so the next generation uses it.
    subscribeToGtmThumbnails(({ imageUrl }) => { customThumbnailUrl = imageUrl; }, { studioId: 'video-studio' });

    // Restore the last GTM context the user picked in the prompt modal,
    // if any. The modal persists selections to localStorage on apply; we
    // log them here so downstream features (defaults, preselects) can
    // pick them up later. The `void` keeps the variable from being
    // flagged as unused until something consumes it.
    try {
      const restoredGtmContext = getGtmContext('video-studio');
      void restoredGtmContext;
    } catch { /* ignore */ }
    
    let showAdvanced = false;

    // Camera motion controls
    const cameraMovement = 'Static';
    const motionStrength = 50;
    let cameraSpeed = 5;

    // Style presets
    let selectedStyle = 'None';


    // Read gallery / deep-link params and apply them as studio defaults.
    // This lets "Create This Style" from ExampleGallery pre-fill the studio.
    // The prompt textarea does not exist yet at this point, so the prompt is
    // kept here and applied when the textarea is built (see videoPrefill below).
    let deepLinkPrompt = '';
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const templateParam = urlParams.get('template');
      const academyParam = urlParams.get('academy-template');
      const promptParam = urlParams.get('prompt');
      const styleParam = urlParams.get('style');
      const arParam = urlParams.get('aspect_ratio');
      const durationParam = urlParams.get('duration');

      if (templateParam) {
        // MiniMax / template deep-link: resolve template and apply defaults.
        const tpl = resolveTemplate(templateParam);
        if (tpl) {
          if (tpl.model) selectedModel = tpl.model;
          if (tpl.aspectRatio) selectedAr = tpl.aspectRatio;
          if (tpl.duration) selectedDuration = tpl.duration;
          if (tpl.basePrompt) {
            const textarea = document.getElementById('v-v-prompt-textarea');
            if (textarea) textarea.value = tpl.basePrompt;
          } else if (tpl.slug) {
            loadTemplatePrompt(templateParam)
              .then((prompt) => {
                if (prompt) {
                  const textarea = document.getElementById('v-v-prompt-textarea');
                  if (textarea) textarea.value = prompt;
                }
              })
              .catch(() => {});
          }
        }
      }

      if (academyParam || promptParam) {
        // Academy / direct-studio deep-link.
        const target = academyParam ? getAcademyCreateTarget(academyParam) : null;
        const params = target?.params || {};
        deepLinkPrompt = params.prompt || promptParam || '';
        if (params.style) selectedStyle = params.style;
        if (params.aspect_ratio) selectedAr = params.aspect_ratio;
        if (params.duration) selectedDuration = params.duration;
      }
    } catch { /* ignore */ }

    const getCurrentModels = () => v2vMode ? v2vModels : (imageMode ? i2vModels : t2vModels);
    const getCurrentAspectRatios = (id) => imageMode ? getAspectRatiosForI2VModel(id) : getAspectRatiosForVideoModel(id);
    const getCurrentDurations = (id) => imageMode ? getDurationsForI2VModel(id) : getDurationsForModel(id);
    const getCurrentResolutions = (id) => imageMode ? getResolutionsForI2VModel(id) : getResolutionsForVideoModel(id);
    const getCurrentModel = () => getCurrentModels().find(m => m.id === selectedModel);
    const getQualitiesForModel = (id) => {
        const model = getCurrentModels().find(m => m.id === id);
        return model?.inputs?.quality?.enum || [];
    };

    // ==========================================
    // 1. HERO SECTION
    // ==========================================
    const hero = document.createElement('div');
    hero.className = 'flex flex-col items-center mb-2 md:mb-4 animate-fade-in-up transition-all duration-700 w-full';
    hero.appendChild(createStudioHeader('video', 'Video Studio', 'Create AI videos from text and images with 15+ models'));

    container.appendChild(hero);

    // ==========================================
    // 2. PROMPT BAR
    // ==========================================
    const promptWrapper = document.createElement('div');
    promptWrapper.className = 'w-full relative z-40 animate-fade-in-up';
    promptWrapper.style.animationDelay = '0.2s';

    const bar = document.createElement('div');
    bar.className = 'w-full bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-[1.5rem] md:rounded-[2.5rem] p-3 md:p-5 flex flex-col gap-3 md:gap-5 shadow-3xl';

    const topRow = document.createElement('div');
    // Phones and tablets: let the attachment buttons wrap and give the prompt its own full-width line; xl (1280px) and up stay one row; at 1024px the row is too wide for one line.
    topRow.className = 'flex flex-wrap xl:flex-nowrap items-start gap-3 xl:gap-5 px-2';

    // --- Image Upload Picker (Image-to-Video) ---
    // Video-to-video models that also take a character image (Motion transfer).
    const v2vNeedsImage = () => v2vMode && !!v2vModels.find((m) => m.id === selectedModel)?.inputs?.image_url;
    // A text- or video-input model that takes reference images keeps the model when one is added.
    const keepsModelOnImage = () => v2vNeedsImage()
        || (!imageMode && !!getCurrentModels().find((m) => m.id === selectedModel)?.inputs?.images_list);
    // The full reference list, while it still belongs to the image that is selected.
    const referenceImages = () => (uploadedImageUrls[0] === uploadedImageUrl ? uploadedImageUrls : [uploadedImageUrl].filter(Boolean));
    const picker = createUploadPicker({
        anchorContainer: container,
        onSelect: ({ url, urls }) => {
            uploadedImageUrl = url;
            uploadedImageUrls = urls?.length ? urls : [url];
            if (v2vNeedsImage()) return; // keep the motion video and its model
            if (keepsModelOnImage()) return; // the chosen model takes this image itself
            // Clear video mode if active
            if (v2vMode) {
                uploadedVideoUrl = null;
                v2vMode = false;
                showVideoIcon();
            }
            if (!imageMode) {
                imageMode = true;
                selectedModel = i2vModels[0].id;
                selectedModelName = i2vModels[0].name;
                document.getElementById('v-model-btn-label').textContent = selectedModelName;
                updateModelBtnIcon();
                updateControlsForModel(selectedModel);
            }
            textarea.placeholder = 'Describe the motion or effect (optional)';
            textarea.disabled = false;
        },
        onClear: () => {
            uploadedImageUrl = null;
            uploadedImageUrls = [];
            if (keepsModelOnImage()) return;
            imageMode = false;
        selectedModel = t2vModels[0].id;
        selectedModelName = t2vModels[0].name;
        document.getElementById('v-model-btn-label').textContent = selectedModelName;
        updateModelBtnIcon();
        updateControlsForModel(selectedModel);
            textarea.placeholder = 'Describe the video you want to create';
            textarea.disabled = false;
        }
    });
    topRow.appendChild(picker.trigger);

    // Pexels browse button for i2v reference image
    const pexelsImageBtn = document.createElement('button');
    pexelsImageBtn.type = 'button';
    pexelsImageBtn.title = 'Browse stock photos for i2v reference';
    pexelsImageBtn.className = 'w-10 h-10 shrink-0 rounded-xl border transition-all flex items-center justify-center bg-white/5 border-white/10 hover:bg-white/10 hover:border-primary/40 group relative overflow-hidden';
    pexelsImageBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-secondary group-hover:text-primary"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>';
    pexelsImageBtn.onclick = async () => {
      const { browsePexelsImages } = await import('../lib/studioPexels.js');
      browsePexelsImages({
        title: 'Select Reference Image for Video',
        studioName: 'Video Studio',
        button: pexelsImageBtn,
        attribution: 'pexels-video-image-attribution',
        onRemove: () => picker.clear(),
        onSelect: (asset) => {
          uploadedImageUrl = asset.src?.large || asset.url || asset.original;
          if (v2vMode) {
            uploadedVideoUrl = null;
            v2vMode = false;
            showVideoIcon();
          }
          if (!imageMode) {
            imageMode = true;
            selectedModel = i2vModels[0]?.id || selectedModel;
            selectedModelName = i2vModels[0]?.name || selectedModelName;
            const modelLabel = document.getElementById('v-model-btn-label');
            if (modelLabel) modelLabel.textContent = selectedModelName;
            updateModelBtnIcon();
            updateControlsForModel(selectedModel);
          }
          textarea.placeholder = 'Describe the motion or effect (optional)';
          textarea.disabled = false;
          const attrContainer = document.getElementById('pexels-video-image-attribution');
          if (attrContainer) {
            attrContainer.innerHTML = '';
            import('../lib/attributionChip.js').then(mod => mod.renderAttributionChip(asset, attrContainer));
          }
        }
      });
    };
    topRow.appendChild(pexelsImageBtn);

    container.appendChild(picker.panel);

    // --- Last Frame extraction for I2V ---
    const lastFrameInput = document.createElement('input');
    lastFrameInput.type = 'file';
    lastFrameInput.accept = 'video/*';
    lastFrameInput.className = 'hidden';

    const lastFrameBtn = document.createElement('button');
    lastFrameBtn.type = 'button';
    lastFrameBtn.title = 'Use last frame of a video as I2V source';
    lastFrameBtn.className = 'w-10 h-10 shrink-0 rounded-xl border transition-all flex items-center justify-center relative overflow-hidden mt-1.5 bg-white/5 border-white/10 hover:bg-white/10 hover:border-primary/40 group';
    lastFrameBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-muted group-hover:text-primary transition-colors"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><polyline points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/><text x="12" y="14" text-anchor="middle" font-size="7" fill="currentColor" stroke="none">⏱</text></svg>`;
    lastFrameBtn.appendChild(lastFrameInput);

    lastFrameBtn.onclick = (e) => {
        e.stopPropagation();
        lastFrameInput.click();
    };

    lastFrameInput.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const apiKey = apiKeyManager.getKey();
        if (!apiKey) { AuthModal(() => lastFrameInput.click()); return; }
        lastFrameBtn.disabled = true;
        lastFrameBtn.innerHTML = `<span class="animate-spin text-primary text-sm">◌</span>`;
        try {
            const frameUrl = await extractLastFrame(file);
            if (frameUrl) {
                uploadedImageUrl = frameUrl;
                picker.reset && picker.reset();
                if (!imageMode) {
                    imageMode = true;
                    selectedModel = i2vModels[0].id;
                    selectedModelName = i2vModels[0].name;
                    updateModelBtnIcon();
                    updateControlsForModel(selectedModel);
                }
                textarea.placeholder = 'Describe the motion or effect (optional)';
                textarea.disabled = false;
                showToast('Last frame loaded for I2V', 'success');
            }
        } catch (err) {
            showToast('Failed to extract last frame: ' + err.message, 'error');
        } finally {
            lastFrameBtn.disabled = false;
            lastFrameBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-muted group-hover:text-primary transition-colors"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><polyline points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/><text x="12" y="14" text-anchor="middle" font-size="7" fill="currentColor" stroke="none">⏱</text></svg>`;
            lastFrameInput.value = '';
        }
    };

    topRow.appendChild(lastFrameBtn);

    // --- End Frame upload (I2V end frame image) ---
    const endFrameInput = document.createElement('input');
    endFrameInput.type = 'file';
    endFrameInput.accept = 'image/*';
    endFrameInput.className = 'hidden';

    const endFrameBtn = document.createElement('button');
    endFrameBtn.type = 'button';
    endFrameBtn.title = 'Upload end frame image for I2V';
    endFrameBtn.className = 'w-10 h-10 shrink-0 rounded-xl border transition-all flex items-center justify-center relative overflow-hidden mt-1.5 bg-white/5 border-white/10 hover:bg-white/10 hover:border-primary/40 group';
    endFrameBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-muted group-hover:text-primary transition-colors"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><polyline points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/><text x="12" y="14" text-anchor="middle" font-size="7" fill="currentColor" stroke="none">⏮</text></svg>`;
    endFrameBtn.appendChild(endFrameInput);

    endFrameBtn.onclick = (e) => {
        e.stopPropagation();
        if (uploadedEndImageUrl) {
            uploadedEndImageUrl = null;
            endFrameBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-muted group-hover:text-primary transition-colors"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><polyline points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/><text x="12" y="14" text-anchor="middle" font-size="7" fill="currentColor" stroke="none">⏮</text></svg>`;
            endFrameBtn.classList.remove('border-primary/60');
            endFrameBtn.classList.add('border-white/10');
        } else {
            endFrameInput.click();
        }
    };

    endFrameInput.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const apiKey = apiKeyManager.getKey();
        if (!apiKey) { AuthModal(() => endFrameInput.click()); return; }
        endFrameBtn.disabled = true;
        endFrameBtn.innerHTML = `<span class="animate-spin text-primary text-sm">◌</span>`;
        try {
            const url = await uploadMediaFile(file);
            if (url) {
                uploadedEndImageUrl = url;
                endFrameBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-primary"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><polyline points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/><text x="12" y="14" text-anchor="middle" font-size="7" fill="currentColor" stroke="none">⏮</text></svg>`;
                endFrameBtn.classList.remove('border-white/10');
                endFrameBtn.classList.add('border-primary/60');
                showToast('End frame loaded', 'success');
            }
        } catch (err) {
            if (err.message === 'Please sign in and add api credits.') {
              window.alert(err.message);
            } else {
              showToast('Failed to upload end frame: ' + err.message, 'error');
            }
        } finally {
            endFrameBtn.disabled = false;
            endFrameInput.value = '';
        }
    };

    topRow.appendChild(endFrameBtn);

    // --- Video Upload Picker (Video-to-Video) ---
    const videoFileInput = document.createElement('input');
    videoFileInput.type = 'file';
    videoFileInput.accept = 'video/*';
    videoFileInput.className = 'hidden';

    const videoPickerBtn = document.createElement('button');
    videoPickerBtn.type = 'button';
    videoPickerBtn.title = 'Upload video to remove watermark';
    videoPickerBtn.className = 'w-10 h-10 shrink-0 rounded-xl border transition-all flex items-center justify-center relative overflow-hidden mt-1.5 bg-white/5 border-white/10 hover:bg-white/10 hover:border-primary/40 group';

    const videoIconEl = document.createElement('div');
    videoIconEl.className = 'flex items-center justify-center w-full h-full';
    videoIconEl.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-muted group-hover:text-primary transition-colors"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>`;

    const videoSpinnerEl = document.createElement('div');
    videoSpinnerEl.className = 'hidden items-center justify-center w-full h-full';
    videoSpinnerEl.innerHTML = `<span class="animate-spin text-primary text-sm">◌</span>`;

    const videoReadyEl = document.createElement('div');
    videoReadyEl.className = 'hidden items-center justify-center w-full h-full';
    videoReadyEl.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-primary"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/><polyline points="7 10 10 13 15 8" stroke="#d9ff00" stroke-width="2.5"/></svg>`;

    videoPickerBtn.appendChild(videoFileInput);
    videoPickerBtn.appendChild(videoIconEl);
    videoPickerBtn.appendChild(videoSpinnerEl);
    videoPickerBtn.appendChild(videoReadyEl);

    // --- Audio upload, for models that declare `audio_url` ---
    const audioFileInput = document.createElement('input');
    audioFileInput.type = 'file';
    audioFileInput.accept = 'audio/*';
    audioFileInput.className = 'hidden';
    const audioBtn = document.createElement('button');
    audioBtn.type = 'button';
    audioBtn.id = 'v-audio-btn';
    audioBtn.className = 'shrink-0 h-10 px-3 mt-1.5 rounded-xl border text-xs font-bold bg-white/5 border-white/10 text-secondary hover:bg-white/10 hover:border-primary/40';
    audioBtn.textContent = '🎵 Audio';
    audioBtn.style.display = 'none';
    const clearAudio = () => {
        uploadedAudioUrl = null;
        audioFileInput.value = '';
        audioBtn.textContent = '🎵 Audio';
        audioBtn.title = '';
    };
    // A second click removes the attached file.
    audioBtn.onclick = () => (uploadedAudioUrl ? clearAudio() : audioFileInput.click());
    audioFileInput.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        if (!apiKeyManager.getKey()) { AuthModal(() => audioFileInput.click()); return; }
        audioBtn.disabled = true;
        audioBtn.textContent = 'Uploading…';
        try {
            uploadedAudioUrl = await uploadMediaFile(file);
            audioBtn.title = `${file.name} (click to remove)`;
        } catch (err) {
            showToast('Failed to upload audio: ' + err.message, 'error');
        } finally {
            audioBtn.disabled = false;
            audioBtn.textContent = uploadedAudioUrl ? '🎵 Audio ✓' : '🎵 Audio';
            audioFileInput.value = '';
        }
    };
    topRow.appendChild(audioFileInput);
    topRow.appendChild(audioBtn);

    // --- Extra reference video / audio, under whichever name the model declares ---
    const referenceUploads = [
        createReferenceUpload('video', ['video_files', 'videos_list', 'reference_videos', 'reference_video_urls', 'reference_video_url']),
        createReferenceUpload('audio', ['audio_files', 'audios_list', 'reference_audios']),
    ];
    // Their own line: in the top row they squeeze the prompt box.
    const referenceRow = document.createElement('div');
    referenceRow.className = 'flex flex-wrap gap-3 px-2';
    referenceRow.style.display = 'none';
    referenceUploads.forEach((ref) => referenceRow.appendChild(ref.element));
    const referenceParams = () => Object.assign({}, ...referenceUploads.map((ref) => ref.params()));

    const showVideoIcon = () => {
        videoIconEl.classList.replace('hidden', 'flex');
        videoSpinnerEl.classList.add('hidden'); videoSpinnerEl.classList.remove('flex');
        videoReadyEl.classList.add('hidden'); videoReadyEl.classList.remove('flex');
        videoPickerBtn.classList.remove('border-primary/60');
        videoPickerBtn.classList.add('border-white/10');
        videoPickerBtn.title = 'Upload video to remove watermark';
    };

    const showVideoSpinner = () => {
        videoIconEl.classList.add('hidden'); videoIconEl.classList.remove('flex');
        videoSpinnerEl.classList.replace('hidden', 'flex');
        videoReadyEl.classList.add('hidden'); videoReadyEl.classList.remove('flex');
    };

    const showVideoReady = (filename) => {
        videoIconEl.classList.add('hidden'); videoIconEl.classList.remove('flex');
        videoSpinnerEl.classList.add('hidden'); videoSpinnerEl.classList.remove('flex');
        videoReadyEl.classList.replace('hidden', 'flex');
        videoPickerBtn.classList.remove('border-white/10');
        videoPickerBtn.classList.add('border-primary/60');
        videoPickerBtn.title = `${filename} — click to clear`;
    };

    const clearVideoUpload = () => {
        uploadedVideoUrl = null;
        v2vMode = false;
        showVideoIcon();
        selectedModel = t2vModels[0].id;
        selectedModelName = t2vModels[0].name;
        updateModelBtnIcon();
        updateControlsForModel(selectedModel);
        textarea.placeholder = 'Describe the video you want to create';
        textarea.disabled = false;
    };

    videoPickerBtn.onclick = (e) => {
        e.stopPropagation();
        if (uploadedVideoUrl) {
            clearVideoUpload();
        } else {
            videoFileInput.click();
        }
    };

    // Puts an already-hosted video in the source slot, the same way an upload does.
    const applySourceVideo = (url, name) => {
        uploadedVideoUrl = url;
        showVideoReady(name);
        if (imageMode) {
            picker.reset();
            uploadedImageUrl = null;
            imageMode = false;
        }
        const keepChosenModel = v2vMode && v2vModels.some((m) => m.id === selectedModel);
        v2vMode = true;
        if (keepChosenModel) {
            refreshVideoCost(v2vModels.find((m) => m.id === selectedModel));
            if (v2vNeedsImage() && !uploadedImageUrl) picker.trigger.click();
        } else {
            selectedModel = v2vModels[0].id;
            selectedModelName = v2vModels[0].name;
            const modelLabel = container.querySelector('#v-model-btn-label');
            if (modelLabel) modelLabel.textContent = selectedModelName;
            updateModelBtnIcon();
            updateControlsForModel(selectedModel);
            textarea.placeholder = 'Video ready — click Generate to remove watermark';
            textarea.disabled = true;
        }
    };

    videoFileInput.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const apiKey = apiKeyManager.getKey();
        if (!apiKey) {
            AuthModal(() => videoFileInput.click());
            return;
        }

        showVideoSpinner();
        try {
            const url = await uploadMediaFile(file);
            applySourceVideo(url, file.name);
        } catch (err) {
            showVideoIcon();
            if (err.message === 'Please sign in and add api credits.') {
              window.alert(err.message);
            } else {
              showInlineError(container, 'Video upload failed: ' + err.message);
            }
        }
        videoFileInput.value = '';
    };

    topRow.appendChild(videoPickerBtn);

    // Pexels browse button for v2v source video
    const pexelsVideoBtn = document.createElement('button');
    pexelsVideoBtn.type = 'button';
    pexelsVideoBtn.title = 'Browse stock videos for v2v input';
    pexelsVideoBtn.className = 'w-10 h-10 shrink-0 rounded-xl border transition-all flex items-center justify-center bg-white/5 border-white/10 hover:bg-white/10 hover:border-primary/40 group relative overflow-hidden';
    pexelsVideoBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-secondary group-hover:text-primary"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>';
    pexelsVideoBtn.onclick = async () => {
      const { browsePexelsVideos } = await import('../lib/studioPexels.js');
      browsePexelsVideos({
        title: 'Select Source Video',
        studioName: 'Video Studio',
        button: pexelsVideoBtn,
        attribution: 'pexels-video-video-attribution',
        onRemove: () => clearVideoUpload(),
        onSelect: (asset) => {
          uploadedVideoUrl = asset.video_files?.[0]?.link || asset.url || asset.original;
          if (imageMode) {
            picker.reset();
            uploadedImageUrl = null;
            imageMode = false;
          }
          v2vMode = true;
          selectedModel = v2vModels[0]?.id || selectedModel;
          selectedModelName = v2vModels[0]?.name || selectedModelName;
          const modelLabel = document.getElementById('v-model-btn-label');
          if (modelLabel) modelLabel.textContent = selectedModelName;
          updateModelBtnIcon();
          updateControlsForModel(selectedModel);
          textarea.placeholder = 'Describe the video you want to create';
          textarea.disabled = false;
          const attrContainer = document.getElementById('pexels-video-video-attribution');
          if (attrContainer) {
            attrContainer.innerHTML = '';
            import('../lib/attributionChip.js').then(mod => mod.renderAttributionChip(asset, attrContainer));
          }
        }
      });
    };
    topRow.appendChild(pexelsVideoBtn);

    // Attribution containers
    const pexelsVideoImageAttr = document.createElement('div');
    pexelsVideoImageAttr.id = 'pexels-video-image-attribution';
    pexelsVideoImageAttr.className = 'mt-1';
    topRow.appendChild(pexelsVideoImageAttr);

    const pexelsVideoVideoAttr = document.createElement('div');
    pexelsVideoVideoAttr.id = 'pexels-video-video-attribution';
    pexelsVideoVideoAttr.className = 'mt-1';
    topRow.appendChild(pexelsVideoVideoAttr);

    const textarea = document.createElement('textarea');
    textarea.setAttribute('data-studio-prompt', '');
    textarea.id = 'v-v-prompt-textarea';
    textarea.placeholder = 'Describe the video you want to create';
    textarea.className = 'flex-1 min-w-0 basis-full xl:basis-0 bg-transparent border-none text-white text-base md:text-xl placeholder:text-muted focus:outline-none resize-none pt-2.5 leading-relaxed min-h-[40px] max-h-[150px] md:max-h-[250px] overflow-y-auto custom-scrollbar';
    textarea.rows = 1;
    textarea.setAttribute('aria-label', 'Video prompt');
    textarea.oninput = () => {
        textarea.style.height = 'auto';
        const maxHeight = window.innerWidth < 768 ? 150 : 250;
        textarea.style.height = Math.min(textarea.scrollHeight, maxHeight) + 'px';
    };

    let videoPrefill = '';
    let stagedReferenceImageUrl = null;
    let stagedAspectRatio = null;
    try {
        const raw = localStorage.getItem('prefill_prompt');
        if (raw) {
            localStorage.removeItem('prefill_prompt');
            videoPrefill = raw;
        }
    } catch { /* ignore */ }
    // A sketch from Image Studio's Draw modal arrives as the start frame.
    try {
        const startFrame = localStorage.getItem('video_prefill_start_frame');
        if (startFrame) {
            localStorage.removeItem('video_prefill_start_frame');
            setTimeout(() => picker.setImage(startFrame), 150);
        }
    } catch { /* ignore */ }
    if (!videoPrefill) {
        const staged = consumeStudioPrefill('video');
        if (staged) {
            if (staged.model) selectedModel = staged.model;
            videoPrefill = staged.prompt || '';
            autoGenerate = Boolean(staged.autoGenerate);
            stagedReferenceImageUrl = staged.params?.referenceImageUrl || null;
            stagedAspectRatio = staged.params?.aspectRatio || null;
        }
    }
    if (!videoPrefill && deepLinkPrompt) videoPrefill = deepLinkPrompt;
    if (videoPrefill) {
        textarea.value = videoPrefill;
        requestAnimationFrame(() => {
            textarea.style.height = 'auto';
            const maxHeight = window.innerWidth < 768 ? 150 : 250;
            textarea.style.height = Math.min(textarea.scrollHeight, maxHeight) + 'px';
        });
    }

    topRow.appendChild(textarea);

    // Attachment toolbar (Start frame / End frame / Image / Video / Audio)
    const attachmentToolbar = createAttachmentToolbar({
      container: topRow,
      getTextarea: () => textarea,
      acceptAudio: false,
      onUpload: async (key, file) => {
        try {
          const url = await uploadMediaFile(file);
          if (key === 'startFrame' || key === 'endFrame') {
            uploadedImageUrl = url;
            if (!imageMode) {
              imageMode = true;
              selectedModel = i2vModels[0]?.id || selectedModel;
              selectedModelName = i2vModels[0]?.name || selectedModelName;
              const modelLabel = document.getElementById('v-model-btn-label');
              if (modelLabel) modelLabel.textContent = selectedModelName;
              updateModelBtnIcon();
              updateControlsForModel(selectedModel);
            }
            textarea.placeholder = 'Describe the motion or effect (optional)';
            textarea.disabled = false;
            showToast('Start frame loaded for I2V', 'success');
          } else if (key === 'image') {
            uploadedImageUrl = url;
            if (!imageMode) {
              imageMode = true;
              selectedModel = i2vModels[0]?.id || selectedModel;
              selectedModelName = i2vModels[0]?.name || selectedModelName;
              const modelLabel = document.getElementById('v-model-btn-label');
              if (modelLabel) modelLabel.textContent = selectedModelName;
              updateModelBtnIcon();
              updateControlsForModel(selectedModel);
            }
            textarea.placeholder = 'Describe the motion or effect (optional)';
            textarea.disabled = false;
          } else if (key === 'video') {
            uploadedVideoUrl = url;
            if (imageMode) {
              picker.reset && picker.reset();
              uploadedImageUrl = null;
              imageMode = false;
            }
            v2vMode = true;
            selectedModel = v2vModels[0]?.id || selectedModel;
            selectedModelName = v2vModels[0]?.name || selectedModelName;
            const modelLabel = document.getElementById('v-model-btn-label');
            if (modelLabel) modelLabel.textContent = selectedModelName;
            updateModelBtnIcon();
            updateControlsForModel(selectedModel);
            textarea.placeholder = 'Video ready — click Generate to remove watermark';
            textarea.disabled = true;
          }
        } catch (err) {
          if (err.message === 'Please sign in and add api credits.') {
            window.alert(err.message);
          } else {
            showToast('Attachment upload failed: ' + err.message, 'error');
          }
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
            openGTMPromptModal('video-studio', (prompt) => {
              textarea.value = prompt;
              textarea.dispatchEvent(new Event('input', { bubbles: true }));
              textarea.focus();
              textarea.style.height = 'auto';
              textarea.style.height = Math.min(textarea.scrollHeight, 250) + 'px';
            }, { basePrompt: textarea.value });
          }).catch(() => {});
        } else if (action === 'recipe') {
          openRecipeModal({ studio: 'video' }).catch(() => {});
        } else if (action === 'prompts') {
          openPromptGallery({
            appTheme: 'video-studio',
            onSelect: (prompt) => {
              const ta = document.getElementById('v-v-prompt-textarea');
              if (ta) {
                ta.value = prompt;
                ta.dispatchEvent(new Event('input', { bubbles: true }));
                ta.focus();
                ta.style.height = 'auto';
                ta.style.height = Math.min(ta.scrollHeight, 250) + 'px';
              }
            }
          }).catch(() => {});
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

    const toolbar = document.createElement('div');
    toolbar.className = 'flex items-center gap-1.5 p-1 rounded-xl bg-white/[0.03] border border-white/[0.06]';
    toolbar.appendChild(enhanceMenu);
    topRow.appendChild(toolbar);

    bar.appendChild(topRow);
    bar.appendChild(referenceRow);

    // Extend mode banner (shown when extend model is active, not editable by user)
    const extendBanner = document.createElement('div');
    extendBanner.className = 'hidden items-center gap-2 px-4 py-2 mx-2 mt-2 bg-primary/10 border border-primary/20 rounded-xl text-xs text-primary';
    extendBanner.innerHTML = `
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
        <span>Extending previous Seedance 2.0 generation — add an optional prompt to guide the continuation</span>
    `;
    bar.appendChild(extendBanner);

    // Bottom Row: Controls
    const bottomRow = document.createElement('div');
    bottomRow.className = 'flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 px-2 pt-4 border-t border-white/5';

    const controlsLeft = document.createElement('div');
    // Wraps: a sideways scroll hid Personalize beside Generate on laptop widths.
    controlsLeft.className = 'flex flex-wrap items-center gap-1.5 md:gap-2.5 relative min-w-0 flex-1';

    const createControlBtn = (icon, label, id, tooltip) => {
        const btn = document.createElement('button');
        btn.id = id;
        btn.className = 'flex items-center gap-1.5 md:gap-2.5 px-3 md:px-4 py-2 md:py-2.5 bg-white/5 hover:bg-white/10 rounded-xl md:rounded-2xl transition-all border border-white/5 group whitespace-nowrap';
        if (tooltip) btn.setAttribute('data-tooltip', tooltip);
        btn.innerHTML = `
            ${icon}
            <span id="${id}-label" class="text-xs font-bold text-white group-hover:text-primary transition-colors">${label}</span>
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" class="opacity-20 group-hover:opacity-100 transition-opacity"><path d="M6 9l6 6 6-6"/></svg>
        `;
        return btn;
    };

    const modelBtn = createControlBtn(`
        <div id="v-model-btn-icon" class="w-5 h-5 rounded-md flex items-center justify-center overflow-hidden bg-white/5"></div>
    `, selectedModelName, 'v-model-btn', 'Select AI video model');

    const updateModelBtnIcon = () => {
        // The button may not be in the document yet on first call.
        const iconEl = modelBtn.querySelector('#v-model-btn-icon') || document.getElementById('v-model-btn-icon');
        if (!iconEl) return;
        const allCurrentModels = [...t2vModels, ...i2vModels, ...v2vModels];
        const current = allCurrentModels.find(m => m.id === selectedModel);
        // Same source as upstream: the picker family's provider.
        const provider = videoModelPickerEntryByVariantId.get(selectedModel)?.family.provider
            || current?.provider || 'muapi';
        const logoUrl = PROVIDER_LOGOS[provider];
        if (logoUrl) {
            iconEl.innerHTML = renderProviderLogoImg(provider, '', 'w-full h-full object-contain', invertLogos.includes(provider) ? 'invert' : '');
        } else {
            const style = getProviderStyle(provider);
            iconEl.innerHTML = `<span class="text-[10px] font-black text-black">${style.text}</span>`;
            iconEl.className = 'w-5 h-5 bg-primary rounded-md flex items-center justify-center shadow-lg shadow-primary/20';
        }
    };
    updateModelBtnIcon();

    const arBtn = createControlBtn(`
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="opacity-60 text-secondary"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/></svg>
    `, selectedAr, 'v-ar-btn', 'Change aspect ratio');

    const durationBtn = createControlBtn(`
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="opacity-60 text-secondary"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
    `, `${selectedDuration}s`, 'v-duration-btn', 'Set video duration');

    const resolutionBtn = createControlBtn(`
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="opacity-60 text-secondary"><path d="M6 2L3 6v15a2 2 0 002 2h14a2 2 0 002-2V6l-3-4H6z"/></svg>
    `, selectedResolution || '720p', 'v-resolution-btn', 'Set output resolution');

    const qualityBtn = createControlBtn(`
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="opacity-60 text-secondary"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
    `, selectedQuality || 'basic', 'v-quality-btn', 'Set output quality');

    // Source / workflow menu (upstream's Video modes): picks the matching model
    // and asks for the media that mode needs.
    const WORKFLOWS = [
        { id: 'text', label: 'Text to video', kind: 't2v' },
        { id: 'image', label: 'Animate image', kind: 'i2v' },
        { id: 'keyframes', label: 'Keyframes (start + end)', kind: 'i2v', model: 'seedance-2-first-last-frame' },
        { id: 'references', label: 'References', kind: 'i2v', model: 'seedance-2-omni-reference' },
        { id: 'edit', label: 'Edit video', kind: 'v2v', model: 'wan2.2-edit-video' },
        { id: 'extend', label: 'Extend uploaded video', kind: 'v2v', model: 'wan2.7-video-extend' },
        { id: 'motion', label: 'Motion transfer', kind: 'v2v', model: 'wan2.2-animate' },
    ];
    const workflowBtn = createControlBtn(`
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="opacity-60 text-secondary"><path d="M4 6h16M4 12h10M4 18h6"/></svg>
    `, 'Source', 'v-workflow-btn', 'Video source / workflow');
    workflowBtn.dataset.workflowPill = '';
    const applyWorkflow = (w) => {
        const list = w.kind === 'v2v' ? v2vModels : w.kind === 'i2v' ? i2vModels : t2vModels;
        const model = list.find((m) => m.id === w.model) || list[0];
        if (!model) return;
        if (w.kind !== 'v2v' && uploadedVideoUrl) { uploadedVideoUrl = null; showVideoIcon(); }
        const keepImage = w.kind === 'v2v' && !!model.inputs?.image_url;
        if (w.kind !== 'i2v' && imageMode && !keepImage) { picker.reset(); uploadedImageUrl = null; }
        imageMode = w.kind === 'i2v';
        v2vMode = w.kind === 'v2v';
        selectedModel = model.id;
        selectedModelName = model.name;
        const label = document.getElementById('v-model-btn-label');
        if (label) label.textContent = selectedModelName;
        const wl = workflowBtn.querySelector('#v-workflow-btn-label');
        if (wl) wl.textContent = w.label;
        updateModelBtnIcon();
        updateControlsForModel(selectedModel);
        textarea.disabled = false;
        if (w.kind === 'i2v' && !uploadedImageUrl) picker.trigger.click();
        if (w.kind === 'v2v' && !uploadedVideoUrl) videoFileInput.click();
        else if (keepImage && !uploadedImageUrl) picker.trigger.click();
    };
    let menuSpec = null; // items for the generic 'menu' dropdown

    // Sits with the media inputs (it decides which media the run needs).
    const topRowTextarea = topRow.querySelector('textarea');
    if (topRowTextarea) topRow.insertBefore(workflowBtn, topRowTextarea); else topRow.appendChild(workflowBtn);
    workflowBtn.classList.add('shrink-0', 'self-center');
    // Effect picker, for effect models (they declare `name`).
    const effectSelect = document.createElement('select');
    effectSelect.id = 'v-effect-select';
    effectSelect.setAttribute('aria-label', 'Effect');
    effectSelect.className = 'max-w-[180px] px-3 py-2 md:py-2.5 bg-white/5 rounded-xl md:rounded-2xl border border-white/5 text-xs font-bold text-white focus:outline-none';
    effectSelect.style.display = 'none';
    effectSelect.onchange = () => { selectedEffect = effectSelect.value; };

    controlsLeft.appendChild(modelBtn);
    controlsLeft.appendChild(effectSelect);
    controlsLeft.appendChild(arBtn);
    controlsLeft.appendChild(durationBtn);
    controlsLeft.appendChild(resolutionBtn);
    controlsLeft.appendChild(qualityBtn);


    // Advanced options toggle button
    const advancedBtn = createControlBtn(ADVANCED_ICON, 'Advanced', 'v-advanced-btn', 'Show advanced options');
    controlsLeft.appendChild(advancedBtn);

// Motion & Style toggle button
    const motionStyleBtn = createControlBtn(`
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="opacity-60 text-secondary"><path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/></svg>
    `, 'Motion & Style', 'v-motion-style-btn', 'Camera movement, motion strength & style presets');
    controlsLeft.appendChild(motionStyleBtn);

    // Personalize button + inline popover (shared module, reusable across AI apps)
    const personalizeHandle = mountPersonalizeTrigger({
      controlsContainer: controlsLeft,
      label: 'Personalize',
      tooltip: 'Personalize with a discovered contact',
      appId: 'ai-video-agency',
      studioId: 'video',
      studioName: 'Video Studio',
      returnRoute: 'video',
      getTextarea: () => document.getElementById('v-v-prompt-textarea'),
      getAsset: () => {
        const textarea = document.getElementById('v-v-prompt-textarea');
        return getVideoStudioAsset({
          textarea: textarea || undefined,
          selectedModel,
          selectedAr,
          selectedDuration,
          uploadedImageUrl,
          uploadedVideoUrl,
          resultVideo: document.querySelector('#v-result-video'),
          generationHistory,
        });
      },
      getResult: () => { const el = document.querySelector('#v-result-video'); return el ? (el.currentSrc || el.src || '') : ''; },
      getProject: () => ({}),
      getPersonalizableFields: () => {
        const textarea = document.getElementById('v-v-prompt-textarea');
        return [
          { id: 'prompt', label: 'Prompt', type: 'text', value: textarea?.value?.trim() || '', supportsPersonalization: true },
          { id: 'model', label: 'Model', type: 'text', value: selectedModel || '', supportsPersonalization: false },
          { id: 'aspectRatio', label: 'Aspect Ratio', type: 'text', value: selectedAr || '', supportsPersonalization: false },
          { id: 'duration', label: 'Duration', type: 'number', value: selectedDuration ?? null, supportsPersonalization: false },
        ];
      },
      getPreview: () => {
        const vid = document.querySelector('#v-result-video');
        return vid?.src || '';
      },
    });


    // Initial visibility (t2v mode)
    const initDurations = getDurationsForModel(defaultModel.id);
    durationBtn.style.display = initDurations.length > 0 ? 'flex' : 'none';
    const initResolutions = getResolutionsForVideoModel(defaultModel.id);
    resolutionBtn.style.display = initResolutions.length > 0 ? 'flex' : 'none';
    qualityBtn.style.display = 'none';

    // Thumbnail studio button — next to creation controls
    const thumbBtn = document.createElement('button');
    thumbBtn.type = 'button';
    thumbBtn.textContent = '🖼 Thumbnail';
    thumbBtn.title = 'Generate a custom thumbnail';
    thumbBtn.className = 'btn-action-secondary shrink-0';
    thumbBtn.addEventListener('click', () => {
    const modal = new TemplateThumbnailModal({
      appTheme: 'video-studio',
      layout: 'panel',
        studioId: 'video-studio',
        studioName: 'Video Studio',
        aspectRatio: selectedAr || '16:9',
        outputType: 'video',
        onApply: ({ imageUrl }) => {
          customThumbnailUrl = imageUrl;
          saveCustomThumbnailToCache('video-studio', imageUrl);
        },
        onClear: () => {
          customThumbnailUrl = null;
          clearCustomThumbnailCache('video-studio');
        },
      });
      mountThumbnailModal(modal);
      modal.open();
    });
    // Unified action order (matches Image Studio): Thumbnail · Advanced · Personalize
    arrangeActionRow(controlsLeft, {
      thumbnail: thumbBtn,
      advanced: advancedBtn,
      personalize: personalizeHandle?.button,
    });


    const generateBtn = document.createElement('button');
generateBtn.type = 'button';
    generateBtn.className = 'btn-primary-modern px-[14px] py-2 min-h-[40px] text-[13px] font-bold rounded-2xl inline-flex items-center justify-center gap-1.5 hover:scale-105 active:scale-95 transition-all w-full sm:w-auto shadow-lg';
    generateBtn.setAttribute('data-tooltip', 'Generate AI video from prompt');
    generateBtn.setAttribute('aria-label', 'Generate video');
    generateBtn.innerHTML = `Generate ✨`;

    bottomRow.appendChild(controlsLeft);
    // Estimated price for video-to-video runs (upstream's estimateV2VCost); best-effort.
    const costLine = createCostLine({ estimate: (params) => muapi.estimateV2VCost(params) });
    refreshVideoCost = (model) => {
        if (!v2vMode || !uploadedVideoUrl || !model) { costLine.refresh(null); return; }
        costLine.refresh(model.id, { model: model.id, ...buildVideoToolPayload(model, { video_url: uploadedVideoUrl }) });
    };
    bottomRow.appendChild(costLine.el);
    bottomRow.appendChild(generateBtn);
    bar.appendChild(bottomRow);
    promptWrapper.appendChild(bar);
    container.appendChild(promptWrapper);

    const inlineInstructions = createInlineInstructions('video');
    inlineInstructions.classList.add('mt-8');
    container.appendChild(inlineInstructions);

    // MiniMax H3 example styles — clickable footer rail. Each card opens a
    // detail modal (full player + extracted style params + tweakable prompt)
    // and "Create This Style" opens the mapped studio pre-filled.
    //
    // Note: the previous mount filtered on `__route === 'video'`, but every
    // demo category is mapped in CATEGORY_ROUTES, so 'video' (the fallback
    // route) matched nothing and the rail always rendered empty. It now shows
    // the first 12 demos with their resolved studio targets.
    import('./demos/DemoRail.jsx').then(({ createDemoRail }) => {
        return import('../data/minimax/presets.js').then(({ minimaxPresets }) => {
            const items = minimaxPresets.filter((p) => p.targetStudio === 'VideoStudio');
            if (!items.length) return;
            const rail = createDemoRail({
                items,
                source: 'minimax',
                variant: 'rail',
                title: 'MiniMax H3 Example Styles',
                subtitle: 'Click any clip for details, or create in this style',
                className: 'mt-10 max-w-6xl mx-auto',
            });
            container.appendChild(rail);
        });
    }).catch(() => {});

    // ==========================================
    // ADVANCED OPTIONS PANEL
    // ==========================================
    const advancedPanel = document.createElement('div');
    advancedPanel.className = 'w-full mt-6 animate-fade-in-up hidden';
    advancedPanel.id = 'v-advanced-panel';
    advancedPanel.innerHTML = `
        <div class="bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-2xl p-5 flex flex-col gap-4">
            <div class="flex items-center justify-between pb-3 border-b border-white/5">
                <h3 class="text-sm font-bold text-white">Advanced Options</h3>
                <button id="v-close-adv-btn" class="text-white/40 hover:text-white transition-colors">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
                </button>
            </div>
            <div id="v-native-audio-row" class="flex items-center justify-between px-2">
                <label class="text-xs font-bold text-secondary uppercase tracking-wider">Native Audio</label>
                <button id="v-native-audio-btn" class="relative h-7 w-12 rounded-full transition bg-white/10 border border-white/10" data-native-audio="false">
                    <span class="absolute top-1 h-5 w-5 rounded-full bg-white transition left-1" id="v-native-audio-knob"></span>
                </button>
            </div>
            <div id="v-character-lock-row" class="flex items-center justify-between px-2">
                <label class="text-xs font-bold text-secondary uppercase tracking-wider">Character Lock</label>
                <button id="v-character-lock-btn" class="relative h-7 w-12 rounded-full transition bg-white/10 border border-white/10" data-character-lock="false">
                    <span class="absolute top-1 h-5 w-5 rounded-full bg-white transition left-1" id="v-character-lock-knob"></span>
                </button>
            </div>
            <div id="v-advanced-controls-container" class="flex flex-col gap-4"></div>
        </div>
    `;
    container.appendChild(advancedPanel);

    // Native audio toggle handler
    const vNativeAudioBtn = advancedPanel.querySelector('#v-native-audio-btn');
    const vNativeAudioKnob = advancedPanel.querySelector('#v-native-audio-knob');
    if (vNativeAudioBtn && vNativeAudioKnob) {
      vNativeAudioBtn.onclick = () => {
        nativeAudio = !nativeAudio;
        vNativeAudioBtn.setAttribute('data-native-audio', String(nativeAudio));
        vNativeAudioBtn.style.background = nativeAudio ? 'var(--cyan)' : '';
        vNativeAudioBtn.style.borderColor = nativeAudio ? 'var(--cyan)' : '';
        vNativeAudioKnob.style.left = nativeAudio ? 'calc(100% - 22px)' : '4px';
      };
    }

    // Character lock toggle handler
    const vCharacterLockBtn = advancedPanel.querySelector('#v-character-lock-btn');
    const vCharacterLockKnob = advancedPanel.querySelector('#v-character-lock-knob');
    if (vCharacterLockBtn && vCharacterLockKnob) {
      vCharacterLockBtn.onclick = async () => {
        characterLock = !characterLock;
        vCharacterLockBtn.setAttribute('data-character-lock', String(characterLock));
        vCharacterLockBtn.style.background = characterLock ? 'var(--cyan)' : '';
        vCharacterLockBtn.style.borderColor = characterLock ? 'var(--cyan)' : '';
        vCharacterLockKnob.style.left = characterLock ? 'calc(100% - 22px)' : '4px';

        if (characterLock && uploadedImageUrl) {
          await saveCharacterReference({ id: 'studio-character-lock', imageUrl: uploadedImageUrl, modelId: selectedModel });
        }
      };
    }

    let dynamicControls = null;

    // Inputs drawn by the studio's own controls (or filled from its own state).
    const STUDIO_INPUTS = new Set(['prompt', 'aspect_ratio', 'duration', 'resolution', 'quality', 'name', 'model',
        'image_url', 'video_url', 'audio_url', 'images_list', 'video_files', 'audio_files', 'last_image', 'last_image_url',
        'end_image_url', 'first_frame_url', 'last_frame_url', 'request_id', 'native_audio', 'character_consistency',
        'reference_images', 'reference_videos', 'reference_audios', 'webhook_url', 'thumbnail_url',
        'videos_list', 'audios_list', 'reference_video_urls', 'reference_video_url']);

    const getAdvancedModel = () => {
      const model = getCurrentModel();
      const extended = getExtendedModel(model);
      if (!extended) return null;
      const advancedInputs = {};
      for (const [key, schema] of Object.entries(extended.inputs || {})) {
        if (STUDIO_INPUTS.has(key)) continue;
        // Of the studio-added extras only negative prompt and seed are offered.
        if (!model.inputs?.[key] && key !== 'negative_prompt' && key !== 'seed') continue;
        if (schema.type === 'array' || schema.type === 'object') continue;
        const type = schema.enum ? 'select' : (schema.type === 'float' ? 'number' : schema.type);
        advancedInputs[key] = { ...schema, type, group: schema.group || 'basic' };
      }
      return { ...extended, inputs: advancedInputs };
    };

    const initAdvancedControls = () => {
      if (dynamicControls) return;
      const controlsContainer = advancedPanel.querySelector('#v-advanced-controls-container');
      controlsContainer.innerHTML = '';
      const advModel = getAdvancedModel();
      if (!advModel) return;
      dynamicControls = createAdvancedControls({
        model: advModel,
        state: { imageMode, v2vMode },
        container: controlsContainer,
        onChange: () => fitDuration(),
      });
      // Seeded defaults are not choices: only what the user changes is sent.
      dynamicControls.state.dirty.clear();
    };

    // The advanced settings the user changed, keyed by input name.
    const advancedValues = () => {
      const out = {};
      for (const key of dynamicControls?.state.dirty || []) {
        const value = dynamicControls.state.values[key];
        if (value === undefined || value === '' || (key === 'seed' && value === -1)) continue;
        out[key] = value;
      }
      return out;
    };

    // Some settings limit the duration (e.g. Vidu Q2 background music).
    const allowedDurations = () => {
      const all = getCurrentDurations(selectedModel);
      const limit = allowedByRules(getCurrentModel(), { ...advancedValues(), resolution: selectedResolution }).durations;
      return limit || all;
    };
    const fitDuration = () => {
      const durations = allowedDurations();
      if (!getCurrentDurations(selectedModel).length || durations.includes(selectedDuration)) return;
      selectedDuration = durations[0];
      const label = container.querySelector('#v-duration-btn-label');
      if (label) label.textContent = `${selectedDuration}s`;
    };

    // Controls that depend on which inputs the model declares, in every mode.
    let controlsModelId = selectedModel;
    const syncInputControls = (model) => {
      audioBtn.style.display = model?.inputs?.audio_url ? '' : 'none';
      if (!model?.inputs?.audio_url) clearAudio();
      referenceUploads.forEach((ref) => ref.sync(model));
      referenceRow.style.display = referenceUploads.some((ref) => ref.element.style.display !== 'none') ? '' : 'none';

      const effects = model?.inputs?.name?.enum || [];
      effectSelect.style.display = effects.length ? '' : 'none';
      if (!effects.includes(selectedEffect)) selectedEffect = effects.length ? (model.inputs.name.default || effects[0]) : '';
      effectSelect.replaceChildren(...effects.map((name) => {
        const option = document.createElement('option');
        option.value = name;
        option.textContent = name;
        option.selected = name === selectedEffect;
        return option;
      }));

      const maxImages = model?.inputs?.images_list?.maxItems || 1;
      picker.setMaxImages?.(maxImages);
      // The picker trims its selection without calling onSelect, so trim the stored list too.
      uploadedImageUrls = uploadedImageUrls.slice(0, maxImages);

      // Rebuild the advanced panel for the new model.
      if (dynamicControls && model?.id !== controlsModelId) {
        dynamicControls.destroy();
        dynamicControls = null;
        if (showAdvanced) initAdvancedControls();
        else advancedPanel.querySelector('#v-advanced-controls-container').innerHTML = '';
      }
      controlsModelId = model?.id;
    };

    const toggleAdvanced = () => {
      showAdvanced = !showAdvanced;
      advancedPanel.classList.toggle('hidden', !showAdvanced);
      document.getElementById('v-advanced-btn-label').textContent = showAdvanced ? 'Less' : 'Advanced';
      if (showAdvanced && !dynamicControls) {
        initAdvancedControls();
      }
    };

    advancedBtn.onclick = toggleAdvanced;
    const vCloseAdvBtn = advancedPanel.querySelector('#v-close-adv-btn');
    if (vCloseAdvBtn) vCloseAdvBtn.onclick = toggleAdvanced;

    // Motion & Style panel
    const motionStylePanel = document.createElement('div');
    motionStylePanel.className = 'w-full mt-4 animate-fade-in-up hidden';
    motionStylePanel.id = 'v-motion-style-panel';
    motionStylePanel.innerHTML = `
        <div class="bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-2xl p-5 flex flex-col gap-5">
            <div class="flex items-center justify-between pb-3 border-b border-white/5">
                <h3 class="text-sm font-bold text-white">Motion & Style</h3>
                <button id="v-close-motion-btn" class="text-white/40 hover:text-white transition-colors">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
                </button>
            </div>

            <div class="flex flex-col gap-4">
                <div class="flex flex-col gap-2">
                    <div class="flex items-center justify-between">
                        <label class="text-xs font-medium text-white/70">Camera Speed</label>
                        <span id="v-camera-speed-value" class="text-xs font-bold text-primary">${cameraSpeed}</span>
                    </div>
                    <input id="v-camera-speed-slider" type="range" min="1" max="10" value="${cameraSpeed}" class="w-full h-1.5 bg-white/10 rounded-full appearance-none cursor-pointer accent-primary">
                </div>


                <div class="flex flex-col gap-2">
                    <label class="text-xs font-medium text-white/70">Style Preset</label>
                    <div class="flex flex-wrap gap-2">
                        <button class="v-style-preset-btn px-3 py-1.5 rounded-lg text-xs font-medium border transition-all bg-primary/20 text-primary border-primary/30" data-style="None">None</button>
                        <button class="v-style-preset-btn px-3 py-1.5 rounded-lg text-xs font-medium border transition-all bg-white/5 text-secondary border-white/5" data-style="Cinematic">Cinematic</button>
                        <button class="v-style-preset-btn px-3 py-1.5 rounded-lg text-xs font-medium border transition-all bg-white/5 text-secondary border-white/5" data-style="Anime">Anime</button>
                        <button class="v-style-preset-btn px-3 py-1.5 rounded-lg text-xs font-medium border transition-all bg-white/5 text-secondary border-white/5" data-style="Realistic">Realistic</button>
                        <button class="v-style-preset-btn px-3 py-1.5 rounded-lg text-xs font-medium border transition-all bg-white/5 text-secondary border-white/5" data-style="Watercolor">Watercolor</button>
                        <button class="v-style-preset-btn px-3 py-1.5 rounded-lg text-xs font-medium border transition-all bg-white/5 text-secondary border-white/5" data-style="Noir">Noir</button>
                    </div>
                </div>
            </div>
        </div>
    `;
    container.appendChild(motionStylePanel);

    const toggleMotionStyle = () => {
      showMotionStyle = !showMotionStyle;
      motionStylePanel.classList.toggle('hidden', !showMotionStyle);
      document.getElementById('v-motion-style-btn-label').textContent = showMotionStyle ? 'Less' : 'Motion & Style';
    };

    motionStyleBtn.onclick = toggleMotionStyle;
    const vCloseMotionBtn = motionStylePanel.querySelector('#v-close-motion-btn');
    if (vCloseMotionBtn) vCloseMotionBtn.onclick = toggleMotionStyle;

    let showMotionStyle = false;

    // Camera speed slider
    const vCameraSpeed = motionStylePanel.querySelector('#v-camera-speed-slider');
    const vCameraSpeedVal = motionStylePanel.querySelector('#v-camera-speed-value');
    if (vCameraSpeed && vCameraSpeedVal) {
        vCameraSpeed.oninput = (e) => {
            cameraSpeed = parseInt(e.target.value);
            vCameraSpeedVal.textContent = cameraSpeed;
        };
    }


    // Style preset buttons
    const vStylePresetBtns = motionStylePanel.querySelectorAll('.v-style-preset-btn');
    vStylePresetBtns.forEach(btn => {
        btn.onclick = () => {
            selectedStyle = btn.dataset.style;
            vStylePresetBtns.forEach(b => {
                b.classList.remove('bg-primary/20', 'text-primary', 'border-primary/30');
                b.classList.add('bg-white/5', 'text-secondary', 'border-white/5');
            });
            btn.classList.add('bg-primary/20', 'text-primary', 'border-primary/30');
            btn.classList.remove('bg-white/5', 'text-secondary', 'border-white/5');
        };
    });

    // ==========================================
    // 3. DROPDOWNS
    // ==========================================
    const dropdown = document.createElement('div');
    dropdown.className = 'fixed left-2 z-[200] transition-all opacity-0 pointer-events-none scale-95 origin-bottom-left glass rounded-3xl p-3 -translate-y-2 w-[calc(100vw-3rem)] max-w-xs shadow-4xl border border-white/10 flex flex-col';

    const updateControlsForModel = (modelId) => {
        const model = getCurrentModels().find(m => m.id === modelId);
        refreshVideoCost(model);
        syncInputControls(model);

        // Native audio toggle — only show for models that support it
        const vNativeAudioRow = advancedPanel.querySelector('#v-native-audio-row');
        if (vNativeAudioRow) {
            const supportsNativeAudio = model?.inputs?.native_audio && !v2vMode;
            vNativeAudioRow.style.display = supportsNativeAudio ? 'flex' : 'none';
            if (!supportsNativeAudio) nativeAudio = false;
        }

        // Character lock toggle — show for models that support character consistency or reference images
        const vCharacterLockRow = advancedPanel.querySelector('#v-character-lock-row');
        if (vCharacterLockRow) {
            const supportsCharacter = model?.inputs?.character_consistency || model?.inputs?.reference_images;
            vCharacterLockRow.style.display = supportsCharacter ? 'flex' : 'none';
            if (!supportsCharacter) characterLock = false;
        }

        // In v2v mode, hide all parameter controls — no prompt/AR/duration/etc needed
        if (v2vMode) {
            arBtn.style.display = 'none';
            durationBtn.style.display = 'none';
            resolutionBtn.style.display = 'none';
            qualityBtn.style.display = 'none';
            extendBanner.classList.add('hidden');
            extendBanner.classList.remove('flex');
            return;
        }

        // Aspect ratio
        const availableArs = getCurrentAspectRatios(modelId);
        if (availableArs.length > 0) {
            selectedAr = availableArs[0];
            document.getElementById('v-ar-btn-label').textContent = selectedAr;
            arBtn.style.display = 'flex';
        } else {
            arBtn.style.display = 'none';
        }

        // Duration
        const durations = getCurrentDurations(modelId);
        if (durations.length > 0) {
            selectedDuration = durations[0];
            document.getElementById('v-duration-btn-label').textContent = `${selectedDuration}s`;
            durationBtn.style.display = 'flex';
        } else {
            durationBtn.style.display = 'none';
        }

        // Resolution
        const resolutions = getCurrentResolutions(modelId);
        if (resolutions.length > 0) {
            selectedResolution = resolutions[0];
            document.getElementById('v-resolution-btn-label').textContent = selectedResolution;
            resolutionBtn.style.display = 'flex';
        } else {
            resolutionBtn.style.display = 'none';
        }

        // Quality
        const qualities = getQualitiesForModel(modelId);
        if (qualities.length > 0) {
            selectedQuality = model?.inputs?.quality?.default || qualities[0];
            document.getElementById('v-quality-btn-label').textContent = selectedQuality;
            qualityBtn.style.display = 'flex';
        } else {
            selectedQuality = '';
            qualityBtn.style.display = 'none';
        }

        // Extend banner (extend model only)
        if (model?.requiresRequestId) {
            extendBanner.classList.remove('hidden');
            extendBanner.classList.add('flex');
        } else {
            extendBanner.classList.add('hidden');
            extendBanner.classList.remove('flex');
        }
    };

    // Opened straight into a v2v tool (prefill): the "Initial visibility" block
    // above assumed t2v and showed a bogus duration (getDurationsForModel → [5]
    // for unknown ids). Run the same v2v path a mode switch would.
    if (v2vMode) updateControlsForModel(selectedModel);
    else syncInputControls(getCurrentModel());

    // ---- Upstream split-pane video model picker integration ----------------
    let videoPickerController = null;

    // Sets mode flags + model + label + control refresh; returns mode flags for v2v reset logic.
    const videoModelBase = (modelId, catId) => {
        const newV2V = catId === 'v2v';
        const newI2V = catId === 'i2v';
        const wasV2V = v2vMode;
        v2vMode = newV2V;
        imageMode = newI2V;
        const model = getCurrentModels().find((m) => m.id === modelId);
        selectedModel = modelId;
        selectedModelName = model?.name || modelId;
        document.getElementById('v-model-btn-label').textContent = selectedModelName;
        updateControlsForModel(selectedModel);
        updateModelBtnIcon();
        return { newV2V, newI2V, wasV2V };
    };

    // Open the upstream picker; a fresh instance is mounted per open so the
    // selected-model highlight reflects the current model id.
    const openVideoModelPicker = (anchorBtn) => {
        videoPickerController?.close();
        videoPickerController = null;
        // Upstream Open-Generative-AI's own ModelDropdown (React), copied verbatim.
        videoPickerController = mountUpstreamModelPicker({
            kind: 'video',
            anchor: anchorBtn,
            selectedModelId: selectedModel,
            onSelect: (entry, catId) => {
                // Upstream rule: a mode tab picks that mode's variant. From "All",
                // keep the current mode and only fall back to the family default.
                const currentMode = v2vMode ? 'v2v' : (imageMode ? 'i2v' : 't2v');
                const variant = catId !== 'all'
                    ? entry.variantsByMode[catId] || entry.defaultVariant
                    : entry.variantsByMode[currentMode] || entry.defaultVariant;
                const modelId = variant?.model?.id || selectedModel;
                const mode = variant?.mode || (catId !== 'all' ? catId : currentMode);
                const { newV2V, newI2V, wasV2V } = videoModelBase(modelId, mode);
                if (newV2V) {
                    picker.reset();
                    uploadedImageUrl = null;
                    uploadedVideoUrl = null;
                    textarea.placeholder = 'Upload a video using the 🎥 button, then click Generate';
                    const picked = getCurrentModels().find((m) => m.id === modelId);
                    textarea.disabled = !(picked?.inputs?.prompt || picked?.promptRequired);
                } else {
                    if (wasV2V) {
                        uploadedVideoUrl = null;
                        showVideoIcon();
                        textarea.disabled = false;
                    }
                    textarea.placeholder = newI2V
                        ? 'Describe the motion or effect (optional)'
                        : 'Describe the video you want to create';
                }
                closeDropdown();
            },
            onClose: () => { videoPickerController = null; },
        });
        videoPickerController.open();
    };

    const showDropdown = (type, anchorBtn) => {
        dropdown.innerHTML = '';
        dropdown.classList.remove('opacity-0', 'pointer-events-none');
        dropdown.classList.add('opacity-100', 'pointer-events-auto');

        // Dismiss the upstream model picker when another dropdown opens.
        if (videoPickerController) {
            videoPickerController.close();
            videoPickerController = null;
        }

        if (type === 'ar') {
            dropdown.classList.add('max-w-[240px]');
            dropdown.innerHTML = `<div class="text-[10px] font-bold text-muted uppercase tracking-widest px-3 py-2 border-b border-white/5 mb-2">Aspect Ratio</div>`;
            const list = document.createElement('div');
            list.className = 'flex flex-col gap-1';
            const availableArs = getCurrentAspectRatios(selectedModel);
            availableArs.forEach(r => {
                const item = document.createElement('div');
                item.className = 'flex items-center justify-between p-3.5 hover:bg-white/5 rounded-2xl cursor-pointer transition-all group';
                item.innerHTML = `
                    <div class="flex items-center gap-4">
                        <div class="w-6 h-6 border-2 border-white/20 rounded-md shadow-inner flex items-center justify-center group-hover:border-primary/50 transition-colors">
                             <div class="w-3 h-3 bg-white/10 rounded-sm"></div>
                        </div>
                        <span class="text-xs font-bold text-white opacity-80 group-hover:opacity-100 transition-opacity">${r}</span>
                    </div>
                     ${selectedAr === r ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#d9ff00" stroke-width="4"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
                `;
                item.onclick = (e) => {
                    e.stopPropagation();
                    selectedAr = r;
                    document.getElementById('v-ar-btn-label').textContent = r;
                    closeDropdown();
                };
                list.appendChild(item);
            });
            dropdown.appendChild(list);

        } else if (type === 'duration') {
            dropdown.classList.add('max-w-[200px]');
            dropdown.innerHTML = `<div class="text-[10px] font-bold text-secondary uppercase tracking-widest px-3 py-2 border-b border-white/5 mb-2">Duration</div>`;
            const list = document.createElement('div');
            list.className = 'flex flex-col gap-1';
            const durations = allowedDurations();
            durations.forEach(d => {
                const item = document.createElement('div');
                item.className = 'flex items-center justify-between p-3.5 hover:bg-white/5 rounded-2xl cursor-pointer transition-all group';
                item.innerHTML = `
                    <span class="text-xs font-bold text-white opacity-80 group-hover:opacity-100">${d}s</span>
                     ${selectedDuration === d ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#d9ff00" stroke-width="4"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
                `;
                item.onclick = (e) => {
                    e.stopPropagation();
                    selectedDuration = d;
                    document.getElementById('v-duration-btn-label').textContent = `${d}s`;
                    closeDropdown();
                };
                list.appendChild(item);
            });
            dropdown.appendChild(list);

        } else if (type === 'quality') {
            dropdown.classList.add('max-w-[200px]');
            dropdown.innerHTML = `<div class="text-[10px] font-bold text-secondary uppercase tracking-widest px-3 py-2 border-b border-white/5 mb-2">Quality</div>`;
            const list = document.createElement('div');
            list.className = 'flex flex-col gap-1';
            getQualitiesForModel(selectedModel).forEach(q => {
                const item = document.createElement('div');
                item.className = 'flex items-center justify-between p-3.5 hover:bg-white/5 rounded-2xl cursor-pointer transition-all group';
                item.innerHTML = `
                    <span class="text-xs font-bold text-white opacity-80 group-hover:opacity-100 capitalize">${q}</span>
                    ${selectedQuality === q ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#d9ff00" stroke-width="4"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
                `;
                item.onclick = (e) => {
                    e.stopPropagation();
                    selectedQuality = q;
                    document.getElementById('v-quality-btn-label').textContent = q;
                    closeDropdown();
                };
                list.appendChild(item);
            });
            dropdown.appendChild(list);

        } else if (type === 'resolution') {
            dropdown.classList.add('max-w-[200px]');
            dropdown.innerHTML = `<div class="text-[10px] font-bold text-secondary uppercase tracking-widest px-3 py-2 border-b border-white/5 mb-2">Resolution</div>`;
            const list = document.createElement('div');
            list.className = 'flex flex-col gap-1';
            const resolutions = getCurrentResolutions(selectedModel);
            resolutions.forEach(r => {
                const item = document.createElement('div');
                item.className = 'flex items-center justify-between p-3.5 hover:bg-white/5 rounded-2xl cursor-pointer transition-all group';
                item.innerHTML = `
                    <span class="text-xs font-bold text-white opacity-80 group-hover:opacity-100">${r}</span>
                     ${selectedResolution === r ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#d9ff00" stroke-width="4"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
                `;
                item.onclick = (e) => {
                    e.stopPropagation();
                    selectedResolution = r;
                    document.getElementById('v-resolution-btn-label').textContent = r;
                    closeDropdown();
                };
                list.appendChild(item);
            });
            dropdown.appendChild(list);
        } else if (type === 'menu' && menuSpec) {
            // Simple option list (Source workflows, effect presets).
            dropdown.classList.add('max-w-[260px]');
            dropdown.innerHTML = `<div class="text-[10px] font-bold text-secondary uppercase tracking-widest px-3 py-2 border-b border-white/5 mb-2"></div>`;
            dropdown.firstElementChild.textContent = menuSpec.title;
            const list = document.createElement('div');
            list.className = 'flex flex-col gap-1 max-h-[50vh] overflow-y-auto custom-scrollbar';
            menuSpec.items.forEach((opt) => {
                const item = document.createElement('div');
                item.className = 'flex items-center justify-between p-3.5 hover:bg-white/5 rounded-2xl cursor-pointer transition-all group';
                item.innerHTML = `<span class="text-xs font-bold text-white opacity-80 group-hover:opacity-100"></span>${opt.selected ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#d9ff00" stroke-width="4"><polyline points="20 6 9 17 4 12"/></svg>' : ''}`;
                item.firstElementChild.textContent = opt.label;
                item.onclick = (e) => {
                    e.stopPropagation();
                    closeDropdown();
                    opt.onSelect();
                };
                list.appendChild(item);
            });
            dropdown.appendChild(list);
        }

        // Position dropdown viewport-aware
        positionModelSelectorDropdown(dropdown, anchorBtn, 8, container);
        if (window.innerWidth < 768) {
            dropdown.style.left = '50%';
            dropdown.style.transform = 'translateX(-50%)';
        }
    };

    const closeDropdown = () => {
        if (videoPickerController) {
            videoPickerController.close();
            videoPickerController = null;
        }
        dropdown.classList.add('opacity-0', 'pointer-events-none');
        dropdown.classList.remove('opacity-100', 'pointer-events-auto');
        dropdownOpen = null;
        selectedProvider = 'all';
        if (_videoStudioOutsideClickHandler) {
            window.removeEventListener('click', _videoStudioOutsideClickHandler);
            _videoStudioOutsideClickHandler = null;
        }
    };

    const toggleDropdown = (type, btn) => (e) => {
        e.stopPropagation();
        if (dropdownOpen === type) closeDropdown();
        else {
            dropdownOpen = type;
            if (type === 'model') selectedProvider = 'all';
            showDropdown(type, btn);
            if (_videoStudioOutsideClickHandler) {
                window.removeEventListener('click', _videoStudioOutsideClickHandler);
                _videoStudioOutsideClickHandler = null;
            }
            _videoStudioOutsideClickHandler = () => closeDropdown();
            window.addEventListener('click', _videoStudioOutsideClickHandler);
        }
    };

    // The model picker uses the upstream split-pane picker; other dropdowns keep the toggle flow.
    modelBtn.onclick = (e) => {
        e.stopPropagation();
        if (videoPickerController) {
            videoPickerController.close();
            videoPickerController = null;
        } else {
            closeDropdown();
            openVideoModelPicker(modelBtn);
        }
    };
    workflowBtn.onclick = (e) => {
        menuSpec = { title: 'Source', items: WORKFLOWS.map((w) => ({ label: w.label, onSelect: () => applyWorkflow(w) })) };
        toggleDropdown('menu', workflowBtn)(e);
    };
    arBtn.onclick = toggleDropdown('ar', arBtn);
    durationBtn.onclick = toggleDropdown('duration', durationBtn);
    resolutionBtn.onclick = toggleDropdown('resolution', resolutionBtn);
    qualityBtn.onclick = toggleDropdown('quality', qualityBtn);
    container.appendChild(dropdown);

    // ==========================================
    // 4. CANVAS AREA + HISTORY
    // ==========================================
    const generationHistory = [];

    const historySidebar = document.createElement('div');
    historySidebar.className = 'fixed right-0 top-0 h-full w-20 md:w-24 bg-black/60 backdrop-blur-xl border-l border-white/5 z-50 flex flex-col items-center py-4 gap-3 overflow-y-auto transition-all duration-500 translate-x-full opacity-0';
    historySidebar.id = 'video-history-sidebar';

    const historyLabel = document.createElement('div');
    historyLabel.className = 'text-[9px] font-bold text-muted uppercase tracking-widest mb-2';
    historyLabel.textContent = 'History';
    historySidebar.appendChild(historyLabel);

    const historyList = document.createElement('div');
    historyList.className = 'flex flex-col gap-2 w-full px-2';
    historySidebar.appendChild(historyList);
    container.appendChild(historySidebar);

    // Main canvas
    const canvas = document.createElement('div');
    canvas.className = 'absolute inset-0 flex flex-col items-center justify-center p-4 min-[800px]:p-16 z-10 opacity-0 pointer-events-none transition-all duration-1000 translate-y-10 scale-95';
    canvas.setAttribute('role', 'status');
    canvas.setAttribute('aria-live', 'polite');

    const videoContainer = document.createElement('div');
    videoContainer.className = 'relative group';

    // `plainVideo` is the studio's own element; `resultVideo` is whichever element shows the result (the shared viewer's <video>
    // once it is up, the plain one if the viewer cannot start), so the caption, Render and scrubber code below keeps working.
    const plainVideo = document.createElement('video');
    let resultVideo = plainVideo;
    let resultViewerHandle = null;
    resultVideo.className = 'max-h-[60vh] max-w-[80vw] rounded-3xl shadow-3xl border border-white/10 interactive-glow object-contain';
    resultVideo.controls = true;
    resultVideo.loop = true;
    resultVideo.autoplay = true;
    resultVideo.muted = true;
    resultVideo.playsInline = true;
    videoContainer.appendChild(resultVideo);

    // Frame scrubber
    const scrubberRow = document.createElement('div');
    scrubberRow.className = 'w-full max-w-[80vw] mt-3 flex items-center gap-3';
    const scrubberLabel = document.createElement('span');
    scrubberLabel.className = 'text-[10px] font-bold text-secondary uppercase tracking-wider whitespace-nowrap';
    scrubberLabel.textContent = 'Frame';
    const scrubber = document.createElement('input');
    scrubber.type = 'range';
    scrubber.min = '0';
    scrubber.max = '100';
    scrubber.step = '0.1';
    scrubber.value = '0';
    scrubber.className = 'flex-1 accent-primary h-1.5 bg-white/10 rounded-full appearance-none cursor-pointer';
    scrubber.setAttribute('aria-label', 'Video frame scrubber');
    const scrubberTime = document.createElement('span');
    scrubberTime.className = 'text-[10px] font-mono text-muted w-16 text-right';
    scrubberTime.textContent = '0:00';
    scrubberRow.appendChild(scrubberLabel);
    scrubberRow.appendChild(scrubber);
    scrubberRow.appendChild(scrubberTime);

    function updateScrubberFromVideo() {
        if (!resultVideo.duration) return;
        const pct = (resultVideo.currentTime / resultVideo.duration) * 100;
        scrubber.value = String(pct);
        const m = Math.floor(resultVideo.currentTime / 60);
        const s = Math.floor(resultVideo.currentTime % 60);
        scrubberTime.textContent = `${m}:${s.toString().padStart(2, '0')}`;
    }

    resultVideo.addEventListener('timeupdate', updateScrubberFromVideo);
    resultVideo.addEventListener('loadedmetadata', () => {
        scrubber.max = '100';
        scrubber.value = '0';
        scrubberTime.textContent = '0:00';
    });

    scrubber.addEventListener('input', () => {
        if (!resultVideo.duration) return;
        const pct = parseFloat(scrubber.value);
        resultVideo.currentTime = (pct / 100) * resultVideo.duration;
    });

    videoContainer.appendChild(scrubberRow);

    // Canvas Controls
    const canvasControls = document.createElement('div');
    canvasControls.className = 'mt-6 flex flex-wrap gap-3 opacity-0 transition-opacity delay-500 duration-500 justify-center';

    const regenerateBtn = document.createElement('button');
    regenerateBtn.className = 'bg-white/10 hover:bg-white/20 px-6 py-2.5 rounded-2xl text-xs font-bold transition-all border border-white/5 backdrop-blur-lg text-white';
    regenerateBtn.textContent = '↻ Regenerate';

    const extendBtn = document.createElement('button');
    extendBtn.className = 'hidden bg-white/10 hover:bg-white/20 px-6 py-2.5 rounded-2xl text-xs font-bold transition-all border border-primary/30 text-primary backdrop-blur-lg';
    extendBtn.textContent = '↗ Extend';
    extendBtn.title = 'Extend this video or upscale it to 4K';
    let continuationTargets = [];

    const newPromptBtn = document.createElement('button');
    newPromptBtn.className = 'bg-white/10 hover:bg-white/20 px-6 py-2.5 rounded-2xl text-xs font-bold transition-all border border-white/5 backdrop-blur-lg text-white';
    newPromptBtn.textContent = '+ New';

    const renderBtn = document.createElement('button');
    renderBtn.className = 'bg-emerald-500 text-black px-6 py-2.5 rounded-2xl text-xs font-bold transition-all shadow-glow active:scale-95';
    renderBtn.textContent = '🎬 Open in Render';

    canvasControls.appendChild(regenerateBtn);
    canvasControls.appendChild(extendBtn);
    canvasControls.appendChild(renderBtn);
    canvasControls.appendChild(newPromptBtn);

    // Shared result bar: Download MP4, Get link (file URL + /watch page) and Publish to Social. setUrl() keeps
    // all three on the current video (including after captions).
    const resultBar = createResultBar({ kind: 'video', filename: 'video', studio: 'video', extraActions: [{ id: 'video-landing-page', label: 'Create landing page', onClick: (url) => { if (url) void openLandingPageFor({ url, type: 'video', studio: 'video' }); } }] });
    resultBar.el.classList.add('w-full');
    canvasControls.appendChild(resultBar.el);

    // The caption button is created once (it used to be added again on every result).
    let captionSourceUrl = '';
    const captionBtn = document.createElement('button');
    captionBtn.type = 'button';
    captionBtn.textContent = '💬 Add AI Captions';
    captionBtn.className = 'bg-white/10 hover:bg-white/20 px-6 py-2.5 rounded-2xl text-xs font-bold transition-all border border-white/5 backdrop-blur-lg text-white';
    captionBtn.onclick = () => {
        if (!captionSourceUrl) return;
        addCaptionButton({
            videoUrl: captionSourceUrl,
            appTheme: 'video-studio',
            onComplete: (captionedUrl) => {
                resultVideo.src = captionedUrl;
                resultBar.setUrl(captionedUrl, { filenameSuffix: '-captioned' });
                showToast('Preview updated with captions');
            },
        });
    };
    canvasControls.insertBefore(captionBtn, resultBar.el);

    canvas.appendChild(videoContainer);
    canvas.appendChild(canvasControls);
    container.appendChild(canvas);

    // --- Helper: Show video in canvas ---
    // Bumped by every show and by reset, so a slow video that finishes loading
    // after the user hit New (or picked another) can't reopen the canvas.
    let canvasLoadToken = 0;
    const showVideoInCanvas = (videoUrl, genModel) => {
        const token = ++canvasLoadToken;
        hero.classList.add('hidden');
        promptWrapper.classList.add('hidden');

        // Extend / 4K for every model that has a compatible continuation model.
        const sourceEntry = generationHistory.find((e) => e.id === lastGenerationId)
            || (lastGenerationId ? { id: lastGenerationId, model: genModel } : null);
        continuationTargets = sourceEntry ? getContinuationTargetsForEntry({ ...sourceEntry, model: genModel || sourceEntry.model }) : [];
        extendBtn.classList.toggle('hidden', continuationTargets.length === 0);
        extendBtn.textContent = continuationTargets.length === 1 ? `↗ ${continuationLabel(continuationTargets[0])}` : '↗ Extend / 4K';

        // The finished video plays in the shared viewer (its own seek bar and frame stepping replace the plain scrubber).
        releaseResultViewer(resultViewerHandle);
        resultViewerHandle = null;
        if (plainVideo.parentNode !== videoContainer) { videoContainer.querySelectorAll('.video-studio-result-viewer').forEach((h) => h.remove()); videoContainer.insertBefore(plainVideo, videoContainer.firstChild); }
        resultVideo = plainVideo;
        scrubberRow.classList.remove('hidden');
        resultViewerHandle = upgradeResultVideo(plainVideo, { url: videoUrl, label: 'Generated video', holderClass: 'video-studio-result-viewer' });
        if (resultViewerHandle) { resultVideo = resultViewerHandle.media; scrubberRow.classList.add('hidden'); }
        resultVideo.onloadeddata = () => {
            if (token !== canvasLoadToken) return;
            canvas.classList.remove('opacity-0', 'pointer-events-none', 'translate-y-10', 'scale-95');
            container.classList.add('studio-result-showing'); // hides the example gallery under the result
            canvas.classList.add('opacity-100', 'translate-y-0', 'scale-100');
            canvasControls.classList.remove('opacity-0');
            canvasControls.classList.add('opacity-100');
        };
        if (!resultViewerHandle) resultVideo.src = videoUrl; // after onloadeddata is attached (load-token guard); the viewer already set it
        captionSourceUrl = videoUrl;
        const shownEntry = generationHistory.find((e) => e.url === videoUrl);
        resultBar.setUrl(videoUrl, {
            filename: `video-${shownEntry?.id || lastGenerationId || 'clip'}`,
            title: 'AI video', // never the prompt: the title is public (page title and /v/<business>/<slug> address)
        });
    };

    // --- Helper: Add to history ---
    const addToHistory = (entry) => {
        generationHistory.unshift(entry);

        // Persist to localStorage + Supabase (for Library Studio)
        // saveGeneration handles localStorage; addToHistory only manages
        // the in-memory sidebar array.
        saveGeneration({
            studio: 'video',
            type: 'video',
            url: entry.url,
            prompt: entry.prompt,
            model: entry.model,
            parameters: { aspect_ratio: entry.aspect_ratio, duration: entry.duration },
            timestamp: entry.timestamp,
            id: entry.id,
            request_id: entry.id,
        });

        historySidebar.classList.remove('translate-x-full', 'opacity-0');
        historySidebar.classList.add('translate-x-0', 'opacity-100');
        renderHistory();
    };

    const renderHistory = () => {
        historyList.innerHTML = '';
        generationHistory.forEach((entry, idx) => {
            const thumb = document.createElement('div');
            thumb.className = `relative group/thumb cursor-pointer rounded-xl overflow-hidden border-2 transition-all duration-300 ${idx === 0 ? 'border-primary shadow-glow' : 'border-white/10 hover:border-white/30'}`;

            // Safe video creation - prevents XSS from user-provided URLs
            const video = createSafeVideo(entry.url, 'w-full aspect-square object-cover');
            video.preload = 'metadata';
            thumb.appendChild(video);

            // Create overlay with download button
            const overlay = document.createElement('div');
            overlay.className = 'absolute inset-0 bg-black/60 opacity-0 group-hover/thumb:opacity-100 transition-opacity flex items-center justify-center gap-1';
            
            const downloadBtn = document.createElement('button');
            downloadBtn.className = 'hist-download p-1.5 bg-primary rounded-lg text-black hover:scale-110 transition-transform';
            downloadBtn.title = 'Download';
            downloadBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>';
            overlay.appendChild(downloadBtn);

            const deleteBtn = document.createElement('button');
            deleteBtn.className = 'hist-delete p-1.5 bg-red-500/80 rounded-lg text-white hover:scale-110 transition-transform';
            deleteBtn.title = 'Delete';
            deleteBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>';
            deleteBtn.onclick = (e) => {
              e.stopPropagation();
              if (!confirmDeleteGeneration(entry.url, 'video')) return;
              generationHistory.splice(idx, 1);
              try { localStorage.setItem('video_history', JSON.stringify(generationHistory.slice(0, 100))); } catch {}
              renderHistory();
            };
            overlay.appendChild(deleteBtn);
            thumb.appendChild(overlay);

            thumb.onclick = (e) => {
                if (e.target.closest('.hist-download')) {
                    downloadFile(entry.url, `video-${entry.id || idx}.mp4`);
                    return;
                }
                // Restore extend context when viewing a seedance-v2.0 generation
                lastGenerationId = entry.id || null;
                lastGenerationModel = entry.model || null;
                showVideoInCanvas(entry.url, entry.model);
                historyList.querySelectorAll('div').forEach(t => {
                    t.classList.remove('border-primary', 'shadow-glow');
                    t.classList.add('border-white/10');
                });
                thumb.classList.remove('border-white/10');
                thumb.classList.add('border-primary', 'shadow-glow');
            };

            historyList.appendChild(thumb);
        });
    };

    // --- Helper: Download file ---
    const downloadsRunning = new Set();
    const downloadFile = async (url, filename) => {
        if (downloadsRunning.has(url)) return; // a double click would start two full downloads
        downloadsRunning.add(url);
        try {
            const result = await downloadMedia(url, { filename: String(filename || 'video').replace(/\.[a-z0-9]+$/i, ''), kind: 'video' });
            if (result.method === 'manual') showToast('The browser would not save this video directly. Click the video to open it, then use Download MP4 there.');
            else if (!result.ok || result.method === 'tab') showToast(result.message);
        } finally { downloadsRunning.delete(url); }
    };

    // --- Load history from localStorage ---
    const showSavedHistory = (saved) => {
        if (!saved.length) return;
        // Saved entries keep aspect_ratio / duration under parameters; Open in Render reads them at the top level.
        saved.forEach(e => generationHistory.push({ ...e, aspect_ratio: e.aspect_ratio ?? e.parameters?.aspect_ratio, duration: e.duration ?? e.parameters?.duration }));
        historySidebar.classList.remove('translate-x-full', 'opacity-0');
        historySidebar.classList.add('translate-x-0', 'opacity-100');
        renderHistory();
    };
    try {
        // Only this person's list: another account's is cleared, and signed out an account's list is not shown.
        const saved = readStudioHistory('video_history');
        if (saved.length > 0) showSavedHistory(saved);
        // Empty in this browser (another browser, or another account used it): show the signed-in account's results.
        else refillStudioHistory('video_history')
            .then((list) => { if (list && !generationHistory.length) showSavedHistory(list); }).catch(() => {});
    } catch (e) { /* ignore */ }

    // --- Button Handlers ---
    regenerateBtn.onclick = () => generateBtn.click();

    // Open in Render: persist the current generation to the asset store
    // (async/IndexedDB-backed) and hand its id to the Render studio. No video
    // is ever silently dropped — if the save fails, we stay here and report it.
    let currentAssetId = null;
    renderBtn.onclick = async () => {
        if (!(await requireEntitlement())) return;
        const current = resultVideo.src;
        if (!current) return;
        const entry = generationHistory.find(e => e.url === current);
        renderBtn.disabled = true;
        renderBtn.textContent = '🎬 Saving…';
        try {
            const asset = await saveGeneratedAsset('video', {
                title: entry?.prompt ? entry.prompt.slice(0, 80) : 'Video Studio generation',
                media: { url: current, type: 'video' },
                metadata: { prompt: entry?.prompt || '', model: entry?.model || selectedModel, aspect_ratio: entry?.aspect_ratio, duration: entry?.duration },
                sourceApp: 'video-studio',
            }, 'video-studio');
            currentAssetId = asset && asset.id;
            navigate('render', { asset: currentAssetId });
        } catch (err) {
            showInlineError(container, `Could not open in Render: ${err.message}`);
            renderBtn.disabled = false;
            renderBtn.textContent = '🎬 Open in Render';
        }
    };

    const resetToPromptBar = () => {
        canvasLoadToken++; // drop any still-loading result
        canvas.classList.add('opacity-0', 'pointer-events-none', 'translate-y-10', 'scale-95');
        container.classList.remove('studio-result-showing');
        canvas.classList.remove('opacity-100', 'translate-y-0', 'scale-100');
        canvasControls.classList.add('opacity-0');
        canvasControls.classList.remove('opacity-100');
        hero.classList.remove('hidden', 'opacity-0', 'scale-95', '-translate-y-10', 'pointer-events-none');
        promptWrapper.classList.remove('hidden', 'opacity-40');
        generationError = null;
        hideInlineError(container);
    };

    newPromptBtn.onclick = () => {
        resetToPromptBar();
        textarea.value = '';
        picker.reset();
        clearAudio();
        referenceUploads.forEach((ref) => ref.clear());
        uploadedImageUrl = null;
        imageMode = false;
        uploadedVideoUrl = null;
        v2vMode = false;
        showVideoIcon();
        selectedModel = t2vModels[0].id;
        selectedModelName = t2vModels[0].name;
        updateModelBtnIcon();
        updateControlsForModel(selectedModel);
        textarea.placeholder = 'Describe the video you want to create';
        textarea.disabled = false;
        textarea.focus();
        generateBtn.disabled = false;
        generateBtn.innerHTML = `Generate ✨`;
        generateBtn.classList.remove('border-red-500/50');
    };

    // With several continuation models, ask which one; then run the extend flow.
    extendBtn.onclick = () => {
        if (!lastGenerationId) return;
        if (continuationTargets.length <= 1) {
            extendTargetId = continuationTargets[0] || null;
            runExtend();
            return;
        }
        openComposerPopover(extendBtn, {
            title: 'Continue this video',
            items: continuationTargets.map((id) => ({ label: continuationLabel(id), onSelect: () => { extendTargetId = id; runExtend(); } })),
        });
    };

    const runExtend = async () => {
        if (!lastGenerationId) return;
        resetToPromptBar();
        textarea.value = '';
        picker.reset();
        uploadedImageUrl = null;
        imageMode = false;

        let extendModelId = null;
        let extendModelName = null;

        try {
            const catalog = await muapi.getModelCatalog();
            const wantedId = extendTargetId;
            extendTargetId = null;
            const extendModel = (wantedId && catalog.find(m => m.id === wantedId))
                || catalog.find(m => m.requiresRequestId === true || m.id.endsWith('-extend'));
            if (extendModel) {
                extendModelId = extendModel.id;
                extendModelName = extendModel.name;
            } else {
                showToast('Extend model not found in catalog', 'error');
                return;
            }
        } catch (err) {
            showToast('Failed to load model catalog: ' + err.message, 'error');
            return;
        }

        selectedModel = extendModelId;
        selectedModelName = extendModelName;
        document.getElementById('v-model-btn-label').textContent = selectedModelName;
        updateModelBtnIcon();
        updateControlsForModel(selectedModel);
        textarea.placeholder = 'Optional: describe how to continue the video...';
        textarea.focus();
    };

    // ==========================================
    // 5. GENERATION LOGIC
    // ==========================================
    generateBtn.onclick = async () => {
        if (!(await requireEntitlement())) return;

        // If generation is already loading, do nothing (cancel button handles abort)
        if (isLoading) return;

        // If there was a previous generation error, reset state before starting new generation
        if (generationError) {
            generationError = null;
            hideInlineError(container);
        }

        let prompt = textarea.value.trim();
        const model = getCurrentModel();
        const isExtendMode = model?.requiresRequestId;

        // Enrich prompt with contact intelligence if a contact is selected
        // (same contact logic as before)
        // Build cinematic prompt modifiers from motion/style controls
        const CAMERA_MOVEMENT_MAP = {
            'Static': 'static locked-off shot',
            'Pan': 'slow horizontal pan across the scene',
            'Tilt': 'vertical tilt movement',
            'Zoom In': 'slow zoom in toward the subject',
            'Zoom Out': 'slow zoom out revealing the scene',
            'Dolly In': 'cinematic dolly in toward the subject',
            'Dolly Out': 'cinematic dolly out revealing the scene',
            'Crane Up': 'cinematic crane shot moving upward',
            'Orbit': 'smooth 360 orbit around the subject',
            'FPV Drone': 'immersive FPV drone fly-through',
            'Handheld': 'subtle handheld camera movement',
            'Dolly Zoom': 'Hitchcock dolly zoom (vertigo effect)',
        };
        const motionModifiers = [];
        if (cameraMovement && cameraMovement !== 'Static') {
            const movementDesc = CAMERA_MOVEMENT_MAP[cameraMovement] || cameraMovement;
            motionModifiers.push(movementDesc);
        }
        if (motionStrength > 0) {
            const intensity = motionStrength <= 30 ? 'subtle' : motionStrength <= 70 ? 'moderate' : 'intense';
            motionModifiers.push(`${intensity} motion intensity (${motionStrength}%)`);
        }
        if (cameraSpeed !== 5) { // 5 is the default: only describe the speed when the user changed it
            const speedDesc = cameraSpeed <= 3 ? 'slow' : cameraSpeed <= 7 ? 'medium' : 'fast';
            motionModifiers.push(`${speedDesc} camera speed (${cameraSpeed}/10)`);
        }
        if (selectedStyle && selectedStyle !== 'None') {
            motionModifiers.push(`${selectedStyle.toLowerCase()} style`);
        }

        let enrichedPrompt = prompt;
        if (motionModifiers.length > 0 && !isExtendMode && !v2vMode) {
            const motionPromptPart = motionModifiers.join(', ');
            if (prompt) {
                enrichedPrompt = `${prompt}, ${motionPromptPart}`;
            } else {
                enrichedPrompt = motionPromptPart;
            }
        }
        const selectedContactId = (() => {
            try { return localStorage.getItem('remix_selected_contact_id'); } catch { return null; }
        })();
        let activeProfile = null;
        if (selectedContactId && !v2vMode) {
            try {
                const profiles = JSON.parse(localStorage.getItem('remix_contact_profiles') || '[]');
                activeProfile = profiles.find((p) => p.id === selectedContactId) || null;

                // Step 1: Replace any {{token}} placeholders the user inserted via the
                // personalize popover. This gives the user fine-grained control over
                // what gets injected (firstName, company, painPoint, etc.) and where
                // in the prompt it lands.
                if (prompt && activeProfile) {
                    prompt = replaceTokensInPrompt(prompt, activeProfile);
                }

                if (activeProfile) {
                    const contact = activeProfile.contact || {};
                    const intel = activeProfile.intelligence || {};
                    const brand = activeProfile.brand || {};
                    const assets = activeProfile.assets || {};

                    // Step 2: If the user did NOT insert any tokens, fall back to a
                    // prepended context block that summarizes the discovered data.
                    // If they DID insert tokens, the resolved prompt is already
                    // personalized — don't double-inject the summary block.
                    const hadTokens = /\{\{[^}]+\}\}/.test(textarea.value);
                    if (!hadTokens) {
                        const contextParts = [];
                        if (contact.firstName) contextParts.push(`Personalized for ${contact.firstName}${contact.company ? ` at ${contact.company}` : ''}`);
                        if (intel.summary) contextParts.push(`Context: ${intel.summary}`);
                        if (intel.painPoints?.length) contextParts.push(`Pain points: ${intel.painPoints.join(', ')}`);
                        if (intel.products?.length) contextParts.push(`Products: ${intel.products.join(', ')}`);
                        if (intel.tone) contextParts.push(`Tone: ${intel.tone}`);
                        if (brand.colors?.primary) contextParts.push(`Brand color: ${brand.colors.primary}`);

                        if (contextParts.length > 0 && prompt) {
                            prompt = `[${contextParts.join('. ')}] ${prompt}`;
                        } else if (contextParts.length > 0) {
                            prompt = contextParts.join('. ');
                        }
                    }

                    // Offer reference image if available
                    if (!uploadedImageUrl && assets.avatar?.[0] && imageMode === false) {
                        // For t2v, we can't easily inject a reference image without switching mode,
                        // but we can note it in the prompt
                        if (!prompt.includes('avatar') && !prompt.includes('portrait')) {
                            prompt += `. Reference style: portrait of ${contact.firstName || 'the contact'}.`;
                        }
                    }

                    // Record this generation against the contact's history (server-side; local fallback)
                    try {
                        const history = activeProfile.history || { discoveries: [], generations: [], interactions: [] };
                        history.generations = history.generations || [];
                        history.generations.unshift({ prompt, model: selectedModel, timestamp: new Date().toISOString() });
                        history.generations = history.generations.slice(0, 20);
                        activeProfile.history = history;
                        activeProfile.updatedAt = new Date().toISOString();
                        const allProfiles = JSON.parse(localStorage.getItem('remix_contact_profiles') || '[]');
                        const idx = allProfiles.findIndex(p => p.id === selectedContactId);
                        if (idx >= 0) {
                            allProfiles[idx] = activeProfile;
                            localStorage.setItem('remix_contact_profiles', JSON.stringify(allProfiles));
                        }
                    } catch {}
                }
            } catch {}
        }

        const currentModel = getCurrentModel();
        if (currentModel?.required?.includes('audio_url') && !uploadedAudioUrl) {
            showInlineError(container, 'Please add the audio file for this model.');
            return;
        }

        if (v2vMode) {
            if (!uploadedVideoUrl) {
                showInlineError(container, 'Please upload a video first.');
                return;
            }
            if (v2vNeedsImage() && !uploadedImageUrl) {
                showInlineError(container, 'Please add the character image to animate.');
                return;
            }
            if (v2vModels.find((m) => m.id === selectedModel)?.promptRequired && !prompt) {
                showInlineError(container, 'Please describe the change you want.');
                return;
            }
        } else if (isExtendMode) {
            if (!lastGenerationId) {
                showInlineError(container, 'No Seedance 2.0 generation found to extend. Generate a video first.');
                return;
            }
        } else if (imageMode) {
            if (!uploadedImageUrl) {
                showInlineError(container, 'Please upload a start frame image first.');
                return;
            }
        } else {
            if (!prompt) {
                showInlineError(container, 'Please enter a prompt to generate a video.');
                return;
            }
        }

        const apiKey = apiKeyManager.getKey();
        if (!apiKey) {
            AuthModal(() => generateBtn.click());
            return;
        }

        fitDuration();

        // --- Show loading overlay with progress + cancel button ---
        isLoading = true;
        hero.classList.add('opacity-0', 'scale-95', '-translate-y-10', 'pointer-events-none');

        abortController = new AbortController();
        const { controller, showCancel, reset: resetCancel } = createAbortAwareGenerateButton(generateBtn);
        abortController = controller;
        const pendingJob = createPendingJobTracker('video', { prompt: enrichedPrompt || '', model: selectedModel }, { maxAttempts: 180 });

        loadingOverlay = createLoadingOverlay('Generating video...');
        const progressBar = createProgressBar(0);
        loadingOverlay.appendChild(progressBar);
        container.appendChild(loadingOverlay);
        progressHandle = startGenerationProgress({
            parent: loadingOverlay,
            type: 'video',
            message: 'Generating video (this may take a few minutes)...'
        });
        showCancel();

        // Simulate indeterminate progress since API does not expose progress
        let simulatedProgress = 0;
        const progressInterval = setInterval(() => {
            if (abortController.signal.aborted) return;
            simulatedProgress = Math.min(simulatedProgress + Math.random() * 3, 90);
            if (progressBar.setProgress) progressBar.setProgress(simulatedProgress);
        }, 1500);

        try {
            if (v2vMode) {
                const v2vParams = { model: selectedModel, video_url: uploadedVideoUrl, signal: abortController.signal, onRequestId: pendingJob.onRequestId };
                if (customThumbnailUrl) v2vParams.thumbnail_url = customThumbnailUrl;
                if (nativeAudio) v2vParams.native_audio = true;
                if (prompt) v2vParams.prompt = prompt;
                Object.assign(v2vParams, advancedValues(), referenceParams());
                if (v2vNeedsImage() && uploadedImageUrl) v2vParams.image_url = uploadedImageUrl;
                if (currentModel?.inputs?.images_list && uploadedImageUrl) v2vParams.images_list = referenceImages();
                if (uploadedAudioUrl) v2vParams.audio_url = uploadedAudioUrl;
                const res = await muapi.processV2V(v2vParams);
                if (res && res.url) {
                    const genId = res.id || res.request_id || Date.now().toString();
                    lastGenerationId = null;
                    lastGenerationModel = null;
                    addToHistory({ id: genId, url: res.url, prompt: '', model: selectedModel, timestamp: new Date().toISOString() });
                    showVideoInCanvas(res.url, selectedModel);
                } else {
                    throw new Error('No video URL returned by API');
                }
                return; // done: the text-to-video call below must not run too
            } else if (imageMode) {
                const i2vParams = {
                    ...advancedValues(),
                    ...referenceParams(),
                    model: selectedModel,
                    image_url: uploadedImageUrl,
                    signal: abortController.signal,
                    onRequestId: pendingJob.onRequestId,
                };
                if (uploadedEndImageUrl) {
                    i2vParams.lastFrameUrl = uploadedEndImageUrl;
                    i2vParams.last_image_url = uploadedEndImageUrl;
                }
                if (prompt) i2vParams.prompt = prompt;
                const isWanI2V = selectedModel === 'wan2.1-image-to-video' || selectedModel === 'wan2.5-image-to-video';
                if (!isWanI2V && customThumbnailUrl) i2vParams.thumbnail_url = customThumbnailUrl;
                if (isWanI2V) { delete i2vParams.negative_prompt; delete i2vParams.seed; }
                if (getCurrentAspectRatios(selectedModel).length > 0) i2vParams.aspect_ratio = selectedAr;
                if (selectedQuality) i2vParams.quality = selectedQuality;
                if (selectedEffect) i2vParams.name = selectedEffect;
                if (uploadedAudioUrl) i2vParams.audio_url = uploadedAudioUrl;
                const references = referenceImages();
                // On a start/end-frame model the end frame control owns the second slot.
                const endFrameOwnsList = uploadedEndImageUrl && currentModel?.inputs?.images_list?.maxItems === 2;
                if (references.length > 1 && !endFrameOwnsList) i2vParams.images_list = references;
                const durations = getCurrentDurations(selectedModel);
                if (durations.length > 0) i2vParams.duration = selectedDuration;
                const resolutions = getCurrentResolutions(selectedModel);
                if (resolutions.length > 0) i2vParams.resolution = selectedResolution;
                if (nativeAudio) i2vParams.native_audio = true;
                if (characterLock) {
                    const ref = await getCharacterReference('studio-character-lock');
                    if (ref?.imageUrl) {
                        i2vParams.reference_images = [ref.imageUrl];
                        i2vParams.character_consistency = true;
                    }
                }


                const res = await muapi.generateI2V(i2vParams);
                if (res && res.url) {
                    const genId = res.id || res.request_id || Date.now().toString();
                    lastGenerationId = genId;
                    lastGenerationModel = selectedModel;
                    addToHistory({
                        id: genId,
                        url: res.url,
                        prompt: enrichedPrompt,
                        model: selectedModel,
                        aspect_ratio: selectedAr,
                        resolution: i2vParams.resolution || undefined,
                        duration: selectedDuration,
                        timestamp: new Date().toISOString()
                    });
                    showVideoInCanvas(res.url, selectedModel);
                } else {
                    throw new Error('No video URL returned by API');
                }
                generateBtn.disabled = false;
                generateBtn.innerHTML = `Generate ✨`;
                return;
            }

            const params = { ...advancedValues(), ...referenceParams(), model: selectedModel, signal: abortController.signal, onRequestId: pendingJob.onRequestId };
            if (currentModel?.inputs?.images_list && uploadedImageUrl) params.images_list = referenceImages();
            if (uploadedAudioUrl) params.audio_url = uploadedAudioUrl;

            if (customThumbnailUrl) params.thumbnail_url = customThumbnailUrl;
            if (enrichedPrompt) params.prompt = enrichedPrompt;
            // Extend mode: pass stored request_id, skip aspect_ratio
            if (isExtendMode) {
                params.request_id = lastGenerationId;
            } else {
                params.aspect_ratio = selectedAr;
            }

            const durations = getCurrentDurations(selectedModel);
            if (durations.length > 0) params.duration = selectedDuration;

            const resolutions = getCurrentResolutions(selectedModel);
            if (resolutions.length > 0) params.resolution = selectedResolution;

            if (selectedQuality) params.quality = selectedQuality;

            if (nativeAudio) params.native_audio = true;
            if (characterLock) {
                const ref = await getCharacterReference('studio-character-lock');
                if (ref?.imageUrl) {
                    params.reference_images = [ref.imageUrl];
                    params.character_consistency = true;
                }
            }

            const res = await muapi.generateVideo(params);

            if (res && res.url) {
                const genId = res.id || res.request_id || Date.now().toString();
                lastGenerationId = genId;
                lastGenerationModel = selectedModel;

                addToHistory({
                    id: genId,
                    url: res.url,
                    prompt: enrichedPrompt,
                    model: selectedModel,
                    aspect_ratio: selectedAr,
                    resolution: params.resolution || undefined,
                    duration: selectedDuration,
                    timestamp: new Date().toISOString()
                });
                showVideoInCanvas(res.url, selectedModel);
            } else {
                throw new Error('No video URL returned by API');
            }
        } catch (e) {
            const { message } = categorizeGenerationError(e);
            generationError = message;
            showInlineError(container, message, 0);
            resetCancel();
            generateBtn.disabled = false;
            generateBtn.innerHTML = `↻ Retry`;
            generateBtn.classList.add('border-red-500/50');
            return;
        } finally {
            pendingJob.finish();
            clearInterval(progressInterval);
            if (progressHandle) { progressHandle.stop(); progressHandle = null; }
            if (loadingOverlay && loadingOverlay.parentNode) { loadingOverlay.remove(); loadingOverlay = null; }
            resetCancel();
            isLoading = false;
            abortController = null;
            if (!generationError) {
                generateBtn.disabled = false;
                generateBtn.innerHTML = `Generate ✨`;
            }
        }
    };

    // Pick up generations that were still running when the page was reloaded.
    resumePendingJobs('video', {
        poll: (id, attempts, interval) => muapi.pollForResult(id, attempts, interval),
        onResult: (url, job) => {
            addToHistory({ id: job.requestId, url, ...job.historyMeta, timestamp: new Date().toISOString() });
            showToast('Recovered a generation that finished while you were away', 'success');
        },
    });

    const galleryAssets = getAssetsForStudio('video', { limit: Infinity });
    if (galleryAssets.length > 0) {
      const gallery = ExampleGallery({ studioId: 'video', assets: galleryAssets, maxCards: 28 });
      container.appendChild(gallery);
    }

    // Staged hand-off ("Edit in Video Studio" from the personalization modal),
    // as OpenHiggsBolt's Video Studio applies it: the start image
    // (image-to-video) and a 9:16 / 16:9 aspect ratio. Applied once the studio
    // is in the document — picker.setImage() fires onSelect, which updates the
    // model button.
    const applyStagedAspectRatio = () => {
      if (stagedAspectRatio !== '9:16' && stagedAspectRatio !== '16:9') return;
      const available = getCurrentAspectRatios(selectedModel) || [];
      if (available.length && !available.includes(stagedAspectRatio)) return;
      selectedAr = stagedAspectRatio;
      const arLabel = document.getElementById('v-ar-btn-label');
      if (arLabel) arLabel.textContent = selectedAr;
    };
    if (typeof stagedReferenceImageUrl === 'string' && /^https?:\/\//i.test(stagedReferenceImageUrl)) {
      let tries = 0;
      const applyHandoff = () => {
        if (!document.getElementById('v-model-btn-label') && tries++ < 120) {
          requestAnimationFrame(applyHandoff);
          return;
        }
        try {
          // setImage → onSelect switches to image-to-video (and that model's
          // default ratio), so the staged ratio is applied afterwards.
          picker.setImage(stagedReferenceImageUrl);
          applyStagedAspectRatio();
        } catch (err) {
          console.warn('[VideoStudio] hand-off image not applied:', err);
        }
      };
      requestAnimationFrame(applyHandoff);
    } else if (stagedAspectRatio) {
      requestAnimationFrame(() => applyStagedAspectRatio());
    }

    if (autoGenerate) {
      setTimeout(() => {
        generateBtn.click();
      }, 50);
    }

    container.cleanup = () => {
      releaseResultViewer(resultViewerHandle); // the result viewer's listeners and mini-player must not outlive the studio
      resultViewerHandle = null;
      window.removeEventListener('click', closeEnhanceMenu);
      if (_videoStudioOutsideClickHandler) {
        window.removeEventListener('click', _videoStudioOutsideClickHandler);
        _videoStudioOutsideClickHandler = null;
      }
    };

  const editVideo = takeEditVideo('video');
  // Deferred so the controls are in place before the video is applied.
  if (editVideo) setTimeout(() => applySourceVideo(editVideo.url, editVideo.name), 0);

  return container;
}

function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function extractLastFrame(file) {
    return new Promise((resolve, reject) => {
        const video = document.createElement('video');
        video.muted = true;
        video.crossOrigin = 'anonymous';
        video.preload = 'metadata';
        const url = URL.createObjectURL(file);
        video.src = url;

        video.onloadedmetadata = () => {
            video.currentTime = video.duration;
        };

        video.onseeked = () => {
            const canvas = document.createElement('canvas');
            canvas.width = video.videoWidth || 1280;
            canvas.height = video.videoHeight || 720;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const frameUrl = canvas.toDataURL('image/png');
            URL.revokeObjectURL(url);
            resolve(frameUrl);
        };

        video.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('Failed to load video for frame extraction'));
        };

        setTimeout(() => {
            URL.revokeObjectURL(url);
            reject(new Error('Frame extraction timed out'));
        }, 30000);
    });
}

async function getSession() {
    try {
        const { createClient } = await import('../lib/supabase.js');
        const supabase = createClient();
        const { data } = await supabase.auth.getSession();
        return data.session;
    } catch {
        return null;
    }
}
