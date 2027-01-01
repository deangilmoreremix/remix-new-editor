import { buildUrl } from './routeUrl.js';
import { smartDramaUrl } from './smartDramaUrl.js';
import { applyStudioFocus } from './studioFocus.js';
import { claimSavedItemsIfSignedIn } from './savedClaim.js';
import { isStaleChunkError, loadWithRetry } from './staleVersion.js';

const ROUTE_MAP = {
  'Explore': 'explore',
  'Image': 'image',
  'Video': 'video',
  'Storyboard': 'storyboard',
  'Studio': 'muapi-studio',
  'SmartVid Studio': 'muapi-studio',
  'Edit': 'edit',
  'Character': 'character',
  'Commercial': 'commercial',
  'Upscale': 'upscale',


  'Smart Video Viral': 'viral',
  'Apps': 'apps',

  'Avatar': 'avatar',
  'Audio': 'audio',
  'Smart Video Scheduler': 'smart-video-scheduler',

  'Personalizer': 'personalizer',
  'Contacts': 'contacts',
  'Social': 'social',
  'Landing': 'landing',
  'Video Tools': 'videotools',
  'Lip Sync': 'lipsync',
  'Animation Agent': 'video-agent',
  'Video Agent': 'video-agent',
  'Video Agent Studio': 'video-agent-studio',
  'SmartChat': 'smartchat',
  'Zack D Studio': 'zackd',
  'SmartDrama': 'microdrama',
  'SmartWarmupAI': 'smartwarmupai',
  'SmartReports': 'smartreports',
  'SmartAgentSDR': 'agentsdr',
  'AgentSDR': 'agentsdr',
  'SmartSales AI': 'smartsales',
  'Smart Sales AI': 'smartsales',
  'SmartSales': 'smartsales',
  'AI VFX': 'ai-vfx',
  'Brand Studio': 'brand',
  'Brand DNA': 'brand-dna',
  'Campaign': 'campaign',
  'Asset Edit': 'asset-edit',
  'Photo Studio': 'photo-studio',
  'Brand Photo Studio': 'brand-photo-studio',
  'Animate': 'animate',
  'Media Hub': 'media-hub',
  'SmartVidDownloader': 'media-hub',
};

export function getRouteForItem(item) {
  return ROUTE_MAP[item] || item.toLowerCase().replace(/\s+/g, '-');
}

export function cleanTemplateParams(params, page) {
  if (!params || typeof params !== 'object') return {};
  const isTemplatePage = page === 'templates' || (typeof page === 'string' && page.startsWith('template/'));
  if (isTemplatePage) return { ...params };
  const cleaned = { ...params };
  delete cleaned.template;
  delete cleaned['academy-template'];
  delete cleaned.academyTemplate;
  delete cleaned.templateId;
  return cleaned;
}

// Studios retired from the product. Old links and bookmarks land on the
// closest live surface instead of a dead page.
export const RETIRED_ROUTES = {
  training: 'apps',
  chat: 'apps',
  assist: 'apps',
  community: 'explore',
  'pexels-media': 'library',
  'video-pages': 'library',   // Video Pages is a modal now (Library > My Video Pages, or any studio's inline Video Pages button)
};

