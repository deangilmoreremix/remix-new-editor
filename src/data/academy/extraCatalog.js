// Hand-written Academy additions. src/data/academy/catalog.js is generated from the upstream academy repo
// (scripts/gen-academy-catalog.mjs) and is overwritten on every regeneration, so anything added by hand lives here and
// is merged in by catalogMerged.js. The rich content (problem, concept, steps) is in lessons/16-timeline-editor.js.
//
// The Timeline Editor lesson sits in the AI Filmmaking track, right after "Assembling a Short Film", which is the
// lesson about editing. It has no markdown file, so it has no rawPath (the lesson page hides "Read full lesson").

export const TIMELINE_LESSON_ID = '02-ai-filmmaking::timeline-editor-feature-tour';

export const EXTRA_LESSONS = [
  {
    id: TIMELINE_LESSON_ID,
    trackSlug: '02-ai-filmmaking',
    // Between lesson 4 (Assembling a Short Film) and lesson 5, so the track's order stays readable.
    order: 4.5,
    title: 'Editing with the Timeline Editor',
    summary: 'A feature-by-feature tour of the Timeline Editor, with a short screen recording of each feature in use.',
    time: '~30 minutes',
    prerequisites: 'Assembling a Short Film',
    rawPath: '',
    relatedTemplateIds: [],
    relatedAssetIds: [],
  },
];

/** Where each extra lesson goes in its track's lessonIds: [lessonId, insert after this lessonId]. */
export const EXTRA_LESSON_PLACEMENT = [[TIMELINE_LESSON_ID, '02-ai-filmmaking::04-assembling-short-film']];
