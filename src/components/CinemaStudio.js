
import { showToast } from '../lib/loading.js';
import { addCaptionButton } from '../lib/editor/captionActions.js';
import { muapi } from '../lib/muapi.js';
import { videoSettings } from '../lib/videoSettings.js';
import { confirmDeleteGeneration, registerGeneration } from '../lib/generationHistory.js';
import { createPendingJobTracker, resumePendingJobs } from '../lib/pendingJobs.js';
import { mountStudioChrome } from '../lib/studioChrome.js';
import { createSafeImage } from '../lib/security.js';
import { CameraControls } from './CameraControls.js';
import { buildNanoBananaPrompt, CAMERA_MAP, LENS_MAP, FOCAL_PERSPECTIVE, APERTURE_EFFECT } from '../lib/promptUtils.js';
import { AuthModal } from './AuthModal.js';
import { apiKeyManager } from '../lib/apiKeyManager.js';
import { getVideoModelById, getI2VModelById, getModelById, t2vModels, i2vModels, getDurationsForModel, getDurationsForI2VModel, getResolutionsForVideoModel, getResolutionsForI2VModel } from '../lib/models.js';
import { mountVideoModelSelector, positionModelSelectorDropdown } from '../lib/modelSelectorUI.js';
import { createInlineInstructions } from './InlineInstructions.js';
import { getCustomThumbnailFromCache, saveCustomThumbnailToCache, clearCustomThumbnailCache, createStudioHeader } from '../lib/thumbnails.js';
import { createUploadPicker } from './UploadPicker.js';
import { mountPersonalizeTrigger, replaceTokensInPrompt } from './personalize/personalizePopover.js';
import { getCinemaStudioAsset } from '../lib/personalizerAdapters.js';
import {
    applyPersonalizationInputsToParams,
    resolvePersonalizationForModel,
} from '../lib/personalization/studioContext.js';
import { TemplateThumbnailModal, mountThumbnailModal } from './modals/TemplateThumbnailModal.jsx';
import { requireEntitlement } from '../lib/clerkEntitlements.js';
import { subscribeToGtmThumbnails } from '../lib/gtmThumbnailBridge.js';
import { createAdvancedControls } from '../lib/studioControls.js';
import { createActionPill, arrangeActionRow, ADVANCED_ICON } from './studio/actionRow.js';
import { createSegmented } from './studio/promptComposer.js';
import { getExtendedModel } from '../lib/modelInputExtensions.js';
import { getAssetsForStudio } from '../data/exampleGalleryAssets.js';
import ExampleGallery from './studios/ExampleGallery.js';
import { resolveTemplate, loadTemplatePrompt } from '../lib/showcaseTemplateResolver.js';
import { getAcademyCreateTarget } from '../data/academyStudioAdapters.js';
import { openSocialPublish } from '../lib/socialPublishHelpers.js';
import { openPromptGallery } from '../lib/promptGalleryIntegration.js';
import { openRecipeModal } from '../lib/recipeIntegration.js';
import { createAttachmentToolbar } from '../lib/attachmentToolbar.js';
import { getCharacterReference, saveCharacterReference } from '../lib/characterConsistency.js';
import { createLandingPageButton, openLandingPageFor } from './studio/landingPageAction.js';
import { createRetargetButton, retargetFor } from './studio/retargetAction.js';

// Camera movements promised by the Cinema Studio intro copy
// ("Select camera movement … dolly, crane, orbit, FPV drone").
const CAMERA_MOVEMENTS = {
  'Static': 'static locked-off shot',
  'Dolly In': 'slow dolly in toward the subject',
  'Dolly Out': 'slow dolly out revealing the scene',
  'Crane Up': 'cinematic crane shot moving upward',
  'Orbit': 'smooth 360 orbit around the subject',
  'FPV Drone': 'immersive FPV drone fly-through',
  'Handheld': 'subtle handheld camera movement',
  'Pan': 'slow horizontal pan',
  'Tilt': 'vertical tilt movement',
  'Dolly Zoom': 'Hitchcock dolly zoom (vertigo effect)',
};

// Film looks promised by the intro copy ("Choose … film look to set the
// cinematic mood").
const FILM_LOOKS = {
  'Natural': 'natural color science',
  'Anamorphic': 'anamorphic widescreen movie look with horizontal flares',
  'Teal & Orange': 'teal and orange blockbuster grade',
  'Moody Noir': 'moody film-noir contrast with deep shadows',
  'Vintage': 'warm vintage film grain and faded tones',
  'Neon Nights': 'neon-lit cyberpunk night grade',
  'Documentary': 'clean neutral documentary look',
  'Golden Hour': 'warm golden-hour glow',
};