const pageLoaders = {
  image: () => import('../components/ImageStudio.js').then(m => m.ImageStudio()),
  'thumbnail-demo': () => import('../components/ThumbnailDemoPage.js').then(m => m.ThumbnailDemoPage()),
  'smartsocial-demo': () => import('../components/SmartSocialDemoPage.js').then(m => m.SmartSocialDemoPage()),
  'smartchat-demo': () => import('../components/SmartChatDemoPage.js').then(m => m.SmartChatDemoPage()),
  video: () => import('../components/VideoStudio.js').then(m => m.VideoStudio()),
  cinema: () => import('../components/CinemaStudio.js').then(m => m.CinemaStudio()),
  'cinema-template': () => import('../components/CinemaTemplateStudio.js').then(m => m.CinemaTemplateStudio()),
  apps: () => import('../components/AppsHub.js').then(m => m.AppsHub()),
  explore: () => import('../components/ExplorePage.js').then(m => m.ExplorePage()),
  templates: () => import('../components/TemplatesPage.js').then(m => m.TemplatesPage()),
  effects: () => import('../components/EffectsStudio.js').then(m => m.EffectsStudio()),
  edit: () => import('../components/EditStudio.js').then(m => m.EditStudio()),
  upscale: () => import('../components/UpscaleStudio.js').then(m => m.UpscaleStudio()),
  library: () => import('../components/LibraryPage.js').then(m => m.LibraryPage()),
  character: () => import('../components/CharacterStudio.js').then(m => m.CharacterStudio()),
  influencer: () => import('../components/InfluencerStudio.js').then(m => m.InfluencerStudio()),
  commercial: () => import('../components/CommercialStudio.js').then(m => m.CommercialStudio()),
  avatar: () => import('../components/AvatarStudio.js').then(m => m.AvatarStudio()),
  'smart-video-scheduler': () => import('../components/SmartVideoScheduler.js').then(m => m.SmartVideoScheduler()),
  'smart-video-studio': () => import('../components/studios/SmartVideoStudio/SmartVideoStudio.tsx').then(m => m.SmartVideoStudioPage()),
  audio: () => import('../components/AudioStudio.js').then(m => m.AudioStudio()),
  videotools: () => import('../components/VideoToolsStudio.js').then(m => m.VideoToolsStudio()),
  lipsync: () => import('../components/LipSyncStudio.js').then(m => m.LipSyncStudio()),
  leadfinder: () => import('../components/LeadFinderStudio.js').then(m => m.LeadFinderStudio()),
  outreach: () => import('../components/OutreachStudio.js').then(m => m.OutreachStudio()),
  recorder: () => import('../components/RecorderStudioPage.js').then(m => m.RecorderStudioPage()),
  'find-my-brand': () => import('../components/FindMyBrandPage.js').then(m => m.FindMyBrandPage()),
  // Motion Director (ported from OpenHiggsBolt): the chat and its Motion Workbench editor.
  'motion-director': () => import('../components/MotionDirectorPage.js').then(m => m.MotionDirectorPage()),
  'motion-director/workbench': () => import('../components/MotionDirectorPage.js').then(m => m.MotionDirectorPage()),
  personalizer: () => import('../components/Personalizer.js').then(m => m.Personalizer()),
  // Video landing pages are a modal (components/modals/MyVideoPagesModal.js); public pages live at /p/<slug>, mounted from main.js.
  'content-library': () => import('../components/ContentLibraryPage.js').then(m => m.ContentLibraryPage()),
  // Onboarding funnel for admins: no menu or Apps entry; the server decides who may see it (ADMIN_CLERK_USER_IDS).
  'admin/onboarding': () => import('../components/AdminOnboardingPage.js').then(m => m.AdminOnboardingPage()),
  // Health of scheduled social publishing for admins: no menu or Apps entry; the server decides who may see it (ADMIN_CLERK_USER_IDS).
  'admin/scheduler': () => import('../components/AdminSchedulerPage.js').then(m => m.AdminSchedulerPage()),
  'website-builder': () => import('../components/OpenThornStudio.js').then(m => m.OpenThornStudio()),

  storyboard: () => import('../components/StoryboardStudio.js').then(m => m.StoryboardStudio()),
  'muapi-studio': () => import('../components/MuapiStudioPage.js').then(m => m.MuapiStudioPage()),
  'text-to-image': () => import('../components/TextToImagePage.js').then(m => m.TextToImagePage()),
  'image-to-image': () => import('../components/ImageToImagePage.js').then(m => m.ImageToImagePage()),
  'text-to-video': () => import('../components/TextToVideoPage.js').then(m => m.TextToVideoPage()),
  'image-to-video': () => import('../components/ImageToVideoPage.js').then(m => m.ImageToVideoPage()),
  'video-to-video': () => import('../components/VideoToVideoPage.js').then(m => m.VideoToVideoPage()),
  'video-watermark': () => import('../components/VideoWatermarkPage.js').then(m => m.VideoWatermarkPage()),
  'storyboard-page': () => import('../components/StoryboardPage.js').then(m => m.StoryboardPage()),
  'character-page': () => import('../components/CharacterPage.js').then(m => m.CharacterPage()),
  'effects-page': () => import('../components/EffectsPage.js').then(m => m.EffectsPage()),
  'cinema-page': () => import('../components/CinemaPage.js').then(m => m.CinemaPage()),
  'influencer-page': () => import('../components/InfluencerPage.js').then(m => m.InfluencerPage()),
  'commercial-page': () => import('../components/CommercialPage.js').then(m => m.CommercialPage()),
  'upscale-page': () => import('../components/UpscalePage.js').then(m => m.UpscalePage()),
  render: () => import('../components/RenderPage.js').then(m => m.RenderPage()),
  // Video Agent = port of Remotion's prompt-to-motion-graphics (apps/motion-agent).
  'video-agent': () => import('../components/studios/VideoAgentStudio/VideoAgentStudio.js').then(m => m.VideoAgentStudio()),
  'video-agent-studio': () => import('../components/studios/VideoAgentStudio/VideoAgentStudio.js').then(m => m.VideoAgentStudio()),
  // SmartChat = the OpenChatCut editor (apps/video-agent-studio), framed by its own shell.
  smartchat: () => import('../components/VideoAgentStudioShell.js').then(m => m.VideoAgentStudioShell()),
  microdrama: () => import('../components/studios/MicroDramaStudio/MicroDramaStudio.js').then(m => m.MicroDramaStudio()),
  'microdrama-studio': () => import('../components/studios/MicroDramaStudio/MicroDramaStudio.js').then(m => m.MicroDramaStudio()),
  zackd: () => import('../components/studios/ZackDStudio/ZackDStudio.js').then(m => m.ZackDStudio()),
  'zackd-studio': () => import('../components/studios/ZackDStudio/ZackDStudio.js').then(m => m.ZackDStudio()),
  director: () => import('../components/DirectorPage.js').then(m => m.DirectorPage()),
  workbench: () => import('../components/studios/WorkbenchStudio/WorkbenchStudio.js').then(m => m.WorkbenchStudio()),
  // SmartWarmupAI studio: email warmup, outreach, inbox, CRM and automations (apps/warmbly-web, rebranded at build time).
  smartwarmupai: () => import('../components/studios/SmartWarmupAIStudio/SmartWarmupAIStudio.js').then(m => m.SmartWarmupAIStudio()),
  // SmartReports: local business audits (apps/smartreports), framed from its own origin (SMARTREPORTS_URL, via netlify/functions/smartreports-session.mjs).
  smartreports: () => import('../components/SmartReportsPage.js').then(m => m.SmartReportsPage()),
  // SmartAgentSDR (upstream AgentSDR): AI sales development platform (apps/agentsdr), framed from its own origin (VITE_AGENTSDR_URL).
  agentsdr: () => import('../components/AgentSDRPage.js').then(m => m.AgentSDRPage()),
  // Social: the shared Postmill service framed from its own origin, plus the host side of its Bulk Create video output (render bridge). No menu entry yet.
  social: () => import('../components/SocialPage.js').then(m => m.SocialPage()),
  // SmartSales AI (upstream Décroche): AI sales-call rehearsal (apps/decroche), framed from its own origin (VITE_SMARTSALES_URL),
  // plus the SmartVideo-native academy and industry practice library.
  smartsales: () => import('../components/SmartSalesPage.js').then(m => m.SmartSalesPage()),
  // Deep links into the studio: #/smartwarmupai/<view> and #/smartwarmupai/help[/<docs path>].
  ...Object.fromEntries(['dashboard', 'campaigns', 'inbox', 'contacts', 'pipeline', 'mailboxes', 'deliverability', 'automations', 'integrations', 'settings', 'help']
    .map(v => [`smartwarmupai/${v}`, () => import('../components/studios/SmartWarmupAIStudio/SmartWarmupAIStudio.js').then(m => m.SmartWarmupAIStudio())])),
  // CineGen Studio was replaced by the Workbench; keep old links working.
  cinegen: () => {
    try { window.history.replaceState(null, '', `/workbench${window.location.search}`); } catch { /* ignore */ }
    return import('../components/studios/WorkbenchStudio/WorkbenchStudio.js').then(m => m.WorkbenchStudio());
  },
  // The Timeline Editor is CineGen's workspace (vendored in src/cinegen, our colours + features). The unmodified clone can still be shown
  // in an iframe via components/CineGenFramePage.js (VITE_CINEGEN_URL); #/timeline-classic now redirects here.
  timeline: () => import('../cinegen/mount.tsx').then(m => m.CineGenEditorPage()),
  // Old links/bookmarks to the previous editor open the new one (the classic page is no longer reachable from the app).
  'timeline-classic': () => import('../cinegen/mount.tsx').then(m => m.CineGenEditorPage()),
  'ai-vfx': () => import('../components/AIVFXPage.js').then(m => m.AIVFXPage()),
  viral: () => import('../components/SmartVideoViral.js').then(m => m.SmartVideoViral()),
  'timeline-iframe-warning': () => Promise.resolve(document.createElement('div')),
  brand: () => import('../components/BrandStudio.js').then(m => m.BrandStudio()),
  'brand-dna': () => import('../components/BrandDnaEditor.js').then(m => m.BrandDnaEditor()),
  campaign: () => import('../components/CampaignWizard.js').then(m => m.CampaignWizard()),
  'campaign-page': () => import('../components/CampaignPage.js').then(m => m.CampaignPage()),
  'asset-edit': () => import('../components/AssetCanvasEditor.js').then(m => m.AssetCanvasEditor()),
  'photo-studio': () => import('../components/PhotoStudioPage.js').then(m => m.PhotoStudioPage()),
  'brand-photo-studio': () => import('../components/PhotoStudioPage.js').then(m => m.PhotoStudioPage()),
  animate: () => import('../components/AnimatePage.js').then(m => m.AnimatePage()),
  // Onboarding is a full page (no side menu), mounted by main.js on load: navigating here from inside the app reloads into it.
  onboarding: () => {
    try { window.location.reload(); } catch { /* ignore */ }
    return Promise.resolve(document.createElement('div'));
  },
  'media-hub': () => import('../components/MediaHubPage.js').then(m => m.MediaHubPage()),
  // SmartVidDownloader (the vendored VidBee app): same page under its product name.
  smartviddownloader: () => import('../components/MediaHubPage.js').then(m => m.MediaHubPage()),
  // Academy: the page parses its own #/academy/track/<track>[/lesson|template/<id>] hash.
  academy: () => import('../components/academy/AcademyPage.jsx').then(m => m.AcademyPage()),
  guide: () => import('../components/GuidePage.js').then(m => m.GuidePage()),
};

