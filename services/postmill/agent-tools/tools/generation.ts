import { z } from 'zod';
import { FEATURES } from '../ports';
import { ToolUserError, defineSpec } from '../permissions';

const rowKey = z.string().regex(/^[A-Za-z0-9_.:@ -]{1,100}$/);
const Req = z.object({
  kind: z.enum(['image', 'video', 'audio']),
  model: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/),
  prompt: z.string().trim().min(1).max(4000),
  params: z.record(z.string().max(40), z.union([z.string().max(200), z.number(), z.boolean()])).optional(),
  inputUrls: z.array(z.string().max(2048)).max(4).optional(),
}).strict();
const MAX_ROWS = 500;

export const planBulkGeneration = defineSpec({
  name: 'smartvideoBulkGenerationPlan',
  title: 'Plan Bulk Video Generation (Free / Hybrid / Full AI)',
  description: 'Plan how a bulk personalized-video run would use AI media. mode "free": no AI media at all, zero paid calls and no price, nothing leaves the system (the default for Bulk Create). mode "hybrid": ONE shared generated asset for every row. mode "full": one generated asset PER ROW. For hybrid and full this only PRICES the plan (job count, estimated cost or "unknown"): it starts nothing and spends nothing. Paid jobs only ever start one at a time through smartvideoMuapiGenerate with the person\'s approval of each quoted cost.',
  sideEffect: 'read',
  feature: FEATURES.bulkVideo,
  input: z.object({
    mode: z.enum(['free', 'hybrid', 'full']),
    rowKeys: z.array(rowKey).min(1).max(MAX_ROWS).describe('One key per row (business) in the run'),
    shared: Req.optional().describe('hybrid only: the one shared request'),
    requests: z.array(z.object({ rowKey, request: Req }).strict()).max(MAX_ROWS).optional().describe('full only: one request per row'),
  }).strict().superRefine((a, ctx) => {
    if (new Set(a.rowKeys).size !== a.rowKeys.length) ctx.addIssue({ code: 'custom', message: 'rowKeys must be unique' });
    if (a.mode === 'free' && (a.shared || a.requests)) ctx.addIssue({ code: 'custom', message: 'free mode takes no generation requests' });
    if (a.mode === 'hybrid' && (!a.shared || a.requests)) ctx.addIssue({ code: 'custom', message: 'hybrid mode needs exactly one shared request' });
    if (a.mode === 'full' && (!a.requests || a.shared)) ctx.addIssue({ code: 'custom', message: 'full mode needs one request per row' });
  }),
  output: z.object({
    status: z.literal('ok'),
    mode: z.enum(['free', 'hybrid', 'full']),
    rowCount: z.number(),
    paidJobs: z.number(),
    estimatedCostUsd: z.number().nullable(),
    priceKnown: z.boolean(),
    unknownModels: z.array(z.string()),
    warnings: z.array(z.string()),
    blockers: z.array(z.string()),
    planHash: z.string().optional(),
    started: z.literal(false),
    notice: z.string(),
  }),
  summarize: (a) => `Price a ${a.mode} generation plan for ${a.rowKeys.length} row(s)`,
  async handler(args, { actor, deps }) {
    if (args.mode === 'free') {
      // Free Personalization Mode: answered here, without touching any MuAPI port.
      return {
        status: 'ok' as const, mode: 'free' as const, rowCount: args.rowKeys.length, paidJobs: 0, estimatedCostUsd: 0, priceKnown: true,
        unknownModels: [], warnings: [], blockers: [], started: false as const,
        notice: 'Free mode: no AI media is generated, no paid service is called and nothing costs money. Bulk Create builds the videos from the customer\'s own data and media.',
      };
    }
    const rows = new Set(args.rowKeys);
    const requests = args.requests ?? [];
    if (args.mode === 'full') {
      if (requests.length !== rows.size || !requests.every((r) => rows.has(r.rowKey)) || new Set(requests.map((r) => r.rowKey)).size !== requests.length) {
        throw new ToolUserError('invalid_plan', 'Full mode needs exactly one request for each row key.');
      }
    }
    const plan = await deps.muapi.planBatch(actor, { mode: args.mode, rowKeys: args.rowKeys, shared: args.shared, requests: args.mode === 'full' ? requests : undefined });
    return {
      status: 'ok' as const, mode: args.mode, rowCount: plan.rowCount, paidJobs: plan.jobCount,
      estimatedCostUsd: plan.totalUsd, priceKnown: plan.totalUsd !== null, unknownModels: plan.unknownModels.slice(0, 20),
      warnings: plan.warnings.slice(0, 10), blockers: plan.blockers.slice(0, 10), planHash: plan.planHash, started: false as const,
      notice: plan.totalUsd === null
        ? 'This is a plan only: nothing was started and nothing was spent. The price is unknown for at least one model, so it cannot be approved until it is known.'
        : `This is a plan only: nothing was started and nothing was spent. Running it would cost about ${plan.totalUsd.toFixed(2)} USD and each job needs the person\'s approval.`,
    };
  },
});
