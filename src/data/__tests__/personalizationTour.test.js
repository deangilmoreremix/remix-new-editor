// @vitest-environment node
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  PERSONALIZATION_TOUR,
  PERSONALIZATION_GUIDE_SLUGS,
  personalizationVideos,
  formatTourDuration,
} from '../personalizationTour.js';
import GUIDE_INDEX from '../studioGuideIndex.json';

const PUBLIC = path.resolve(process.cwd(), 'public');
const onDisk = (url) => path.join(PUBLIC, url.replace(/^\//, ''));

describe('personalization tour data', () => {
  it('has the full tour and 13 uniquely keyed, ordered chapters', () => {
    const { chapters } = PERSONALIZATION_TOUR;
    expect(chapters).toHaveLength(13);
    expect(new Set(chapters.map((c) => c.key)).size).toBe(13);
    expect(chapters.map((c) => c.order)).toEqual(Array.from({ length: 13 }, (_, i) => i + 1));
    expect(personalizationVideos()).toHaveLength(14);
    expect(personalizationVideos()[0].key).toBe('full-tour');
  });

  it('gives every video a title, an explanation and a positive length', () => {
    for (const v of personalizationVideos()) {
      expect(v.title.length).toBeGreaterThan(3);
      expect(v.summary.length).toBeGreaterThan(40);
      expect(v.seconds).toBeGreaterThan(0);
    }
  });

  it('formats lengths as m:ss', () => {
    expect(formatTourDuration(262)).toBe('4:22');
    expect(formatTourDuration(5)).toBe('0:05');
  });

  it('only names guides that exist', () => {
    const slugs = new Set(GUIDE_INDEX.flatMap((c) => c.guides.map((g) => g.slug)));
    for (const slug of PERSONALIZATION_GUIDE_SLUGS) expect(slugs.has(slug), slug).toBe(true);
    for (const v of personalizationVideos()) for (const slug of v.guideSlugs) expect(slugs.has(slug), `${v.key}: ${slug}`).toBe(true);
  });
});

describe('personalization tour files', () => {
  it('has every video, poster and the captions file under public/', () => {
    const files = [PERSONALIZATION_TOUR.full.mp4, PERSONALIZATION_TOUR.full.poster, PERSONALIZATION_TOUR.full.captions];
    for (const c of PERSONALIZATION_TOUR.chapters) files.push(c.mp4, c.poster);
    for (const url of files) {
      expect(fs.existsSync(onDisk(url)), url).toBe(true);
      expect(fs.statSync(onDisk(url)).size, url).toBeGreaterThan(1000);
    }
  });

  it('narrates the full tour and leaves the clips silent', () => {
    expect(fs.readFileSync(onDisk(PERSONALIZATION_TOUR.full.mp4)).includes('mp4a')).toBe(true);
    for (const c of PERSONALIZATION_TOUR.chapters) expect(fs.readFileSync(onDisk(c.mp4)).includes('mp4a'), c.key).toBe(false);
  });

  it('keeps every voiceover line inside its chapter and the captions in step with it', () => {
    const { lines } = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'scripts/personalization-tour/narration.json'), 'utf8'));
    const keys = new Set(PERSONALIZATION_TOUR.chapters.map((c) => c.key));
    const vtt = fs.readFileSync(onDisk(PERSONALIZATION_TOUR.full.captions), 'utf8');
    for (const l of lines) {
      expect(keys.has(l.chapter), l.key).toBe(true);
      expect(l.text.split(/\s+/).length, l.key).toBeLessThanOrEqual(l.maxWords);
    }
    // Lines that have been recorded are captioned with their spoken text.
    for (const key of ['entry', 'find-by-location', 'scrape-website', 'review-assets', 'advanced', 'choose-video', 'preview-edit', 'approve-render-done', 'paid-options', 'result']) {
      expect(vtt.includes(lines.find((l) => l.key === key).text), key).toBe(true);
    }
  });

  it('keeps the whole set small enough to live in the repo', () => {
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((sum, e) => {
      const p = path.join(dir, e.name);
      return sum + (e.isDirectory() ? walk(p) : fs.statSync(p).size);
    }, 0);
    expect(walk(onDisk(PERSONALIZATION_TOUR.base))).toBeLessThan(12 * 1024 * 1024);
  });

  it('has captions that run in order across the whole tour', () => {
    const vtt = fs.readFileSync(onDisk(PERSONALIZATION_TOUR.full.captions), 'utf8');
    expect(vtt.startsWith('WEBVTT')).toBe(true);
    const cues = vtt.split(/\n\n/).slice(1).filter(Boolean);
    // One cue per chapter, plus a second cue where a chapter has a spoken line near its end (approve-render).
    expect(cues.length).toBeGreaterThanOrEqual(13);
    const secs = (t) => { const [h, m, s2] = t.split(':'); return Number(h) * 3600 + Number(m) * 60 + Number(s2); };
    let prevEnd = 0;
    for (const cue of cues) {
      const [from, to] = cue.split('\n')[0].split(' --> ').map(secs);
      expect(from).toBeGreaterThanOrEqual(prevEnd - 0.01);
      expect(to).toBeGreaterThan(from);
      prevEnd = to;
    }
    expect(prevEnd).toBeLessThanOrEqual(PERSONALIZATION_TOUR.full.seconds + 1);
  });
});