// Sub-paths like 'academy/track/<t>/lesson/<id>' are handled by the Academy page itself.
export const academyKey = (page) => {
  if (typeof page !== 'string') return page;
  if (page.startsWith('academy/')) return 'academy';
  // #/smartwarmupai/help/<docs path> and other studio deep links are parsed by the studio itself.
  if (page.startsWith('smartwarmupai/')) return 'smartwarmupai';
  if (page.startsWith('guide/')) return 'guide';
  return page;
};

/** True when navigate(page) opens a real page rather than the placeholder. */
export const isKnownPage = (page) => typeof page === 'string' && (page.startsWith('template/') || Boolean(pageLoaders[academyKey(RETIRED_ROUTES[page] || page)]));

// The Beam-backed apps: pages whose code can be loaded ahead of time and which can open before Clerk has loaded. Each entry names the
// module that holds the page; a page module may export `opensBeforeClerk` (true) to say it picks up the sign-in when it arrives.
const APP_PAGE_MODULES = [
  () => import('../components/studios/SmartWarmupAIStudio/SmartWarmupAIStudio.js'),
  () => import('../components/DirectorPage.js'),
  () => import('../components/MediaHubPage.js'),
];
const APP_PAGE_LOADERS = {
  smartwarmupai: APP_PAGE_MODULES[0],
  director: APP_PAGE_MODULES[1],
  'media-hub': APP_PAGE_MODULES[2],
  smartviddownloader: APP_PAGE_MODULES[2],
};

