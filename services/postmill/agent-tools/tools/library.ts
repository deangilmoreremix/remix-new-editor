import { z } from 'zod';
import { FEATURES } from '../ports';
import { externalContentShape, defineSpec } from '../permissions';
import { checkUrl } from '../url-guard';
import { getJson, text } from './profiles';

/** A stored file URL, only when it is a public https URL; anything else is dropped rather than passed on. */
const safeUrl = (v: unknown): string => { const s = typeof v === 'string' ? v.trim() : ''; return s && checkUrl(s).ok ? s : ''; };
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export const listMediaLibrary = defineSpec({
  name: 'smartvideoMediaLibraryList',
  title: 'List Media Library',
  description: "List files in the customer's SmartVideo asset library (uploads and generated results, newest first). Optionally one kind. Read-only. For stock photos, videos and audio use the Pexels, Pixabay and Openverse search tools.",
  sideEffect: 'read',
  feature: FEATURES.mediaLibrary,
  externalContent: true,
  input: z.object({
    kind: z.enum(['image', 'video', 'audio']).optional(),
    limit: z.number().int().min(1).max(100).optional().describe('Most files to return (default 30)'),
  }).strict(),
  output: z.object({
    status: z.literal('ok'), returned: z.number(),
    assets: z.array(z.object({ id: z.string(), kind: z.string(), source: z.string(), name: z.string(), url: z.string(), createdAt: z.string() })),
    ...externalContentShape,
  }),
  summarize: (a) => `List media library${a.kind ? ` (${a.kind})` : ''}`,
  async handler(args, { actor, deps }) {
    const limit = args.limit ?? 30;
    const body = await getJson(deps.smartvideoFor(actor), '/api/assets/library', { ...(args.kind ? { kind: args.kind } : {}), limit });
    const rows: any[] = Array.isArray(body.assets) ? body.assets : [];
    const assets = rows.slice(0, limit).map((r) => ({
      id: text(r?.id).slice(0, 80), kind: text(r?.kind).slice(0, 20), source: text(r?.source).slice(0, 20), name: text(r?.name).slice(0, 200),
      url: safeUrl(r?.url), createdAt: text(r?.created_at),
    })).filter((a) => a.id && a.url);
    return { status: 'ok' as const, returned: assets.length, assets };
  },
});

export const listVideoPages = defineSpec({
  name: 'smartvideoVideoPagesList',
  title: 'List Video Pages',
  description: "List the customer's Video Pages (the shareable landing pages built around a video, edited in the Puck page editor): title, video, whether published and view count. Read-only: it never creates, publishes or edits a page, and sends nothing to anyone.",
  sideEffect: 'read',
  feature: FEATURES.videoPages,
  externalContent: true,
  input: z.object({ limit: z.number().int().min(1).max(100).optional().describe('Most pages to return (default 30)') }).strict(),
  output: z.object({
    status: z.literal('ok'), total: z.number(), returned: z.number(),
    pages: z.array(z.object({ id: z.string(), title: z.string(), videoUrl: z.string(), published: z.boolean(), viewCount: z.number(), updatedAt: z.string() })),
    ...externalContentShape,
  }),
  summarize: () => 'List Video Pages',
  async handler(args, { actor, deps }) {
    const body = await getJson(deps.smartvideoFor(actor), '/api/landing-pages');
    const rows: any[] = Array.isArray(body.pages) ? body.pages : [];
    const pages = rows.slice(0, args.limit ?? 30).map((p) => ({
      id: text(p?.id).slice(0, 80), title: text(p?.title).slice(0, 200), videoUrl: safeUrl(p?.video_url), published: p?.published === true,
      viewCount: num(p?.view_count), updatedAt: text(p?.updated_at),
    })).filter((p) => p.id);
    return { status: 'ok' as const, total: rows.length, returned: pages.length, pages };
  },
});

export const listOutreachCampaigns = defineSpec({
  name: 'smartvideoOutreachCampaignList',
  title: 'List Video Outreach Campaigns',
  description: "List the customer's Video Outreach campaigns: name, video, email subject and how many recipients each has. Read-only: it returns no recipient names or email addresses and never sends or schedules anything.",
  sideEffect: 'read',
  feature: FEATURES.videoOutreach,
  externalContent: true,
  input: z.object({ limit: z.number().int().min(1).max(100).optional().describe('Most campaigns to return (default 30)') }).strict(),
  output: z.object({
    status: z.literal('ok'), total: z.number(), returned: z.number(),
    campaigns: z.array(z.object({ id: z.string(), name: z.string(), videoUrl: z.string(), subject: z.string(), recipientCount: z.number(), updatedAt: z.string() })),
    ...externalContentShape,
  }),
  summarize: () => 'List Video Outreach campaigns',
  async handler(args, { actor, deps }) {
    const body = await getJson(deps.smartvideoFor(actor), '/api/outreach/campaigns');
    const rows: any[] = Array.isArray(body.campaigns) ? body.campaigns : [];
    const campaigns = rows.slice(0, args.limit ?? 30).map((c) => ({
      id: text(c?.id).slice(0, 80), name: text(c?.name).slice(0, 200), videoUrl: safeUrl(c?.video_url), subject: text(c?.subject).slice(0, 200),
      recipientCount: num(c?.recipient_count), updatedAt: text(c?.updated_at),
    })).filter((c) => c.id);
    return { status: 'ok' as const, total: rows.length, returned: campaigns.length, campaigns };
  },
});
