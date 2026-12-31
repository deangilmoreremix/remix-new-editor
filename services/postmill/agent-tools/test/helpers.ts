import { vi } from 'vitest';
import { buildSmartVideoTools } from '../registry';
import { createInMemoryApprovalStore } from '../approvals';
import type { SmartVideoToolDeps } from '../ports';
import type { SpendAuthorization } from '../types';

export const ORG = 'org_1';
export const USER = 'user_1';
export const NOW = Date.parse('2026-06-01T12:00:00.000Z');

/** A request context in the shape Mastra passes tools: `requestContext.get/set`. */
export function ctx(opts: { mode?: string; scopes?: string[]; org?: string; user?: string; extra?: Record<string, string>; omit?: Array<'organization' | 'user' | 'access'> } = {}) {
  const m = new Map<string, string>();
  if (!opts.omit?.includes('organization')) m.set('organization', JSON.stringify({ id: opts.org ?? ORG }));
  if (!opts.omit?.includes('user')) m.set('user', JSON.stringify({ id: opts.user ?? USER }));
  if (!opts.omit?.includes('access')) m.set('access', JSON.stringify({ mode: opts.mode ?? 'user', scopes: opts.scopes }));
  for (const [k, v] of Object.entries(opts.extra ?? {})) m.set(k, v);
  return { requestContext: { get: (k: string) => m.get(k), set: (k: string, v: string) => void m.set(k, v) }, _m: m };
}

export const identityCreateTool = ((d: any) => d) as any;

// Loosely typed on purpose: tests swap any port for a mock and read mock state back.
export function makeDeps(over: Partial<SmartVideoToolDeps> = {}): any {
  const approvals = createInMemoryApprovalStore(() => NOW);
  const http = { request: vi.fn(async (_r: any) => ({ status: 200, body: {} as unknown })) };
  const factoryProject = (i: number) => ({ id: `m1:${i}`, idempotencyKey: `k${i}`, rowIndex: i, label: `Biz ${i}`, ready: true, duplicateOf: null, issues: [], inputProps: { n: i } });
  const base = {
    http,
    smartvideoFor: vi.fn((_a: any) => http),
    projects: {
      buildFactoryProjects: vi.fn((_id: string, _m: any, rows: any[]) => ({ projects: rows.map((_r, i) => factoryProject(i)), counts: { rows: rows.length, ready: rows.length, invalid: 0, duplicates: 0 } })),
      getMaster: vi.fn(async () => ({ master: true })),
      saveFactoryProjects: vi.fn(async (_a: any, _m: string, ps: any[]) => ({ savedIds: ps.map((p) => p.id) })),
      existingProjectIds: vi.fn(async (_a: any, ids: string[]) => ids.filter((i) => i !== 'missing')),
    },
    postmill: {
      createDraft: vi.fn(async () => ({ draftId: 'draft_1' })),
      createCampaign: vi.fn(async (_a: any, r: any) => ({ id: 'camp_1', name: r.name })),
      addPlanningEntry: vi.fn(async () => ({ entryId: 'entry_1' })),
      getDraft: vi.fn(async (_a: any, id: string) => (id === 'draft_1' ? { id, caption: 'Spring sale', videoUrl: 'https://cdn.example.com/v.mp4', status: 'draft' } : null)),
    },
    muapi: {
      plan: vi.fn(async (..._a: any[]): Promise<any> => ({ planHash: PLAN_HASH, costUsd: 0.5 as number | null, blockers: [] as string[] })),
      generate: vi.fn(async (..._a: any[]) => ({ jobId: 'job_1', state: 'submitted' as const })),
      planBatch: vi.fn(async (_a: any, r: any): Promise<any> => ({ planHash: PLAN_HASH, mode: r.mode, rowCount: r.rowKeys.length, jobCount: r.mode === 'hybrid' ? 1 : r.rowKeys.length, totalUsd: 0.5 * (r.mode === 'hybrid' ? 1 : r.rowKeys.length) as number | null, unknownModels: [] as string[], warnings: [] as string[], blockers: [] as string[] })),
      jobStatus: vi.fn(async (_a: any, id: string): Promise<any> => (id === 'job_1' ? { jobId: 'job_1', status: 'succeeded', outputUrls: ['https://cdn.muapi.example/out/a.mp4?X-Amz-Signature=SECRET&token=abc#frag'], estimatedUsd: 0.5, updatedAt: '2026-06-01T12:00:00.000Z' } : null)),
      listAccounts: vi.fn(async (_a: any) => [{ id: 'acc_1', platform: 'instagram', name: 'Acme', usable: true }]),
    },
    entitlements: { check: vi.fn(async () => ({ allowed: true })) },
    approvals: approvals as SmartVideoToolDeps['approvals'] & typeof approvals,
    now: (() => NOW) as () => number,
  };
  // `over` may replace or remove any port; the mock types of `base` are kept so tests can call mockResolvedValue etc.
  return { ...base, ...(over as object) };
}
export type TestDeps = any;

export const tools = (deps: TestDeps, createTool?: unknown) => buildSmartVideoTools({ ...(deps as any), ...(createTool ? { createTool: createTool as any } : {}) });

const iso = (ms: number) => new Date(ms).toISOString();
export const PLAN_HASH = 'plan_hash_0123456789';
export const spendAuth = (o: Partial<SpendAuthorization> = {}): SpendAuthorization => ({
  maxSpendUsd: 1, maxJobs: 1, approvedBy: USER, approvedAt: iso(NOW - 1000), expiresAt: iso(NOW + 5 * 60_000), planHash: PLAN_HASH, ...o,
});

export const MUAPI_ARGS = { kind: 'video' as const, model: 'kling-v2', prompt: 'A calm product shot of a candle' };

/** A valid argument object for every tool, for tests that iterate over all of them. */
export const VALID_ARGS: Record<string, unknown> = {
  smartvideoBusinessProfileList: {},
  smartvideoBusinessProfileGet: { clientId: 'c1' },
  smartvideoBulkCampaignStatus: {},
  smartvideoOpenverseSearch: { kind: 'images', query: 'coffee' },
  smartvideoPexelsSearch: { kind: 'photos', query: 'coffee' },
  smartvideoPixabaySearch: { kind: 'images', query: 'coffee' },
  smartvideoBulkProjectsCreate: { masterId: 'm1', rows: [{ name: 'Acme' }], fieldMap: { name: 'businessName' } },
  smartvideoRenderBatchPrepare: { projectIds: ['p1'] },
  smartvideoBulkGenerationPlan: { mode: 'free', rowKeys: ['r1', 'r2'] },
  smartvideoMuapiGenerate: MUAPI_ARGS,
  smartvideoMuapiJobStatus: { jobId: 'job_1' },
  smartvideoMuapiAccountList: {},
  smartvideoPostmillDraftCreate: { videoUrl: 'https://cdn.example.com/v.mp4', caption: 'Hello' },
  smartvideoPostmillDraftGet: { draftId: 'draft_1' },
  smartvideoBusinessDiscover: { niche: 'plumber', location: 'Leeds' },
  smartvideoProfileProjectsCreate: { masterId: 'm1', clientIds: ['c1'] },
  smartvideoMediaLibraryList: {},
  smartvideoVideoPagesList: {},
  smartvideoOutreachCampaignList: {},
  smartvideoCampaignCreate: { name: 'Spring' },
  smartvideoCalendarPlanEntry: { campaignId: 'camp_1', plannedFor: '2026-07-01T09:00:00Z', title: 'Launch' },
};
