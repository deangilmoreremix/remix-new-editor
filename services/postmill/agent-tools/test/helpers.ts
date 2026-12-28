import { vi } from 'vitest';
import { buildSmartVideoTools } from '../registry';
import { createInMemoryApprovalStore } from '../approvals';
import type { SmartVideoToolDeps } from '../ports';
import type { PublishApproval, SpendAuthorization } from '../types';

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
    publisher: {
      describe: vi.fn(async (_a: any, r: { draftId: string; integrationIds: string[] }): Promise<any> => (r.draftId === 'draft_1' ? { ...TARGET } : null)),
      submit: vi.fn(async (..._a: any[]) => ({ submissionId: 'sub_1', state: 'submitted' as const })),
    },
    muapi: {
      plan: vi.fn(async (..._a: any[]): Promise<any> => ({ planHash: PLAN_HASH, costUsd: 0.5 as number | null, blockers: [] as string[] })),
      generate: vi.fn(async (..._a: any[]) => ({ jobId: 'job_1', state: 'submitted' as const })),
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
/** What the host's publisher port says about draft_1 on int_1: this is what a Publish Now approval must match. */
export const TARGET = { postId: 'draft_1', platforms: ['instagram'], contentHash: 'content_hash_0123456789', status: 'draft', caption: 'Spring sale' };
export const publishApproval = (o: Partial<PublishApproval> = {}): PublishApproval => ({
  postId: 'draft_1', platforms: ['instagram'], contentHash: TARGET.contentHash, approvedBy: USER, approvedAt: iso(NOW - 1000), expiresAt: iso(NOW + 5 * 60_000),
  action: 'publish_now', signature: 'host-signature', ...o,
});
export const spendAuth = (o: Partial<SpendAuthorization> = {}): SpendAuthorization => ({
  maxSpendUsd: 1, maxJobs: 1, approvedBy: USER, approvedAt: iso(NOW - 1000), expiresAt: iso(NOW + 5 * 60_000), planHash: PLAN_HASH, ...o,
});

export const PUBLISH_ARGS = { draftId: 'draft_1', integrationIds: ['int_1'] };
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
  smartvideoMuapiGenerate: MUAPI_ARGS,
  smartvideoPostmillDraftCreate: { videoUrl: 'https://cdn.example.com/v.mp4', caption: 'Hello' },
  smartvideoPostmillDraftGet: { draftId: 'draft_1' },
  smartvideoCampaignCreate: { name: 'Spring' },
  smartvideoCalendarPlanEntry: { campaignId: 'camp_1', plannedFor: '2026-07-01T09:00:00Z', title: 'Launch' },
  smartvideoPostmillPublish: PUBLISH_ARGS,
};
