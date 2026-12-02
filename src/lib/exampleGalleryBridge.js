import { getCreateTarget, minimaxH3Demos } from '../data/minimaxH3Demos.js';
import { minimaxH3Demos as beatapiMinimaxH3Demos, getCreateTarget as beatapiMinimaxGetCreateTarget } from '../data/beatapiMinimaxH3Demos.js';
import { seedance25Demos, getCreateTarget as seedanceGetCreateTarget } from '../data/beatapiSeedance25Demos.js';
import { zeroLuDemos, getCreateTarget as zeroLuGetCreateTarget } from '../data/zeroLuDemos.js';
import { getAcademyCreateTarget } from '../data/academyStudioAdapters.js';
import { navigate } from './router.js';
import { stageStudioPrefill } from './studioPrefill.js';
import { MediaDetailView } from '../components/MediaDetailView.js';
import { getRelatedAssets } from '../data/exampleGalleryAssets.js';

// Studio routes that host an ExampleGallery; used as the fallback
// "Create This Style" destination when a source has no explicit mapping.
const STUDIO_ROUTES = new Set([
  'video', 'cinema', 'image', 'commercial', 'influencer',
  'avatar', 'character', 'animate',
]);

// Studios whose gallery shows video demos that the demo's own source would
// otherwise send to the Video studio. "Create This Style" stays in the studio
// the card was shown in.
const STAY_IN_STUDIO = new Set(['avatar', 'commercial', 'animate']);

/* ------------------------------------------------------------ prompt lookup */

/**
 * Resolve the full prompt text for a gallery asset. Most demo sources keep
 * their prompts in a lazily-loaded chunk, so this is async.
 */
export async function resolveAssetPrompt(asset) {
  if (!asset) return '';
  if (asset.prompt) return String(asset.prompt);
  try {
    if (asset.source === 'minimax') {
      if (minimaxH3Demos.some((d) => d.slug === asset.slug)) {
        const m = await import('../data/minimaxH3Demos.js');
        const p = await m.loadDemoPrompt(asset.slug);
        if (p) return p;
      }
      const b = await import('../data/beatapiMinimaxH3Demos.js');
      return (await b.loadDemoPrompt(asset.slug)) || '';
    }
    if (asset.source === 'seedance') {
      const m = await import('../data/beatapiSeedance25Demos.js');
      return (await m.loadDemoPrompt(asset.slug)) || '';
    }
    if (asset.source === 'zerolu') {
      const m = await import('../data/zeroLuDemos.js');
      return (await m.loadDemoPrompt(asset.slug)) || '';
    }
  } catch {
    /* prompt chunk failed to load — show an empty prompt rather than crash */
  }
  return '';
}

/* ------------------------------------------------------------ create target */

// Use the media type the gallery classified. `videoSrc` alone is not enough:
// some Academy images keep their image URL there.
function isVideoAsset(asset) {
  return asset.mediaType ? asset.mediaType === 'video' : Boolean(asset.videoSrc);
}

// Where the demo's own source would send "Create This Style" (by its category).
function resolveSourceTarget(asset) {
  if (asset.source !== 'academy' && STAY_IN_STUDIO.has(asset.studio)) {
    return { route: asset.studio, params: {} };
  }

  if (asset.source === 'minimax') {
    const demo = minimaxH3Demos.find((d) => d.slug === asset.slug)
      || beatapiMinimaxH3Demos.find((d) => d.slug === asset.slug);
    if (demo) return beatapiMinimaxGetCreateTarget(demo) || getCreateTarget(demo);
  }

  if (asset.source === 'academy') {
    const rawId = String(asset.id || '').startsWith('academy:') ? asset.id.slice(8) : asset.id;
    const result = getAcademyCreateTarget(rawId);
    // An item borrowed into another studio's gallery opens that studio, keeping
    // the template's own parameters (style, aspect ratio, duration, ...).
    if (result) return asset.pooledFrom ? { ...result, route: asset.studio } : result;
    return { route: 'video', params: { prompt: '' } };
  }

  if (asset.source === 'seedance') {
    const demo = seedance25Demos.find((d) => d.slug === asset.slug);
    if (demo) return seedanceGetCreateTarget(demo);
  }

  if (asset.source === 'zerolu') {
    const demo = zeroLuDemos.find((d) => d.slug === asset.slug);
    if (demo) return zeroLuGetCreateTarget(demo);
  }

  // youmind and anything unmapped: open the studio the asset belongs to.
  const route = STUDIO_ROUTES.has(asset.studio) ? asset.studio : 'video';
  return { route, params: asset.routeParams || {} };
}

