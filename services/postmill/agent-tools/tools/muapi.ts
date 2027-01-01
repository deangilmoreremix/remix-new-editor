import { z } from 'zod';
import { FEATURES } from '../ports';
import { ToolUserError, defineSpec, externalContentShape } from '../permissions';

export const requestMuapiGeneration = defineSpec({
  name: 'smartvideoMuapiGenerate',
  title: 'Request Paid Generation (MuAPI)',
  description: 'Request ONE paid image, video or audio generation through MuAPI. It spends the customer\'s money, so it never starts on its own: a person must approve this exact request and its quoted cost, and a hard per-call maximum applies. the first call returns the plan, its quoted price and a request for the person to authorize exactly that plan; only a call that carries their SpendAuthorization starts the job. It returns when the job is accepted, not when it is finished.',
  sideEffect: 'paid',
  feature: FEATURES.muapiGeneration,
  input: z.object({
    kind: z.enum(['image', 'video', 'audio']),
    model: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/),
    prompt: z.string().trim().min(1).max(4000),
    params: z.record(z.string().max(40), z.union([z.string().max(200), z.number(), z.boolean()])).optional()
      .refine((p) => !p || Object.keys(p).length <= 20, { message: 'too many params' }),
    inputUrls: z.array(z.string().max(2048)).max(4).optional().describe('Public https URLs of reference media'),
  }).strict(),
  output: z.object({
    status: z.literal('ok'),
    executed: z.literal(true),
    jobId: z.string(),
    jobState: z.enum(['submitted', 'queued']),
    finished: z.literal(false),
    planHash: z.string(),
    spendCapUsd: z.number(),
    notice: z.string(),
  }),
  urls: (a) => a.inputUrls ?? [],
  summarize: (a) => `Generate ${a.kind} with ${a.model} (paid)`,
  plan: (args, { actor, deps }) => deps.muapi.plan(actor, { kind: args.kind, model: args.model, prompt: args.prompt, params: args.params, inputUrls: args.inputUrls }),
  async handler(args, { actor, deps, proof }) {
    const job = await deps.muapi.generate(
      actor,
      { kind: args.kind, model: args.model, prompt: args.prompt, params: args.params, inputUrls: args.inputUrls },
      proof.spend,
      proof.plan,
    );
    return {
      status: 'ok' as const, executed: true as const, jobId: job.jobId, jobState: job.state, finished: false as const,
      planHash: proof.plan.planHash, spendCapUsd: proof.spend.maxSpendUsd,
      notice: 'The job was accepted and is not finished. No result exists yet; do not describe one.',
    };
  },
});

/** Result URLs without query string or fragment: signed URLs carry their credentials there, and a tool result must never hold one. */
const cleanOutputUrl = (raw: string): string | null => {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return null;
    return `${u.origin}${u.pathname}`;
  } catch { return null; }
};

export const getMuapiJobStatus = defineSpec({
  name: 'smartvideoMuapiJobStatus',
  title: 'MuAPI Generation Job Status',
  description: 'Read the status of ONE media generation job this customer started (queued, submitted, succeeded, failed, cancelled, uncertain). Read-only: it never starts, retries or cancels a job and never spends. Result URLs are returned without query strings. A job that is not finished has no result: do not describe one.',
  sideEffect: 'read',
  feature: FEATURES.muapiGeneration,
  input: z.object({ jobId: z.string().regex(/^[A-Za-z0-9_.:-]{1,100}$/) }).strict(),
  output: z.object({
    status: z.literal('ok'),
    job: z.object({
      jobId: z.string(),
      state: z.enum(['queued', 'submitting', 'submitted', 'succeeded', 'failed', 'cancelled', 'uncertain']),
      finished: z.boolean(),
      failure: z.string().optional(),
      outputUrls: z.array(z.string()),
      estimatedUsd: z.number().nullable(),
      updatedAt: z.string(),
    }),
  }),
  summarize: (a) => `Read generation job ${a.jobId}`,
  async handler(args, { actor, deps }) {
    const j = await deps.muapi.jobStatus(actor, args.jobId);
    if (!j) throw new ToolUserError('job_not_found', 'No generation job with that id for this customer.');
    return {
      status: 'ok' as const,
      job: {
        jobId: j.jobId, state: j.status, finished: j.status === 'succeeded' || j.status === 'failed' || j.status === 'cancelled',
        ...(j.failure ? { failure: String(j.failure).slice(0, 40) } : {}),
        outputUrls: j.status === 'succeeded' ? j.outputUrls.map(cleanOutputUrl).filter((u): u is string => !!u).slice(0, 10) : [],
        estimatedUsd: j.estimatedUsd, updatedAt: j.updatedAt,
      },
    };
  },
});

export const listMuapiAccounts = defineSpec({
  name: 'smartvideoMuapiAccountList',
  title: 'List Connected MuAPI Accounts',
  description: "List the social accounts the customer has connected in MuAPI (platform, display name, usable or not). Read-only: it does not connect, post or change anything, and a listed account is not a promise that anything will be published: publishing only ever happens when the person presses Publish Now themselves.",
  sideEffect: 'read',
  feature: FEATURES.muapiGeneration,
  externalContent: true,
  input: z.object({}).strict(),
  output: z.object({
    status: z.literal('ok'),
    accounts: z.array(z.object({ id: z.string(), platform: z.string(), name: z.string().optional(), usable: z.boolean() })),
    total: z.number(),
    ...externalContentShape,
  }),
  summarize: () => 'List connected MuAPI accounts',
  async handler(_args, { actor, deps }) {
    const list = await deps.muapi.listAccounts(actor);
    const accounts = list.slice(0, 50).map((a) => ({ id: String(a.id).slice(0, 80), platform: String(a.platform).slice(0, 40), ...(a.name ? { name: String(a.name).slice(0, 100) } : {}), usable: !!a.usable }));
    return { status: 'ok' as const, accounts, total: list.length };
  },
});
