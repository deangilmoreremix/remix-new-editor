import { z } from 'zod';
import { cleanExternalText, hashArgs } from '../hygiene';
import { FEATURES } from '../ports';
import { ToolUserError, externalContentShape, defineSpec } from '../permissions';

const id = z.string().regex(/^[A-Za-z0-9_.:@-]{1,80}$/);
const isoDate = z.string().datetime({ offset: true });

export const createPostmillDraft = defineSpec({
  name: 'smartvideoPostmillDraftCreate',
  title: 'Create SmartSocial Draft From Video',
  description: 'Create a SmartSocial DRAFT post from a video that already exists (a finished export hosted at a public https URL). A draft has no schedule and is never sent anywhere; it only appears in the customer\'s Postmill drafts. This tool does not render or upload-and-publish anything. There is no tool that publishes: the person publishes themselves with Publish Now in the app, after reviewing the exact post. Calendar dates are planning only.',
  sideEffect: 'write',
  feature: FEATURES.postmillDraft,
  input: z.object({
    videoUrl: z.string().max(2048).describe('Public https URL of the finished video'),
    caption: z.string().trim().min(1).max(5000).describe('Plain text caption'),
    title: z.string().trim().max(200).optional(),
    integrationIds: z.array(id).max(10).optional().describe('Channels the draft is for (planning only)'),
    campaignId: id.optional(),
    projectId: id.optional().describe('The SmartVideo project the video came from'),
  }).strict(),
  output: z.object({
    status: z.literal('ok'),
    draftId: z.string(),
    state: z.literal('draft'),
    scheduled: z.literal(false),
    published: z.literal(false),
    videoVerified: z.boolean(),
    notice: z.string(),
  }),
  urls: (a) => [a.videoUrl],
  summarize: (a) => `Create a SmartSocial draft with the video at ${a.videoUrl}`,
  async precheck(args, { actor, deps }) {
    if (deps.verifyCompletedVideo && !(await deps.verifyCompletedVideo(actor, args.videoUrl))) {
      throw new ToolUserError('video_not_completed', 'That URL is not a finished video export for this customer. Render and export the video first.');
    }
  },
  async handler(args, { actor, deps }) {
    const res = await deps.postmill.createDraft(actor, { ...args, idempotencyKey: hashArgs({ actor: actor.orgId, ...args }).slice(0, 32) });
    return {
      status: 'ok' as const, draftId: res.draftId, state: 'draft' as const, scheduled: false as const, published: false as const,
      videoVerified: !!deps.verifyCompletedVideo,
      notice: deps.verifyCompletedVideo
        ? 'Draft created. It is not scheduled and nothing was published.'
        : 'Draft created. It is not scheduled and nothing was published. This host could not confirm the URL is a finished export, so check the video before relying on it.',
    };
  },
});

export const getPostmillDraft = defineSpec({
  name: 'smartvideoPostmillDraftGet',
  title: 'Read SmartSocial Draft',
  description: 'Read one SmartSocial draft (caption, video URL, status). Read-only.',
  sideEffect: 'read',
  feature: FEATURES.postmillDraft,
  externalContent: true,
  input: z.object({ draftId: id }).strict(),
  output: z.object({ status: z.literal('ok'), draft: z.object({ id: z.string(), caption: z.string(), videoUrl: z.string().optional(), postStatus: z.string() }), ...externalContentShape }),
  summarize: (a) => `Read draft ${a.draftId}`,
  async handler(args, { actor, deps }) {
    const d = await deps.postmill.getDraft(actor, args.draftId);
    if (!d) throw new ToolUserError('draft_not_found', 'No draft with that id for this customer.');
    return { status: 'ok' as const, draft: { id: d.id, caption: d.caption, ...(d.videoUrl ? { videoUrl: d.videoUrl } : {}), postStatus: d.status } };
  },
});

export const createCampaign = defineSpec({
  name: 'smartvideoCampaignCreate',
  title: 'Create Campaign (planning only)',
  description: 'Create a SmartSocial campaign folder to group planning. Campaigns hold planning metadata only: creating one does not create, schedule or publish any post, and dates on it are planning dates.',
  sideEffect: 'write',
  feature: FEATURES.postmillPlanning,
  input: z.object({
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(2000).optional(),
    startDate: isoDate.optional(),
    endDate: isoDate.optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
    client: z.string().trim().max(120).optional(),
    project: z.string().trim().max(120).optional(),
  }).strict().refine((a) => !a.startDate || !a.endDate || Date.parse(a.endDate) >= Date.parse(a.startDate), { message: 'endDate is before startDate' }),
  output: z.object({ status: z.literal('ok'), id: z.string(), name: z.string(), planningOnly: z.literal(true), scheduled: z.literal(false), published: z.literal(false) }),
  summarize: (a) => `Create campaign "${cleanExternalText(a.name, 80)}"`,
  async handler(args, { actor, deps }) {
    const res = await deps.postmill.createCampaign(actor, args);
    return { status: 'ok' as const, id: res.id, name: res.name, planningOnly: true as const, scheduled: false as const, published: false as const };
  },
});

export const createCalendarPlanEntry = defineSpec({
  name: 'smartvideoCalendarPlanEntry',
  title: 'Add Calendar Planning Entry',
  description: 'Add a planning entry to a campaign: an intended date, a title and notes. It is a note for the team. It does NOT create a scheduled post, does not approve anything and nothing is sent on that date.',
  sideEffect: 'write',
  feature: FEATURES.postmillPlanning,
  input: z.object({
    campaignId: id,
    plannedFor: isoDate,
    title: z.string().trim().min(1).max(120),
    notes: z.string().trim().max(1000).optional(),
    videoProjectId: id.optional(),
    channelHint: z.string().trim().max(40).optional().describe('e.g. "instagram": a hint for the team, not a connection'),
  }).strict(),
  output: z.object({ status: z.literal('ok'), entryId: z.string(), planningOnly: z.literal(true), scheduled: z.literal(false), published: z.literal(false), notice: z.string() }),
  summarize: (a) => `Add planning entry "${cleanExternalText(a.title, 80)}" for ${a.plannedFor} (no post is scheduled)`,
  async handler(args, { actor, deps }) {
    const res = await deps.postmill.addPlanningEntry(actor, args);
    return { status: 'ok' as const, entryId: res.entryId, planningOnly: true as const, scheduled: false as const, published: false as const, notice: 'Planning note saved. No post was created or scheduled.' };
  },
});
