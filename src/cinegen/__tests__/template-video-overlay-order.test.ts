// Overlays (text, lower thirds, ...) must stay ABOVE a Template videos clip in the export model: layers are drawn in array order and
// overlay tracks are emitted after the video tracks, so a template clip never hides an overlay placed on top of it.
import { describe, it, expect } from 'vitest';
import { createDefaultTimeline } from '@cinegen/lib/editor/timeline-operations';
import { placeTemplateVideo, templateVideoAsset } from '@cinegen/components/edit/template-video-placement';
import { exportClipsFromTimeline, exportTracksFromTimeline, exportTransitionsFromTimeline, buildExportState, exportItem } from '@cinegen/lib/editor/export-mapping';
// @ts-expect-error plain JS module (registers the overlay add-ons)
import '../../lib/editor/addons/index.js';
// @ts-expect-error plain JS module
import { timelineToComposition } from '../../lib/editor/remotion/timelineToComposition.js';

const clip = (aspectRatio: string, duration: number) => templateVideoAsset({ id: 'sd25:demo', title: 'Demo', videoSrc: 'https://x.test/clips/demo.webm', posterSrc: null, duration, aspectRatio });

describe.each([['landscape', '16:9', 12], ['portrait', '9:16', 12], ['long (>60s)', '16:9', 75]])('overlay over a %s template clip', (_n, ratio, secs) => {
  it('keeps the video layer first and every overlay layer after it', () => {
    const asset = clip(ratio as string, secs as number);
    const tl = placeTemplateVideo(createDefaultTimeline('t'), asset, 0);
    const clips = exportClipsFromTimeline(tl, [asset]);
    const overlays = [{ type: 'text', start: 1, end: 4, heading: 'Hello' }, { type: 'overlay-lower-third', start: 2, end: 6, name: 'Jane', title: 'CEO' }];
    const { state } = buildExportState({ clips, tracks: exportTracksFromTimeline(tl), transitions: exportTransitionsFromTimeline(tl), totalDuration: tl.duration, overlays } as never, exportItem);
    const model = timelineToComposition(state, { fps: 30, quality: '720p', aspect: ratio });
    const layers = model.layers as Array<{ kind: string; src?: string }>;
    const video = layers.findIndex((l) => l.kind === 'video' && l.src === asset.url);
    expect(video).toBeGreaterThanOrEqual(0);
    const others = layers.map((l, i) => ({ l, i })).filter(({ l }) => l.kind !== 'video');
    expect(others.map(({ l }) => l.kind)).toEqual(expect.arrayContaining(['title', 'overlay'])); // Smart Text + lower third both rendered
    for (const { i } of others) expect(i).toBeGreaterThan(video);
    expect(model.durationInSeconds).toBeGreaterThanOrEqual(secs as number);
    expect(model.width / model.height).toBeCloseTo(eval((ratio as string).replace(':', '/')), 1);
  });
});
