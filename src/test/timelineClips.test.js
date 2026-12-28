// The Timeline Editor demo clips (src/data/timelineClips.json) are used by the landing page, the guide page, the Academy,
// Ask SmartVideo and the in-app help. These tests keep every one of those links pointing at something real.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import manifest from '../data/timelineClips.json';
import timelineKb from '../data/askKb/timeline.json';
import { buildGuides, slugify } from '../data/studioGuides.core.js';
import { allClips, clipById, clipsForStudio, clipsForFeature, clipsForText, clipsForQuestion, TIMELINE_STUDIO_SLUG } from '../lib/timelineClips.js';
import { HELP, HELP_CLIPS } from '../cinegen/lib/help/help-content.ts';

const PUBLIC = path.resolve(__dirname, '../../public');

describe('timeline clip manifest', () => {
  it('has unique ids and the fields every surface needs', () => {
    const ids = manifest.clips.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of manifest.clips) {
      expect(c.title, c.id).toBeTruthy();
      expect(c.summary, c.id).toBeTruthy();
      expect(c.keywords.length, c.id).toBeGreaterThan(0);
      expect(c.seconds, c.id).toBeGreaterThan(0);
    }
  });

  it('points every clip at a video and poster that exist in public/', () => {
    for (const c of manifest.clips) {
      expect(fs.existsSync(path.join(PUBLIC, manifest.base, c.file)), `${c.id} video`).toBe(true);
      expect(fs.existsSync(path.join(PUBLIC, manifest.base, c.poster)), `${c.id} poster`).toBe(true);
    }
  });

  it('ships the landing page hover-preview loop', () => {
    expect(fs.existsSync(path.join(PUBLIC, manifest.base, 'timeline-editor-preview.mp4'))).toBe(true);
  });

  it('only lists feature ids that exist in the Timeline Editor guide', () => {
    const guide = buildGuides({ timeline: timelineKb }, {}, {}, null, null, null, manifest).find((g) => g.slug === TIMELINE_STUDIO_SLUG);
    expect(guide).toBeTruthy();
    const featureIds = new Set(guide.features.map((f) => f.id));
    for (const c of manifest.clips) for (const id of c.featureIds) expect(featureIds.has(id), `${c.id} -> ${id}`).toBe(true);
  });

  it('attaches the clips to the guide and to each of its features', () => {
    const guide = buildGuides({ timeline: timelineKb }, {}, {}, null, null, null, manifest).find((g) => g.slug === TIMELINE_STUDIO_SLUG);
    expect(guide.clips).toHaveLength(manifest.clips.length);
    const lower = guide.features.find((f) => f.id === 'lower-thirds');
    expect(lower.clips.map((c) => c.id)).toEqual(['lower-thirds']);
    expect(lower.clips[0].video).toBe('/timeline-demo/lower-thirds.mp4');
    // Studios without clips are untouched.
    const other = buildGuides({ timeline: timelineKb }, {}, {}, null, null, null, { ...manifest, studio: 'something-else' }).find((g) => g.slug === TIMELINE_STUDIO_SLUG);
    expect(other.clips).toEqual([]);
  });

  it('has a guide feature for every headline clip (lower thirds, lead generator, list builder, captions)', () => {
    const names = new Set(timelineKb.featureExplanations.map((f) => slugify(f.feature)));
    for (const id of ['lower-thirds', 'lead-generator', 'list-builder', 'captions']) expect(names.has(id), id).toBe(true);
  });
});

describe('timeline clip helpers', () => {
  it('looks clips up by id, studio and feature', () => {
    expect(clipById('lead-generator').video).toBe('/timeline-demo/lead-generator.mp4');
    expect(clipById('nope')).toBeNull();
    expect(clipsForStudio('timeline-editor')).toHaveLength(allClips().length);
    expect(clipsForStudio('image-studio')).toEqual([]);
    expect(clipsForFeature('fill-gap').map((c) => c.id)).toEqual(['editing-tools-and-ai']);
  });

  it('matches a question to the right clips, best first', () => {
    expect(clipsForText('How do I add a lower third to my video?')[0].id).toBe('lower-thirds');
    expect(clipsForText('how do I collect emails with a lead form')[0].id).toBe('lead-generator');
    expect(clipsForText('can I gate the video behind an email list builder')[0].id).toBe('list-builder');
    expect(clipsForText('how do I add captions from an srt file')[0].id).toBe('clip-properties');
    expect(clipsForText('what is the weather like')).toEqual([]);
    expect(clipsForText('')).toEqual([]);
  });
});

