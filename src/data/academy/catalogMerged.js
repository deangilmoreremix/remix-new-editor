// The Academy catalog as the app uses it: the generated catalog (catalog.js) plus the hand-written additions
// (extraCatalog.js). Import from here, not from catalog.js, so regenerating the catalog never drops an added lesson.
import * as generated from './catalog.js';
import { EXTRA_LESSONS, EXTRA_LESSON_PLACEMENT } from './extraCatalog.js';

// Each extra lesson goes right after the lesson it follows (the pages list lessons in this order), not at the end.
export const ACADEMY_LESSONS = (() => {
  const list = [...generated.ACADEMY_LESSONS];
  for (const [id, after] of EXTRA_LESSON_PLACEMENT) {
    const lesson = EXTRA_LESSONS.find((l) => l.id === id);
    if (!lesson || list.some((l) => l.id === id)) continue;
    const at = list.findIndex((l) => l.id === after);
    list.splice(at === -1 ? list.length : at + 1, 0, lesson);
  }
  return list;
})();

export const ACADEMY_TRACKS = generated.ACADEMY_TRACKS.map((t) => {
  const ids = [...t.lessonIds];
  for (const [id, after] of EXTRA_LESSON_PLACEMENT) {
    const lesson = EXTRA_LESSONS.find((l) => l.id === id);
    if (!lesson || lesson.trackSlug !== t.slug || ids.includes(id)) continue;
    const at = ids.indexOf(after);
    ids.splice(at === -1 ? ids.length : at + 1, 0, id);
  }
  return ids.length === t.lessonIds.length ? t : { ...t, lessonIds: ids };
});

export const ACADEMY_TEMPLATE_META = generated.ACADEMY_TEMPLATE_META;
export const ACADEMY_ASSETS = generated.ACADEMY_ASSETS;

export const getTrack = (slug) => ACADEMY_TRACKS.find((t) => t.slug === slug);
export const getLessonById = (id) => ACADEMY_LESSONS.find((l) => l.id === id);
export const getTemplateMeta = generated.getTemplateMeta;
export const getAssetById = generated.getAssetById;
export const getAssetsForLesson = generated.getAssetsForLesson;
export const getAssetsForTemplate = generated.getAssetsForTemplate;