export function CinemaStudio() {
    const container = document.createElement('div');
    container.className = 'w-full h-full flex flex-col items-center justify-start bg-app-bg relative overflow-y-auto overflow-x-hidden custom-scrollbar';
  mountStudioChrome(container, { currentRoute: 'cinema' });

    // --- State ---
    const currentSettings = {
        prompt: '',
        aspect_ratio: '16:9',
        camera: Object.keys(CAMERA_MAP)[0],
        lens: Object.keys(LENS_MAP)[0],
        focal: 35,
        aperture: "f/1.4",
        movement: 'Static',
        look: 'Natural',
        referenceUrl: null,
        endFrameUrl: null,
        // Permanent Asset Library identities for the frames — the first/last
        // frame references are re-resolved through the shared adapter at
        // generation time.
        referenceAssetId: null,
        endFrameAssetId: null,
        // Selected generation model. Cinema Studio exposes the same catalog
        // picker as Video Studio; defaults to the first text-to-video model.
        model: (t2vModels[0] && t2vModels[0].id) || 'kling-v2.6-pro-t2v',
    };
    const selectedProvider = 'all';
    
    // Camera builder panel state
    let showCameraBuilder = false;
    let showAdvanced = false;
    // Character Lock: reuses a stored character reference across shots.
    let characterLock = false;
    let customThumbnailUrl = getCustomThumbnailFromCache('cinema-studio');
    // GTM Boost → "Make Thumbnail" saves the image for this studio; keep the
    // in-memory copy in sync so the next generation uses it.
    subscribeToGtmThumbnails(({ imageUrl }) => { customThumbnailUrl = imageUrl; }, { studioId: 'cinema-studio' });
    let activePersonalizationContext = null;

    // Listen for thumbnails generated via GTM Boost and apply them.

    // Read gallery / deep-link params and apply them as studio defaults.
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const templateParam = urlParams.get('template');
      const academyParam = urlParams.get('academy-template');
      const promptParam = urlParams.get('prompt');
      const styleParam = urlParams.get('style');
      const arParam = urlParams.get('aspect_ratio');
      const durationParam = urlParams.get('duration');

      if (templateParam) {
        const tpl = resolveTemplate(templateParam);
        if (tpl) {
          if (tpl.model) currentSettings.model = tpl.model;
          if (tpl.aspectRatio) currentSettings.aspect_ratio = tpl.aspectRatio;
          if (tpl.duration) currentSettings.duration = tpl.duration;
          if (tpl.basePrompt) {
            currentSettings.prompt = tpl.basePrompt;
          } else if (tpl.slug) {
            loadTemplatePrompt(templateParam)
              .then((prompt) => {
                if (!prompt) return;
                currentSettings.prompt = prompt;
                // The textarea is built before this async load resolves.
                const ta = document.querySelector('textarea[aria-label="Cinema prompt"]');
                if (ta && !ta.value) ta.value = prompt;
              })
              .catch(() => {});
          }
        }
      }

      if (academyParam || promptParam) {
        const target = academyParam ? getAcademyCreateTarget(academyParam) : null;
        const params = target?.params || {};
        if (params.prompt) currentSettings.prompt = params.prompt;
        if (params.aspect_ratio) currentSettings.aspect_ratio = params.aspect_ratio;
        if (params.duration) currentSettings.duration = params.duration;
      }
    } catch { /* ignore */ }

    // ==========================================
    // 1. HERO SECTION (Empty State)
    // ==========================================
    const heroSection = document.createElement('div');
    heroSection.className = 'flex flex-col items-center text-center px-4 animate-fade-in-up w-full mb-2 md:mb-4';
    heroSection.appendChild(createStudioHeader('cinema', 'Cinema Studio', 'Cinematic shots with real camera, lens and movement controls'));

     container.appendChild(heroSection);

     const inlineInstructions = createInlineInstructions('cinema');
    inlineInstructions.classList.add('mt-8', 'px-4');
    container.appendChild(inlineInstructions);

    // ==========================================
    // 1.5. CINEMA PROMPT BUILDER
    // ==========================================
    function createSelect(label, options) {
        const wrapper = document.createElement('div');
        const lbl = document.createElement('label');
        lbl.className = 'text-xs font-bold text-secondary uppercase tracking-wider block mb-1';
        lbl.textContent = label;
        wrapper.appendChild(lbl);
        const select = document.createElement('select');
        select.className = 'w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 text-white text-xs focus:outline-none appearance-none cursor-pointer';
        options.forEach(o => {
            const opt = document.createElement('option');
            opt.value = o;
            opt.textContent = o;
            opt.style.background = '#111';
            select.appendChild(opt);
        });
        wrapper.appendChild(select);
        return { wrapper, select };
    }

    const cineBuilderWrapper = document.createElement('div');
    cineBuilderWrapper.className = 'w-full mt-6 px-4 animate-fade-in-up';
    cineBuilderWrapper.style.animationDelay = '0.15s';

    const cineBuilderToggle = document.createElement('button');
    cineBuilderToggle.dataset.help = 'builder';
    cineBuilderToggle.className = 'w-full flex items-center justify-between bg-white/[0.06] backdrop-blur-xl border border-white/10 rounded-2xl px-5 py-3.5 text-left hover:bg-white/[0.04] transition-all';
    cineBuilderToggle.innerHTML = `
        <div class="flex items-center gap-3">
            <div class="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#d9ff00" stroke-width="2"><rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="2" y1="7" x2="7" y2="7"/><line x1="2" y1="17" x2="7" y2="17"/><line x1="17" y1="7" x2="22" y2="7"/><line x1="17" y1="17" x2="22" y2="17"/></svg>
            </div>
            <div>
                <div class="text-sm font-bold text-white">Cinema Prompt Builder</div>
                <div class="text-[10px] text-muted">Build cinematic prompts with camera & lens metadata</div>
            </div>
        </div>
        <svg class="cine-chevron w-4 h-4 text-muted transition-transform duration-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
    `;

    const cineBuilderPanel = document.createElement('div');
    cineBuilderPanel.className = 'hidden bg-white/[0.06] backdrop-blur-xl border border-white/10 border-t-0 rounded-b-2xl px-5 pb-5 pt-3';

    const cinePrompt = document.createElement('input');
    cinePrompt.type = 'text';
    cinePrompt.placeholder = 'Base scene description...';
    cinePrompt.className = 'w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder:text-muted focus:outline-none focus:border-primary/50 transition-colors mb-4';
    cineBuilderPanel.appendChild(cinePrompt);

    const cineSelects = document.createElement('div');
    cineSelects.className = 'grid grid-cols-2 gap-3 mb-4';
    const cameraSelect = createSelect('Camera', Object.keys(CAMERA_MAP));
    const lensSelect = createSelect('Lens', Object.keys(LENS_MAP));
    cineSelects.appendChild(cameraSelect.wrapper);
    cineSelects.appendChild(lensSelect.wrapper);
    cineBuilderPanel.appendChild(cineSelects);

    const cineOutput = document.createElement('div');
    cineOutput.className = 'bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm min-h-[60px] mb-4';
    cineOutput.textContent = 'Cinematic prompt will appear here...';
    cineBuilderPanel.appendChild(cineOutput);

    function updateCine() {
        const base = cinePrompt.value.trim();
        if (!base) { cineOutput.textContent = 'Cinematic prompt will appear here...'; return; }
        cineOutput.textContent = buildNanoBananaPrompt(base, cameraSelect.select.value, lensSelect.select.value, 35, 'f/1.4');
    }
    cinePrompt.oninput = updateCine;
    cameraSelect.select.onchange = updateCine;
    lensSelect.select.onchange = updateCine;

    const cineUseBtn = document.createElement('button');
    cineUseBtn.className = 'btn-secondary-modern px-5 py-2.5 rounded-xl text-xs font-bold transition-all';
    cineUseBtn.textContent = 'Use in Prompt';
    cineUseBtn.onclick = () => {
        const prompt = cineOutput.textContent;
        if (prompt && prompt !== 'Cinematic prompt will appear here...') {
            textarea.value = prompt;
            textarea.style.height = 'auto';
            textarea.style.height = Math.min(textarea.scrollHeight, 250) + 'px';
            // Collapse builder after use
            cineBuilderPanel.classList.add('hidden');
            cineBuilderToggle.querySelector('.cine-chevron').style.transform = '';
        }
    };
    cineBuilderPanel.appendChild(cineUseBtn);

    let cineBuilderOpen = false;
    cineBuilderToggle.onclick = () => {
        cineBuilderOpen = !cineBuilderOpen;
        cineBuilderPanel.classList.toggle('hidden', !cineBuilderOpen);
        cineBuilderToggle.querySelector('.cine-chevron').style.transform = cineBuilderOpen ? 'rotate(180deg)' : '';
    };

    cineBuilderWrapper.appendChild(cineBuilderToggle);
    cineBuilderWrapper.appendChild(cineBuilderPanel);
    container.appendChild(cineBuilderWrapper);

    // ==========================================
    // 2. CAMERA CONTROLS OVERLAY
    // ==========================================
    const overlayBackdrop = document.createElement('div');
    overlayBackdrop.className = 'fixed inset-0 bg-black/80 backdrop-blur-md z-[150] p-4 opacity-0 pointer-events-none transition-opacity duration-300 flex items-center justify-center';

    const overlayContent = document.createElement('div');
    // Reduced padding for mobile (p-4) and added max-height/overflow handling
    overlayContent.className = 'w-full max-w-5xl bg-card-bg border border-white/10 rounded-3xl p-4 md:p-8 shadow-2xl transform scale-95 transition-transform duration-300 flex flex-col max-h-[90vh] overflow-y-auto';
    overlayBackdrop.appendChild(overlayContent);

    // Header for Overlay
    const overlayHeader = document.createElement('div');
    overlayHeader.className = 'flex items-center justify-between mb-8';
    overlayHeader.innerHTML = `
        <div class="flex gap-4">
            <button class="px-4 py-2 bg-white text-black text-xs font-bold rounded-full">All</button>
        </div>
        <button id="close-overlay-btn" class="text-white/50 hover:text-white transition-colors">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
        </button>
    `;
    overlayContent.appendChild(overlayHeader);

    // Controls Component
    let summaryTitle = null;
    let summaryValue = null;

    const cameraControls = CameraControls((state) => {
        currentSettings.camera = state.camera;
        currentSettings.lens = state.lens;
        currentSettings.focal = state.focal;
        currentSettings.aperture = state.aperture;
        updateSummaryCard();
    });
    overlayContent.appendChild(cameraControls);

    container.appendChild(overlayBackdrop);

    // Overlay Logic
    const openOverlay = () => {
        overlayBackdrop.classList.remove('opacity-0', 'pointer-events-none');
        overlayContent.classList.remove('scale-95');
        overlayContent.classList.add('scale-100');
    };
    const closeOverlay = () => {
        overlayBackdrop.classList.add('opacity-0', 'pointer-events-none');
        overlayContent.classList.add('scale-95');
        overlayContent.classList.remove('scale-100');
    };
    overlayContent.querySelector('#close-overlay-btn').onclick = closeOverlay;
    overlayBackdrop.onclick = (e) => { if (e.target === overlayBackdrop) closeOverlay(); };


    // ==========================================
    // 3. PROMPT BAR (main controls) — kept in normal document flow ABOVE the
    // inline-instruction tips so the controls aren't pinned to the bottom.
    // ==========================================
    const promptBarWrapper = document.createElement('div');
    promptBarWrapper.className = 'w-full relative z-40 animate-fade-in-up';
    promptBarWrapper.style.animationDelay = '0.2s';

    const promptBar = document.createElement('div');
    promptBar.className = 'w-full bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-[1.5rem] md:rounded-[2.5rem] p-3 md:p-5 flex flex-col gap-3 shadow-3xl relative';

    // --- INPUT AREA (Prompt + Upload) ---
    const inputArea = document.createElement('div');
    inputArea.className = 'flex flex-col gap-3';

    // 1. Input Area
    const inputRow = document.createElement('div');
    // Phones and tablets: wrap, with the prompt on its own full-width line; lg and up stay one row.
    inputRow.className = 'flex flex-wrap lg:flex-nowrap items-start gap-3 lg:gap-5 px-2';



    // Textarea
    const textarea = document.createElement('textarea');
    textarea.setAttribute('data-studio-prompt', '');
    textarea.placeholder = 'Describe your scene - use @ to add characters & props';
    textarea.className = 'flex-1 min-w-0 basis-full lg:basis-0 bg-transparent border-none text-white text-base md:text-xl placeholder:text-muted focus:outline-none resize-none pt-2.5 leading-relaxed min-h-[40px] max-h-[150px] md:max-h-[250px] overflow-y-auto custom-scrollbar';
    textarea.style.height = 'auto'; // Auto-grow check
    textarea.rows = 1;
    textarea.setAttribute('aria-label', 'Cinema prompt');
    textarea.oninput = function () {
        this.style.height = 'auto';
        this.style.height = (this.scrollHeight) + 'px';
    };
    const cinemaPrefill = localStorage.getItem('prefill_prompt');
    if (cinemaPrefill) {
        textarea.value = cinemaPrefill;
        localStorage.removeItem('prefill_prompt');
        requestAnimationFrame(() => {
            textarea.style.height = 'auto';
            textarea.style.height = textarea.scrollHeight + 'px';
        });
    }

    if (!textarea.value && currentSettings.prompt) {
        textarea.value = currentSettings.prompt;
    }

    inputRow.appendChild(textarea);

    // Attachment toolbar (Start frame / End frame / Image / Video / Audio)
    const attachmentToolbar = createAttachmentToolbar({
      container: inputRow,
      getTextarea: () => textarea,
      onUpload: async (key, file) => {
        try {
          // MuAPI-bound reference: validated by the shared adapter and stored in
          // the permanent Asset Library; resolved at generation time.
          const { ingestStudioUpload, describeMuapiUploadError } = await import('../lib/muapiStudioMedia.js');
          const stored = await ingestStudioUpload(file, { studioId: 'cinema-studio', uploadToMuapi: false });
          if (key === 'startFrame' || key === 'endFrame') {
            if (key === 'startFrame') {
              currentSettings.referenceUrl = stored.url;
              currentSettings.referenceAssetId = stored.assetId;
            }
            if (key === 'endFrame') {
              currentSettings.endFrameUrl = stored.url;
              currentSettings.endFrameAssetId = stored.assetId;
            }
            showReferenceThumb(stored.url);
            if (stored.url && !i2vModels.some(m => m.id === currentSettings.model)) {
              currentSettings.model = (i2vModels[0] && i2vModels[0].id) || currentSettings.model;
            }
            updateModelBtn();
            updateControlsForModel();
          } else if (key === 'image' || key === 'video' || key === 'audio') {
            if (!currentSettings.referenceUrls) currentSettings.referenceUrls = [];
            currentSettings.referenceUrls.push({ type: key, url: stored.url, assetId: stored.assetId, file });
          }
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
      if (!isOpen) {
        // The shared panel is right-aligned to its trigger; here the trigger
        // is the first toolbar item, so flip it to open rightward when it
        // would spill off the left edge.
        enhancePanel.style.left = '';
        enhancePanel.style.right = '';
        enhancePanel.style.zIndex = '200';
        if (enhancePanel.getBoundingClientRect().left < 8) {
          enhancePanel.style.left = '0';
          enhancePanel.style.right = 'auto';
        }
      }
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
            openGTMPromptModal('cinema-studio', (prompt) => {
              textarea.value = prompt;
              textarea.dispatchEvent(new Event('input', { bubbles: true }));
              textarea.focus();
            }, { basePrompt: textarea.value });
          }).catch((err) => console.error('[CinemaStudio] GTM Boost failed:', err));
        } else if (action === 'recipe') {
          openRecipeModal({ studio: 'cinema', basePrompt: textarea.value.trim() })
            .catch((err) => console.error('[CinemaStudio] Recipes failed:', err));
        } else if (action === 'prompts') {
          openPromptGallery({
            appTheme: 'cinema-studio',
            onSelect: (prompt) => {
              textarea.value = prompt;
              textarea.dispatchEvent(new Event('input', { bubbles: true }));
              textarea.focus();
            }
          }).catch((err) => console.error('[CinemaStudio] Prompt gallery failed:', err));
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

    // Settings Toolbar
    const settingsToolbar = document.createElement('div');
    settingsToolbar.className = 'flex flex-wrap items-center gap-1.5 md:gap-2.5';

    settingsToolbar.appendChild(enhanceMenu);


    // --- Reference image upload (the "Upload your scene" step) ---
    // Real upload control that posts the still to the backend and stores the
    // returned URL on currentSettings.referenceUrl so generation can use it
    // as the image-to-video seed.
    const uploadRow = document.createElement('div');
    uploadRow.className = 'w-full';
    const uploadPicker = createUploadPicker({
      anchorContainer: container,
      // Accept images, videos, and documents (MuAPI file-upload supports all).
      frameMode: true,
      // MuAPI-bound frames: picked files are validated through the shared
      // adapter and stored in the permanent Asset Library, so the first/last
      // frame references can be re-resolved at generation time.
      muapiStudio: true,
      studioId: 'cinema-studio',
      onSelect: ({ startUrl, endUrl, startAssetId, endAssetId }) => {
        currentSettings.referenceUrl = startUrl || null;
        currentSettings.referenceAssetId = startAssetId || null;
        currentSettings.endFrameUrl = endUrl || null;
        currentSettings.endFrameAssetId = endAssetId || null;
        showReferenceThumb(startUrl);
        // Switch the model picker to image-to-video models and refresh the
        // label/controls so the selection stays valid for the new mode.
        if (startUrl && !i2vModels.some(m => m.id === currentSettings.model)) {
          currentSettings.model = (i2vModels[0] && i2vModels[0].id) || currentSettings.model;
        }
        updateModelBtn();
        updateControlsForModel();
      },
      onClear: () => {
        currentSettings.referenceUrl = null;
        currentSettings.referenceAssetId = null;
        currentSettings.endFrameUrl = null;
        currentSettings.endFrameAssetId = null;
        showReferenceThumb(null);
        if (!t2vModels.some(m => m.id === currentSettings.model)) {
          currentSettings.model = (t2vModels[0] && t2vModels[0].id) || currentSettings.model;
        }
        updateModelBtn();
        updateControlsForModel();
      },
    });
    uploadRow.appendChild(uploadPicker.trigger);
    // Drop an image straight onto the start-frame button (upstream behaviour).
    {
        const tile = uploadPicker.trigger;
        const setDrag = (on) => { tile.classList.toggle('border-primary', on); tile.classList.toggle('bg-primary/10', on); };
        tile.addEventListener('dragover', (e) => { e.preventDefault(); setDrag(true); });
        tile.addEventListener('dragleave', () => setDrag(false));
        tile.addEventListener('drop', async (e) => {
            e.preventDefault();
            e.stopPropagation();
            setDrag(false);
            const file = Array.from(e.dataTransfer?.files || []).find((f) => f.type.startsWith('image/'));
            if (!file) { showToast('Drop an image to use as the start frame.', 'error'); return; }
            try {
                const { uploadMediaFile } = await import('../lib/editor/upload.js');
                const url = await uploadMediaFile(file, { kind: 'image' });
                uploadPicker.setImage(url);
            } catch (err) {
                showToast(`Upload failed: ${err.message || 'try again'}`, 'error');
            }
        });
    }
    uploadPicker.panel.classList.add('mb-2');
    uploadRow.appendChild(uploadPicker.panel);

    // Pexels browse button for reference scene
    const pexelsRefBtn = document.createElement('button');
    pexelsRefBtn.type = 'button';
    pexelsRefBtn.title = 'Browse reference scene from Pexels';
    pexelsRefBtn.className = 'w-10 h-10 shrink-0 rounded-xl border transition-all flex items-center justify-center bg-white/5 border-white/10 hover:bg-white/10 hover:border-primary/40 group relative overflow-hidden';
    pexelsRefBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-secondary group-hover:text-primary"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 9.88 16.24 9.88"/></svg>';
    pexelsRefBtn.onclick = async () => {
      const { browsePexelsImages } = await import('../lib/studioPexels.js');
      browsePexelsImages({
        title: 'Select Reference Scene',
        studioName: 'Cinema Studio',
        button: pexelsRefBtn,
        attribution: 'pexels-cinema-attribution',
        onRemove: () => uploadPicker.clear(),
        onSelect: (asset) => {
          currentSettings.referenceUrl = asset.src?.large || asset.url;
          // Pexels scenes are not Asset Library rows — drop any previously
          // picked asset identity so a stale id is never resolved.
          currentSettings.referenceAssetId = null;
          showReferenceThumb(asset.src?.large || asset.url);
          if (!i2vModels.some(m => m.id === currentSettings.model)) {
            currentSettings.model = (i2vModels[0] && i2vModels[0].id) || currentSettings.model;
          }
          updateModelBtn();
          updateControlsForModel();
          const attrContainer = document.getElementById('pexels-cinema-attribution');
          if (attrContainer) {
            attrContainer.innerHTML = '';
            import('../lib/attributionChip.js').then(mod => mod.renderAttributionChip(asset, attrContainer));
          }
        }
      });
    };
    uploadRow.appendChild(pexelsRefBtn);

    // Attribution container for Pexels reference
    const pexelsCinemaAttr = document.createElement('div');
    pexelsCinemaAttr.id = 'pexels-cinema-attribution';
    pexelsCinemaAttr.className = 'mt-1';
    uploadRow.appendChild(pexelsCinemaAttr);

    function showReferenceThumb(url) {
      const thumb = container.querySelector('#reference-thumb');
      if (!thumb) return;
      // The whole pill (thumb + "Reference scene loaded" text) only shows
      // while a reference is actually loaded.
      thumb.parentElement?.classList.toggle('hidden', !url);
      if (url) {
        thumb.src = url;
        thumb.classList.remove('hidden');
      } else {
        thumb.classList.add('hidden');
      }
    }

    inputArea.appendChild(inputRow);
    inputArea.appendChild(uploadRow);

    // Small reference preview pill (hidden until an image is uploaded)
    const referencePill = document.createElement('div');
    referencePill.className = `${currentSettings.referenceUrl ? '' : 'hidden '}flex items-center gap-2 mt-1`;
    referencePill.innerHTML = `
      <img id="reference-thumb" class="hidden w-10 h-10 rounded-lg border border-white/10 object-cover" alt="reference" />
      <span class="text-[10px] text-secondary">Reference scene loaded — used as the seed for your cinematic shot.</span>
    `;
    inputArea.appendChild(referencePill);

    // Helper: Create Dropdown
    const createDropdown = (items, selected, onSelect, trigger) => {
        const existing = document.querySelectorAll('.custom-dropdown');
        existing.forEach(el => el.remove());

        const menu = document.createElement('div');
        // Solid panel above the page (and the History rail); placed by the
        // shared helper so it flips up/down and stays inside the viewport.
        menu.className = 'custom-dropdown fixed glass rounded-xl py-1 shadow-2xl z-[200] flex flex-col min-w-[100px] overflow-y-auto animate-fade-in';

        items.forEach(item => {
            const btn = document.createElement('button');
            btn.className = `px-3 py-2 text-xs font-bold text-left hover:bg-white/10 transition-colors ${item === selected ? 'text-primary' : 'text-white'}`;
            btn.textContent = item;
            btn.onclick = (e) => {
                e.stopPropagation();
                onSelect(item);
                menu.remove();
            };
            menu.appendChild(btn);
        });

        const closeHandler = (e) => {
            if (!menu.contains(e.target) && e.target !== trigger) {
                menu.remove();
                document.removeEventListener('click', closeHandler);
            }
        };
        setTimeout(() => document.addEventListener('click', closeHandler), 0);
        document.body.appendChild(menu);
        positionModelSelectorDropdown(menu, trigger, 8);
    };

    // Model picker — same catalog-driven dropdown used by Video Studio.
    const modelBtn = document.createElement('button');
    modelBtn.dataset.help = 'model';
    modelBtn.dataset.tour = 'model'; // guided tours (src/lib/tours)
    modelBtn.className = 'flex items-center gap-1.5 md:gap-2.5 px-3 md:px-4 py-2 md:py-2.5 bg-white/5 hover:bg-white/10 rounded-xl md:rounded-2xl transition-all border border-white/5 group whitespace-nowrap';
    let syncAdvancedControls = () => {}; // assigned once the Advanced panel exists
    const updateModelBtn = () => {
        syncAdvancedControls(); // every model / mode switch lands here
        const m = (currentSettings.referenceUrl ? i2vModels : t2vModels).find(x => x.id === currentSettings.model)
            || t2vModels.find(x => x.id === currentSettings.model)
            || t2vModels[0];
        modelBtn.innerHTML = `<div class="w-4 h-4 bg-primary rounded flex items-center justify-center shadow-lg shadow-primary/20"><span class="text-[8px] font-black text-black">V</span></div> ${m ? m.name : currentSettings.model}`;
    };
    updateModelBtn();
    modelBtn.onclick = (e) => { e.stopPropagation(); showModelDropdown(); };
    settingsToolbar.appendChild(modelBtn);


    // Shared model dropdown (glass panel) — lists T2V models, or I2V models
    // when a reference image is loaded, with live search + per-model metadata.
    const modelDropdown = document.createElement('div');
    modelDropdown.className = 'absolute top-[102%] left-2 z-[200] transition-all opacity-0 pointer-events-none scale-95 origin-top-left glass rounded-3xl p-3 translate-y-2 w-[calc(100vw-3rem)] max-w-md shadow-4xl border border-white/10 flex flex-col';
    settingsToolbar.appendChild(modelDropdown);

    let _modelSelectorOutsideClickHandler = null;
    let cinemaPickerController = null;

    const closeModelDropdown = () => {
        modelDropdown.classList.add('opacity-0', 'pointer-events-none', 'scale-95');
        modelDropdown.classList.remove('opacity-100', 'pointer-events-auto', 'scale-100');
        if (_modelSelectorOutsideClickHandler) {
            document.removeEventListener('click', _modelSelectorOutsideClickHandler);
            _modelSelectorOutsideClickHandler = null;
        }
        if (cinemaPickerController) {
            cinemaPickerController.close();
            cinemaPickerController = null;
        }
    };

    // Rich split-pane model picker (provider sidebar + category tabs + search),
    // supporting Text-to-Video (t2v) and Image-to-Video (i2v) catalogs.
    // Reuses the upstream Image/Video catalog + mountVideoModelSelector so the
    // studio stays in parity with ImageStudio/VideoStudio pickers.
    function openCinemaModelPicker(anchorBtn) {
        cinemaPickerController?.close();
        cinemaPickerController = null;

        cinemaPickerController = mountVideoModelSelector({
            anchor: anchorBtn,
            selectedModelId: currentSettings.model,
            allowedModelTypes: ['t2v', 'i2v'],
            copy: {
                categories: { t2v: 'Text to Video', i2v: 'Image to Video' },
                searchPlaceholder: 'Search models...',
            },
            onSelectCategory: (catId) => {
                const newI2V = catId === 'i2v';
                if (newI2V && !currentSettings.referenceUrl) {
                    currentSettings.referenceUrl = ''; // trigger i2v mode UI
                }
                const nextModels = newI2V ? i2vModels : t2vModels;
                currentSettings.model = nextModels[0].id;
                updateModelBtn();
                updateControlsForModel();
                cinemaPickerController?.refresh(nextModels[0]?.id || null);
            },
            onSelectModel: (entry, catId) => {
                // From "All", use the variant that matches how Cinema will
                // generate (image-to-video when a reference is set). Cinema
                // only runs T2V/I2V, so ignore any other variant.
                const currentMode = currentSettings.referenceUrl ? 'i2v' : 't2v';
                const variant = catId !== 'all'
                    ? entry.variantsByMode[catId]
                    : entry.variantsByMode[currentMode] || entry.variantsByMode.t2v || entry.variantsByMode.i2v;
                if (!variant || !['t2v', 'i2v'].includes(variant.mode)) return;
                currentSettings.model = variant.model.id;
                updateModelBtn();
                updateControlsForModel();
                closeModelDropdown();
            },
            onClose: () => {
                cinemaPickerController = null;
            },
        });
        cinemaPickerController.open();
    }

    function showModelDropdown() {
        if (cinemaPickerController) {
            cinemaPickerController.close();
            cinemaPickerController = null;
            return;
        }
        closeModelDropdown();
        openCinemaModelPicker(modelBtn);
    }

    // Sync controls (duration/resolution availability) to the selected model.
    function updateControlsForModel() {
        const isI2V = !!currentSettings.referenceUrl;
        const model = (isI2V ? i2vModels : t2vModels).find(m => m.id === currentSettings.model)
            || (isI2V ? getI2VModelById(currentSettings.model) : getVideoModelById(currentSettings.model));
        if (!model) return;
        const durations = isI2V ? getDurationsForI2VModel(model.id) : getDurationsForModel(model.id);
        const resolutions = isI2V ? getResolutionsForI2VModel(model.id) : getResolutionsForVideoModel(model.id);
        // Only override the free-text resolution default when the model
        // advertises supported values; otherwise leave the user's choice.
        if (resolutions && resolutions.length > 0 && !resBtn.dataset.touched) {
            updateResBtn(resolutions[0]);
        }
        if (durations && durations.length > 0) {
            currentSettings.duration = durations[0];
        }
    }

    // What the picked video model declares for a setting, so the menus only offer values it accepts.
    const declaredOptions = (key, fallback) => {
        if (outputMode === 'image') return fallback;
        const isI2V = !!currentSettings.referenceUrl;
        const model = isI2V ? getI2VModelById(currentSettings.model) : getVideoModelById(currentSettings.model);
        return model?.inputs?.[key]?.enum || fallback;
    };

    // Aspect Ratio
    const arBtn = document.createElement('button');
    arBtn.dataset.help = 'aspect ratio';
    arBtn.className = 'flex items-center gap-1.5 md:gap-2.5 px-3 md:px-4 py-2 md:py-2.5 bg-white/5 hover:bg-white/10 rounded-xl md:rounded-2xl transition-all border border-white/5 group whitespace-nowrap';
    const updateArBtn = () => {
        arBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="10" rx="2" ry="2"/></svg> ${currentSettings.aspect_ratio}`;
    };
    updateArBtn();
    arBtn.onclick = () => {
        createDropdown(declaredOptions('aspect_ratio', ['16:9', '21:9', '9:16', '1:1', '4:5']), currentSettings.aspect_ratio, (val) => {
            currentSettings.aspect_ratio = val;
            updateArBtn();
            if (dynamicControls) dynamicControls.setValue('aspect_ratio', val);
        }, arBtn);
    };
    settingsToolbar.appendChild(arBtn);

    // Resolution
    const resBtn = document.createElement('button');
    resBtn.dataset.help = 'resolution';
    resBtn.className = 'flex items-center gap-1.5 md:gap-2.5 px-3 md:px-4 py-2 md:py-2.5 bg-white/5 hover:bg-white/10 rounded-xl md:rounded-2xl transition-all border border-white/5 group whitespace-nowrap';
    const updateResBtn = (val) => {
        resBtn.dataset.value = val || '2K';
        resBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg> ${resBtn.dataset.value}`;
    };
    updateResBtn('2K');
    resBtn.onclick = () => {
        createDropdown(declaredOptions('resolution', ['1K', '2K', '4K']), resBtn.dataset.value, (val) => { updateResBtn(val); resBtn.dataset.touched = '1'; }, resBtn);
    };
    settingsToolbar.appendChild(resBtn);

    // Upstream Cinema renders stills; ours renders video. Keep both: a mode
    // toggle sends the same camera-built prompt to generateImage for stills.
    let outputMode = 'video';
    try { if (localStorage.getItem('cinema_output_mode') === 'image') outputMode = 'image'; } catch { /* ignore */ }
    const modeSeg = createSegmented(
        [{ value: 'video', label: 'Video', help: 'video mode' }, { value: 'image', label: 'Image', help: 'image mode' }],
        outputMode,
        (value) => {
            outputMode = value;
            try { localStorage.setItem('cinema_output_mode', value); } catch { /* ignore */ }
        },
    );
    modeSeg.dataset.cinemaMode = '';
    settingsToolbar.insertBefore(modeSeg, settingsToolbar.firstChild);

    // Opens the Advanced Options panel (negative prompt, seed, duration, …).
    const advancedBtn = createActionPill({ icon: ADVANCED_ICON, label: 'Advanced', tooltip: 'Show advanced options' });
    advancedBtn.querySelector('[data-action-label]')?.setAttribute('data-advanced-label', '');
    advancedBtn.onclick = () => toggleAdvanced();
    settingsToolbar.appendChild(advancedBtn);
    
    // Camera Builder Toggle Button
    const cameraBuilderBtn = document.createElement('button');
    cameraBuilderBtn.className = 'flex items-center gap-1.5 md:gap-2.5 px-3 md:px-4 py-2 md:py-2.5 bg-white/5 hover:bg-white/10 rounded-xl md:rounded-2xl transition-all border border-white/5 group whitespace-nowrap';
    cameraBuilderBtn.setAttribute('data-tooltip', 'Quick camera builder');
    cameraBuilderBtn.dataset.tour = 'camera';
    cameraBuilderBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/></svg> Builder`;
    settingsToolbar.appendChild(cameraBuilderBtn);

    // Character Lock toggle
    const characterLockWrap = document.createElement('div');
    characterLockWrap.className = 'flex items-center gap-1.5';
    characterLockWrap.innerHTML = `
        <span class="text-[9px] font-bold text-secondary uppercase">Character Lock</span>
        <button id="cs-character-lock-btn" class="relative h-6 w-11 rounded-full transition bg-white/5 border border-white/10" data-character-lock="false">
            <span class="absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all duration-200 left-0.5" id="cs-character-lock-knob"></span>
        </button>
    `;
    settingsToolbar.appendChild(characterLockWrap);
    const csCharacterLockBtn = characterLockWrap.querySelector('#cs-character-lock-btn');
    const csCharacterLockKnob = characterLockWrap.querySelector('#cs-character-lock-knob');
    if (csCharacterLockBtn && csCharacterLockKnob) {
        csCharacterLockBtn.onclick = () => {
            characterLock = !characterLock;
            csCharacterLockBtn.setAttribute('data-character-lock', String(characterLock));
            csCharacterLockBtn.style.background = characterLock ? 'var(--color-primary)' : '';
            csCharacterLockBtn.style.borderColor = characterLock ? 'var(--color-primary)' : '';
            csCharacterLockKnob.style.left = characterLock ? 'calc(100% - 4px)' : '4px';
        };
    }

    // Personalize trigger (opens the Personalization + Lead Finder modal)
    const personalizeHandle = mountPersonalizeTrigger({
        controlsContainer: settingsToolbar,
        getTextarea: () => textarea,
        appId: 'cinema-studio',
        studioId: 'cinema',
        studioName: 'Cinema Studio',
        returnRoute: 'cinema',
        getAsset: () => getCinemaStudioAsset({
          textarea,
          settings: currentSettings,
          customThumbnailUrl,
          previewUrl: customThumbnailUrl || currentSettings.referenceUrl || '',
        }),
        getProject: () => ({}),
        getPreview: () => customThumbnailUrl || currentSettings.referenceUrl || '',
        getResult: () => currentResultUrl || '',
        onApply: ({ personalization }) => {
          activePersonalizationContext = personalization || null;
          if (!activePersonalizationContext) return;
          const model = getModelById(currentSettings.model)
            || getI2VModelById(currentSettings.model)
            || getVideoModelById(currentSettings.model);
          const resolved = resolvePersonalizationForModel(activePersonalizationContext, model, { studio: 'cinema' });
          if (resolved.firstFrameUrl) currentSettings.referenceUrl = resolved.firstFrameUrl;
          if (resolved.lastFrameUrl) currentSettings.endFrameUrl = resolved.lastFrameUrl;
          if (resolved.referenceImages?.length) {
            const existing = (currentSettings.referenceUrls || []).filter((entry) => entry?.url);
            const existingUrls = new Set(existing.map((entry) => entry.url));
            const added = resolved.referenceImages
              .filter((url) => !existingUrls.has(url))
              .map((url) => ({ type: 'image', url, source: 'personalization' }));
            currentSettings.referenceUrls = [...existing, ...added];
          }
          if (resolved.referenceAudios?.length) {
            const existing = currentSettings.referenceUrls || [];
            const existingUrls = new Set(existing.map((entry) => entry.url));
            currentSettings.referenceUrls = [
              ...existing,
              ...resolved.referenceAudios.filter((url) => !existingUrls.has(url)).map((url) => ({ type: 'audio', url, source: 'personalization' })),
            ];
          }
          if (resolved.warnings.length) showToast(resolved.warnings.join(' '), 'info');
          else showToast('Personalization assets ready for Cinema Studio', 'success');
        },
    });

    promptBar.appendChild(inputArea);


    // --- RIGHT GROUP (Summary + Generate) ---
    const rightGroup = document.createElement('div');
    rightGroup.className = 'flex items-center gap-2 flex-wrap';

    // Summary Card (Triggers Overlay)
    const summaryCard = document.createElement('button');
    // Removed 'hidden' class, added 'flex' and refined width constraints for mobile
    summaryCard.className = 'flex flex-col items-start justify-center px-4 py-2 bg-white/[0.04] rounded-xl border border-white/5 hover:border-white/20 transition-colors text-left flex-1 min-w-[100px] md:min-w-[140px] max-w-[240px] h-[56px] relative group overflow-hidden';
    summaryCard.dataset.help = 'quick camera builder';
    summaryCard.setAttribute('data-tooltip', 'Open camera settings');

    // Dot indicator
    const dot = document.createElement('div');
    dot.className = 'absolute top-2 right-2 w-2 h-2 bg-primary rounded-full shadow-glow-sm';
    summaryCard.appendChild(dot);

    summaryTitle = document.createElement('span');
    summaryTitle.className = 'text-[10px] font-bold text-white uppercase truncate w-full tracking-wide';
    summaryTitle.textContent = currentSettings.camera;

    summaryValue = document.createElement('span');
    summaryValue.className = 'text-[10px] font-medium text-white/60 truncate w-full';
    summaryValue.textContent = formatSummaryValue();

    summaryCard.appendChild(summaryTitle);
    summaryCard.appendChild(summaryValue);

    summaryCard.onclick = openOverlay;

    function formatSummaryValue() {
        return `${currentSettings.lens}, ${currentSettings.focal}mm, ${currentSettings.aperture}`;
    }

    function updateSummaryCard() {
        if (!summaryTitle || !summaryValue) return;
        summaryTitle.textContent = currentSettings.camera;
        summaryValue.textContent = `${currentSettings.movement} • ${currentSettings.look}`;
    }

    // Generate Button
    const generateBtn = document.createElement('button');
     generateBtn.type = 'button';
     generateBtn.className = 'btn-primary-modern px-[14px] py-2 min-h-[40px] text-[13px] font-bold rounded-2xl inline-flex items-center justify-center gap-1.5 hover:scale-105 active:scale-95 transition-all w-full sm:w-auto shadow-lg disabled:opacity-50 disabled:cursor-not-allowed';
    generateBtn.setAttribute('data-tooltip', 'Generate cinema shot');
    generateBtn.setAttribute('aria-label', 'Generate cinema shot');
    generateBtn.innerHTML = `GENERATE ✨`;

     // Thumbnail Button — integrated into the creation workflow alongside
     // the Generate button so users can create a custom thumbnail during
     // the cinema generation process.
       const thumbBtn = document.createElement('button');
       thumbBtn.type = 'button';
       thumbBtn.textContent = '🖼 Thumbnail';
       thumbBtn.title = 'Generate a custom thumbnail';
       thumbBtn.setAttribute('data-tooltip', 'Create custom thumbnail for Cinema Studio');
       thumbBtn.setAttribute('aria-label', 'Create custom thumbnail');
       thumbBtn.className = 'btn-action-secondary shrink-0';
     thumbBtn.onclick = () => {
       const modal = new TemplateThumbnailModal({
         appTheme: 'cinema-studio',
         layout: 'panel',
         studioId: 'cinema-studio',
         studioName: 'Cinema Studio',
         outputType: 'video',
         aspectRatio: '16:9',
         onApply: ({ imageUrl }) => {
           saveCustomThumbnailToCache('cinema-studio', imageUrl);
           customThumbnailUrl = imageUrl;
         },
         onClear: () => {
           clearCustomThumbnailCache('cinema-studio');
           customThumbnailUrl = null;
         },
       });
       mountThumbnailModal(modal);
       modal.open();
     };

      rightGroup.appendChild(summaryCard);
      rightGroup.appendChild(generateBtn);

    // Unified action order (matches Image Studio): Thumbnail · Advanced · Personalize
    arrangeActionRow(settingsToolbar, {
      thumbnail: thumbBtn,
      advanced: advancedBtn,
      personalize: personalizeHandle?.button,
    });

    const buttonsRow = document.createElement('div');
    buttonsRow.className = 'flex items-center gap-2 flex-wrap';
    buttonsRow.appendChild(settingsToolbar);
    buttonsRow.appendChild(rightGroup);
    promptBar.appendChild(buttonsRow);

    promptBarWrapper.appendChild(promptBar);
    // Place the controls ABOVE the inline-instruction tips (which are appended
    // earlier as `inlineInstructions`), instead of pinning them to the bottom.
    container.insertBefore(promptBarWrapper, inlineInstructions);

    // ==========================================
    // 3B. CAMERA BUILDER PANEL (Collapsible)
    // ==========================================
    const cameraBuilderPanel = document.createElement('div');
    // Centered popup above the page (and the History rail) so it never
    // overlaps the prompt bar or the panels below it.
    cameraBuilderPanel.className = 'fixed inset-0 z-[150] bg-black/70 backdrop-blur-sm p-4 flex items-center justify-center';
    cameraBuilderPanel.style.display = 'none'; // Hidden by default
    
    const builderCard = document.createElement('div');
    builderCard.className = 'glass w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-2xl p-4 md:p-6 shadow-3xl';
    
    builderCard.innerHTML = `
        <div class="flex items-center justify-between mb-4">
            <h4 class="text-xs font-bold text-white">Camera Builder</h4>
            <button id="close-builder-btn" class="text-white/40 hover:text-white transition-colors">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
        </div>
        
        <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <div class="flex flex-col gap-1.5">
                <label class="text-[10px] font-bold text-muted uppercase">Camera</label>
                <select id="builder-camera" class="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-primary/50">
                    ${Object.keys(CAMERA_MAP).map(c => `<option value="${c}" ${c === currentSettings.camera ? 'selected' : ''}>${c}</option>`).join('')}
                </select>
            </div>
            <div class="flex flex-col gap-1.5">
                <label class="text-[10px] font-bold text-muted uppercase">Lens</label>
                <select id="builder-lens" class="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-primary/50">
                    ${Object.keys(LENS_MAP).map(l => `<option value="${l}" ${l === currentSettings.lens ? 'selected' : ''}>${l}</option>`).join('')}
                </select>
            </div>
            <div class="flex flex-col gap-1.5">
                <label class="text-[10px] font-bold text-muted uppercase">Focal</label>
                <select id="builder-focal" class="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-primary/50">
                    ${Object.keys(FOCAL_PERSPECTIVE).map(f => `<option value="${f}" ${f === currentSettings.focal ? 'selected' : ''}>${f}mm</option>`).join('')}
                </select>
            </div>
            <div class="flex flex-col gap-1.5">
                <label class="text-[10px] font-bold text-muted uppercase">Aperture</label>
                <select id="builder-aperture" class="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-primary/50">
                    ${Object.keys(APERTURE_EFFECT).map(a => `<option value="${a}" ${a === currentSettings.aperture ? 'selected' : ''}>${a}</option>`).join('')}
                </select>
            </div>
            <div class="flex flex-col gap-1.5">
                <label class="text-[10px] font-bold text-muted uppercase">Movement</label>
                <select id="builder-movement" class="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-primary/50">
                    ${Object.keys(CAMERA_MOVEMENTS).map(m => `<option value="${m}" ${m === currentSettings.movement ? 'selected' : ''}>${m}</option>`).join('')}
                </select>
            </div>
            <div class="flex flex-col gap-1.5">
                <label class="text-[10px] font-bold text-muted uppercase">Film Look</label>
                <select id="builder-look" class="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-primary/50">
                    ${Object.keys(FILM_LOOKS).map(l => `<option value="${l}" ${l === currentSettings.look ? 'selected' : ''}>${l}</option>`).join('')}
                </select>
            </div>
            ${currentSettings.referenceUrl ? `
            <div class="flex flex-col gap-1.5 col-span-2 md:col-span-2">
                <label class="text-[10px] font-bold text-muted uppercase">Reference Scene</label>
                <div class="flex items-center gap-2 bg-white/5 border border-white/10 rounded-lg px-3 py-2">
                    <img src="${currentSettings.referenceUrl}" class="w-8 h-8 rounded object-cover" alt="reference" />
                    <span class="text-xs text-white/70 truncate">Loaded — will seed the cinematic shot.</span>
                </div>
            </div>
            ` : ''}
        </div>
        
        <div class="flex flex-col gap-2">
            <label class="text-[10px] font-bold text-muted uppercase">Preview</label>
            <div id="builder-preview" class="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-2.5 text-white text-xs min-h-[40px]"></div>
            <button id="apply-builder-btn" class="btn-secondary-modern px-4 py-2 rounded-lg text-xs font-bold transition-all">
                Use This Setup
            </button>
        </div>
    `;
    
    cameraBuilderPanel.appendChild(builderCard);
    container.appendChild(cameraBuilderPanel);
    
    // Camera Builder toggle logic
    cameraBuilderBtn.onclick = () => {
        showCameraBuilder = !showCameraBuilder;
        cameraBuilderPanel.style.display = showCameraBuilder ? 'flex' : 'none';
        if (showCameraBuilder) updateBuilderPreview();
    };
    const hideCameraBuilder = () => {
        showCameraBuilder = false;
        cameraBuilderPanel.style.display = 'none';
    };
    cameraBuilderPanel.addEventListener('click', (e) => { if (e.target === cameraBuilderPanel) hideCameraBuilder(); });
    const onBuilderEscape = (e) => {
        if (!container.isConnected) { document.removeEventListener('keydown', onBuilderEscape); return; }
        if (e.key !== 'Escape') return;
        if (showCameraBuilder) hideCameraBuilder();
        if (!overlayBackdrop.classList.contains('pointer-events-none')) closeOverlay();
    };
    document.addEventListener('keydown', onBuilderEscape);
    
    const closeBuilderBtn = cameraBuilderPanel.querySelector('#close-builder-btn');
    if (closeBuilderBtn) closeBuilderBtn.onclick = () => {
        showCameraBuilder = false;
        cameraBuilderPanel.style.display = 'none';
    };
    
    // Update builder preview
    const updateBuilderPreview = () => {
        const camera = builderCard.querySelector('#builder-camera')?.value || currentSettings.camera;
        const lens = builderCard.querySelector('#builder-lens')?.value || currentSettings.lens;
        const focal = parseInt(builderCard.querySelector('#builder-focal')?.value || currentSettings.focal);
        const aperture = builderCard.querySelector('#builder-aperture')?.value || currentSettings.aperture;
        const movement = builderCard.querySelector('#builder-movement')?.value || currentSettings.movement;
        const look = builderCard.querySelector('#builder-look')?.value || currentSettings.look;

        const preview = buildNanoBananaPrompt('', camera, lens, focal, aperture) +
            `, ${CAMERA_MOVEMENTS[movement] || ''}, ${FILM_LOOKS[look] || ''}`;
        const previewEl = builderCard.querySelector('#builder-preview');
        if (previewEl) {
            previewEl.textContent = preview || 'Select camera settings to see preview...';
        }
    };

    // Builder event listeners
    const builderCamera = builderCard.querySelector('#builder-camera');
    const builderLens = builderCard.querySelector('#builder-lens');
    const builderFocal = builderCard.querySelector('#builder-focal');
    const builderAperture = builderCard.querySelector('#builder-aperture');
    const builderMovement = builderCard.querySelector('#builder-movement');
    const builderLook = builderCard.querySelector('#builder-look');

    if (builderCamera) builderCamera.onchange = updateBuilderPreview;
    if (builderLens) builderLens.onchange = updateBuilderPreview;
    if (builderFocal) builderFocal.onchange = updateBuilderPreview;
    if (builderAperture) builderAperture.onchange = updateBuilderPreview;
    if (builderMovement) builderMovement.onchange = updateBuilderPreview;
    if (builderLook) builderLook.onchange = updateBuilderPreview;

    const applyBuilderBtn = builderCard.querySelector('#apply-builder-btn');
    if (applyBuilderBtn) {
        applyBuilderBtn.onclick = () => {
            currentSettings.camera = builderCamera?.value || currentSettings.camera;
            currentSettings.lens = builderLens?.value || currentSettings.lens;
            currentSettings.focal = parseInt(builderFocal?.value || currentSettings.focal);
            currentSettings.aperture = builderAperture?.value || currentSettings.aperture;
            currentSettings.movement = builderMovement?.value || currentSettings.movement;
            currentSettings.look = builderLook?.value || currentSettings.look;
            updateSummaryCard();
            showCameraBuilder = false;
            cameraBuilderPanel.style.display = 'none';
        };
    }


    // ==========================================
    // 3. HISTORY SIDEBAR
    // ==========================================
    const generationHistory = [];

    // Tracks the currently displayed result so the Download button can grab
    // the right URL/extension (video vs still) regardless of which media
    // element showCanvas() rendered last.
    let currentResultUrl = null;

    // History Sidebar - VISIBLE BY DEFAULT (removed translate-x-full opacity-0)
    const historySidebar = document.createElement('div');
    // Hidden until there is history (as in Video Studio), so an empty rail
    // never covers the right edge of the page; below popups (z-150/200).
    historySidebar.className = 'fixed right-0 top-0 h-full w-20 md:w-24 bg-black/60 backdrop-blur-xl border-l border-white/5 z-40 flex flex-col items-center py-4 gap-3 overflow-y-auto transition-all duration-500 translate-x-full opacity-0 pointer-events-none';

    const historyLabel = document.createElement('div');
    historyLabel.className = 'text-[9px] font-bold text-white/40 uppercase tracking-widest mb-2';
    historyLabel.textContent = 'History';
    historySidebar.appendChild(historyLabel);

    const historyList = document.createElement('div');
    historyList.className = 'flex flex-col gap-2 w-full px-2';
    historySidebar.appendChild(historyList);

    container.appendChild(historySidebar);

    // ==========================================
    // 4. ADVANCED OPTIONS PANEL (control engine)
    // ==========================================
    const advancedPanel = document.createElement('div');
    advancedPanel.className = 'w-full max-w-3xl mx-auto px-4 mt-6 animate-fade-in-up hidden';
    advancedPanel.id = 'cinema-advanced-panel';
    const advancedCard = document.createElement('div');
    advancedCard.className = 'bg-white/[0.06] backdrop-blur-xl border border-white/10 rounded-2xl p-5 flex flex-col gap-4';
    advancedPanel.appendChild(advancedCard);

    const advHeader = document.createElement('div');
    advHeader.className = 'flex items-center justify-between pb-3 border-b border-white/5';
    advHeader.innerHTML = `
        <h3 class="text-sm font-bold text-white">Advanced Options</h3>
        <button id="close-cinema-adv-btn" class="text-white/40 hover:text-white transition-colors">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
        </button>
    `;
    advancedCard.appendChild(advHeader);
    advHeader.querySelector('#close-cinema-adv-btn').onclick = () => { if (showAdvanced) toggleAdvanced(); };

    const advancedControlsContainer = document.createElement('div');
    advancedControlsContainer.className = 'flex flex-col gap-4';
    advancedCard.appendChild(advancedControlsContainer);

    const currentControlsModel = () => {
      const id = currentSettings.model;
      const model = currentSettings.referenceUrl
        ? getI2VModelById(id) || getVideoModelById(id)
        : getVideoModelById(id) || getI2VModelById(id);
      return getExtendedModel(model || { id, inputs: {} });
    };
    const dynamicControls = createAdvancedControls({
      model: currentControlsModel(),
      state: {},
      container: advancedControlsContainer,
      exclude: new Set(['style', 'batch_count', 'prompt']),
      extraInputs: {
        duration: { type: 'integer', title: 'Duration (s)', default: 5, minValue: 1, maxValue: 60, step: 1, group: 'basic' },
        resolution: { type: 'enum', title: 'Resolution', options: ['1K', '2K', '4K'], default: '2K', group: 'basic' },
      },
      onChange: (key, value) => {
        if (key === 'duration') currentSettings.duration = value;
        if (key === 'resolution') { resBtn.dataset.value = value; updateResBtn(value); }
        if (key === 'negative_prompt') currentSettings.negativePrompt = value;
        if (key === 'seed') currentSettings.seed = value;
      }
    });
    syncAdvancedControls = () => {
      const previous = dynamicControls.state.modelId;
      dynamicControls.update(currentControlsModel());
      if (dynamicControls.state.modelId !== previous) {
        currentSettings.negativePrompt = '';
        currentSettings.seed = undefined;
      }
    };
    container.appendChild(advancedPanel);

    const toggleAdvanced = () => {
      showAdvanced = !showAdvanced;
      advancedPanel.classList.toggle('hidden', !showAdvanced);
      const label = container.querySelector('[data-advanced-label]');
      if (label) label.textContent = showAdvanced ? 'Less' : 'Advanced';
      // The panel sits below the prompt bar, often below the fold.
      if (showAdvanced) requestAnimationFrame(() => advancedPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
    };

    // ==========================================
    // 4. CANVAS AREA (Result View)
    // ==========================================
    const canvas = document.createElement('div');
    canvas.className = 'absolute inset-0 flex flex-col items-center justify-center p-4 min-[800px]:p-16 z-30 opacity-0 pointer-events-none transition-all duration-1000 translate-y-10 scale-95 bg-black/90 backdrop-blur-3xl';
    canvas.setAttribute('role', 'status');
    canvas.setAttribute('aria-live', 'polite');

    const imageContainer = document.createElement('div');
    imageContainer.className = 'relative group max-w-full max-h-[70vh] flex items-center justify-center';

    const resultImg = document.createElement('img');
    resultImg.className = 'max-h-[60vh] max-w-[90vw] rounded-2xl shadow-2xl border border-white/10 object-contain';
    imageContainer.appendChild(resultImg);
    canvas.appendChild(imageContainer);

    // Canvas Controls
    const canvasControls = document.createElement('div');
    canvasControls.className = 'mt-8 flex flex-wrap gap-3 opacity-0 transition-opacity delay-500 duration-500 justify-center';

    const createActionBtn = (label, primary = false) => {
        const btn = document.createElement('button');
        btn.className = primary
            ? 'btn-secondary-modern px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wide hover:bg-white transition-colors shadow-glow-sm hover:scale-105 active:scale-95'
            : 'bg-white/10 hover:bg-white/20 px-6 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wide transition-all border border-white/5 backdrop-blur-lg text-white hover:border-white/20';
        btn.textContent = label;
        return btn;
    };

    const regenerateBtn = createActionBtn('↻ Regenerate');
    const downloadBtn = createActionBtn('↓ Download', true);
    const newPromptBtn = createActionBtn('+ New Shot');

    const copyPromptBtn = createActionBtn('⧉ Copy Prompt');
    const copyMediaBtn = createActionBtn('⧉ Copy Image');

    canvasControls.appendChild(regenerateBtn);
    canvasControls.appendChild(downloadBtn);
    canvasControls.appendChild(copyPromptBtn);
    canvasControls.appendChild(copyMediaBtn);
    canvasControls.appendChild(newPromptBtn);

    const flashLabel = (btn, text) => {
        const original = btn.textContent;
        btn.textContent = text;
        setTimeout(() => { btn.textContent = original; }, 1500);
    };

    copyPromptBtn.onclick = async () => {
        const text = textarea.value.trim();
        if (!text) return;
        try {
            await navigator.clipboard.writeText(text);
            flashLabel(copyPromptBtn, 'Copied!');
        } catch {
            showToast('Could not copy the prompt', 'error');
        }
    };

    // Stills are copied as PNG (the only image type browsers accept on the
    // clipboard); videos, or browsers without image clipboard support, get the link.
    copyMediaBtn.onclick = async () => {
        const url = currentResultUrl;
        if (!url) return;
        const isVideo = /\.(mp4|webm|mov|m4v)(\?|$)|video\//i.test(url);
        try {
            if (!isVideo && window.ClipboardItem) {
                const blob = await fetch(url).then(r => r.blob());
                const bitmap = await createImageBitmap(blob);
                const cvs = document.createElement('canvas');
                cvs.width = bitmap.width;
                cvs.height = bitmap.height;
                cvs.getContext('2d').drawImage(bitmap, 0, 0);
                const png = await new Promise(resolve => cvs.toBlob(resolve, 'image/png'));
                await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
            } else {
                await navigator.clipboard.writeText(url);
            }
            flashLabel(copyMediaBtn, 'Copied!');
        } catch {
            try {
                await navigator.clipboard.writeText(url);
                flashLabel(copyMediaBtn, 'Link copied');
            } catch {
                showToast('Could not copy', 'error');
            }
        }
    };

    const publishBtn = document.createElement('button');
    publishBtn.type = 'button';
    publishBtn.className = 'bg-gradient-to-r from-(--publish-from) to-(--publish-to) text-white px-6 py-2.5 rounded-xl text-xs font-bold transition-all hover:shadow-glow';
    publishBtn.textContent = 'Publish to Social';

    canvasControls.appendChild(publishBtn);
    const landingBtn = createLandingPageButton({ like: downloadBtn });
    canvasControls.appendChild(landingBtn);
    const retargetBtn = createRetargetButton({ like: downloadBtn, toast: (m) => showToast(m, 'info') });
    retargetBtn.hidden = true; // shown for video results only
    canvasControls.appendChild(retargetBtn);

    canvas.appendChild(canvasControls);

    container.appendChild(canvas);

    // --- History Logic ---
    const renderHistory = () => {
        historyList.innerHTML = '';
        const hasHistory = generationHistory.length > 0;
        historySidebar.classList.toggle('translate-x-full', !hasHistory);
        historySidebar.classList.toggle('opacity-0', !hasHistory);
        historySidebar.classList.toggle('pointer-events-none', !hasHistory);
        generationHistory.forEach((entry, idx) => {
            const thumb = document.createElement('div');
            thumb.className = `relative group/thumb cursor-pointer rounded-lg overflow-hidden border-2 transition-all duration-300 aspect-square ${idx === 0 ? 'border-primary shadow-glow-sm' : 'border-white/10 hover:border-white/30'}`;

            // Safe media creation - prevents XSS from user-provided URLs.
            // Render a <video> for cinematic video results, <img> for stills.
            const isVideo = /\.(mp4|webm|mov|m4v)(\?|$)|video\//i.test(entry.url);
            let media;
            if (isVideo) {
                const vid = document.createElement('video');
                vid.src = entry.url;
                vid.muted = true;
                vid.loop = true;
                vid.playsInline = true;
                vid.className = 'w-full h-full object-cover opacity-80 group-hover/thumb:opacity-100 transition-opacity';
                media = vid;
            } else {
                media = createSafeImage(entry.url, 'Generated image', 'w-full h-full object-cover opacity-80 group-hover/thumb:opacity-100 transition-opacity');
            }
            thumb.appendChild(media);

            // Create overlay
            const overlay = document.createElement('div');
            overlay.className = 'absolute inset-0 bg-black/50 opacity-0 group-hover/thumb:opacity-100 transition-opacity flex items-center justify-center';
            
            const loadText = document.createElement('span');
            loadText.className = 'text-[8px] font-bold text-white uppercase';
            loadText.textContent = 'Load';
            overlay.appendChild(loadText);

            const deleteBtn = document.createElement('button');
            deleteBtn.className = 'hist-delete absolute top-1 right-1 p-1 bg-red-500/80 rounded-md text-white hover:scale-110 transition-transform';
            deleteBtn.title = 'Delete';
            deleteBtn.innerHTML = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>';
            deleteBtn.onclick = (e) => {
                e.stopPropagation();
                // Stills are stored in the image history, so delete from the matching bucket.
                if (!confirmDeleteGeneration(entry.url, entry.kind === 'image' ? 'image' : 'video')) return;
                generationHistory.splice(idx, 1);
                try { localStorage.setItem('cinema_history', JSON.stringify(generationHistory.slice(0, 50))); } catch { /* ignore */ }
                renderHistory();
            };
            overlay.appendChild(deleteBtn);
            thumb.appendChild(overlay);

            thumb.onclick = () => loadHistoryItem(entry, thumb);
            historyList.appendChild(thumb);
        });
    };

    const addToHistory = (entry) => {
        generationHistory.unshift(entry);
        // Shared library + "Edit in Workbench" (covers fresh results and recovered jobs).
        const s = entry.settings || {};
        const meta = {
            prompt: s.prompt || '', model: s.model || '',
            parameters: { aspect_ratio: s.aspect_ratio, duration: s.duration, resolution: s.resolution },
        };
        // Still renders (Image output mode) register as images.
        if (entry.kind === 'image') registerGeneration('cinema', 'image', entry.url, meta);
        else registerGeneration('cinema', 'video', entry.url, meta);
        try {
            localStorage.setItem('cinema_history', JSON.stringify(generationHistory.slice(0, 50)));
        } catch (e) {
            // Ignore storage errors (private mode, quota exceeded, etc.)
        }
        renderHistory();
    };

    const loadHistoryItem = (entry, thumbElement) => {
        // Restore Settings
        if (entry.settings) {
            currentSettings.camera = entry.settings.camera;
            currentSettings.lens = entry.settings.lens;
            currentSettings.focal = entry.settings.focal;
            currentSettings.aperture = entry.settings.aperture;
            // Saved projects from before the label was fixed ('Dolly Zom') keep their camera move.
            currentSettings.movement = (entry.settings.movement === 'Dolly Zom' ? 'Dolly Zoom' : entry.settings.movement) || 'Static';
            currentSettings.look = entry.settings.look || 'Natural';
            currentSettings.aspect_ratio = entry.settings.aspect_ratio;

            // Update UI elements
            textarea.value = entry.settings.prompt || '';
            updateSummaryCard();
            updateArBtn();
            updateResBtn(entry.settings.resolution || '2K');
        }

        showCanvas(entry.url);

        // Highlight active history item
        if (thumbElement) {
            historyList.querySelectorAll('div').forEach(t => {
                t.classList.remove('border-primary', 'shadow-glow-sm');
                t.classList.add('border-white/10');
            });
            thumbElement.classList.remove('border-white/10');
            thumbElement.classList.add('border-primary', 'shadow-glow-sm');
        }
    };

    const showCanvas = (url) => {
        currentResultUrl = url;
        // Render a <video> for cinematic video results, <img> for stills.
        const isVideo = /\.(mp4|webm|mov|m4v)(\?|$)|video\//i.test(url);
        copyMediaBtn.textContent = isVideo ? '⧉ Copy Link' : '⧉ Copy Image';
        imageContainer.innerHTML = '';
        if (isVideo) {
            const vid = document.createElement('video');
            vid.src = url;
            vid.controls = true;
            vid.autoplay = true;
            vid.loop = true;
            vid.className = 'max-h-[60vh] max-w-[90vw] rounded-2xl shadow-2xl border border-white/10 object-contain';
            imageContainer.appendChild(vid);
        } else {
            const img = document.createElement('img');
            img.src = url;
            img.className = 'max-h-[60vh] max-w-[90vw] rounded-2xl shadow-2xl border border-white/10 object-contain';
            imageContainer.appendChild(img);
        }

        // Hide Input UI
        heroSection.classList.add('opacity-0', 'pointer-events-none', 'scale-95');
        promptBarWrapper.classList.add('opacity-0', 'pointer-events-none', 'translate-y-20');

        // Show Canvas
        canvas.classList.remove('opacity-0', 'pointer-events-none', 'translate-y-10', 'scale-95');
            container.classList.add('studio-result-showing'); // hides the example gallery under the result
        canvas.classList.add('opacity-100', 'translate-y-0', 'scale-100');
        canvasControls.classList.remove('opacity-0');
        canvasControls.classList.add('opacity-100');

        publishBtn.onclick = () => { const mediaUrl = currentResultUrl; if (mediaUrl) { const isVid = /\.(mp4|webm|mov|m4v)(\?|$)|video\//i.test(mediaUrl); openSocialPublish({ mediaUrl, mediaType: isVid ? 'video' : 'image' }); } };
        landingBtn.onclick = () => { const url = currentResultUrl; if (url) void openLandingPageFor({ url, type: /\.(mp4|webm|mov|m4v)(\?|$)|video\//i.test(url) ? 'video' : 'image', studio: 'cinema' }); };
        retargetBtn.hidden = !/\.(mp4|webm|mov|m4v)(\?|$)|video\//i.test(String(url));
        retargetBtn.onclick = () => { const u = currentResultUrl; if (u) void retargetFor({ url: u, type: 'video', studio: 'cinema' }, { toast: (m) => showToast(m, 'info') }); };
        if (/\.(mp4|webm|mov|m4v)(\?|$)|video\//i.test(url)) {
          const captionBtn = document.createElement('button');
          captionBtn.type = 'button';
          captionBtn.textContent = '💬 Add AI Captions';
          captionBtn.className = 'bg-white/10 hover:bg-white/20 px-6 py-2.5 rounded-2xl text-xs font-bold transition-all border border-white/5 backdrop-blur-lg text-white';
          captionBtn.onclick = () => {
            addCaptionButton({
              videoUrl: url,
              appTheme: 'cinema-studio',
              onComplete: (captionedUrl) => {
                currentResultUrl = captionedUrl;
                const vid = imageContainer.querySelector('video');
                if (vid) vid.src = captionedUrl;
                showToast('Preview updated with captions');
              },
            });
          };
          canvasControls.appendChild(captionBtn);
        }
    };

    const resetToPrompt = () => {
        // Hide Canvas
        canvas.classList.add('opacity-0', 'pointer-events-none', 'translate-y-10', 'scale-95');
        container.classList.remove('studio-result-showing');
        canvas.classList.remove('opacity-100', 'translate-y-0', 'scale-100');

        // Show Input UI
        heroSection.classList.remove('opacity-0', 'pointer-events-none', 'scale-95');
        promptBarWrapper.classList.remove('opacity-0', 'pointer-events-none', 'translate-y-20');

        // Clear prompt for new shot?
        textarea.value = '';
        textarea.focus();
    };

    // Load saved history
    try {
        const saved = JSON.parse(localStorage.getItem('cinema_history') || '[]');
        if (saved.length > 0) {
            saved.forEach(e => generationHistory.push(e));
            renderHistory();
        }
    } catch (e) { }

    // Actions
    newPromptBtn.onclick = resetToPrompt;

    regenerateBtn.onclick = () => {
        // Re-run generation on the current prompt/settings without clearing
        // the textarea (resetToPrompt would wipe it and produce an empty shot).
        generateBtn.click();
    };

    downloadBtn.onclick = async () => {
        const url = currentResultUrl;
        if (!url) return;
        const isVideo = /\.(mp4|webm|mov|m4v)(\?|$)|video\//i.test(url);
        const ext = isVideo ? 'mp4' : 'jpg';
        try {
            const response = await fetch(url);
            const blob = await response.blob();
            const blobUrl = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = blobUrl;
            a.download = `cinema-shot-${Date.now()}.${ext}`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(blobUrl);
        } catch (err) {
            window.open(url, '_blank');
        }
    };

    // ==========================================
    // 5. GENERATION LOGIC UPDATE
    // ==========================================
    generateBtn.onclick = async () => {
        if (!(await requireEntitlement())) return;
        const activeProfile = (() => { try { return JSON.parse(localStorage.getItem('remix_contact_profiles') || '[]').find((p) => p.id === localStorage.getItem('remix_selected_contact_id')) || null; } catch { return null; } })();
        const basePrompt = replaceTokensInPrompt(textarea.value.trim(), activeProfile);
        if (!basePrompt) return;

        const apiKey = apiKeyManager.getKey();
        if (!apiKey) {
            AuthModal(() => generateBtn.click());
            return;
        }

        generateBtn.disabled = true;
        generateBtn.innerHTML = "SHOOTING...";

        // Compile Prompt — include camera movement + film look so the
        // "Render the shot" step produces a real cinematic video.
        const cameraDesc = `${CAMERA_MAP[currentSettings.camera] || currentSettings.camera}`;
        const lensDesc = `${LENS_MAP[currentSettings.lens] || currentSettings.lens}`;
        const perspective = FOCAL_PERSPECTIVE[currentSettings.focal] || '';
        const depthEffect = APERTURE_EFFECT[currentSettings.aperture] || '';
        const movementDesc = CAMERA_MOVEMENTS[currentSettings.movement] || '';
        const lookDesc = FILM_LOOKS[currentSettings.look] || '';

        const finalPrompt = [
            basePrompt,
            `shot on a ${cameraDesc}`,
            `using a ${lensDesc} at ${currentSettings.focal}mm${perspective ? ` (${perspective})` : ''}`,
            `aperture ${currentSettings.aperture}`,
            depthEffect,
            movementDesc,
            lookDesc,
            'cinematic lighting',
            'natural color science',
            'high dynamic range',
            'professional cinematography',
            '8K resolution'
        ].filter(Boolean).join(', ');

        let pendingJob = null;
        try {
            // Advanced settings (negative prompt, seed, …). This was referenced
            // below but never defined, so every successful render threw.
            syncAdvancedControls();
            const dynamicPayload = dynamicControls ? dynamicControls.getPayload({}) : {};
            if (outputMode === 'image') {
                // Still-image render (upstream Cinema behaviour): 1K/2K/4K.
                // The resolution control is shared with video (e.g. 480p after a model
                // switch), so map it onto what the still model actually declares.
                const stillModelId = currentSettings.referenceUrl ? 'nano-banana-pro-edit' : 'nano-banana-pro';
                const declaredRes = (getModelById(stillModelId)?.inputs?.resolution?.enum || ['1k', '2k', '4k']).map((r) => String(r).toLowerCase());
                const wantedRes = String(resBtn.dataset.value || '2K').toLowerCase();
                const stillRes = (declaredRes.includes(wantedRes) ? wantedRes : (declaredRes.includes('2k') ? '2k' : declaredRes[0])).toUpperCase();
                if (stillRes.toLowerCase() !== wantedRes) updateResBtn(stillRes);
                const { resolveMuapiMediaRef } = await import('../lib/muapiStudioMedia.js');
                const startUrl = currentSettings.referenceUrl
                  ? await resolveMuapiMediaRef({ url: currentSettings.referenceUrl, assetId: currentSettings.referenceAssetId })
                  : null;
                pendingJob = createPendingJobTracker('cinema', {
                    kind: 'image', // so a still recovered after a reload is saved as an image
                    settings: { prompt: basePrompt, ...currentSettings, resolution: stillRes },
                }, { maxAttempts: 120 });
                const stillModel = startUrl ? 'nano-banana-pro-edit' : 'nano-banana-pro';
                // The still models declare lowercase 1k/2k/4k; generateImage maps the
                // reference onto the model's declared image field (images_list).
                const editing = !!startUrl && !!getModelById(stillModel);
                const still = await muapi.generateImage({
                    model: editing ? stillModel : 'nano-banana-pro',
                    prompt: finalPrompt,
                    aspect_ratio: currentSettings.aspect_ratio,
                    resolution: stillRes.toLowerCase(),
                    ...(editing ? { image_url: startUrl, images_list: [startUrl] } : {}),
                    onRequestId: pendingJob.onRequestId,
                });
                if (!still?.url) throw new Error('No Data');
                addToHistory({ url: still.url, kind: 'image', timestamp: Date.now(), settings: { prompt: basePrompt, ...currentSettings, model: 'nano-banana-pro', resolution: stillRes } });
                showCanvas(still.url);
                return;
            }
            const hasStartFrame = !!currentSettings.referenceUrl;
            const hasEndFrame = !!currentSettings.endFrameUrl;
            const isRef = hasStartFrame;

            // When both a start and end frame are supplied, generate a
            // first/last-frame clip that pins both ends of the video.
            const useFrameToFrame = hasStartFrame && hasEndFrame;

            // Use the model the user picked in the catalog picker. Resolve it
            // through the catalog so an unknown/renamed id degrades gracefully
            // instead of 404-ing the backend. Falls back to a known-good Kling
            // model when the selected id isn't in the catalog.
            let resolvedModel;
            if (useFrameToFrame) {
                const flf = getI2VModelById('seedance-2.5-first-last-frame');
                resolvedModel = (flf && flf.id) || 'seedance-2.5-first-last-frame';
            } else if (isRef) {
                const catalogModel = getI2VModelById(currentSettings.model);
                resolvedModel = (catalogModel && catalogModel.id) || currentSettings.model || 'kling-v2.6-pro-i2v';
            } else {
                const catalogModel = getVideoModelById(currentSettings.model);
                resolvedModel = (catalogModel && catalogModel.id) || currentSettings.model || 'kling-v2.6-pro-t2v';
            }

            // Keep the chosen duration / resolution / aspect ratio where the model accepts
            // them; never send one it does not declare or would reject.
            const videoModel = (isRef || useFrameToFrame)
                ? getI2VModelById(resolvedModel)
                : getVideoModelById(resolvedModel);
            const fitted = videoSettings(videoModel, {
                duration: currentSettings.duration,
                resolution: resBtn.dataset.value,
                aspect_ratio: currentSettings.aspect_ratio,
            });
            const duration = videoModel ? fitted.duration : (currentSettings.duration || 5);
            const resolution = fitted.resolution;
            const aspectRatio = videoModel ? fitted.aspect_ratio : currentSettings.aspect_ratio;
            if (aspectRatio && aspectRatio !== currentSettings.aspect_ratio) {
                showToast(`This model has no ${currentSettings.aspect_ratio} format, so ${aspectRatio} was used`, 'info');
            }
            // These three are set from `fitted` above, not from the Advanced panel's defaults.
            delete dynamicPayload.duration;
            delete dynamicPayload.resolution;
            delete dynamicPayload.aspect_ratio;

            let refImages = null;
            if (characterLock) {
                const ref = await getCharacterReference('studio-character-lock');
                if (ref?.imageUrl) refImages = [ref.imageUrl];
            }

            // Frames and reference attachments resolve to FRESH MuAPI URLs
            // through the shared adapter (permanent Asset Library refs only).
            const { resolveMuapiMediaRef, resolveMuapiMediaRefs } = await import('../lib/muapiStudioMedia.js');
            const firstFrameUrl = currentSettings.referenceUrl
              ? await resolveMuapiMediaRef({ url: currentSettings.referenceUrl, assetId: currentSettings.referenceAssetId })
              : null;
            const lastFrameUrl = currentSettings.endFrameUrl
              ? await resolveMuapiMediaRef({ url: currentSettings.endFrameUrl, assetId: currentSettings.endFrameAssetId })
              : null;

            const extraImages = await resolveMuapiMediaRefs((currentSettings.referenceUrls || [])
              .filter(entry => entry.type === 'image'));
            const extraVideos = await resolveMuapiMediaRefs((currentSettings.referenceUrls || [])
              .filter(entry => entry.type === 'video'));
            const extraAudios = await resolveMuapiMediaRefs((currentSettings.referenceUrls || [])
              .filter(entry => entry.type === 'audio'));
            if (extraImages.length) {
                refImages = refImages ? [...refImages, ...extraImages] : extraImages;
            }

            if (activePersonalizationContext) {
                const personalizationModel = getModelById(resolvedModel)
                  || getI2VModelById(resolvedModel)
                  || getVideoModelById(resolvedModel);
                const personalizationInputs = resolvePersonalizationForModel(
                  activePersonalizationContext,
                  personalizationModel,
                  { studio: 'cinema' },
                );
                if (personalizationInputs.firstFrameUrl && !currentSettings.referenceUrl) {
                  currentSettings.referenceUrl = personalizationInputs.firstFrameUrl;
                }
                if (personalizationInputs.lastFrameUrl && !currentSettings.endFrameUrl) {
                  currentSettings.endFrameUrl = personalizationInputs.lastFrameUrl;
                }
                if (personalizationInputs.referenceImages.length) {
                  refImages = Array.from(new Set([...(refImages || []), ...personalizationInputs.referenceImages]));
                }
                if (personalizationInputs.referenceAudios.length) {
                  for (const url of personalizationInputs.referenceAudios) {
                    if (!extraAudios.includes(url)) extraAudios.push(url);
                  }
                }
            }

            pendingJob = createPendingJobTracker('cinema', {
                settings: { prompt: basePrompt, ...currentSettings, resolution: resolution || resBtn.dataset.value, duration, aspect_ratio: aspectRatio },
            }, { maxAttempts: 180 });
            let res;
            if (useFrameToFrame) {
                // First/last-frame: pin both the start and end of the clip.
                res = await muapi.generateI2V({
                    ...dynamicPayload,
                    studioType: 'cinema',
                    model: resolvedModel,
                    firstFrameUrl,
                    lastFrameUrl,
                    prompt: finalPrompt,
                    aspect_ratio: aspectRatio,
                    duration,
                    resolution,
                    thumbnail_url: customThumbnailUrl || undefined,
                    ...(extraVideos.length ? { reference_videos: extraVideos } : {}),
                    ...(extraAudios.length ? { reference_audios: extraAudios } : {}),
                    onRequestId: pendingJob.onRequestId,
                });
            } else if (isRef) {
                // Image-to-video: use the uploaded still as the seed.
                let i2vParams = {
                    model: resolvedModel,
                    image_url: firstFrameUrl,
                    prompt: finalPrompt,
                    aspect_ratio: aspectRatio,
                    duration,
                    resolution,
                    thumbnail_url: customThumbnailUrl || undefined,
                };
                if (refImages) i2vParams.reference_images = refImages;
                if (characterLock && refImages) i2vParams.character_consistency = true;
                if (extraVideos.length) i2vParams.reference_videos = extraVideos;
                if (extraAudios.length) i2vParams.reference_audios = extraAudios;
                if (activePersonalizationContext) {
                  i2vParams = applyPersonalizationInputsToParams(
                    i2vParams,
                    resolvePersonalizationForModel(
                      activePersonalizationContext,
                      getModelById(resolvedModel) || getI2VModelById(resolvedModel),
                      { studio: 'cinema' },
                    ),
                  );
                }
                res = await muapi.generateI2V({ ...dynamicPayload, ...i2vParams, studioType: 'cinema', onRequestId: pendingJob.onRequestId });
            } else {
                let t2vParams = {
                    model: resolvedModel,
                    prompt: finalPrompt,
                    aspect_ratio: aspectRatio,
                    duration,
                    resolution,
                    thumbnail_url: customThumbnailUrl || undefined,
                };
                if (refImages) t2vParams.reference_images = refImages;
                if (characterLock && refImages) t2vParams.character_consistency = true;
                if (extraVideos.length) t2vParams.reference_videos = extraVideos;
                if (extraAudios.length) t2vParams.reference_audios = extraAudios;
                if (activePersonalizationContext) {
                  t2vParams = applyPersonalizationInputsToParams(
                    t2vParams,
                    resolvePersonalizationForModel(
                      activePersonalizationContext,
                      getModelById(resolvedModel) || getVideoModelById(resolvedModel),
                      { studio: 'cinema' },
                    ),
                  );
                }
                res = await muapi.generateVideo({ ...dynamicPayload, ...t2vParams, studioType: 'cinema', onRequestId: pendingJob.onRequestId });
            }



            if (res && res.url) {
                addToHistory({
                    url: res.url,
                    timestamp: Date.now(),
                    settings: {
                        prompt: basePrompt,
                        ...currentSettings,
                        resolution: resolution || resBtn.dataset.value,
                        duration,
                        aspect_ratio: aspectRatio
                    }
                });

                if (characterLock) {
                    await saveCharacterReference({ id: 'studio-character-lock', imageUrl: res.url, modelId: currentSettings.model });
                }

                showCanvas(res.url);
            } else {
                throw new Error('No Data');
            }

        } catch (e) {
            console.error(e);
            showToast('Generation Failed: ' + e.message, 'error');
        } finally {
            pendingJob?.finish();
            generateBtn.disabled = false;
            generateBtn.innerHTML = `GENERATE ✨`;
        }
    };

    // Pick up generations that were still running when the page was reloaded.
    resumePendingJobs('cinema', {
        poll: (id, attempts, interval) => muapi.pollForResult(id, attempts, interval),
        onResult: (url, job) => {
            addToHistory({ url, kind: job.historyMeta.kind, timestamp: Date.now(), settings: job.historyMeta.settings || {} });
            showToast('Recovered a generation that finished while you were away', 'success');
        },
    });

    const galleryAssets = getAssetsForStudio('cinema', { limit: Infinity });
    if (galleryAssets.length > 0) {
      const gallery = ExampleGallery({ studioId: 'cinema', assets: galleryAssets, maxCards: 28 });
      container.appendChild(gallery);
    }

    return container;
}
