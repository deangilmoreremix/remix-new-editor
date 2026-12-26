/**
 * Hybrid / Full on this repo's REAL `createBulkGenerate`, `buildFactoryProjects` and `createBulkRenderQueue`, behind the bridge runner
 * with a verified token. Only the provider (a counting fake, no network) and the browser renderer (fake exporter) are stand-ins.
 * This is the one test file besides engine.integration.test.ts whose import prefix differs per repo.
 */
import { describe, expect, it } from 'vitest';
import { createBulkRenderQueue } from '../../../../src/features/personalization/shared/personalization/bulkRenderQueue';
import { buildFactoryProjects } from '../../../../src/features/personalization/shared/personalization/bulkVideoFactory';
import { createBulkGenerate, type ApprovedGeneration, type GenerationProvider, type ModelCatalogLike } from '../../../../src/features/personalization/shared/personalization/bulkGeneration';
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
  settings: { layout: 'standard', layers: [], brandColors: { primary: '#111111', accent: '#222222', text: '#ffffff' }, aspectRatio: '16:9', width: 1920, height: 1080, fps: 30, durationInFrames: 150, s: 0 },
} as unknown as PreviewInputProps;
const catalog: ModelCatalogLike = { find: (id, kind) => (kind === 'image' && id === 'img-model' ? { id, inputs: { prompt: {}, aspect_ratio: { enum: ['16:9'] } } } : null) };
const hybrid: ApprovedGeneration = { kind: 'image', model: 'img-model', prompt: 'A bright storefront', target: 'productUrl', unitCostUsd: 0.25 };
const full: ApprovedGeneration = { kind: 'image', model: 'img-model', prompt: 'Product photo for {businessName}', target: 'productUrl', unitCostUsd: 0.25 };
const SPEND = { approved: true as const, maxJobs: 4, maxSpendUsd: 1 };

async function rig(opts: { approved: () => ApprovedGeneration | null; provider?: GenerationProvider | null; withGenerate?: boolean }) {
  const keys = await edKeys();
  const posted: BridgeMessage[] = [];
  const providerCalls: string[] = [];
  const rendered: Array<{ name: string; product: string | null }> = [];
  const provider: GenerationProvider | null = opts.provider === undefined
    ? async (r) => { providerCalls.push(r.prompt); return { url: `https://cdn.example.com/gen/${providerCalls.length}.png` }; }
    : opts.provider;
  const host = createRenderBridgeHost<PreviewInputProps>({
    verifier: createHostVerifier({ apps: { smartvid: { origins: [POSTMILL], key: keys.verify } } }),
    issueToken: async () => ({ token: 'unused', expiresAt: Date.now() + 1000, spend: SPEND }),
    masters: [{ id: 'm1', label: 'Master' }],
    resolveMaster: async () => master,
    buildProjects: (id, m, rows, map) => buildFactoryProjects(id, m, rows, map as never),
    reshapeAspect: (p, aspect) => ({ ...p, settings: settingsForAspect(p.settings, aspect) }),
    createQueue: (o) => createBulkRenderQueue({ ...o, sleep: async () => {} }),
    exportVideo: async ({ inputProps }): Promise<ExportResultLike> => {
      rendered.push({ name: inputProps.brand.businessName, product: inputProps.brand.productUrl ?? null });
      return { ok: true, blob: new Blob(['v'], { type: 'video/mp4' }), mimeType: 'video/mp4', extension: 'mp4', warning: null };
    },
    createObjectUrl: () => 'blob:https://smartvid.app/x',
    generate: opts.withGenerate === false ? undefined : createBulkGenerate({ getApproved: opts.approved, catalog, provider }),
    postTo: (_s, m) => { posted.push(m); },
  });
  const send = async (type: 'start-batch', payload: ReturnType<typeof startPayload>, token: string) => host.handleEvent({ origin: POSTMILL, data: envelope(type, payload, { token }), source: {} });
  const token = (paid: boolean) => signBridgeToken(keys.sign, claims(paid ? { scope: ['render', 'generate'], spend: SPEND } : {}));
  const rowsWith = (n: number, extra: Record<string, string> = {}) => Array.from({ length: n }, (_, i) => ({ businessName: `Biz ${i + 1}`, ...extra }));
  return { host, posted, providerCalls, rendered, send, token, rowsWith };
}
const payloadOf = (mode: 'free' | 'hybrid' | 'full', rows: Array<Record<string, string>>) => startPayload({ masterId: 'm1', mode, rows, fieldMap: { businessName: 'businessName' } });
const errorsOf = (posted: BridgeMessage[]) => posted.filter((m) => m.type === 'error').map((m) => (m.payload as { code: string }).code);