describe('the clips stay inside the Timeline Editor', () => {
  it('shows clips in the Timeline Editor, or when the question or a cited source is about it', () => {
    expect(clipsForQuestion('how do I add a lower third?', [], 'timeline')[0].id).toBe('lower-thirds');
    expect(clipsForQuestion('how do I add a lower third in the timeline?', [], 'image-studio')[0].id).toBe('lower-thirds');
    expect(clipsForQuestion('how do I export?', [{ title: 'Timeline Editor — Export tab', studioId: 'timeline' }], 'video')[0].id).toBe('export-and-publish');
  });

  it('never shows them for the same words asked in another studio', () => {
    for (const q of ['how do I export my video?', 'how do I add an email to my list?', 'how do I add captions?', 'what format is the output?']) {
      expect(clipsForQuestion(q, [], 'image'), q).toEqual([]);
      expect(clipsForQuestion(q, [{ title: 'Image Studio', studioId: 'image' }], 'video'), q).toEqual([]);
      expect(clipsForQuestion(q, [], undefined), q).toEqual([]);
    }
  });

  it('only attaches clips to the Timeline Editor guide', () => {
    const kb = { timeline: timelineKb, image: { id: 'image', name: 'Image Studio', route: 'image', featureExplanations: [{ feature: 'Export', explanation: 'x' }] } };
    const guides = buildGuides(kb, {}, {}, null, null, null, manifest);
    for (const g of guides) {
      if (g.slug === TIMELINE_STUDIO_SLUG) continue;
      expect(g.clips, g.slug).toEqual([]);
      for (const f of g.features) expect(f.clips, `${g.slug}/${f.id}`).toEqual([]);
    }
  });
});

describe('in-app help clips', () => {
  it('only points help cards at real clips and real help entries', () => {
    for (const [label, clipId] of Object.entries(HELP_CLIPS)) {
      expect(HELP[label], `help entry "${label}"`).toBeTruthy();
      expect(clipById(clipId), `clip "${clipId}" for "${label}"`).toBeTruthy();
      expect(HELP[label].video).toBe(clipId);
    }
  });

  it('reaches every demo clip from some help card, so all of them are shown in the editor', () => {
    const used = new Set(Object.values(HELP_CLIPS));
    for (const c of manifest.clips) expect(used.has(c.id), `no help card shows "${c.id}"`).toBe(true);
  });


  it('shows the Analytics and Publish/Leads/Alerts clips on the Video Analytics & Retarget guide page, and every file exists', async () => {
    const kb = (await import('../data/askKb/video-analytics-retarget.json')).default;
    const { renderGuideHtml } = await import('../components/guides/renderGuide.js');
    const ids = manifest.pages['video-analytics-retarget'];
    expect(ids).toEqual(['analytics-views', 'analytics-overview', 'analytics-engagement', 'analytics-heatmaps', 'analytics-demo-videos', 'publish-share-leads', 'publish-social', 'publish-contacts', 'publish-email', 'leads-table', 'personal-links', 'alert-preferences']);
    for (const id of ids) {
      const c = manifest.clips.find((x) => x.id === id);
      expect(c, id).toBeTruthy();
      expect(fs.existsSync(path.join(PUBLIC, manifest.base, c.file)), `${id} video`).toBe(true);
      expect(fs.existsSync(path.join(PUBLIC, manifest.base, c.poster)), `${id} poster`).toBe(true);
    }
    const guide = buildGuides({ 'video-analytics-retarget': kb }, {}, {}, null, null, null, manifest).find((g) => g.slug === 'video-analytics-retarget');
    expect(guide.clips.map((c) => c.id)).toEqual(ids);
    expect(guide.clipsSubset).toBe(true);
    const html = renderGuideHtml(guide, 1);
    for (const id of ids) expect(html).toContain(`/timeline-demo/${id}.mp4`);
    expect(html).toContain('preload="none"');
    expect(html).not.toMatch(/autoplay/i);
    // All twelve were measured with ffprobe to carry an audio track, so the voice-over wording is true.
    expect(html).toContain(`${ids.length} short screen recordings with a voice-over`);
    // The Timeline Editor guide keeps all of its clips and its own wording.
    const tl = buildGuides({ timeline: timelineKb }, {}, {}, null, null, null, manifest).find((g) => g.slug === TIMELINE_STUDIO_SLUG);
    expect(tl.clipsSubset).toBe(false);
  });
});
