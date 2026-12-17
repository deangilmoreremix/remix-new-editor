import { describe, it, expect } from 'vitest';
import { websiteSegments, renderGen } from '../speechModes.js';
import { planBusinessCues } from '../speechBusinessCues.js';

const shot = { key: 'screenshot:abc', kind: 'screenshot', name: 'Website screenshot', imageUrl: 'https://shots.example/acme.png', sourceUrl: 'https://acme.example/', method: 'site-shot', phrase: 'our website' };
const words = 'Take a look at our website'.split(' ').map((w, i) => ({ word: w, startSec: 0.2 + i * 0.4, endSec: 0.5 + i * 0.4 }));

describe('website screenshot as an approved fact', () => {
  it('is only spoken about once the person ticked it, with its own short line and provenance', () => {
    expect(websiteSegments([shot], [], {}).segments).toEqual([]);
    const { segments } = websiteSegments([shot], [shot.key], {});
    expect(segments).toHaveLength(1);
    expect(segments[0].text).toBe(renderGen({ type: 'screenshot', args: {} }));
    expect(segments[0].provenance).toEqual([{ key: shot.key, kind: 'screenshot', sourceUrl: 'https://acme.example/', method: 'site-shot' }]);
  });
  it('is placed on the picture slot at the spoken words "our website", with the page address kept', () => {
    const layers = [{ id: 'productImage', kind: 'productImage', visible: true }, { id: 'serviceImage', kind: 'serviceImage', visible: true }];
    const r = planBusinessCues({ facts: [shot], approved: [shot.key], layers, timing: { source: 'transcribed', verified: true, words }, fps: 30, totalFrames: 600 });
    expect(r.cues).toHaveLength(1);
    expect(r.cues[0]).toMatchObject({ kind: 'screenshot', layerId: 'productImage', apply: { imageUrl: shot.imageUrl }, provenance: { sourceUrl: 'https://acme.example/', method: 'site-shot' } });
    expect(r.cues[0].startSec).toBeGreaterThan(1.0); // "our website" comes after "take a look at"
    // a layer an earlier line of the same Add already uses is not taken again
    const next = planBusinessCues({ facts: [shot], approved: [shot.key], layers, takenLayers: ['productImage'], timing: { source: 'transcribed', verified: true, words }, fps: 30, totalFrames: 600 });
    expect(next.cues[0].layerId).toBe('serviceImage');
  });
});