describe('Bulk Create paid modes on the real factory, queue and ledger', () => {
  it('Free: the provider is never reached, even with a generation hook, a spend claim and an approved request', async () => {
    const r = await rig({ approved: () => hybrid });
    await r.send('start-batch', payloadOf('free', r.rowsWith(3)), await r.token(true));
    await r.host.whenIdle();
    expect(r.providerCalls).toEqual([]);
    expect(r.rendered.map((x) => x.name)).toEqual(['Biz 1', 'Biz 2', 'Biz 3']);
    expect(r.rendered.every((x) => x.product === null)).toBe(true);
  });

  it('Hybrid: one provider call, one asset reused by every row, rows rendered one at a time', async () => {
    const r = await rig({ approved: () => hybrid });
    await r.send('start-batch', payloadOf('hybrid', r.rowsWith(3)), await r.token(true));
    await r.host.whenIdle();
    expect(r.providerCalls).toEqual(['A bright storefront']);
    expect(r.rendered.map((x) => x.product)).toEqual(Array(3).fill('https://cdn.example.com/gen/1.png'));
    expect(r.posted.filter((m) => m.type === 'row-done' && (m.payload as { status: string }).status === 'done')).toHaveLength(3);
  });

  it('Full: one call per row from that row text, limited to the approved jobs', async () => {
    const r = await rig({ approved: () => full });
    await r.send('start-batch', payloadOf('full', r.rowsWith(4)), await r.token(true));
    await r.host.whenIdle();
    expect(r.providerCalls).toEqual(['Product photo for Biz 1', 'Product photo for Biz 2', 'Product photo for Biz 3', 'Product photo for Biz 4']);
    expect(r.rendered.map((x) => x.product)).toEqual([1, 2, 3, 4].map((n) => `https://cdn.example.com/gen/${n}.png`));
  });

  it('Full over the approved jobs: refused before any provider call or render, and the dialog is told why', async () => {
    const r = await rig({ approved: () => full });
    await r.send('start-batch', payloadOf('full', r.rowsWith(5)), await r.token(true));
    await r.host.whenIdle();
    expect(r.providerCalls).toEqual([]);
    expect(r.rendered).toEqual([]);
    expect(errorsOf(r.posted)).toEqual(['generation-failed']);
    const error = r.posted.find((m) => m.type === 'error')!.payload as { message: string };
    expect(error.message).toMatch(/5 generation requests exceed the approved maximum of 4/);
    expect(r.posted.at(-1)).toMatchObject({ type: 'progress', payload: { state: 'finished' } });
  });

  it('Full over the approved spend: refused with the estimate, nothing sent', async () => {
    const r = await rig({ approved: () => ({ ...full, unitCostUsd: 0.5 }) });
    await r.send('start-batch', payloadOf('full', r.rowsWith(3)), await r.token(true));
    expect(r.providerCalls).toEqual([]);
    expect((r.posted.find((m) => m.type === 'error')!.payload as { message: string }).message).toMatch(/Estimated cost 1\.50 exceeds the approved maximum of 1\.00/);
  });

  it('a provider failure stops everything: later rows are not generated, nothing renders, no free fallback', async () => {
    let n = 0;
    const r = await rig({ approved: () => full, provider: async () => { if (++n === 2) throw new Error('provider said no'); return { url: 'https://cdn.example.com/gen/ok.png' }; } });
    await r.send('start-batch', payloadOf('full', r.rowsWith(4)), await r.token(true));
    await r.host.whenIdle();
    expect(n).toBe(2);
    expect(r.rendered).toEqual([]);
    expect(errorsOf(r.posted)).toEqual(['generation-failed']);
  });

  it('no approved request in SmartVideo: refused, no call', async () => {
    const r = await rig({ approved: () => null });
    await r.send('start-batch', payloadOf('hybrid', r.rowsWith(2)), await r.token(true));
    expect(r.providerCalls).toEqual([]);
    expect(errorsOf(r.posted)).toEqual(['generation-failed']);
  });

  it('no spend claim in the token: refused before the hook is reached', async () => {
    const r = await rig({ approved: () => hybrid });
    await r.send('start-batch', payloadOf('hybrid', r.rowsWith(2)), await r.token(false));
    expect(r.providerCalls).toEqual([]);
    expect(errorsOf(r.posted)).toEqual(['spend-not-authorized']);
  });

  it('a row that brings its own asset keeps it and costs nothing', async () => {
    const r = await rig({ approved: () => full });
    const rows = [{ businessName: 'Own', productUrl: 'https://cdn.example.com/own.png' }, { businessName: 'Needs one' }];
    await r.send('start-batch', startPayload({ masterId: 'm1', mode: 'full', rows, fieldMap: { businessName: 'businessName', productUrl: 'productUrl' } }), await r.token(true));
    await r.host.whenIdle();
    expect(r.providerCalls).toEqual(['Product photo for Needs one']);
    expect(r.rendered).toEqual([{ name: 'Own', product: 'https://cdn.example.com/own.png' }, { name: 'Needs one', product: 'https://cdn.example.com/gen/1.png' }]);
  });
});
