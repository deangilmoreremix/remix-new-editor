/**
 * STUB host module for the live hook proof. It builds the REAL bundle (`createSmartVideoToolBundle`, the real guard, schemas and
 * policies) over STUB adapters: canned in-memory answers, no network, no MuAPI, no database, no Clerk. Every adapter call is
 * recorded (in memory at globalThis.__svStub and appended to $SV_STUB_LOG) so a proof can show what did and did not run.
 * It is evidence tooling, not the host composition root.
 */
import { appendFileSync } from 'node:fs';
import { createSmartVideoToolBundle } from '../../../../../services/postmill/agent-tools/registry';
import { createInMemoryApprovalStore } from '../../../../../services/postmill/agent-tools/approvals';

const calls: Array<{ port: string; orgId?: string }> = [];
const rec = (port: string, actor?: { orgId: string }) => {
  calls.push({ port, orgId: actor?.orgId });
  if (process.env.SV_STUB_LOG) appendFileSync(process.env.SV_STUB_LOG, JSON.stringify({ port, orgId: actor?.orgId }) + '\n');
};
const approvals = createInMemoryApprovalStore();
(globalThis as any).__svStub = { calls, approvals };

// Each organization gets its own canned profile, so a probe can show that one org never sees another's.
const profilesFor = (orgId: string) => [{ clientId: 'c1', host: 'bakery.example', client: { businessName: `Stub Bakery of ${orgId.slice(0, 8)}`, industry: 'Food' } }];

export const createSmartVideoTools = async ({ createTool }: { createTool: any }) => createSmartVideoToolBundle({
  createTool,
  approvals,
  maxSpendUsdPerCall: 5,
  smartvideoFor: (actor) => ({ request: async (r) => { rec(`http:${r.path}`, actor); return { status: 200, body: { profiles: profilesFor(actor.orgId) } }; } }),
  projects: {
    buildFactoryProjects: ((_id: string, _m: unknown, rows: unknown[]) => ({ projects: rows.map((_r, i) => ({ id: `p${i}`, idempotencyKey: `k${i}`, rowIndex: i, label: `Row ${i}`, ready: true, duplicateOf: null, issues: [], inputProps: {} })), counts: { rows: rows.length, ready: rows.length, invalid: 0, duplicates: 0 } })) as any,
    getMaster: async (a) => { rec('projects.getMaster', a); return { master: true }; },
    saveFactoryProjects: async (a, _m, ps) => { rec('projects.saveFactoryProjects', a); return { savedIds: ps.map((p) => p.id) }; },
  },
  postmill: {
    createDraft: async (a) => { rec('postmill.createDraft', a); return { draftId: 'stub_draft_1' }; },
    createCampaign: async (a, r) => { rec('postmill.createCampaign', a); return { id: 'stub_campaign_1', name: r.name }; },
    addPlanningEntry: async (a) => { rec('postmill.addPlanningEntry', a); return { entryId: 'stub_entry_1' }; },
    getDraft: async () => null,
  },
  muapi: {
    planBatch: async (a, r) => { rec('muapi.planBatch', a); return { planHash: 'stubplanhash0123', mode: r.mode, rowCount: r.rowKeys.length, jobCount: 1, totalUsd: 0.5, unknownModels: [], warnings: [], blockers: [] }; },
    plan: async (a) => { rec('muapi.plan', a); return { planHash: 'stubplanhash0123', costUsd: 0.5, blockers: [] }; },
    generate: async (a) => { rec('muapi.generate', a); return { jobId: 'stub_job_1', state: 'submitted' as const }; },
    jobStatus: async (a, id) => { rec('muapi.jobStatus', a); return { jobId: id, status: 'submitted' as const, outputUrls: [], estimatedUsd: 0.5, updatedAt: '2026-01-01T00:00:00.000Z' }; },
    listAccounts: async (a) => { rec('muapi.listAccounts', a); return []; },
  },
  entitlements: { check: async () => ({ allowed: true }) },
});