/** True for the Beam-backed apps, their aliases and deep links (#/smartwarmupai/<view>). */
export const isAppPage = (page) => typeof page === 'string' && Object.prototype.hasOwnProperty.call(APP_PAGE_LOADERS, academyKey(page));

/** Loads the code of every Beam-backed app without opening or rendering any of them. */
export const preloadAppPages = () => Promise.all(APP_PAGE_MODULES.map(load => load()));

/** True when the app's page says it can open before Clerk loads (it exports `opensBeforeClerk`). */
export async function appOpensBeforeClerk(page) {
  if (!isAppPage(page)) return false;
  const mod = await APP_PAGE_LOADERS[academyKey(page)]();
  return 'opensBeforeClerk' in mod && mod.opensBeforeClerk === true;
}

let currentPage = null;
let currentPageEl = null;
let videoPagesFallback = null;
let contentArea = null;
let onNavigateCallback = null;
let isNavigating = false;
let currentSearch = '';

/** True when `page` (with the current query string) is already the page on screen. */
export function isCurrentRoute(page) {
  return currentPage === (RETIRED_ROUTES[page] || page) && currentSearch === (window.location.search || '');
}

export function getQueryParam(name) {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  return params.get(name) || '';
}

export function initRouter(container, callback) {
  contentArea = container;
  onNavigateCallback = callback;
}

