// Curated goal -> studio guide slugs for the landing "pick your outcome" section.
// Every slug must exist in src/data/studioGuideIndex.json (checked by a unit test).
export const STUDIO_GOALS = [
  { id: 'product-video', title: 'Sell a product with video', promise: 'Studio photos, motion and on-brand campaigns from one product shot.',
    slugs: ['product-shot-studio', 'photo-studio', 'animate-studio', 'campaign-studio'] },
  { id: 'ai-influencer', title: 'Build an AI influencer', promise: 'A consistent face and voice you can put in every post.',
    slugs: ['ai-influencer', 'character-studio', 'avatar-studio', 'image-studio'] },
  { id: 'direct-film', title: 'Direct a film from an idea', promise: 'Plan scenes, set the camera, add effects and render.',
    slugs: ['storyboard-studio', 'cinema-studio', 'motion-director', 'ai-vfx-studio'] },
  { id: 'fix-upscale', title: 'Fix, clean up and upscale', promise: 'Sharpen images, remove objects and watermarks, enhance video.',
    slugs: ['upscale-suite', 'edit-studio', 'video-tools', 'video-watermark-remover'] },
  { id: 'voice-personal', title: 'Talk to camera, at scale', promise: 'Lip sync, voiceover and personalized videos for every contact.',
    slugs: ['lip-sync-studio', 'audio-studio', 'recorder', 'video-outreach'] },
  { id: 'outreach', title: 'Find leads and automate outreach', promise: 'Find prospects, warm up inboxes, publish pages and schedule posts.',
    slugs: ['lead-finder', 'smartwarmupai', 'video-pages', 'smart-video-scheduler'] },
];
