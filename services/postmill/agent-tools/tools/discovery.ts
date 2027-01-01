import { z } from 'zod';
import { FEATURES } from '../ports';
import { externalContentShape, ToolUserError, defineSpec } from '../permissions';
import { text } from './profiles';

const DISCOVER_PATH = '/api/personalization/find-businesses';

const BusinessSchema = z.object({
  id: z.string(), name: z.string(), category: z.string(), address: z.string(), city: z.string(), website: z.string(), phone: z.string(), email: z.string(), ownership: z.string(),
});

/**
 * Business discovery: the existing Lead Finder search (`/api/personalization/find-businesses`, OpenStreetMap through Nominatim and
 * Overpass, no paid provider, no MuAPI). The route owns the niche list, the radius and the rate limits; this only calls it as the
 * customer and returns a short, sanitised list. It saves nothing: a business becomes a saved profile only when the customer saves it
 * in the Lead Finder.
 */
export const discoverBusinesses = defineSpec({
  name: 'smartvideoBusinessDiscover',
  title: 'Discover Local Businesses',
  description: "Search for local businesses by niche and place with SmartVideo's Lead Finder (free OpenStreetMap data; no paid service is used and nothing is saved). Returns name, category, address, website and any public contact details. Big national chains are left out unless includeChains is true. Results are third-party data.",
  sideEffect: 'read',
  feature: FEATURES.businessDiscovery,
  externalContent: true,
  input: z.object({
    niche: z.string().trim().min(1).max(80).describe('Business type, e.g. "plumber", "cafe", "dentist"'),
    location: z.string().trim().min(1).max(200).describe('City, town or address to search around'),
    radiusMiles: z.number().min(1).max(50).optional().describe('Search radius in miles (default 15)'),
    limit: z.number().int().min(1).max(30).optional().describe('Most businesses to return (default 20)'),
    includeChains: z.boolean().optional().describe('Keep national chains and franchises (default false)'),
  }).strict(),
  output: z.object({
    status: z.literal('ok'),
    query: z.object({ niche: z.string(), location: z.string(), radiusMiles: z.number() }),
    count: z.number(),
    businesses: z.array(BusinessSchema),
    saved: z.literal(false),
    paidCalls: z.literal(0),
    cached: z.boolean(),
    ...externalContentShape,
  }),
  summarize: (a) => `Search for "${a.niche}" businesses near ${a.location}`,
  async handler(args, { actor, deps }) {
    const res = await deps.smartvideoFor(actor).request({
      method: 'POST', path: DISCOVER_PATH,
      body: { niche: args.niche, location: args.location, radiusMiles: args.radiusMiles ?? 15, limit: args.limit ?? 20, includeChains: args.includeChains === true },
    });
    if (res.status === 401) throw new ToolUserError('not_signed_in', 'The customer is not signed in to SmartVideo.');
    if (res.status === 429) throw new ToolUserError('rate_limited', 'Business search is rate limited. Try again in a minute.');
    if (res.status === 504) throw new ToolUserError('search_timeout', 'The business search timed out. Try a smaller radius or a different location.');
    const body = res.body && typeof res.body === 'object' ? (res.body as Record<string, any>) : null;
    if (res.status === 400) throw new ToolUserError('invalid_search', typeof body?.error === 'string' ? body.error.slice(0, 200) : 'The search was not accepted (unsupported niche or missing place).');
    if (res.status < 200 || res.status >= 300 || !body || body.ok === false) throw new ToolUserError('search_unavailable', 'Business search is not available right now. Try again later.');
    const list: any[] = Array.isArray(body.businesses) ? body.businesses : [];
    const businesses = list.slice(0, args.limit ?? 20).map((b) => ({
      id: text(b?.id).slice(0, 120), name: text(b?.name).slice(0, 200), category: text(b?.category).slice(0, 80),
      address: text(b?.address).slice(0, 300), city: text(b?.city).slice(0, 100), website: text(b?.website).slice(0, 300),
      phone: text(b?.phone).slice(0, 60), email: text(b?.email).slice(0, 200), ownership: text(b?.ownership).slice(0, 40),
    }));
    return {
      status: 'ok' as const,
      query: { niche: text(body.query?.niche) || args.niche, location: text(body.query?.location) || args.location, radiusMiles: typeof body.query?.radiusMiles === 'number' ? body.query.radiusMiles : args.radiusMiles ?? 15 },
      count: businesses.length, businesses, saved: false as const, paidCalls: 0 as const, cached: body.cached === true,
    };
  },
});
