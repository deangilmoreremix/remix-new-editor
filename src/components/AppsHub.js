import { navigate } from '../lib/router.js';
import { getStudioThumbnail, getHeroThumbnail, createThumbnailImg } from '../lib/thumbnails.js';
import { NAV_GROUPS } from '../lib/studioRoutes.js';
import { COLLAB_APPS } from '../lib/collabSuite.js';
import { getStudioIcon } from '../lib/studioRoutes.js';
import { FAVORITES_EVENT, getFavorites, toggleFavorite } from '../lib/onboarding/store.js';
import { toolIds } from '../lib/onboarding/toolCatalog.js';
import { currentUserId, yourStudios } from '../lib/onboarding/yourStudios.js';
import { createStudioVideoPagesButton } from './studio/studioVideoPagesButton.js';

const CORE_STUDIOS = [
  { id: 'image', name: 'Image Studio', description: 'Generate images with 20+ AI models', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>', badge: '20+ models', color: 'bg-primary/10 text-primary border-primary/20' },
  { id: 'video', name: 'Video Studio', description: 'Create AI videos from text and images', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="23 7 16 12 23 17"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>', badge: '15+ models', color: 'bg-blue-500/10 text-blue-400 border-blue-500/20' },
  { id: 'cinema', name: 'Cinema Studio', description: 'Cinematic shots with camera controls', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg>', badge: '6 cameras', color: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
  { id: 'animate', name: 'Animate Studio', description: 'Animate images and create motion graphics', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="5 3 19 12 5 21 5 3"/></svg>', badge: 'Motion', color: 'bg-purple-500/10 text-purple-400 border-purple-500/20' },
];

const TOOL_STUDIOS = [
  { id: 'storyboard', name: 'Storyboard Studio', description: 'Multi-frame generation for sequences', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="6" height="8" rx="1"/><rect x="9" y="3" width="6" height="8" rx="1"/><rect x="16" y="3" width="6" height="8" rx="1"/><rect x="2" y="13" width="6" height="8" rx="1"/><rect x="9" y="13" width="6" height="8" rx="1"/><rect x="16" y="13" width="6" height="8" rx="1"/></svg>', badge: 'Frames', color: 'bg-sky-500/10 text-sky-400 border-sky-500/20' },
  { id: 'effects', name: 'Effects Studio', description: 'Apply 200+ motion and visual effects', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10"/></svg>', badge: '200+ effects', color: 'bg-orange-500/10 text-orange-400 border-orange-500/20' },
  { id: 'edit', name: 'Edit Studio', description: 'Remove objects, backgrounds, reframe', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>', badge: '16 tools', color: 'bg-teal-500/10 text-teal-400 border-teal-500/20' },
  { id: 'upscale', name: 'Upscale Suite', description: 'AI upscale and enhance images', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>', badge: '3 methods', color: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20' },
  { id: 'character', name: 'Character Studio', description: 'Consistent character generation', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>', badge: 'Face ID', color: 'bg-rose-500/10 text-rose-400 border-rose-500/20' },
  { id: 'commercial', name: 'Product Shot Studio', description: 'Studio-quality product photos from one image', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v16"/></svg>', badge: 'Product', color: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' },
  { id: 'viral', name: 'Smart Video Viral', description: 'AI-powered viral video generation', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>', badge: 'Viral', color: 'bg-fuchsia-500/10 text-fuchsia-400 border-fuchsia-500/20' },
];

const AI_APPS = [
  { id: 'audio', name: 'Audio Studio', description: 'Generate music, speech, and sound effects', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>', badge: 'AI Audio', color: 'bg-purple-500/10 text-purple-400 border-purple-500/20' },
  { id: 'avatar', name: 'Avatar Studio', description: 'AI avatars and lip sync video generation', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/><path d="M12 11v2"/><path d="M8 13h8"/></svg>', badge: 'AI Avatars', color: 'bg-pink-500/10 text-pink-400 border-pink-500/20' },
  { id: 'videotools', name: 'Video Tools', description: 'Upscale, edit, translate, and enhance videos', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M10 9l5 3-5 3V9z"/></svg>', badge: 'Video Tools', color: 'bg-violet-500/10 text-violet-400 border-violet-500/20' },
  { id: 'lipsync', name: 'Lip Sync Studio', description: 'Animate portraits or sync lips to audio with AI', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/></svg>', badge: 'Lip Sync', color: 'bg-rose-500/10 text-rose-400 border-rose-500/20' },
  { id: 'personalizer', name: 'Personalizer', description: 'Personalize templates and assets with your data', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>', badge: 'Personalize', color: 'bg-teal-500/10 text-teal-400 border-teal-500/20' },
  { id: 'video-agent', name: 'Animation Agent', description: 'Describe an animation and the agent writes, previews and renders it', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="23 7 16 12 23 17"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>', badge: 'Agent', color: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20' },
  { id: 'ai-vfx', name: 'AI VFX Studio', description: 'Camera moves, VFX and AI effects from one image', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 2l2.39 6.95H22l-6.19 4.5L18.18 22 12 17.5 5.82 22l2.37-8.55L2 8.95h7.61L12 2z"/><circle cx="12" cy="12" r="3"/></svg>', badge: 'VFX', color: 'bg-fuchsia-500/10 text-fuchsia-400 border-fuchsia-500/20' },
  { id: 'brand', name: 'Brand Studio', description: 'Brand-consistent content generation', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>', badge: 'Brand', color: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20' },
];

// Side-menu apps that have no studio card above.
const MENU_APPS = [
  { id: 'influencer', name: 'AI Influencer', description: 'Create a consistent AI persona and post-ready content', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>', badge: 'Influencer', color: 'bg-pink-500/10 text-pink-400 border-pink-500/20' },
  { id: 'motion-director', name: 'Motion Director', description: 'Chat with an AI to build motion graphics', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="6" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>', badge: 'Motion', color: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20' },
  { id: 'leadfinder', name: 'Lead Finder', description: 'Find prospects to send personalized videos to', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>', badge: 'Leads', color: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' },
  { id: 'outreach', name: 'Video Outreach', description: 'Send personalized video outreach campaigns', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 4h16v12H5.17L4 17.17V4z"/></svg>', badge: 'Outreach', color: 'bg-sky-500/10 text-sky-400 border-sky-500/20' },
  { id: 'recorder', name: 'Recorder', description: 'Record your screen and camera', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/></svg>', badge: 'Record', color: 'bg-rose-500/10 text-rose-400 border-rose-500/20' },
  { id: 'find-my-brand', name: 'Find My Brand', description: 'Discover and capture your brand style', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 2l2.4 7.2H22l-6 4.4 2.3 7.2L12 16.4 5.7 20.8 8 13.6 2 9.2h7.6z"/></svg>', badge: 'Brand', color: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20' },
  { id: 'cinema-template', name: 'Cinema Templates', description: 'Ready-made cinematic templates: add your media and generate', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="2" width="20" height="20" rx="2"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/></svg>', badge: 'Templates', color: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
  { id: 'director', name: 'Director', description: 'AI editor that cuts and directs your footage', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 6l4-4h4l4 4"/><path d="M2 6h20v14a2 2 0 01-2 2H4a2 2 0 01-2-2V6z"/></svg>', badge: 'AI Editor', color: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20' },
  { id: 'timeline', name: 'Timeline Editor', description: 'Multi-track timeline for editing and rendering', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="20" height="18" rx="2"/><line x1="2" y1="9" x2="22" y2="9"/><line x1="2" y1="15" x2="22" y2="15"/></svg>', badge: 'Editor', color: 'bg-sky-500/10 text-sky-400 border-sky-500/20' },
  { id: 'workbench', name: 'Workbench', description: 'Node-based workspace to chain generations together', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="20" height="13" rx="2"/><line x1="2" y1="20" x2="22" y2="20"/></svg>', badge: 'Workflow', color: 'bg-violet-500/10 text-violet-400 border-violet-500/20' },
  { id: 'smartwarmupai', name: 'SmartWarmupAI', description: 'Email warmup, cold outreach, inbox, CRM and reply automations', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 6l-10 7L2 6"/></svg>', badge: 'Outreach', color: 'bg-sky-500/10 text-sky-400 border-sky-500/20' , extraLink: { label: 'Feature pages →', href: '/email-warmup/' } },
  { id: 'smartreports', name: 'SmartReports', description: 'Audit a local business, scan a market, and export the report as Word, PowerPoint, Excel or video', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 016-6h4a6 6 0 016 6v1"/></svg>' },
  { id: 'agentsdr', name: 'SmartAgentSDR', description: 'AI sales development: leads, enrichment, email and LinkedIn outreach, AI CRM', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 016-6h4a6 6 0 016 6v1"/></svg>', badge: 'Sales', color: 'bg-sky-500/10 text-sky-400 border-sky-500/20' },
  { id: 'smartsales', name: 'SmartSales AI', description: 'Rehearse sales calls out loud against an AI buyer, then get graded on your own scorecard', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 18v-6a9 9 0 0118 0v6"/><path d="M21 19a2 2 0 01-2 2h-1a2 2 0 01-2-2v-3a2 2 0 012-2h3zM3 19a2 2 0 002 2h1a2 2 0 002-2v-3a2 2 0 00-2-2H3z"/></svg>', badge: 'Coaching', color: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' },
  { id: 'social', name: 'SmartSocial', description: 'Plan, create, approve and publish social content in one workspace', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>' },
  { id: 'website-builder', name: 'Website Builder', description: 'Generate and publish a site from a prompt', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="2" y1="7" x2="22" y2="7"/><line x1="12" y1="17" x2="12" y2="21"/></svg>', badge: 'Websites', color: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' },
  { id: 'library', name: 'Library', description: 'Everything you have generated, in one place', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/></svg>', badge: 'My work', color: 'bg-teal-500/10 text-teal-400 border-teal-500/20' },
  { id: 'content-library', name: 'Content', description: 'Browse and reuse your saved content', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/></svg>', badge: 'My work', color: 'bg-rose-500/10 text-rose-400 border-rose-500/20' },
];

// Studios that had no card: Zack D, plus Templates, Academy and Video Render (listed here, not in the menu groups).
const icon24 = (route) => getStudioIcon(route).replace(/width="18" height="18"/, 'width="24" height="24"');
const MORE_APPS = [
  { id: 'smartchat', name: 'SmartChat', description: 'Edit a video by chatting with an AI agent, with a full timeline editor', icon: icon24('smartchat'), badge: 'Editors', color: 'bg-primary/10 text-primary border-primary/20' },
  { id: 'zackd', name: 'Zack D Studio', description: 'Turn one question into a 3D animated explainer short', icon: icon24('zackd'), badge: 'Explainers', color: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
  { id: 'microdrama', name: 'MicroDrama Studio', description: 'Turn one story idea into a short drama', icon: icon24('microdrama'), badge: 'Stories', color: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
  { id: 'templates', name: 'Templates', description: 'Ready-to-use image and video templates: pick one, add your media, generate', icon: icon24('templates'), badge: 'Templates', color: 'bg-sky-500/10 text-sky-400 border-sky-500/20' },
  { id: 'academy', name: 'Academy', description: 'Courses and guides for making AI video, with templates to try', icon: icon24('academy'), badge: 'Learn', color: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' },
  { id: 'smart-video-studio', name: 'Smart Video Studio', description: 'Every model in one studio: pick a model or app, fill the form and generate', icon: icon24('smart-video-studio'), badge: 'All models', color: 'bg-primary/10 text-primary border-primary/20' },
  { id: 'muapi-studio', name: 'SmartVid Studio', description: 'Every model in one studio: pick a model or app, fill the form and generate', icon: icon24('muapi-studio'), badge: 'All models', color: 'bg-primary/10 text-primary border-primary/20' },
  { id: 'media-hub', name: 'SmartVidDownloader', description: 'Download videos and audio from links, with transcripts and AI tools', icon: icon24('media-hub'), badge: 'Download', color: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20' },
  { id: 'render', name: 'Video Render', description: 'Export, queue and publish finished videos', icon: icon24('render'), badge: 'Render', color: 'bg-violet-500/10 text-violet-400 border-violet-500/20' },
];

const ALL_APPS = Object.fromEntries([...CORE_STUDIOS, ...TOOL_STUDIOS, ...AI_APPS, ...MENU_APPS, ...MORE_APPS].map((a) => [a.id, a]));
const pick = (ids) => ids.map((id) => ALL_APPS[id]).filter(Boolean);

// Built from the side menu itself (NAV_GROUPS) so the two can't drift apart.
// The first group (Apps / Explore / Templates) is navigation, not an app.
const APP_SECTIONS = NAV_GROUPS.slice(1).map((g) => [['Image', 'Video'].includes(g.title) ? `${g.title} apps` : g.title, pick(g.items.map((it) => it.id))]);

// The side menu's first group (no name) is Explore, Apps, Smart Video Studio and Academy. Explore and Apps are
// navigation, so the hub shows the other two first, with no section name.
APP_SECTIONS.unshift(['', pick(['smart-video-studio', 'academy'])]);


if (COLLAB_APPS.length) APP_SECTIONS.push(['Collaboration apps', COLLAB_APPS]);

/** Every studio as a card (thumbnail + click target), shared with the Explore page. */
export function studioCards() {
  return APP_SECTIONS.flatMap(([, apps]) => apps).filter((s) => !s.href).map((s) => ({
    ...s,
    thumbnail: getStudioThumbnail(s.id) || getHeroThumbnail(s.id),
    onClick: () => { saveRecent(s.id, s.name); navigate(s.id); },
  }));
}

export function AppsHub() {
  const container = document.createElement('div');
  container.className = 'w-full h-full overflow-y-auto bg-app-bg';

  const inner = document.createElement('div');
  inner.className = 'w-full px-4 md:px-8 py-8 md:py-12';

  const heroSection = document.createElement('div');
  heroSection.className = 'mb-10 animate-fade-in-up flex flex-col items-center text-center';
  heroSection.dataset.tour = 'apps-hero'; // guided tours (src/lib/tours)
  // Upstream Explore Apps layout: badge pill, large hero, three step cards.
  heroSection.innerHTML = `
    <span class="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-primary/30 bg-primary/10 text-primary text-[11px] font-bold uppercase tracking-wider mb-5">
      <span class="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span> Explore apps
    </span>
    <h1 class="text-4xl md:text-5xl font-black text-white tracking-tight mb-3">Every creative tool, one place</h1>
    <p class="text-white/50 text-sm md:text-base max-w-xl mb-8">Studios, effects, editors and AI apps. Pick one and start creating.</p>
    <div class="mb-8 flex items-center justify-center gap-3 flex-wrap" data-apps-actions>
      <button type="button" data-apps-guide class="text-sm font-bold text-primary hover:underline">New here? Open the Get started guide &rarr;</button>
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full max-w-4xl text-left">
      ${[
        ['1', 'Choose an app', 'Image, video, cinema, audio and more — each studio is tuned for one job.'],
        ['2', 'Create', 'Describe what you want, pick a model and press Generate.'],
        ['3', 'Keep it', 'Results land in your Library, ready to edit, render or publish.'],
      ].map(([n, t, d]) => `
        <div class="rounded-2xl p-6 bg-card-bg/80 border border-white/10">
          <div class="w-7 h-7 rounded-full bg-primary/15 text-primary text-xs font-black flex items-center justify-center mb-3">${n}</div>
          <div class="text-sm font-bold text-white mb-1">${t}</div>
          <div class="text-xs text-white/50 leading-relaxed">${d}</div>
        </div>`).join('')}
    </div>
  `;
  heroSection.querySelector('[data-apps-guide]').onclick = () => navigate('guide');
  heroSection.querySelector('[data-apps-actions]').appendChild(createStudioVideoPagesButton({ studioId: 'apps' }));
  inner.appendChild(heroSection);

  const searchWrapper = document.createElement('div');
  searchWrapper.className = 'mb-8 animate-fade-in-up flex justify-center';
  searchWrapper.style.animationDelay = '0.1s';
  const searchInput = document.createElement('input');
  searchInput.type = 'text';
  searchInput.placeholder = 'Search apps...';
  searchInput.className = 'w-full max-w-md bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder:text-muted focus:outline-none focus:border-primary/50 transition-colors';
  searchWrapper.appendChild(searchInput);
  inner.appendChild(searchWrapper);

  // "Your studios": what was picked in the onboarding (favorites first, then recommendations). Re-drawn when a star changes.
  let yourRow = createYourStudiosRow();
  if (yourRow) inner.appendChild(yourRow);
  const recentRow = createRecentRow();
  if (recentRow) inner.appendChild(recentRow);

  APP_SECTIONS.forEach(([title, apps]) => {
    inner.appendChild(createSection(title, apps.map(s => ({
      ...s,
      thumbnail: getStudioThumbnail(s.id) || getHeroThumbnail(s.id),
      onClick: () => (s.href ? window.open(s.href, '_blank', 'noopener') : (saveRecent(s.id, s.name), navigate(s.id))),
    })), true));
  });

  const noResults = document.createElement('div');
  noResults.className = 'hidden text-center py-16 text-white/50 text-sm';
  inner.appendChild(noResults);

  container.appendChild(inner);

  const createdAt = Date.now();
  const onFavorites = () => {
    // The router drops this page when you leave it: stop listening once it is no longer on screen.
    if (!container.isConnected && Date.now() - createdAt > 2000) { window.removeEventListener(FAVORITES_EVENT, onFavorites); return; }
    const next = createYourStudiosRow();
    if (yourRow && next) yourRow.replaceWith(next);
    else if (yourRow) yourRow.remove();
    else if (next) (recentRow || inner.querySelector('[data-app-section]'))?.before(next);
    yourRow = next;
    if (yourRow && searchInput.value.trim()) yourRow.style.display = 'none';
    syncStars(container);
  };
  window.addEventListener(FAVORITES_EVENT, onFavorites);

  searchInput.oninput = () => {
    const q = searchInput.value.trim().toLowerCase();
    if (yourRow) yourRow.style.display = q ? 'none' : ''; // the favorites row is not part of the search
    let total = 0;
    container.querySelectorAll('[data-app-section]').forEach(section => {
      let visible = 0;
      section.querySelectorAll('[data-searchable]').forEach(el => {
        const match = el.dataset.searchable.toLowerCase().includes(q);
        el.style.display = match ? '' : 'none';
        if (match) visible++;
      });
      // Hide whole sections with no matches and keep their counts honest.
      section.style.display = visible ? '' : 'none';
      const count = section.querySelector('[data-app-count]');
      if (count) count.textContent = String(visible);
      total += visible;
    });
    noResults.textContent = `No apps match “${searchInput.value.trim()}”.`;
    noResults.classList.toggle('hidden', total > 0);
  };

  return container;
}

const FAVORITABLE = new Set(toolIds()); // the studios that can be starred (the ones the onboarding picker knows)

// The star on a card: add or remove the studio from "Your studios" (a real button; it never opens the card).
function createStar(studio) {
  const b = document.createElement('button');
  b.type = 'button';
  b.setAttribute('data-fav-toggle', studio.id);
  b.className = 'absolute right-2 top-2 z-10 flex h-8 w-8 items-center justify-center rounded-full text-white/80 backdrop-blur-md transition-colors hover:text-primary';
  b.style.background = 'rgba(0,0,0,0.55)';
  b.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>';
  b.dataset.studioName = studio.name;
  const on = getFavorites(currentUserId()).includes(studio.id);
  b.setAttribute('aria-pressed', String(on));
  b.setAttribute('aria-label', (on ? 'Remove ' : 'Add ') + studio.name + (on ? ' from your studios' : ' to your studios'));
  b.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    toggleFavorite(currentUserId(), studio.id);
  });
  b.addEventListener('keydown', (e) => e.stopPropagation()); // Enter/Space on the star must not open the card
  return b;
}

function syncStars(root) {
  const mine = getFavorites(currentUserId());
  root.querySelectorAll('[data-fav-toggle]').forEach((b) => {
    const on = mine.includes(b.getAttribute('data-fav-toggle'));
    const name = b.dataset.studioName || '';
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', (on ? 'Remove ' : 'Add ') + name + (on ? ' from your studios' : ' to your studios'));
  });
}

function createYourStudiosRow() {
  const studios = yourStudios(currentUserId());
  if (!studios.length) return null;
  const section = createSection('Your studios', studios.map((st) => ({
    id: st.id, name: st.name, description: st.description, icon: getStudioIcon(st.id).replace(/width="18" height="18"/, 'width="24" height="24"'),
    thumbnail: st.image || getStudioThumbnail(st.id) || getHeroThumbnail(st.id),
    onClick: () => { saveRecent(st.id, st.name); navigate(st.id); },
  })), true);
  // Its own marks: not one of the searchable app sections, and its cards are "reco" cards.
  section.removeAttribute('data-app-section');
  section.setAttribute('data-your-studios', '');
  section.querySelectorAll('[data-searchable]').forEach((c) => { c.removeAttribute('data-searchable'); });
  section.querySelectorAll('[data-studio]').forEach((c) => { c.setAttribute('data-reco-card', c.getAttribute('data-studio')); c.removeAttribute('data-studio'); });
  return section;
}

export function createSection(title, items, isStudio = false) {
  const section = document.createElement('div');
  section.className = 'mb-10 animate-fade-in-up';

  section.dataset.appSection = '';
  // The first group of the side menu has no name, so its section has no heading either.
  if (title) {
    const heading = document.createElement('h2');
    heading.className = 'text-lg font-bold text-white mb-4 flex items-center gap-2';
    heading.innerHTML = `${title} <span class="text-xs font-medium text-muted" data-app-count>${items.length}</span>`;
    section.appendChild(heading);
  }

  const grid = document.createElement('div');
  grid.className = isStudio
    ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-3'
    : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3';

  items.forEach(item => {
    const card = document.createElement('div');
    card.className = 'bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-xl cursor-pointer hover:bg-white/[0.06] hover:border-white/10 transition-all group overflow-hidden';
    card.dataset.searchable = `${item.name} ${item.description || ''}`;
    if (item.id) card.dataset.studio = item.id; // hover help: the studio-level description (components/studio/tooltipLayer.js)
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    if (item.id && FAVORITABLE.has(item.id)) { card.classList.add('relative'); card.appendChild(createStar(item)); }

    if (item.thumbnail) {
      const heroHeight = isStudio ? 'h-28' : 'h-20';
      const heroWrapper = document.createElement('div');
      heroWrapper.className = `thumb-hero ${heroHeight}`;

      const skeleton = document.createElement('div');
      skeleton.className = `thumb-skeleton absolute inset-0`;
      heroWrapper.appendChild(skeleton);

      const img = createThumbnailImg(item.thumbnail, item.name, 'absolute inset-0');
      heroWrapper.appendChild(img);
      card.appendChild(heroWrapper);
    }

    const content = document.createElement('div');
    content.className = 'p-3';
    content.innerHTML = `
      <div class="flex items-start gap-3 mb-1">
        <div class="w-8 h-8 rounded-lg ${item.color || 'bg-white/5 text-secondary border-white/10'} border flex items-center justify-center shrink-0">
          ${item.icon || ''}
        </div>
        <div class="min-w-0">
          <div class="text-sm font-bold text-white group-hover:text-primary transition-colors truncate">${item.name}</div>
          ${item.description ? `<div class="text-[11px] text-muted mt-0.5 line-clamp-2">${item.description}</div>` : ''}
        </div>
      </div>
      ${item.badge ? `<div class="text-[10px] font-bold text-muted mt-1 ml-11">${item.badge}</div>` : ''}
    `;
    card.appendChild(content);
    card.onclick = item.onClick;
    card.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        item.onClick();
      }
    };
    if (item.extraLink) {
      // A second link (e.g. SmartWarmupAI's public feature pages) sits beside the card, not inside it, so no interactive
      // element is nested in the role="button" card. The wrapper carries the search text so filtering hides both together.
      const holder = document.createElement('div');
      holder.dataset.searchable = card.dataset.searchable;
      delete card.dataset.searchable;
      const extra = document.createElement('a');
      extra.href = item.extraLink.href;
      extra.textContent = item.extraLink.label;
      extra.className = 'block text-[11px] font-bold text-primary hover:underline px-1 pt-1.5';
      holder.append(card, extra);
      grid.appendChild(holder);
    } else {
      grid.appendChild(card);
    }
  });

  section.appendChild(grid);
  return section;
}

function createRecentRow() {
  try {
    const recent = JSON.parse(localStorage.getItem('recent_tools') || '[]');
    if (recent.length === 0) return null;

    const section = document.createElement('div');
    section.className = 'mb-8 animate-fade-in-up';

    const heading = document.createElement('h2');
    heading.className = 'text-sm font-bold text-muted uppercase tracking-wider mb-3';
    heading.textContent = 'Recently Used';
    section.appendChild(heading);

    const row = document.createElement('div');
    row.className = 'flex gap-2 overflow-x-auto no-scrollbar pb-2';

    recent.slice(0, 8).forEach(r => {
      const chip = document.createElement('button');
      chip.className = 'px-4 py-2 bg-white/5 border border-white/10 rounded-full text-xs font-bold text-white hover:bg-white/10 transition-all whitespace-nowrap';
      chip.textContent = r.name;
      chip.onclick = () => {
        navigate(r.id);
      };
      row.appendChild(chip);
    });

    section.appendChild(row);
    return section;
  } catch { return null; }
}

function saveRecent(id, name) {
  try {
    const recent = JSON.parse(localStorage.getItem('recent_tools') || '[]');
    const filtered = recent.filter(r => r.id !== id);
    filtered.unshift({ id, name });
    localStorage.setItem('recent_tools', JSON.stringify(filtered.slice(0, 12)));
  } catch { /* ignore */ }
}
