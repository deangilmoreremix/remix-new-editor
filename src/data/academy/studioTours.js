// Academy track 24 (slug 16-studio-tours): Studio Tours.
//
// Hand-written (src/data/academy/catalog.js is generated and is not edited). catalogExtended.js merges this track,
// its lessons and its video assets into the Academy's catalog.
//
// Five lessons walk through the Personalization modal, from a business website to a finished personalized video.
// Each lesson is a short written explanation (markdown, public/academy/16-studio-tours/raw/lessons/) with its
// videos on the See tab. The videos and their one-line explanations come from src/data/personalizationTour.js, the
// same file the landing page and the feature guides use, so they always agree.

import { PERSONALIZATION_TOUR } from '../personalizationTour.js';

export const STUDIO_TOURS_SLUG = '16-studio-tours';

const RAW = `/academy/${STUDIO_TOURS_SLUG}/raw/lessons`;
const lessonId = (file) => `${STUDIO_TOURS_SLUG}::${file}`;
const assetId = (key) => `${STUDIO_TOURS_SLUG}::${key}`;

/** Lessons in order. `chapters` are the tour chapters that lesson covers; lesson 1 also carries the full tour. */
const LESSON_DEFS = [
  {
    file: '01-find-your-business',
    title: 'Find your business',
    summary: 'Open the Personalization modal and tell it who the video is for: search by name and location, or paste a website and let SmartVideo pull its real logo, photos and details.',
    time: '~6 minutes',
    chapters: ['entry', 'find-by-location', 'scrape-website'],
    withFullTour: true,
  },
  {
    file: '02-review-what-was-found',
    title: 'Review what was found',
    summary: 'Check the business details and images the scan found, choose what to bring in, save the business, and see what Advanced Editing gives you.',
    time: '~6 minutes',
    chapters: ['review-assets', 'advanced'],
  },
  {
    file: '03-choose-a-video-and-personalize',
    title: 'Choose a video and personalize it',
    summary: 'Pick the video to personalize, then set the headline, tagline, offer, call to action, phone and look so it carries the business\'s own branding.',
    time: '~6 minutes',
    chapters: ['choose-video', 'personalize'],
  },
  {
    file: '04-preview-edit-and-format',
    title: 'Preview, edit and set the format',
    summary: 'Compare before and after, try layouts and animated designs, fine-tune layers in the editor, and choose the shape, frame rate and length.',
    time: '~7 minutes',
    chapters: ['preview-edit', 'editor', 'format'],
  },
  {
    file: '05-approve-and-render',
    title: 'Approve, render and share',
    summary: 'Approve the personalization, render the finished video in your browser at no cost, and learn which AI upgrades use credits.',
    time: '~5 minutes',
    chapters: ['approve-render', 'paid-options', 'result'],
  },
];

const chapterByKey = new Map(PERSONALIZATION_TOUR.chapters.map((c) => [c.key, c]));

function toAsset(video, lesson) {
  return {
    id: assetId(video.key),
    title: video.title,
    type: 'video',
    category: STUDIO_TOURS_SLUG,
    src: video.poster,
    thumbnail: video.poster,
    lesson,
    description: video.summary,
    tags: [STUDIO_TOURS_SLUG, lesson],
    videoSrc: video.mp4,
  };
}

const lessonsWithAssets = LESSON_DEFS.map((def, i) => {
  const id = lessonId(def.file);
  const assets = [];
  if (def.withFullTour) {
    const { full } = PERSONALIZATION_TOUR;
    assets.push(toAsset({ ...full, key: 'full-tour' }, id));
  }
  for (const key of def.chapters) {
    const chapter = chapterByKey.get(key);
    if (!chapter) throw new Error(`studioTours: unknown tour chapter "${key}"`);
    assets.push(toAsset(chapter, id));
  }
  return {
    lesson: {
      id,
      trackSlug: STUDIO_TOURS_SLUG,
      order: i + 1,
      title: def.title,
      summary: def.summary,
      time: def.time,
      prerequisites: 'None',
      rawPath: `${RAW}/${def.file}.md`,
      relatedTemplateIds: [],
      relatedAssetIds: assets.map((a) => a.id),
    },
    assets,
  };
});

export const STUDIO_TOURS_LESSONS = lessonsWithAssets.map((x) => x.lesson);
export const STUDIO_TOURS_ASSETS = lessonsWithAssets.flatMap((x) => x.assets);

export const STUDIO_TOURS_TRACK = {
  slug: STUDIO_TOURS_SLUG,
  title: 'Studio Tours',
  summary: 'Watch and learn the Personalization modal, step by step: from a business website to a finished personalized video.',
  order: 24, // develop uses 16-23 (Studio Guides and the studio-by-studio course), so the tours come after them
  lessonIds: STUDIO_TOURS_LESSONS.map((l) => l.id),
  templateIds: [],
  assetIds: STUDIO_TOURS_ASSETS.map((a) => a.id),
};