// Studios that can make a video from a prompt. A video clip shown in the Video
// or Cinema gallery must not open anything else (Influencer and Character make
// images; Product Shot defaults to a still).
const VIDEO_GALLERIES = new Set(['video', 'cinema']);
const VIDEO_STUDIOS = new Set(['video', 'cinema', 'effects', 'ai-vfx']);

function resolveCreateTarget(asset) {
  const target = resolveSourceTarget(asset);
  if (
    asset.source !== 'academy'
    && asset.mediaType === 'video'
    && VIDEO_GALLERIES.has(asset.studio)
    && !VIDEO_STUDIOS.has(target.route)
  ) {
    // The source's category route is not a video studio: stay in the gallery's
    // studio, but keep the template parameters (`template`, `ref`) so the clip's
    // model and aspect ratio still apply. Video and Cinema both read `template`.
    return { route: asset.studio, params: target.params || {} };
  }
  return target;
}

/**
 * Put the prompt into the destination studio's main prompt field. Studios
 * render asynchronously, so retry briefly until the field exists.
 */
function applyPromptToStudio(prompt, { attempts = 20, interval = 75 } = {}) {
  if (!prompt) return Promise.resolve(false);
  return new Promise((resolve) => {
    let tries = 0;
    const tick = () => {
      const field = document.querySelector('[data-studio-prompt]');
      if (field) {
        field.value = prompt;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
        try { field.focus({ preventScroll: true }); } catch { /* ignore */ }
        if (typeof field.scrollIntoView === 'function') {
          field.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        resolve(true);
        return;
      }
      tries += 1;
      if (tries >= attempts) {
        resolve(false);
        return;
      }
      setTimeout(tick, interval);
    };
    tick();
  });
}

export async function handleCreateThisStyle(asset) {
  if (!asset) return;
  // The detail modal is fixed over the app; close it or the navigation
  // happens invisibly behind it.
  MediaDetailView.closeActive();

  const target = { ...resolveCreateTarget(asset) };
  if (!target.route) {
    target.route = STUDIO_ROUTES.has(asset.studio) ? asset.studio : 'video';
  }
  // `ai-vfx` is an iframe-hosted app that cannot receive a prefill; the
  // in-app Effects studio is the prefill-able equivalent.
  if (target.route === 'ai-vfx') target.route = 'effects';
  const prompt = await resolveAssetPrompt(asset);

  let filled = false;
  try {
    stageStudioPrefill({
      route: target.route,
      prompt,
      // Product Shot needs to know a video demo from an image one (video opens
      // Ad video mode). Staged only, not put in the URL.
      params: { ...(target.params || {}), ...(target.route === 'commercial' ? { mediaType: asset.mediaType } : {}) },
      ref: target.params?.ref || asset.source || 'example-gallery',
    });
    await navigate(target.route, target.params || {});
    filled = await applyPromptToStudio(prompt);
  } catch (err) {
    console.error('[exampleGallery] Create This Style failed', err);
    notify(`Couldn't open “${asset.title || 'this template'}”. Please try again.`, 'error');
    return;
  }

  notify(
    filled ? `“${asset.title || 'Template'}” style loaded — edit the prompt and generate`
           : `“${asset.title || 'Template'}” style applied`,
    'success',
  );
}

async function notify(message, type) {
  try {
    const { showToast } = await import('./loading.js');
    showToast(message, type, 3500);
  } catch {
    /* toast is cosmetic */
  }
}

/* -------------------------------------------------------------- personalize */

/**
 * "Personalize This Demo" (OpenHiggsBolt DemoTemplateActions): open the
 * personalization modal for a gallery example, with its full prompt loaded.
 */
export async function handlePersonalizeDemo(asset, { trigger = null } = {}) {
  if (!asset) return;
  const prompt = await resolveAssetPrompt(asset);
  const { openDemoPersonalization, openPersonalization } = await import('../features/personalization/mount.jsx');
  if (isVideoAsset(asset) && asset.videoSrc) {
    openDemoPersonalization(
      {
        slug: asset.slug || asset.id,
        title: asset.title || 'Example',
        videoSrc: asset.videoSrc,
        posterSrc: asset.thumbnail || asset.posterSrc || '',
        prompt,
        aspectRatio: asset.aspectRatio,
        category: asset.category,
        tags: asset.tags,
        sourceUrl: asset.sourceUrl,
      },
      { access: 'authenticated', trigger },
    );
    return;
  }
  // Image examples open as an image source, like OpenHiggsBolt's image demos.
  openPersonalization({
    studioId: asset.studioId || asset.studio || 'image',
    mediaUrl: asset.thumbnail || asset.posterSrc || '',
    mediaType: 'image',
    prompt,
    title: asset.title,
    trigger,
  });
}

/* -------------------------------------------------------------- detail view */

/**
 * Open the preview modal for a gallery asset. The prompt is loaded lazily
 * into the modal; `focusPrompt` scrolls straight to it.
 */
export function openAssetDetail(asset, { focusPrompt = false } = {}) {
  if (!asset) return null;
  const related = getRelatedAssets(asset, 8);
  const isVideo = isVideoAsset(asset) && Boolean(asset.videoSrc);
  const hasInlinePrompt = Boolean(asset.prompt);

  const detailView = new MediaDetailView({
    mediaUrl: isVideo ? asset.videoSrc : (asset.thumbnail || asset.posterSrc || asset.videoSrc || ''),
    mediaType: isVideo ? 'video' : 'image',
    title: asset.title || '',
    prompt: asset.prompt || '',
    promptLoading: !hasInlinePrompt,
    model: asset.source || '',
    source: asset.source || '',
    author: asset.sourceAuthor || '',
    category: asset.category || '',
    date: asset.date || '',
    tags: asset.tags || [],
    relatedItems: related,
    onRelatedClick: (index) => {
      const relatedItem = related[index];
      if (relatedItem) openAssetDetail(relatedItem);
    },
    actions: [
      {
        id: 'view-prompt',
        label: 'View Prompt',
        onClick: () => detailView.revealPrompt(),
      },
      {
        id: 'personalize',
        label: 'Personalize This Demo',
        onClick: () => {
          MediaDetailView.closeActive();
          handlePersonalizeDemo(asset);
        },
      },
      {
        id: 'create-style',
        label: 'Create This Style',
        onClick: () => handleCreateThisStyle(asset),
      },
    ],
  });
  detailView.show();

  const ready = hasInlinePrompt
    ? Promise.resolve()
    : resolveAssetPrompt(asset).then((prompt) => {
        if (detailView.isOpen) detailView.setPrompt(prompt);
      });

  if (focusPrompt) {
    ready.then(() => {
      if (detailView.isOpen) detailView.revealPrompt();
    });
  }

  detailView.ready = ready;
  return detailView;
}

export async function handleViewPrompt(asset) {
  if (!asset) return;

  // Academy items without an inline prompt live on the Academy page.
  if (asset.source === 'academy' && !asset.prompt) {
    MediaDetailView.closeActive();
    navigate('academy', { template: asset.id });
    return;
  }

  const view = openAssetDetail(asset, { focusPrompt: true });
  if (view?.ready) await view.ready;
}
