import { z } from 'zod';
import { FEATURES } from '../ports';
import { defineSpec } from '../permissions';

export const requestMuapiGeneration = defineSpec({
  name: 'smartvideoMuapiGenerate',
  title: 'Request Paid Generation (MuAPI)',
  description: 'Request ONE paid image, video or audio generation through MuAPI. It spends the customer\'s money, so it never starts on its own: the first call returns the plan, its quoted price and a request for the person to authorize exactly that plan; only a call that carries their SpendAuthorization starts the job. It returns when the job is accepted, not when it is finished.',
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
