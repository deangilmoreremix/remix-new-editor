import { z } from 'zod';
import { cleanExternalText } from '../hygiene';
import { FEATURES } from '../ports';
import { ToolUserError, defineSpec } from '../permissions';

const id = z.string().regex(/^[A-Za-z0-9_.:@-]{1,80}$/);

export const publishDraft = defineSpec({
  name: 'smartvideoPostmillPublish',
  title: 'Publish Postmill Draft (needs approval)',
  description: 'Publish one Postmill draft to chosen channels NOW. Outward-facing and cannot be undone, so it NEVER runs on the model\'s say-so: without the person\'s explicit Publish Now approval of this exact post (its content, media and channels) the result is "approval_required" and nothing is sent. There is no scheduling: calendar dates are planning only. With approval it hands the post to the approved publish flow and reports what that flow accepted, not that the post is live.',
  sideEffect: 'publish',
  feature: FEATURES.publish,
  input: z.object({
    draftId: id,
    integrationIds: z.array(id).min(1).max(10),
  }).strict(),
  output: z.object({
    status: z.literal('ok'),
    executed: z.literal(true),
    submissionId: z.string(),
    submissionState: z.enum(['submitted', 'queued']),
    publishConfirmed: z.literal(false),
    notice: z.string(),
  }),
  summarize: (a) => `Publish draft ${a.draftId} to ${a.integrationIds.length} channel(s) now`,
  async precheck(args, { actor, deps }) {
    const target = await deps.publisher.describe(actor, { draftId: args.draftId, integrationIds: args.integrationIds });
    if (!target) throw new ToolUserError('draft_not_found', 'No draft with that id for this customer, or the channels are not connected.');
    if (target.status !== 'draft') throw new ToolUserError('draft_not_publishable', `That post is "${target.status}", not a draft.`);
    if (!target.platforms.length) throw new ToolUserError('no_destinations', 'None of those channels can receive this post.');
    return {
      publishTarget: target,
      summary: `Publish now to ${target.platforms.join(', ')}: "${cleanExternalText(target.caption, 120)}"`,
    };
  },
  async handler(args, { actor, deps, proof }) {
    const res = await deps.publisher.submit(actor, { draftId: args.draftId, integrationIds: args.integrationIds, idempotencyKey: proof.target.contentHash }, proof.approval);
    return {
      status: 'ok' as const, executed: true as const, submissionId: res.submissionId, submissionState: res.state, publishConfirmed: false as const,
      notice: 'The approved publish flow accepted the request. It is not confirmed live: check the publish history before telling anyone it is posted.',
    };
  },
});
