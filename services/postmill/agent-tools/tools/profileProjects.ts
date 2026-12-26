import { z } from 'zod';
import { FEATURES } from '../ports';
import { externalContentShape, ToolUserError, defineSpec } from '../permissions';
import { getJson, text } from './profiles';

const projectId = z.string().regex(/^[A-Za-z0-9_.:@-]{1,160}$/);
const hex = (v: unknown): string => (typeof v === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(v) ? v : '');
const clip = (v: unknown, n: number) => text(v).slice(0, n);
/** Column name -> the factory's own field target. Text and colours only: a profile never supplies a media URL here. */
const FIELD_MAP = { businessName: 'businessName', headline: 'headline', offer: 'offer', cta: 'cta', phone: 'phone', website: 'website', primaryColor: 'primaryColor', accentColor: 'accentColor' } as const;

/**
 * Saved business profiles -> editable personalized video PROJECTS, through the same Bulk Create factory as
 * `smartvideoBulkProjectsCreate` (`bulkVideoFactory.ts`). FREE mode only: no MuAPI port is read, nothing is rendered, nothing is
 * paid. Full AI or Hybrid generation of media for those projects is a separate, paid, per-job approval (`smartvideoMuapiGenerate`).
 */
export const createProjectsFromProfiles = defineSpec({
  name: 'smartvideoProfileProjectsCreate',
  title: 'Create Personalized Video Projects From Saved Profiles',
  description: 'Turn saved business profiles into one editable, personalized video PROJECT each, cloned from a saved master project (Free Personalization Mode: the business name, offer, call to action, contact details and brand colours fill the master). No paid service is used, nothing is rendered and nothing is sent. Profiles that do not exist are reported, not skipped silently.',
  sideEffect: 'write',
  feature: FEATURES.bulkVideo,
  externalContent: true,
  input: z.object({
    masterId: projectId.describe('Id of the saved master project to clone'),
    clientIds: z.array(z.string().min(1).max(80)).min(1).max(50).describe('clientId values from smartvideoBusinessProfileList'),
    mode: z.literal('free').optional().describe('Only "free" exists here; paid generation is a separate approved step'),
    save: z.boolean().optional().describe('Persist the ready projects (default true). false only reports what would be created.'),
  }).strict(),
  output: z.object({
    status: z.literal('ok'),
    masterId: z.string(),
    counts: z.object({ rows: z.number(), ready: z.number(), invalid: z.number(), duplicates: z.number() }),
    persisted: z.boolean(),
    savedCount: z.number(),
    projects: z.array(z.object({ id: z.string(), clientId: z.string(), label: z.string(), ready: z.boolean(), duplicateOf: z.string().nullable(), issues: z.array(z.string()) })),
    notFound: z.array(z.string()),
    videosRendered: z.literal(0),
    mode: z.literal('free'),
    paidCalls: z.literal(0),
    outcomeNotice: z.string(),
    ...externalContentShape,
  }),
  summarize: (a) => `Create up to ${a.clientIds.length} video projects from saved profiles using master ${a.masterId}`,
  async precheck(args, { actor, deps }) {
    if (!(await deps.projects.getMaster(actor, args.masterId))) throw new ToolUserError('not_found', 'No master project with that id for this customer.');
  },
  async handler(args, { actor, deps }) {
    const master = await deps.projects.getMaster(actor, args.masterId);
    if (!master) throw new ToolUserError('not_found', 'No master project with that id for this customer.');
    const body = await getJson(deps.smartvideoFor(actor), '/api/personalization/business-profiles');
    const byId = new Map<string, any>((Array.isArray(body.profiles) ? body.profiles : []).map((r: any) => [text(r?.clientId), r]));
    const wanted = [...new Set(args.clientIds)];
    const found = wanted.filter((id) => byId.has(id));
    const notFound = wanted.filter((id) => !byId.has(id));
    if (!found.length) throw new ToolUserError('not_found', 'None of those clientIds is a saved business profile of this customer.');
    const rows = found.map((id) => {
      const c = byId.get(id)?.client ?? {};
      return {
        businessName: clip(c.businessName || c.name, 200), headline: clip(c.ctaHeadline, 200), offer: clip(c.offer || c.productService, 400),
        cta: clip(c.callToAction, 200), phone: clip(c.phone, 60), website: clip(c.website, 300),
        primaryColor: hex(c.brandColors?.primary), accentColor: hex(c.brandColors?.accent),
      };
    });
    const built = deps.projects.buildFactoryProjects(args.masterId, master, rows, { ...FIELD_MAP });
    const ready = built.projects.filter((p) => p.ready);
    let savedCount = 0;
    let persisted = false;
    if (args.save !== false && deps.projects.saveFactoryProjects && ready.length) {
      const saved = await deps.projects.saveFactoryProjects(actor, args.masterId, ready.map((p) => ({ id: p.id, idempotencyKey: p.idempotencyKey, label: p.label, inputProps: p.inputProps })));
      savedCount = saved.savedIds.length;
      persisted = true;
    }
    return {
      status: 'ok' as const, masterId: args.masterId, counts: built.counts, persisted, savedCount,
      projects: built.projects.map((p) => ({ id: p.id, clientId: found[p.rowIndex] ?? '', label: p.label, ready: p.ready, duplicateOf: p.duplicateOf, issues: p.issues.map((i) => `${i.column}: ${i.message}`) })),
      notFound, videosRendered: 0 as const, mode: 'free' as const, paidCalls: 0 as const,
      outcomeNotice: persisted
        ? 'Projects were created from the saved profiles. Nothing has been rendered, sent or paid for; rendering happens one video at a time in the customer\'s own browser session. Do not report any video as finished.'
        : 'Nothing was saved (this host cannot save projects, or save was false). Nothing has been rendered, sent or paid for.',
    };
  },
});
