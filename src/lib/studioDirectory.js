// src/lib/studioDirectory.js
//
// Every studio SmartVideo has, in one list (41): its route id, name, one-line description and image. The onboarding
// studio picker, "Your studios" and the favorites are built from it. It does not depend on how the side menu groups
// things (that changes), only on which studios exist; the picker groups them by purpose (toolCatalog.js).
// Images: the guide screenshot (public/guides/<slug>/overview.webp, src/lib/guideImages.js), falling back to the
// studio's existing thumbnail (src/lib/thumbnails.js). Video Pages and Website Builder have no guide screenshot.
import { STUDIO_ROUTES, getStudioIcon } from './studioRoutes.js';
import { getStudioThumbnail, getHeroThumbnail } from './thumbnails.js';
import { getGuideOverview } from './guideImages.js';

// All studios, in display order. (Apps itself is the page that lists them, so it is not one of them.)
export const STUDIO_IDS = Object.freeze([
  'explore', 'templates', 'academy',
  'image', 'edit', 'upscale', 'character', 'commercial', 'brand', 'influencer',
  'video', 'cinema', 'cinema-template', 'storyboard', 'effects', 'ai-vfx', 'animate', 'lipsync', 'videotools', 'avatar', 'audio',
  'smart-video-studio', 'video-agent', 'zackd', 'microdrama', 'director', 'timeline', 'smartchat', 'workbench', 'viral', 'personalizer', 'website-builder',
  'motion-director', 'leadfinder', 'outreach', 'smartwarmupai', 'smartreports', 'agentsdr', 'smartsales', 'social', 'recorder', 'find-my-brand', 'render', 'media-hub',
  'library', 'content-library',
]);

// route id -> guide folder (public/guides/<slug>). Video Pages and Website Builder have none.
export const SLUG_BY_ROUTE = Object.freeze({
  explore: 'explore', templates: 'templates', academy: 'smart-video-academy',
  image: 'image-studio', edit: 'edit-studio', upscale: 'upscale-suite', character: 'character-studio',
  commercial: 'product-shot-studio', brand: 'brand-studio', influencer: 'ai-influencer',
  video: 'video-studio', cinema: 'cinema-studio', 'cinema-template': 'cinema-templates', storyboard: 'storyboard-studio',
  effects: 'effects-studio', 'ai-vfx': 'ai-vfx-studio', animate: 'animate-studio', lipsync: 'lip-sync-studio',
  videotools: 'video-tools', avatar: 'avatar-studio', audio: 'audio-studio',
  'video-agent': 'video-agent', zackd: 'zack-d-studio', microdrama: 'microdrama-studio', director: 'director', timeline: 'timeline-editor', smartchat: 'smartchat',
  workbench: 'workbench', viral: 'smart-video-viral', personalizer: 'personalizer',
  'motion-director': 'motion-director', leadfinder: 'lead-finder', outreach: 'video-outreach', recorder: 'recorder',
  'find-my-brand': 'find-my-brand', render: 'video-render', library: 'library', 'content-library': 'content-library',
  'smart-video-studio': 'smartvid-studio', smartwarmupai: 'smartwarmupai', smartreports: 'smartreports', agentsdr: 'smartagentsdr', smartsales: 'smartsales', social: 'smartsocial', 'media-hub': 'smartviddownloader',
});

const DESCRIPTIONS = Object.freeze({
  explore: 'Inspiration: trending templates, prompts and categories',
  templates: 'Ready-made starts for ads, posts and thumbnails',
  academy: 'Lessons and templates that teach the craft',
  image: 'Generate images with 20+ AI models',
  edit: 'Remove objects, backgrounds, reframe and more',
  upscale: 'AI upscale and enhance images',
  character: 'Consistent character generation',
  commercial: 'Studio-quality product photos from one image',
  brand: 'Brand-consistent content generation',
  influencer: 'Design a consistent AI influencer and their content',
  video: 'Create AI videos from text and images',
  cinema: 'Cinematic shots with camera controls',
  'cinema-template': 'Ready-made cinematic templates: add your media and generate',
  storyboard: 'Multi-frame generation for sequences',
  effects: 'Apply 200+ motion and visual effects',
  'ai-vfx': 'Camera moves, VFX and AI effects from one image',
  animate: 'Animate images and create motion graphics',
  lipsync: 'Animate portraits or sync lips to audio with AI',
  videotools: 'Upscale, edit, translate and enhance videos',
  avatar: 'AI avatars and lip sync video generation',
  audio: 'Generate music, speech and sound effects',
  'video-agent': 'AI-powered video production assistant',
  zackd: 'Directed, multi-beat AI videos from a template and a short brief',
  microdrama: 'One story idea becomes a short drama',
  director: 'AI editor that cuts and directs your footage',
  timeline: 'Multi-track timeline for editing and rendering',
  smartchat: 'Edit a video by chatting with an AI agent, with a full timeline editor',
  workbench: 'Node-based workspace to chain generations together',
  viral: 'AI-powered viral video generation',
  personalizer: 'Personalize templates and assets with your data',
  'video-pages': 'Turn any video into a branded landing page with a CTA and lead form',
  'website-builder': 'Generate and publish a site from a prompt',
  'motion-director': 'Chat with an AI motion designer and refine scenes in the Motion Workbench',
  leadfinder: 'Find local businesses that need video',
  outreach: 'Record once, greet every contact by name and track who watched',
  recorder: 'Record your screen and camera, then share or edit the video',
  'find-my-brand': 'Read a business website and find its logo, photos and branding',
  render: 'Render, caption, dub and finish your videos with AI',
  library: 'Everything you have generated, in one place',
  'content-library': 'Browse and reuse your saved content',
  'smart-video-studio': 'Every model in one studio: pick a model or app, fill the form and generate',
  smartwarmupai: 'Email warmup, cold outreach, inbox, CRM and reply automations',
  smartreports: 'Audit a local business, scan a market, and export the report as Word, PowerPoint, Excel or video',
  agentsdr: 'AI sales development: leads, enrichment, email and LinkedIn outreach, AI CRM',
  smartsales: 'Rehearse sales calls out loud against an AI buyer, then get graded on your own scorecard',
  social: 'Plan, create, approve and publish social content in one workspace',
  'media-hub': 'Download videos and audio from links, with transcripts and AI tools',
});

function entry(id) {
  const slug = SLUG_BY_ROUTE[id] || null;
  const fallback = getStudioThumbnail(id) || getHeroThumbnail(id) || null;
  return {
    id,
    slug,
    name: STUDIO_ROUTES[id]?.label || id,
    description: DESCRIPTIONS[id] || '',
    image: getGuideOverview(slug) || fallback, // the guide screenshot, else the existing thumbnail
    fallback,                                    // used if the screenshot fails to load
    icon: getStudioIcon(id),
    href: `#/${id}`,
  };
}

/** The 40 studios in display order. */
export const STUDIO_DIRECTORY = Object.freeze(STUDIO_IDS.map(entry));

export const getStudio = (id) => STUDIO_DIRECTORY.find((s) => s.id === id) || null;