/**
 * Opens a page. `opts.history` controls the address bar: 'push' (default) adds an entry,
 * 'replace' swaps the current one (first load), 'none' leaves it alone (Back/Forward and
 * hand-edited URLs, where the browser already moved the URL).
 */
export async function navigate(page, params = {}, opts = {}) {
  if (!contentArea) return;

  // Prevent concurrent navigation to avoid infinite loops
  if (isNavigating) {
    return;
  }

  if (RETIRED_ROUTES[page]) page = RETIRED_ROUTES[page];
  claimSavedItemsIfSignedIn();

  // A full page load, not an in-app page. Direct visits and Back/Forward replace, so Back still leaves.
  const external = smartDramaUrl(page);
  if (external) {
    window.location[(opts.history || 'push') === 'push' ? 'assign' : 'replace'](external);
    return;
  }

  isNavigating = true;
  currentPage = page;
  // Lets the hover-help layer (components/studio/tooltipLayer.js) tint its cards with this studio's accent; no per-studio wiring needed.
  contentArea.dataset.studioTheme = page;
  // Studios open full screen: set before the page loads so the banner and app chrome never flash in.
  applyStudioFocus(page);

  // Update URL with params so components can read them via URLSearchParams
  const newUrl = buildUrl(page, params);
  const mode = opts.history || 'push';
  if (mode === 'push') window.history.pushState({}, '', newUrl);
  else if (mode === 'replace') window.history.replaceState({}, '', newUrl);
  currentSearch = window.location.search || '';

  currentPageEl?.cleanup?.();
  currentPageEl = null;
  videoPagesFallback?.stop();
  videoPagesFallback = null;
  contentArea.innerHTML = '';

  const loading = document.createElement('div');
  loading.className = 'w-full h-full flex items-center justify-center';
  loading.innerHTML = '<div class="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full"></div>';
  contentArea.appendChild(loading);

  try {
    let element;

    if (page.startsWith('template/')) {
      const templateId = page.replace('template/', '');
      const mod = await loadWithRetry(() => import('../components/TemplateStudio.js'));
      element = mod.TemplateStudio(templateId);
    } else if (pageLoaders[academyKey(page)]) {
      element = await loadWithRetry(() => pageLoaders[academyKey(page)]());
    } else {
      const mod = await import('../components/PlaceholderPage.js');
      element = mod.PlaceholderPage(page);
    }

    if (currentPage !== page) {
      isNavigating = false;
      return;
    }

    contentArea.innerHTML = '';
    contentArea.appendChild(element);
    currentPageEl = element;
    // Every studio gets a Video Pages button: this adds one where the studio does not show its own.
    if (pageLoaders[academyKey(page)] || page.startsWith('template/')) {
      import('../components/studio/videoPagesFallback.js')
        .then(({ mountVideoPagesFallback }) => {
          if (currentPageEl === element && !videoPagesFallback) videoPagesFallback = mountVideoPagesFallback(contentArea, page);
        })
        .catch(() => { /* the studio still works without it */ });
    }
  } catch (err) {
    contentArea.innerHTML = '';
    currentPageEl?.cleanup?.();
    currentPageEl = null;
    const errEl = document.createElement('div');
    if (isStaleChunkError(err)) {
      // A code file could not be fetched (new version just went live, or a dropped connection). Offer a way out
      // instead of a dead page.
      errEl.className = 'w-full h-full flex flex-col items-center justify-center gap-3 text-center text-sm text-white/80 p-6';
      errEl.setAttribute('role', 'alert');
      const msg = document.createElement('p');
      msg.textContent = "This page didn't finish loading. Your work is safe. Reload to try again.";
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Reload';
      btn.addEventListener('click', () => window.location.reload());
      errEl.append(msg, btn);
    } else {
      errEl.className = 'w-full h-full flex items-center justify-center text-red-400 text-sm';
      errEl.textContent = `Failed to load ${page}: ${err.message}`;
    }
    applyStudioFocus(null); // never leave a failed page without the menu
    contentArea.appendChild(errEl);
  } finally {
    isNavigating = false;
  }

  if (onNavigateCallback) onNavigateCallback(page);
}

// Expose navigate globally for debugging
if (typeof window !== 'undefined') {
  window.__debugNavigate = navigate;
  window.__debugGetCurrentPage = getCurrentPage;
}

export function getCurrentPage() {
  return currentPage;
}
