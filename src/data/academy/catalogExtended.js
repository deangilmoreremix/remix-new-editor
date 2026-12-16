// The Academy catalog the Academy page reads: the generated catalog (catalog.js, never edited by hand) plus the
// hand-written "Studio Tours" track (studioTours.js). Same exports and the same lookups as catalog.js, so a consumer
// switches by changing one import path. The landing page's Academy showcase still reads the generated catalog.
import * as base from './catalogMerged.js'; // catalog.js plus the hand-written Timeline Editor lesson
import { STUDIO_TOURS_TRACK, STUDIO_TOURS_LESSONS, STUDIO_TOURS_ASSETS } from './studioTours.js';

export const ACADEMY_TRACKS = [...base.ACADEMY_TRACKS, STUDIO_TOURS_TRACK];
export const ACADEMY_LESSONS = [...base.ACADEMY_LESSONS, ...STUDIO_TOURS_LESSONS];
export const ACADEMY_TEMPLATE_META = base.ACADEMY_TEMPLATE_META;
export const ACADEMY_ASSETS = [...base.ACADEMY_ASSETS, ...STUDIO_TOURS_ASSETS];

export function getTrack(slug) {
  return ACADEMY_TRACKS.find((t) => t.slug === slug);
}
export function getLessonById(id) {
  return ACADEMY_LESSONS.find((l) => l.id === id);
}
export function getTemplateMeta(id) {
  return base.getTemplateMeta(id);
}
export function getAssetById(id) {
  return ACADEMY_ASSETS.find((a) => a.id === id);
}
export function getAssetsForLesson(lessonId) {
  return ACADEMY_ASSETS.filter((a) => a.lesson === lessonId || a.tags.includes(lessonId));
}
export function getAssetsForTemplate(templateId) {
  return base.getAssetsForTemplate(templateId);
}
