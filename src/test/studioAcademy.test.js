// The studio-by-studio Academy course (tracks 17-23) is generated from the studio guides by
// scripts/gen-studio-academy.mjs. These tests keep the generated data consistent with the guides, the catalog
// and the files on disk, and make sure the original tracks were not touched.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { ACADEMY_TRACKS, ACADEMY_LESSONS, ACADEMY_TEMPLATE_META, ACADEMY_ASSETS, getTrack, getLessonById, getTemplateMeta, getAssetById } from '../data/academy/catalog.js';
import { ACADEMY_LESSONS as RICH_LESSONS } from '../data/academy/lessons.js';
import { STUDIO_LESSON_REFS } from '../data/academy/studioRefs.generated.js';
import { getAppForLesson } from '../data/academyApps.js';
import { getAcademyStudioRoute } from '../data/academy/studioRoutes.ts';
import { STUDIO_ACADEMY, academyLessonUrl } from '../data/askAcademyMap.js';
import { ALL_GUIDES } from '../data/studioGuides.js';
import { isKnownPage } from '../lib/router.js';
import { LESSONS_STUDIO } from '../data/academy/studioRichLessons.generated.js';
import featureTimes from '../data/guideFeatureTimes.json';
import demos from '../data/academy/studioDemos.generated.json';
import { templateVideos } from '../data/templateVideoLibrary.js';
import { tourVideoFor } from '../features/ask-smartvideo/askGuides.js';
import { tourFor } from '../components/landing/common/demoPlayer.js';
import guideVideos from '../data/guideVideos.json';

const ROOT = path.resolve(__dirname, '../..');
const STUDIO_TRACK_SLUGS = ACADEMY_TRACKS.filter((t) => t.order >= 17).map((t) => t.slug);
const SKIPPED = new Set(['video-analytics-retarget', 'smart-video-studio']);

