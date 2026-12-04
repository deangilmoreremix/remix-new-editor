// @vitest-environment jsdom
// The Timeline Editor Academy lesson (src/data/academy/extraCatalog.js) must survive catalog regeneration, show up in
// its track, open from its address, and show every demo clip with its explanation.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { initRouter, navigate } from '../lib/router.js';
import { ACADEMY_TRACKS, ACADEMY_LESSONS, getLessonById } from '../data/academy/catalogMerged.js';
import * as generated from '../data/academy/catalog.js';
import { ACADEMY_LESSONS as RICH } from '../data/academy/lessons.js';
import { TIMELINE_LESSON_ID } from '../data/academy/extraCatalog.js';
import { STUDIO_ACADEMY, academyLessonUrl } from '../data/askAcademyMap.js';
import { allClips } from '../lib/timelineClips.js';

const TRACK = '02-ai-filmmaking';

describe('Timeline Editor lesson in the merged catalog', () => {
  it('is added without touching the generated catalog', () => {
    expect(generated.ACADEMY_LESSONS.some((l) => l.id === TIMELINE_LESSON_ID)).toBe(false);
    expect(getLessonById(TIMELINE_LESSON_ID).trackSlug).toBe(TRACK);
    expect(ACADEMY_LESSONS.length).toBe(generated.ACADEMY_LESSONS.length + 1);
  });

  it('sits right after "Assembling a Short Film" in track 02 and nowhere else', () => {
    const track = ACADEMY_TRACKS.find((t) => t.slug === TRACK);
    const ids = track.lessonIds;
    expect(ids[ids.indexOf(`${TRACK}::04-assembling-short-film`) + 1]).toBe(TIMELINE_LESSON_ID);
    expect(ids.filter((x) => x === TIMELINE_LESSON_ID)).toHaveLength(1);
    for (const t of ACADEMY_TRACKS) if (t.slug !== TRACK) expect(t.lessonIds).not.toContain(TIMELINE_LESSON_ID);
    // The other tracks and the generated track array are unchanged.
    expect(generated.ACADEMY_TRACKS.find((t) => t.slug === TRACK).lessonIds).not.toContain(TIMELINE_LESSON_ID);
  });

  it('is listed right after "Assembling a Short Film" (pages list lessons in catalog order)', () => {
    const ids = ACADEMY_LESSONS.map((l) => l.id);
    expect(ids[ids.indexOf(`${TRACK}::04-assembling-short-film`) + 1]).toBe(TIMELINE_LESSON_ID);
    expect(ids[ids.indexOf(TIMELINE_LESSON_ID) + 1]).toBe(`${TRACK}::05-selling-short-films`);
  });

  it('has the rich content the lesson page calls .map on (every list non-empty)', () => {
    const rich = RICH.find((l) => l.id === TIMELINE_LESSON_ID);
    expect(rich).toBeTruthy();
    expect(rich.problem.length).toBeGreaterThan(40);
    for (const k of ['concept', 'doIt', 'launchIt', 'exercises']) expect(rich[k].length, k).toBeGreaterThan(0);
    const lesson = getLessonById(TIMELINE_LESSON_ID);
    expect(Array.isArray(lesson.relatedTemplateIds) && Array.isArray(lesson.relatedAssetIds)).toBe(true);
    expect(lesson.rawPath).toBe('');
  });

  it('is the first Academy suggestion for the Timeline Editor, and its link resolves', () => {
    const first = STUDIO_ACADEMY.timeline.lessons[0];
    expect(academyLessonUrl(first.track, first.lesson)).toBe(`#/academy/track/${TRACK}/lesson/${TIMELINE_LESSON_ID}`);
    expect(getLessonById(`${first.track}::${first.lesson}`)).toBeTruthy();
  });
});

describe('Timeline Editor lesson page', () => {
  let area;
  beforeEach(() => {
    area = document.createElement('div');
    document.body.innerHTML = '';
    document.body.appendChild(area);
    initRouter(area, () => {});
  });

  it('opens from its address and shows the lesson', async () => {
    await navigate(`academy/track/${TRACK}/lesson/${TIMELINE_LESSON_ID}`);
    await vi.waitFor(() => expect(area.textContent).toContain('Editing with the Timeline Editor'));
    expect(area.textContent).toContain('The problem');
    // No markdown file to fetch, so no "Read full lesson" button.
    expect(area.textContent).not.toContain('Read full lesson');
  });

  it('lists the lesson in its track', async () => {
    await navigate(`academy/track/${TRACK}`);
    await vi.waitFor(() => expect(area.textContent).toContain('Editing with the Timeline Editor'));
  });

  it('shows one section per demo clip, each with a video, in the See tab', async () => {
    await navigate(`academy/track/${TRACK}/lesson/${TIMELINE_LESSON_ID}`);
    await vi.waitFor(() => expect(area.textContent).toContain('Editing with the Timeline Editor'));
    [...area.querySelectorAll('button')].find((b) => b.textContent.trim() === 'See').click();
    const clips = allClips();
    await vi.waitFor(() => expect(area.querySelector('[data-testid="lesson-clips"]')).toBeTruthy());
    for (const c of clips) {
      const section = area.querySelector(`[data-testid="lesson-clip-${c.id}"]`);
      expect(section, c.id).toBeTruthy();
      expect(section.querySelector('video').getAttribute('src')).toBe(c.video);
      expect(section.textContent).toContain(c.title);
      // A clip that covers guide features shows their explanations; one that covers none shows its summary only.
      if (c.featureIds.length) expect(section.textContent, `${c.id} explanation`).toContain('Why use it');
      else expect(section.textContent).toContain(c.summary);
    }
  });
});
