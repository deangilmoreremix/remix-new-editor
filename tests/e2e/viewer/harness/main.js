// A small page that mounts the REAL components (not copies) with the app's real stylesheets, so specs can drive them
// in a real browser without signing in or paying for a generation. Heavy modules load on demand, so one failing
// import cannot take down the others.
import '/src/style.css';
import '/src/components/modals/modal-styles.css';
import '/src/styles/outline-buttons.css';
import '/src/styles/studio-tooltip.css';
import '/src/styles/media-detail.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { PreviewMediaModal } from '/src/components/modals/PreviewMediaModal.jsx';
import { MediaViewerEmbed } from '/src/components/modals/MediaViewerEmbed.tsx';

const FIXTURE = '/fixture.webm';
let root = null;
const mountReact = (el) => { root?.unmount(); root = createRoot(document.getElementById('root')); root.render(el); };

window.h = {
  FIXTURE,

  /** The detail popup the viral studio, Library, Effects Studio and example gallery use for a video. */
  async openDetail(opts = {}) {
    const { MediaDetailView } = await import('/src/components/MediaDetailView.js');
    window.__detailCalls = [];
    const { gallery, ...rest } = opts;
    const d = new MediaDetailView({
      mediaUrl: FIXTURE, mediaType: 'video', title: 'Viral clip', prompt: 'A cinematic shot of a skater at sunset', model: 'demo-model', category: 'Viral',
      actions: [{ id: 'create-style', label: 'Create This Style', onClick: () => window.__detailCalls.push('create-style') }],
      ...(gallery ? { galleryItems: [1, 2], galleryIndex: 0, onNavigate: (dir) => window.__detailCalls.push('nav:' + dir) } : null),
      ...rest,
    });
    d.show();
    window.detail = d;
    return true;
  },

  /** The modal viewer (also what the Video Player modal extends). */
  openModal(opts = {}) {
    const m = new PreviewMediaModal({ mediaUrl: FIXTURE, mediaType: 'video', ...opts });
    m.open();
    window.modal = m;
    return true;
  },

  /** Two embedded viewers side by side, like the personalization result (Original | Personalized). */
  mountEmbeds(props = {}) {
    mountReact(React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 } },
      React.createElement('div', { 'data-testid': 'left' }, React.createElement(MediaViewerEmbed, { src: FIXTURE, autoplay: true, loop: true, ariaLabel: 'Original video', className: 'w-full', ...props })),
      React.createElement('div', { 'data-testid': 'right' }, React.createElement(MediaViewerEmbed, { src: FIXTURE, autoplay: true, loop: true, ariaLabel: 'Personalized video', className: 'w-full', ...props }))));
    return true;
  },
  unmountReact() { root?.unmount(); root = null; return true; },

  /** The real recorder modal, set to camera (the browser's fake camera feeds it). */
  async openRecorder() {
    const { RecorderModal } = await import('/src/components/modals/RecorderModal.jsx');
    const m = new RecorderModal({ countdown: 0, onComplete: (r) => { window.__recorderResult = r; } });
    m.recordingType = 'camera';
    m.open();
    window.rec = m;
    return true;
  },

  /** The real template generator with stock search injected (no network); opens the preview popup for the first clip. */
  async openTemplatePopup() {
    const { TemplateGeneratorModal } = await import('/src/components/modals/TemplateGeneratorModal.jsx');
    const { createTemplateStore } = await import('/src/components/modals/template-generator/templates.js');
    const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
    const clip = { id: 'pexels-1', kind: 'video', source: 'pexels', title: 'Stock clip', url: FIXTURE, preview: FIXTURE, poster: '', duration: 20, user: 'Ann', pageURL: 'https://example.com' };
    const m = new TemplateGeneratorModal({
      defaultProvider: 'pexels', templateCatalog: async () => { throw new Error('offline'); },
      stockSearch: async () => ({ items: [clip], hasMore: false }), templateStore: createTemplateStore(memory()),
    });
    m.open();
    m.s.started = true; m.paint();
    await m.runSearch(true);
    window.tg = m;
    m.setPopup({ kind: 'video', id: m.ui.results[0].id });
    return true;
  },

  /** The real ResultView component the personalization modal shows after a generation. */
  async mountResultView(overrides = {}) {
    const { ResultView } = await import('/src/features/personalization/shared/personalization/PersonalizationModal.tsx');
    const noop = () => { window.__calls = (window.__calls || 0) + 1; };
    const props = {
      result: { type: 'video', url: FIXTURE, metadata: {} },
      resultTab: 'videos', setResultTab: noop,
      source: { id: 's1', title: 'Demo', mediaType: 'video', sourceMedia: FIXTURE, poster: null },
      promptState: {}, generateAgain: noop, returnToEditing: noop, retryBranding: noop, outputType: 'video', setOutputType: noop,
      download: () => { window.__downloaded = true; }, editInImageStudio: noop, editInVideoStudio: noop, publish: noop,
      sharedMediaCount: 0, isVideo: true, eligibleModes: [], mode: 'recreate', setMode: noop,
      ...overrides,
    };
    mountReact(React.createElement(ResultView, props));
    return true;
  },

  /** A studio-style result card: a plain <video> upgraded to the shared viewer by the real helper every converted studio uses. */
  async mountStudioResult(opts = {}) {
    const { upgradeResultVideo, releaseResultViewer } = await import('/src/components/studio/resultViewer.js');
    const root = document.getElementById('root');
    if (window.__studioHandle) releaseResultViewer(window.__studioHandle);
    root.innerHTML = '<div id="studio-card" style="width:560px;padding:16px;background:#0b0d10;border-radius:16px"><video id="plain" src="' + FIXTURE + '" controls style="width:100%"></video><a id="dl" href="' + FIXTURE + '" download>Download Video</a></div>';
    window.__studioHandle = opts.skip ? null : upgradeResultVideo(document.getElementById('plain'), { url: FIXTURE, autoplay: false, loop: false });
    return !!window.__studioHandle;
  },

  /** The real side-by-side Before/After preview (Before follows the After's viewing-only picture and zoom). */
  async mountBeforeAfter() {
    const { BeforeAfterPreview } = await import('/src/features/personalization/shared/personalization/preview/BeforeAfterPreview.tsx');
    const { createDefaultPreviewSettings } = await import('/src/features/personalization/shared/personalization/preview/presets.ts');
    const settings = createDefaultPreviewSettings();
    const brand = { businessName: 'Acme Roofing', headline: 'Roofs that last', offer: '10% off this month', cta: 'Book now', phone: '555-0100', website: 'acme.test', logoUrl: null, productUrl: null, serviceUrl: null };
    const inputProps = { videoUrl: FIXTURE, posterUrl: null, isImageSource: false, audioUrl: null, settings, brand };
    mountReact(React.createElement('div', { style: { width: 1000 } }, React.createElement(BeforeAfterPreview, { inputProps, defaultMode: 'split', beforeVideoUrl: FIXTURE })));
    return true;
  },

  /** The real Remotion personalization player playing the fixture clip. */
  async mountPlayer(opts = {}) {
    const { PersonalizationPlayer } = await import('/src/features/personalization/shared/personalization/preview/PersonalizationPlayer.tsx');
    const { createDefaultPreviewSettings } = await import('/src/features/personalization/shared/personalization/preview/presets.ts');
    const settings = createDefaultPreviewSettings();
    // The composition requires a complete brand; a real session always has one.
    const brand = { businessName: 'Acme Roofing', headline: 'Roofs that last', offer: '10% off this month', cta: 'Book now', phone: '555-0100', website: 'acme.test', logoUrl: null, productUrl: null, serviceUrl: null };
    if (opts.captions) settings.captions = { enabled: true, cues: [{ id: 'c1', start: 0, end: 20, text: 'Hello viewer captions' }], style: (await import('/src/features/personalization/shared/personalization/preview/captions.ts')).DEFAULT_CAPTION_STYLE };
    if (opts.studioCaptions) {
      const style = { fontFamily: 'Inter', fontSize: 6, position: 'bottom', color: '#ffffff', highlightColor: '#ffff00', strokeColor: '#000000', backgroundColor: 'rgba(0, 0, 0, 0.5)', bold: true, italic: false, uppercase: false, stroke: true, background: false, highlightActive: true, combineMs: 800, animation: 'highlight' };
      const tokens = 'Studio captions for the viewer'.split(' ').map((text, i) => ({ text, fromMs: i * 300, toMs: i * 300 + 300 }));
      settings.captions = { enabled: true, cues: [], style: (await import('/src/features/personalization/shared/personalization/preview/captions.ts')).DEFAULT_CAPTION_STYLE, studio: { pages: [{ startMs: 0, durationMs: 19000, tokens }], style } };
    }
    const inputProps = { videoUrl: FIXTURE, posterUrl: null, isImageSource: false, audioUrl: null, settings, brand };
    window.__frames = [];
    mountReact(React.createElement('div', { style: { width: 720 } },
      React.createElement(PersonalizationPlayer, { inputProps, autoPlay: false, loop: true, hideTransport: !!opts.hideTransport, onFrameChange: (f) => { window.__frames.push(f); } })));
    return { fps: settings.fps, durationInFrames: null };
  },
};

window.harnessReady = true;
