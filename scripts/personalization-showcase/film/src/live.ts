import lengths from './clip-lengths.json';
import { APP } from './theme';
// Where each recording is entered and what the camera frames: [start second, left, top] of a window two thirds of the screen wide,
// so the interface is readable and the clip's own caption stays out of frame. A "film:scene" entry wins over a plain one.
type Cue = [number, number, number];
const CUES: Record<string, Cue> = {
  'website-discovery': [18, 0, 0.2], 'demo-gallery': [APP === 'go' ? 11 : 9, 0.02, 0.26], 'hero:layer-editor': [9.7, 0, 0.18], 'layer-editor': [5.5, 0, 0.18],
  'find-local-business': [11, 0, 0.15], 'found-content-tabs': [3.5, 0.24, 0.26], 'recommended-videos': [4, 0, 0.2], 'motion-templates': [3.5, 0, 0.2],
  'prepare-from-website': [3, 0, 0.17], 'business-details': [4.5, 0, 0.26], 'brand-colors': [8, 0, 0.26], layouts: [4, 0, 0.26],
  'spoken-lines': [6, 0, 0.26], 'transcript-variables': [6, 0, 0.22], 'batch-personalization': [9, 0, 0.24], 'dub-languages': [10, 0, 0.22],
  'suggest-wording': [2.5, 0, 0.22], 'caption-studio': [7.5, 0.02, 0.02], 'animation-library': [5, 0, 0.26], 'recommended-designs': [2, 0, 0.24],
  'opening-closing-scenes': [5, 0, 0.26], timeline: [10, 0, 0.26], 'image-styles': [9.5, 0, 0.1], 'audio-mix': [6.5, 0, 0.18],
  'layout-check': [3.5, 0, 0.26], 'video-shapes': [17.5, 0, 0.2], 'export-settings': [5, 0, 0.24], 'approve-render': [APP === 'go' ? 5 : 12.5, 0, 0.26],
};
export const cue = (film: string, scene: string, seconds: number): Cue => {
  const [t, x, y] = CUES[`${film}:${scene}`] ?? CUES[scene];
  const len = (lengths as Record<string, Record<string, number>>)[APP][scene];
  return [Math.max(0, Math.min(t, len - seconds - 0.1)), x, y];
};
