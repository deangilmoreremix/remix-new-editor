/**
 * Runs the bridge host on this repo's REAL `createBulkRenderQueue` and `buildFactoryProjects` (only the browser renderer is
 * faked: `exportPersonalizedVideo` needs a real browser). This is the one test file whose import prefix differs per repo.
 */
import { describe, expect, it } from 'vitest';
import { createBulkRenderQueue } from '../../../../src/features/personalization/shared/personalization/bulkRenderQueue';
import { buildFactoryProjects } from '../../../../src/features/personalization/shared/personalization/bulkVideoFactory';
import { settingsForAspect } from '../../../../src/features/personalization/shared/personalization/exportAllAspects';
import type { PreviewInputProps } from '../../../../src/features/personalization/shared/personalization/preview/types';
import { createRenderBridgeHost, type ExportResultLike } from '../src/runner';
import { createHostVerifier } from '../src/verifier';
import { signBridgeToken } from '../src/token';
import type { BridgeMessage } from '../src/protocol';
import { POSTMILL, claims, edKeys, envelope, startPayload } from './helpers';

const master = {
  videoUrl: 'https://cdn.example.com/master.mp4', isImageSource: false, audioUrl: null,
  brand: { businessName: 'Master Co', headline: 'Master headline', offer: '', cta: '', phone: '', website: '', contactExtra: '' },
  settings: { layout: 'standard', layers: [], brandColors: { primary: '#111111', accent: '#222222', text: '#ffffff' }, aspectRatio: '16:9', width: 1920, height: 1080, fps: 30, durationInFrames: 150, showEndCard: false },
} as unknown as PreviewInputProps;

describe('bridge host on the real bulk queue and factory', () => {
  it('renders sequentially, dedupes and reports invalid rows, reshapes aspects, retries only failures', async () => {
    const keys = await edKeys();
    const posted: BridgeMessage[] = [];
    const seen: Array<{ name: string; aspect: string }> = [];
    let live = 0, peak = 0, failOnce = 'Bravo';
    const host = createRenderBridgeHost<PreviewInputProps>({
      verifier: createHostVerifier({ apps: { smartvid: { origins: [POSTMILL], key: keys.verify } } }),
      issueToken: async () => ({ token: 'unused', expiresAt: Date.now() + 1000 }),
      masters: [{ id: 'm1', label: 'Master' }],
      resolveMaster: async () => master,
      buildProjects: (id, m, rows, map) => buildFactoryProjects(id, m, rows, map as never),
      reshapeAspect: (p, aspect) => ({ ...p, settings: settingsForAspect(p.settings, aspect) }),
      createQueue: (o) => createBulkRenderQueue({ ...o, sleep: async () => {} }),
      exportVideo: async ({ inputProps }): Promise<ExportResultLike> => {
        live++; peak = Math.max(peak, live);
        await new Promise((r) => setTimeout(r, 1));
        live--;
        const name = inputProps.brand.businessName;
        seen.push({ name, aspect: inputProps.settings.aspectRatio });
        if (name === failOnce) { failOnce = ''; return { ok: false, reason: 'render-failed', error: 'encoder crashed' }; }
        return { ok: true, blob: new Blob(['v'], { type: 'video/mp4' }), mimeType: 'video/mp4', extension: 'mp4', warning: null };
      },
      createObjectUrl: () => 'blob:https://smartvid.app/x',
      postTo: (_s, m) => { posted.push(m); },
    });
    const tok = () => signBridgeToken(keys.sign, claims({}));
    const data = [
      { businessName: 'Alpha', headline: 'A', logoUrl: 'https://cdn.example.com/a.png' },
      { businessName: 'Bravo', headline: 'B' },
      { businessName: 'Alpha', headline: 'A', logoUrl: 'https://cdn.example.com/a.png' },
      { businessName: '', headline: 'nameless' },
      { businessName: 'Charlie', headline: 'C', primaryColor: 'red' },
    ];
    const fieldMap = { businessName: 'businessName', headline: 'headline', logoUrl: 'logoUrl', primaryColor: 'primaryColor' } as const;
    await host.handleEvent({ origin: POSTMILL, source: {}, data: envelope('start-batch', startPayload({ masterId: 'm1', rows: data, fieldMap: { ...fieldMap }, aspectRatios: ['16:9', '9:16'] }), { token: await tok() }) });
    await host.whenIdle();

    expect(peak).toBe(1);
    expect(seen).toEqual([{ name: 'Alpha', aspect: '16:9' }, { name: 'Alpha', aspect: '9:16' }, { name: 'Bravo', aspect: '16:9' }, { name: 'Bravo', aspect: '9:16' }]);
    const done = posted.filter((m): m is Extract<BridgeMessage, { type: 'row-done' }> => m.type === 'row-done').map((m) => m.payload);
    expect(done.filter((d) => d.status === 'invalid').map((d) => d.rowIndex).sort()).toEqual([2, 3, 4]); // duplicate, nameless, bad colour
    expect(done.filter((d) => d.status === 'done').map((d) => `${d.rowIndex}:${d.aspect}`)).toEqual(['0:16:9', '0:9:16', '1:9:16']);
    expect(done.filter((d) => d.status === 'failed').map((d) => `${d.rowIndex}:${d.aspect}:${d.error}`)).toEqual(['1:16:9:encoder crashed']);
    const last = posted.filter((m) => m.type === 'progress').at(-1) as Extract<BridgeMessage, { type: 'progress' }>;
    expect(last.payload).toMatchObject({ state: 'finished', counts: { rows: 5, ready: 2, invalid: 2, duplicates: 1, rendered: 3, failed: 1 } });

    await host.handleEvent({ origin: POSTMILL, source: {}, data: envelope('retry-row', { rowIndex: 1, aspect: '16:9' }, { token: await tok() }) });
    await host.whenIdle();
    expect(seen.slice(4)).toEqual([{ name: 'Bravo', aspect: '16:9' }]); // only that row, nothing already finished
    const retried = posted.filter((m) => m.type === 'row-done').at(-1) as Extract<BridgeMessage, { type: 'row-done' }>;
    expect(retried.payload).toMatchObject({ rowIndex: 1, aspect: '16:9', status: 'done' });
  });
});
