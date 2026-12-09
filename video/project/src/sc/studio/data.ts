// Per-studio content for the 15 landing-page studio reels.
// Steps are the repo's own annotated guide screenshots (public/guides/<dir>/<file>.webp), masked and 2x-upscaled
// into public/studio/<id>/<file>.png by scripts/mask-guides.py. Results are 5 s AI-made clips from public/academy, copied to public/results/.
export type Step = { file: string; label: string };
export type StudioDef = { id: string; dir: string; name: string; steps: Step[]; results: string[] };

const S = (file: string, label: string): Step => ({ file, label });

export const STUDIOS: StudioDef[] = [
  { id: 'video', dir: 'video-studio', name: 'Video Studio', results: ['astronaut-clip', 'astronaut-intro-clip'], steps: [
    S('overview', 'Open the studio'), S('text-to-video', 'Describe the video'), S('motion-and-style-panel', 'Motion and style'), S('keyframes-start-end', 'Start and end frames'), S('references', 'Add references'), S('extend-upscale-to-4k', 'Extend and upscale'), S('result-actions', 'Result actions')] },
  { id: 'image', dir: 'image-studio', name: 'Image Studio', results: ['perfume-motion', 'coffee-motion'], steps: [
    S('overview', 'Open the studio'), S('text-to-image', 'Describe the image'), S('aspect-ratio-and-resolution', 'Aspect ratio and size'), S('advanced-panel', 'Advanced options'), S('image-to-image-reference-images', 'Reference images'), S('tools-panel-quick-starters-and-prompt-enhancer', 'Prompt enhancer'), S('result-canvas-history-and-publish', 'Result and history')] },
  { id: 'cinema', dir: 'cinema-studio', name: 'Cinema Studio', results: ['camera-motion-matrix-motion', 'astronaut-intro-clip'], steps: [
    S('overview', 'Open the studio'), S('cinema-prompt-builder', 'Build the prompt'), S('camera-and-lens-controls', 'Camera and lens'), S('camera-movement', 'Camera movement'), S('film-look', 'Film look'), S('start-frame-and-end-frame', 'Start and end frame'), S('result-screen', 'Result')] },
  { id: 'director', dir: 'director', name: 'Director', results: ['batch-suite-clip', 'agency-pitch-clip'], steps: [
    S('overview', 'Open the studio'), S('command-box-ai-chat', 'Type a command'), S('ai-agents-panel', 'Pick an agent'), S('quick-actions', 'Quick actions'), S('browse-b-roll-from-pexels', 'Browse b-roll'), S('processing-panel-and-cancel', 'Processing'), S('result-panel', 'Result')] },
  { id: 'storyboard', dir: 'storyboard-studio', name: 'Storyboard', results: ['storyboard-anim-clip', 'living-room-staging-motion'], steps: [
    S('overview', 'Open the studio'), S('describe-and-generate-a-storyboard', 'Describe the story'), S('frame-cards', 'Frame cards'), S('generate-all-frames-retry-failed', 'Generate all frames'), S('compare-frames', 'Compare frames'), S('send-to-video-studio-and-animate', 'Send to Video Studio'), S('save-load-and-export', 'Save and export')] },
  { id: 'edit', dir: 'edit-studio', name: 'Edit Studio', results: ['headshot-transformation-motion', 'linen-shirt-motion'], steps: [
    S('overview', 'Open the studio'), S('remove-background', 'Remove background'), S('remove-object', 'Remove object'), S('change-dress', 'Change dress'), S('enhance-skin', 'Enhance skin'), S('extend-image', 'Extend image'), S('upscale-inside-edit-studio', 'Upscale')] },
  { id: 'character', dir: 'character-studio', name: 'Character Studio', results: ['emma-clip', 'emma-cafe-motion'], steps: [
    S('overview', 'Open the studio'), S('character-description', 'Describe the character'), S('reference-face', 'Reference face'), S('expression-presets', 'Expression presets'), S('personalize', 'Personalize'), S('saved-characters', 'Saved characters'), S('result-card', 'Result')] },
  { id: 'influencer', dir: 'ai-influencer', name: 'AI Influencer', results: ['avatar-sponsor-clip', 'gripmount-hook-clip'], steps: [
    S('overview', 'Open the studio'), S('your-photo-reference-upload', 'Upload your photo'), S('visual-attributes-face-body-style-tabs', 'Visual attributes'), S('style-preset', 'Style preset'), S('additional-instructions', 'Extra instructions'), S('output-format', 'Output format'), S('result-preview-and-save', 'Preview and save')] },
  { id: 'avatar', dir: 'avatar-studio', name: 'Avatar Studio', results: ['avatar-studio-clip', 'avatar-agency-suite-clip'], steps: [
    S('overview', 'Open the studio'), S('source-video-image-upload', 'Upload the source'), S('prompt-optional', 'Prompt (optional)'), S('audio-for-lip-sync', 'Audio for lip sync'), S('native-audio-toggle', 'Native audio'), S('advanced-options', 'Advanced options'), S('result-actions', 'Result actions')] },
  { id: 'lipsync', dir: 'lip-sync-studio', name: 'Lip Sync Studio', results: ['dubbing-studio-clip', 'voice-studio-clip'], steps: [
    S('overview', 'Open the studio'), S('portrait-image-mode', 'Portrait image mode'), S('video-mode', 'Video mode'), S('optional-prompt', 'Optional prompt'), S('resolution-picker', 'Resolution'), S('pending-job-recovery-and-history', 'Job history'), S('result-actions', 'Result actions')] },
  { id: 'aivfx', dir: 'ai-vfx-studio', name: 'AI VFX', results: ['thumbnail-motion-clip', 'focus-loop-clip'], steps: [
    S('overview', 'Open the studio'), S('image-input-upload-or-url', 'Add an image'), S('ai-effects-tab', 'AI effects'), S('vfx-tab', 'VFX'), S('motion-controls-tab', 'Motion controls'), S('prompt-box', 'Prompt'), S('results-grid', 'Results')] },
  { id: 'effects', dir: 'effects-studio', name: 'Effects Studio', results: ['future-technology-stock-motion', 'merch-design-vector-motion'], steps: [
    S('overview', 'Open the studio'), S('image-effects-tab', 'Image effects'), S('video-effects-tab', 'Video effects'), S('motion-controls-tab', 'Motion controls'), S('motion-graphics-vibe-motion-mode', 'Motion graphics'), S('compare', 'Compare'), S('result-actions', 'Result actions')] },
  { id: 'workbench', dir: 'workbench', name: 'Workbench', results: ['fashion-lookbook-loop', 'stock-catalog-motion'], steps: [
    S('overview', 'Open the editor'), S('library-media-motion-sound-themes', 'Media library'), S('upload-from-computer', 'Upload'), S('add-your-generations', 'Add your generations'), S('timeline', 'Timeline'), S('properties-inspector', 'Properties'), S('edit-with-ai-chat', 'Edit with AI chat'), S('export-video', 'Export')] },
  { id: 'templates', dir: 'templates', name: 'Templates', results: ['merch-design-motion', 'vintage-botanical-mug-motion'], steps: [
    S('overview', 'Open the library'), S('template-categories-standard', 'Categories'), S('industry-niche-templates', 'Industry templates'), S('advanced-controls', 'Advanced controls'), S('ai-enhancer', 'AI enhancer'), S('output-tabs', 'Output')] },
  { id: 'videoagent', dir: 'video-agent', name: 'Video Agent', results: ['vibe-coding-workspace-motion', 'bedroom-staging-motion'], steps: [
    S('overview', 'Open the agent'), S('describe-your-animation', 'Describe your animation'), S('attach-reference-images', 'Attach references'), S('settings-duration-and-fps', 'Duration and fps'), S('follow-up-chat-tune-your-animation', 'Tune with chat'), S('render-and-download', 'Render and download'), S('auto-save-to-library', 'Saved to library')] },
];
import { STUDIOS2 } from './data2';
export const ALL_STUDIOS = [...STUDIOS, ...STUDIOS2];
export const studioById = (id: string) => ALL_STUDIOS.find((s) => s.id === id)!;
