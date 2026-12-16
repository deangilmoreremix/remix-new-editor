// @vitest-environment node
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  ACADEMY_TRACKS,
  ACADEMY_LESSONS,
  ACADEMY_ASSETS,
  getTrack,
  getLessonById,
  getAssetById,
  getAssetsForLesson,
} from '../catalogExtended.js';
import * as base from '../catalogMerged.js'; // the layer under catalogExtended: catalog.js plus the Timeline Editor lesson
import { STUDIO_TOURS_SLUG, STUDIO_TOURS_LESSONS, STUDIO_TOURS_TRACK } from '../studioTours.js';
import { PERSONALIZATION_TOUR } from '../../personalizationTour.js';
import { getAppForLesson, getTrackAppName } from '../../academyApps.js';

const PUBLIC = path.resolve(process.cwd(), 'public');

describe('Academy Studio Tours track', () => {
  it('adds one track and five lessons without changing the generated catalog', () => {
    expect(ACADEMY_TRACKS).toHaveLength(base.ACADEMY_TRACKS.length + 1);
    expect(ACADEMY_LESSONS).toHaveLength(base.ACADEMY_LESSONS.length + 5);
    expect(getTrack(STUDIO_TOURS_SLUG)).toBe(STUDIO_TOURS_TRACK);
    expect(base.ACADEMY_TRACKS.some((t) => t.slug === STUDIO_TOURS_SLUG)).toBe(false);
    expect(ACADEMY_TRACKS.at(-1).slug).toBe('16-studio-tours');
  });

  it('still resolves every existing lesson and asset', () => {
    for (const l of base.ACADEMY_LESSONS) expect(getLessonById(l.id)).toBe(l);
    for (const a of base.ACADEMY_ASSETS) expect(getAssetById(a.id)).toBe(a);
  });

  it('has ordered lessons whose ids the track lists', () => {
    expect(STUDIO_TOURS_TRACK.lessonIds).toEqual(STUDIO_TOURS_LESSONS.map((l) => l.id));
    STUDIO_TOURS_LESSONS.forEach((l, i) => {
      expect(l.order).toBe(i + 1);
      expect(l.trackSlug).toBe(STUDIO_TOURS_SLUG);
      expect(l.id).toMatch(/^16-studio-tours::0[1-5]-/);
      expect(getLessonById(l.id)).toBe(l);
    });
  });

  it('has a written lesson file for every lesson, and the two copies are identical', () => {
    for (const l of STUDIO_TOURS_LESSONS) {
      const served = path.join(PUBLIC, l.rawPath.replace(/^\//, ''));
      expect(fs.existsSync(served), l.rawPath).toBe(true);
      const text = fs.readFileSync(served, 'utf8');
      expect(text.startsWith('# '), l.rawPath).toBe(true);
      expect(text.length, l.rawPath).toBeGreaterThan(1500);
      // src/content is what the Ask index reads; public/ is what the Academy page fetches.
      const authored = path.resolve(process.cwd(), 'src/content/academy', STUDIO_TOURS_SLUG, 'lessons', path.basename(served));
      expect(fs.readFileSync(authored, 'utf8'), l.rawPath).toBe(text);
    }
  });

  it('shows every tour video exactly once across the lessons, with the full tour in lesson 1', () => {
    const ids = STUDIO_TOURS_LESSONS.flatMap((l) => l.relatedAssetIds);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(1 + PERSONALIZATION_TOUR.chapters.length);
    expect(STUDIO_TOURS_LESSONS[0].relatedAssetIds[0]).toBe('16-studio-tours::full-tour');
    for (const c of PERSONALIZATION_TOUR.chapters) expect(ids, c.key).toContain(`16-studio-tours::${c.key}`);
  });

  it('gives every asset a playable video, a poster, a lesson and an explanation', () => {
    for (const l of STUDIO_TOURS_LESSONS) {
      for (const id of l.relatedAssetIds) {
        const a = getAssetById(id);
        expect(a, id).toBeTruthy();
        expect(a.type).toBe('video');
        expect(a.lesson).toBe(l.id);
        expect(a.description.length).toBeGreaterThan(40);
        for (const url of [a.videoSrc, a.src, a.thumbnail]) expect(fs.existsSync(path.join(PUBLIC, url)), url).toBe(true);
      }
      expect(getAssetsForLesson(l.id).map((a) => a.id)).toEqual(l.relatedAssetIds);
    }
    expect(ACADEMY_ASSETS).toHaveLength(base.ACADEMY_ASSETS.length + 14);
  });

  it('opens the studio each lesson explains', () => {
    expect(getTrackAppName(STUDIO_TOURS_SLUG)).toBe('Personalization Studios');
    const pages = STUDIO_TOURS_LESSONS.map((l) => getAppForLesson(STUDIO_TOURS_SLUG, l.id)?.pageId);
    expect(pages).toEqual(['leadfinder', 'find-my-brand', 'personalizer', 'personalizer', 'personalizer']);
  });
});
