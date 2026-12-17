import { z } from 'zod';
import { FEATURES, type SmartVideoHttp } from '../ports';
import { externalContentShape, ToolUserError, defineSpec } from '../permissions';
import { normalizeOpenverse, normalizePexels, normalizePixabay, StockItemSchema, type StockItem } from '../normalize';

const PAGE_SIZE = 20;
const MAX_RESULTS = 20;
const query = z.string().trim().min(1).max(100).describe('Search keywords');
const page = z.number().int().min(1).max(50).optional();

const output = z.object({ status: z.literal('ok'), items: z.array(StockItemSchema), hasMore: z.boolean(), page: z.number(), ...externalContentShape });

async function search(http: SmartVideoHttp, path: string, q: Record<string, string | number | undefined>, provider: string) {
  const res = await http.request({ method: 'GET', path, query: q });
  if (res.status === 429) {
    const retry = Number(res.headers?.['retry-after'] ?? res.headers?.['Retry-After']);
    throw new ToolUserError('rate_limited', `${provider} is busy right now.${Number.isFinite(retry) && retry > 0 ? ` Try again in ${Math.min(retry, 300)} seconds.` : ' Try again shortly.'}`);
  }
  if (res.status === 503) throw new ToolUserError('not_configured', `${provider} search is not configured on this server.`);
  if (res.status < 200 || res.status >= 300) throw new ToolUserError('service_error', `${provider} search failed (HTTP ${res.status}).`);
  return res.body as Record<string, unknown> | null;
}
const finish = (items: StockItem[], hasMore: boolean, page: number) => ({ status: 'ok' as const, items: items.slice(0, MAX_RESULTS), hasMore, page });

export const openverseSearch = defineSpec({
  name: 'smartvideoOpenverseSearch',
  title: 'Search Openverse (images, audio)',
  description: 'Search Openverse for openly licensed images or audio (music, sound effects). Commercial-use licences only. Returns file URL, creator, licence and a ready credit line; keep the credit with the project. Read-only.',
  sideEffect: 'read',
  feature: FEATURES.stockSearch,
  externalContent: true,
  input: z.object({ kind: z.enum(['images', 'audio']), query, page, allowModification: z.boolean().optional().describe('Only licences that allow editing') }).strict(),
  output,
  summarize: (a) => `Search Openverse ${a.kind} for "${a.query}"`,
  async handler(args, { actor, deps }) {
    const p = args.page ?? 1;
    const body = await search(deps.smartvideoFor(actor), `/api/openverse/picker/${args.kind}/search`, {
      q: args.query, page: p, page_size: PAGE_SIZE, license_type: args.allowModification ? 'commercial,modification' : 'commercial',
    }, 'Openverse');
    const items = normalizeOpenverse(args.kind, body);
    const pageCount = typeof body?.page_count === 'number' ? body.page_count : undefined;
    return finish(items, pageCount !== undefined ? p < pageCount : items.length >= PAGE_SIZE, p);
  },
});

export const pexelsSearch = defineSpec({
  name: 'smartvideoPexelsSearch',
  title: 'Search Pexels (photos, videos)',
  description: 'Search Pexels for free photos or videos through SmartVideo\'s proxy. Returns file URL, creator and a credit line. Read-only.',
  sideEffect: 'read',
  feature: FEATURES.stockSearch,
  externalContent: true,
  input: z.object({ kind: z.enum(['photos', 'videos']), query, page, orientation: z.enum(['landscape', 'portrait', 'square']).optional() }).strict(),
  output,
  summarize: (a) => `Search Pexels ${a.kind} for "${a.query}"`,
  async handler(args, { actor, deps }) {
    const p = args.page ?? 1;
    const body = await search(deps.smartvideoFor(actor), `/api/pexels/${args.kind}/search`, { query: args.query, page: p, per_page: PAGE_SIZE, orientation: args.orientation }, 'Pexels');
    return finish(normalizePexels(args.kind, body), typeof body?.next_page === 'string', p);
  },
});

export const pixabaySearch = defineSpec({
  name: 'smartvideoPixabaySearch',
  title: 'Search Pixabay (images, videos)',
  description: 'Search Pixabay for free images or videos through SmartVideo\'s proxy. Pixabay forbids permanent hotlinking, so copy a chosen file into the project. Read-only.',
  sideEffect: 'read',
  feature: FEATURES.stockSearch,
  externalContent: true,
  input: z.object({ kind: z.enum(['images', 'videos']), query, page, orientation: z.enum(['horizontal', 'vertical']).optional() }).strict(),
  output,
  summarize: (a) => `Search Pixabay ${a.kind} for "${a.query}"`,
  async handler(args, { actor, deps }) {
    const p = args.page ?? 1;
    const body = await search(deps.smartvideoFor(actor), `/api/pixabay/${args.kind}/search`, { query: args.query, page: p, per_page: PAGE_SIZE, orientation: args.orientation }, 'Pixabay');
    const total = typeof body?.totalHits === 'number' ? body.totalHits : undefined;
    const items = normalizePixabay(args.kind, body);
    return finish(items, total !== undefined ? p * PAGE_SIZE < total : items.length >= PAGE_SIZE, p);
  },
});