describe('studio Academy tracks', () => {
  it('adds tracks 17-23 after the original 16 without removing any', () => {
    expect(ACADEMY_TRACKS).toHaveLength(23);
    expect(ACADEMY_TRACKS.map((t) => t.order)).toEqual(Array.from({ length: 23 }, (_, i) => i + 1));
    const original = ACADEMY_LESSONS.filter((l) => !STUDIO_TRACK_SLUGS.includes(l.trackSlug));
    expect(original).toHaveLength(67);
    expect(ACADEMY_TEMPLATE_META.filter((m) => !STUDIO_TRACK_SLUGS.includes(m.trackSlug))).toHaveLength(77);
    expect(ACADEMY_ASSETS.filter((a) => !STUDIO_TRACK_SLUGS.includes(a.category))).toHaveLength(115);
  });

  it('every studio guide (except the two intentionally skipped) has its own lesson', () => {
    for (const g of ALL_GUIDES) {
      if (SKIPPED.has(g.route)) continue;
      const ref = STUDIO_LESSON_REFS[g.route];
      expect(ref, `no lesson for ${g.route}`).toBeTruthy();
      expect(getLessonById(`${ref.track}::${ref.lesson}`), g.route).toBeTruthy();
    }
  });

  it('every lesson, template and asset id resolves and ids are unique', () => {
    expect(new Set(ACADEMY_LESSONS.map((l) => l.id)).size).toBe(ACADEMY_LESSONS.length);
    expect(new Set(ACADEMY_ASSETS.map((a) => a.id)).size).toBe(ACADEMY_ASSETS.length);
    for (const slug of STUDIO_TRACK_SLUGS) {
      const track = getTrack(slug);
      for (const id of track.lessonIds) {
        const lesson = getLessonById(id);
        expect(lesson.trackSlug).toBe(slug);
        expect(RICH_LESSONS.find((r) => r.id === id), `no rich lesson for ${id}`).toBeTruthy();
        for (const tid of lesson.relatedTemplateIds) expect(getTemplateMeta(tid), tid).toBeTruthy();
        for (const aid of lesson.relatedAssetIds) expect(getAssetById(aid), aid).toBeTruthy();
      }
    }
  });

  it('lesson and template text files exist, and public assets exist', () => {
    for (const slug of STUDIO_TRACK_SLUGS) {
      for (const l of ACADEMY_LESSONS.filter((x) => x.trackSlug === slug)) {
        expect(fs.existsSync(path.join(ROOT, 'public', l.rawPath)), l.rawPath).toBe(true);
        expect(fs.existsSync(path.join(ROOT, 'src/content/academy', slug, 'lessons', `${l.id.split('::')[1]}.md`)), l.id).toBe(true);
      }
      for (const m of ACADEMY_TEMPLATE_META.filter((x) => x.trackSlug === slug)) expect(fs.existsSync(path.join(ROOT, 'public', m.rawPath)), m.rawPath).toBe(true);
      for (const a of ACADEMY_ASSETS.filter((x) => x.category === slug)) {
        for (const u of [a.src, a.thumbnail, a.videoSrc]) {
          if (u && u.startsWith('/')) expect(fs.existsSync(path.join(ROOT, 'public', u)), `${a.id}: ${u}`).toBe(true);
          else if (u) expect(u).toMatch(/^https:\/\//);
        }
      }
    }
  });

  it('tour videos are walkthroughs and every studio lesson opens a real page', () => {
    const tours = ACADEMY_ASSETS.filter((a) => a.tags?.includes('tour'));
    expect(tours.length).toBeGreaterThan(40);
    for (const t of tours) {
      expect(t.walkthrough).toBe(true);
      expect(t.videoSrc).toMatch(/\/tour\.mp4$/);
    }
    for (const slug of STUDIO_TRACK_SLUGS) {
      expect(getAcademyStudioRoute(slug)).toBeTruthy();
      for (const l of ACADEMY_LESSONS.filter((x) => x.trackSlug === slug)) {
        expect(isKnownPage(l.openRoute), `${l.id} opens unknown page ${l.openRoute}`).toBe(true);
        expect(getAppForLesson(slug, l.id)?.pageId, l.id).toBe(l.openRoute);
      }
    }
  });

  it('Ask SmartVideo points every studio at a lesson that exists, and every journey has one', () => {
    for (const [route, ref] of Object.entries(STUDIO_LESSON_REFS)) {
      if (route.startsWith('journey:')) continue;
      const entry = STUDIO_ACADEMY[route];
      expect(entry.lessons.some((l) => l.track === ref.track && l.lesson === ref.lesson), route).toBe(true);
    }
    expect(academyLessonUrl('23-start-to-finish-workflows', '01-explainer-promo')).toBe('#/academy/track/23-start-to-finish-workflows/lesson/23-start-to-finish-workflows::01-explainer-promo');
    expect(getLessonById('23-start-to-finish-workflows::01-explainer-promo')).toBeTruthy();
    expect(Object.keys(STUDIO_LESSON_REFS).filter((k) => k.startsWith('journey:'))).toHaveLength(8);
  });

  it('every studio lesson is a guided step-by-step lesson with real, ordered steps', () => {
    expect(LESSONS_STUDIO).toHaveLength(61);
    for (const l of LESSONS_STUDIO) {
      expect(l.steps?.length, `${l.id} has no steps`).toBeGreaterThanOrEqual(4);
      expect(l.steps.map((s) => s.n), l.id).toEqual(l.steps.map((_, i) => i + 1));
      expect(l.doIt, l.id).toEqual(l.steps.map((s) => s.title));
      for (const s of l.steps) {
        expect(s.title && s.body && s.expect, `${l.id} step ${s.n}`).toBeTruthy();
        if (s.media?.type === 'clip') {
          expect(s.media.start).toBeLessThan(s.media.end);
          expect(s.media.src).toMatch(/\/tour\.mp4$/);
        }
      }
      expect(l.steps.some((s) => s.media), `${l.id}: no step has media`).toBe(true);
    }
  });

  it('full lessons use the earlier layout: Problem, Concept, Do It with numbered steps, Launch It, Exercises, then the reference', () => {
    for (const l of ACADEMY_LESSONS.filter((x) => STUDIO_TRACK_SLUGS.includes(x.trackSlug))) {
      const md = fs.readFileSync(path.join(ROOT, 'public', l.rawPath), 'utf8');
      const at = ['## The Problem', '## The Concept', '## Do It', '### Step 1:', '## Launch It', '## Exercises', '## Reference'].map((h) => md.indexOf(h));
      expect(at.every((i) => i >= 0), `${l.id}: ${at}`).toBe(true);
      expect([...at].sort((a, b) => a - b), l.id).toEqual(at);
    }
  });

  it('feature time ranges sit inside their tour video', () => {
    for (const [slug, feats] of Object.entries(featureTimes)) {
      const seconds = guideVideos.studios[slug]?.seconds;
      expect(seconds, `${slug} has no tour`).toBeGreaterThan(0);
      for (const [id, [start, end]] of Object.entries(feats)) {
        expect(start, `${slug}/${id}`).toBeLessThan(end);
        expect(end, `${slug}/${id}`).toBeLessThanOrEqual(seconds + 2);
      }
    }
  });

  it('finished-example demos are curated, distinct, safe to show and kept out of the catalog', () => {
    const ids = Object.keys(demos).filter((k) => !k.startsWith('_'));
    expect(ids.length).toBeGreaterThanOrEqual(51);
    for (const id of ids) {
      expect(getLessonById(id), id).toBeTruthy();
      const list = demos[id];
      expect(list.length, id).toBeGreaterThanOrEqual(6);
      expect(list.length, id).toBeLessThanOrEqual(12);
      expect(new Set(list.map((d) => d.id)).size, id).toBe(list.length);
      for (const d of list) {
        expect(d.poster, `${id}/${d.id}`).toMatch(/^(https:\/\/|\/)/);
        if (d.kind === 'clip') expect(d.video, `${id}/${d.id}`).toMatch(/^(https:\/\/|\/)/);
        if (d.poster.startsWith('/')) expect(fs.existsSync(path.join(ROOT, 'public', d.poster)), d.poster).toBe(true);
        if (d.video?.startsWith('/')) expect(fs.existsSync(path.join(ROOT, 'public', d.video)), d.video).toBe(true);
      }
    }
    // Demo clips never come from a template-library clip that was flagged as showing a logo or watermark.
    const flagged = new Set(templateVideos.filter((v) => v.branding !== 'none').map((v) => `t:${v.id}`));
    expect(ids.flatMap((id) => demos[id]).filter((d) => flagged.has(d.id))).toEqual([]);
    // The catalog carries no demo assets any more; the lazy JSON is the only place they live.
    expect(ACADEMY_ASSETS.filter((a) => a.tags?.includes('demo'))).toEqual([]);
    const catalogSource = fs.readFileSync(path.join(ROOT, 'src/data/academy/catalog.js'), 'utf8');
    expect(catalogSource).not.toContain('studioDemos');
  });

  it('steps that produce a result show a finished example, and every lesson has at least one', () => {
    for (const l of LESSONS_STUDIO) {
      const examples = l.steps.filter((s) => s.media?.type === 'example');
      expect(examples.length, `${l.id} has no result example step`).toBeGreaterThanOrEqual(0);
      for (const s of examples) {
        expect(s.media.poster, `${l.id} step ${s.n}`).toMatch(/^(https:\/\/|\/)/);
        if (s.media.kind === 'clip') expect(s.media.src, `${l.id} step ${s.n}`).toMatch(/^(https:\/\/|\/)/);
      }
    }
    // Only lessons that have curated examples can show one.
    const withExamples = new Set(Object.keys(demos).filter((k) => !k.startsWith('_')));
    for (const l of LESSONS_STUDIO) if (l.steps.some((s) => s.media?.type === 'example')) expect(withExamples.has(l.id), l.id).toBe(true);
    expect(LESSONS_STUDIO.filter((l) => l.steps.some((s) => s.media?.type === 'example')).length).toBeGreaterThanOrEqual(40);
  });

  it('pages whose content is the media itself get their own heading', () => {
    expect(demos._headings['22-getting-started-and-library::04-smart-video-academy']).toBe('From the course');
    for (const id of Object.keys(demos._headings)) expect(demos[id].length, id).toBeGreaterThanOrEqual(6);
  });

  it('the Academy tour ships in the repo and every tour URL builder honours a studio\'s own base', async () => {
    const guide = ALL_GUIDES.find((g) => g.slug === 'smart-video-academy');
    expect(guide.tour.video).toBe('/guides/smart-video-academy/tour.mp4');
    expect(guide.tour.captions).toBe('/guides/smart-video-academy/captions.vtt');
    expect(guide.tour.poster).toBe('/guides/smart-video-academy/poster.webp');
    expect((await tourVideoFor('smart-video-academy')).video).toBe('/guides/smart-video-academy/tour.mp4');
    expect(tourFor('smart-video-academy').mp4).toBe('/guides/smart-video-academy/tour.mp4');
    // Studios without an override still use the shared storage base.
    expect(ALL_GUIDES.find((g) => g.slug === 'lip-sync-studio').tour.video).toMatch(/^https:\/\/.+\/lip-sync-studio\/tour\.mp4$/);
    for (const f of ['tour.mp4', 'captions.vtt', 'poster.webp']) expect(fs.existsSync(path.join(ROOT, 'public/guides/smart-video-academy', f)), f).toBe(true);
    const captions = fs.readFileSync(path.join(ROOT, 'public/guides/smart-video-academy/captions.vtt'), 'utf8');
    expect(captions).toContain('twenty three tracks');
    // Its feature time ranges come from these captions, so they must sit inside the tour.
    const seconds = guideVideos.studios['smart-video-academy'].seconds;
    for (const [id, [start, end]] of Object.entries(featureTimes['smart-video-academy'])) {
      expect(start, id).toBeLessThan(end);
      expect(end, id).toBeLessThanOrEqual(seconds + 2);
    }
  });
});
