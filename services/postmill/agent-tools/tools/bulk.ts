import { z } from 'zod';
import { hashArgs } from '../hygiene';
import { FEATURES } from '../ports';
import { ToolUserError, defineSpec } from '../permissions';

/** Mirrors `FieldTarget` in bulkVideoFactory.ts. The factory itself rejects anything else; this keeps the schema honest. */
const FIELD_TARGETS = [
  'businessName', 'headline', 'offer', 'cta', 'phone', 'website', 'contactExtra',
  'logoUrl', 'productUrl', 'serviceUrl', 'backgroundUrl', 'audioUrl', 'primaryColor', 'accentColor', 'textColor',
] as const;
const MEDIA_TARGETS = new Set<string>(['logoUrl', 'productUrl', 'serviceUrl', 'backgroundUrl', 'audioUrl']);
const MAX_ROWS = 500; // the largest bulk campaign tier

const Cell = z.union([z.string().max(2000), z.number(), z.boolean(), z.null()]);
const projectId = z.string().regex(/^[A-Za-z0-9_.:@-]{1,160}$/);

/** A cell as the factory reads it: `=IMAGE("https://...")` is the URL inside. */
const cellText = (raw: unknown): string => {
  const text = String(raw ?? '').trim();
  const m = /^=IMAGE\(\s*"([^"]*)"\s*\)$/i.exec(text);
  return (m ? m[1] : text).trim();
};

export const createBulkProjects = defineSpec({
  name: 'smartvideoBulkProjectsCreate',
  title: 'Create Bulk Video Projects',
  description: 'Turn a table of rows (one business per row) into one editable, personalized video PROJECT each, cloned from a saved master project, using the Bulk Create factory. Reports invalid rows and exact duplicates instead of dropping them. This is Free Personalization Mode: it creates projects only, makes zero paid calls, renders no video and nothing leaves the system.',
  sideEffect: 'write',
  feature: FEATURES.bulkVideo,
  input: z.object({
    masterId: projectId.describe('Id of the saved master project to clone'),
    rows: z.array(z.record(z.string().max(80), Cell)).min(1).max(MAX_ROWS),
    fieldMap: z.record(z.string().max(80), z.enum(FIELD_TARGETS).nullable()).describe('Column name -> where it goes in the video; null leaves the column unused'),
    save: z.boolean().optional().describe('Persist the ready projects (default true). false only reports what would be created.'),
  }).strict().refine((a) => Object.keys(a.fieldMap).length <= 60, { message: 'fieldMap has too many columns' }),
  output: z.object({
    status: z.literal('ok'),
    masterId: z.string(),
    counts: z.object({ rows: z.number(), ready: z.number(), invalid: z.number(), duplicates: z.number() }),
    persisted: z.boolean(),
    savedCount: z.number(),
    projects: z.array(z.object({
      id: z.string(), rowIndex: z.number(), label: z.string(), ready: z.boolean(), duplicateOf: z.string().nullable(),
      issues: z.array(z.string()),
    })),
    videosRendered: z.literal(0),
    mode: z.literal('free'),
    paidCalls: z.literal(0),
    notice: z.string(),
  }),
  // Media cells must be public https URLs. The factory checks this too (and reports it per row); checking here as well
  // means a single bad cell stops the whole call before anything is saved.
  urls: (a) => {
    const mediaColumns = Object.entries(a.fieldMap as Record<string, string | null>).filter(([, t]) => t && MEDIA_TARGETS.has(t)).map(([c]) => c);
    return a.rows.flatMap((row: Record<string, unknown>) => mediaColumns.map((c) => cellText(row[c])).filter(Boolean));
  },
  summarize: (a) => `Create up to ${a.rows.length} video projects from master ${a.masterId}`,
  async handler(args, { actor, deps }) {
    const master = await deps.projects.getMaster(actor, args.masterId);
    if (!master) throw new ToolUserError('not_found', 'No master project with that id for this customer.');
    const built = deps.projects.buildFactoryProjects(args.masterId, master, args.rows, args.fieldMap);
    const ready = built.projects.filter((p) => p.ready);
    let savedCount = 0;
    let persisted = false;
    if (args.save !== false && deps.projects.saveFactoryProjects && ready.length) {
      const saved = await deps.projects.saveFactoryProjects(actor, args.masterId, ready.map((p) => ({ id: p.id, idempotencyKey: p.idempotencyKey, label: p.label, inputProps: p.inputProps })));
      savedCount = saved.savedIds.length;
      persisted = true;
    }
    return {
      status: 'ok' as const,
      masterId: args.masterId,
      counts: built.counts,
      persisted,
      savedCount,
      projects: built.projects.map((p) => ({ id: p.id, rowIndex: p.rowIndex, label: p.label, ready: p.ready, duplicateOf: p.duplicateOf, issues: p.issues.map((i) => `${i.column}: ${i.message}`) })),
      videosRendered: 0 as const,
      mode: 'free' as const,
      paidCalls: 0 as const,
      notice: persisted
        ? `${savedCount} project(s) saved. These are projects, not videos: nothing has been rendered.`
        : 'Nothing was saved (dry run, or this host cannot save projects). These are projects, not videos: nothing has been rendered.',
    };
  },
});

export const prepareRenderBatch = defineSpec({
  name: 'smartvideoRenderBatchPrepare',
  title: 'Prepare Render Batch',
  description: 'Prepare an ordered render PLAN for saved projects. It does not render anything and cannot: rendering runs in the customer\'s own browser (one video at a time) and only while they have SmartVideo open and signed in. The plan is handed to that browser session to execute. Never tell the person a video exists because a plan was prepared.',
  sideEffect: 'read',
  feature: FEATURES.bulkVideo,
  input: z.object({ projectIds: z.array(projectId).min(1).max(MAX_ROWS) }).strict(),
  output: z.object({
    status: z.literal('ok'),
    planId: z.string(),
    rendered: z.literal(false),
    videosRendered: z.literal(0),
    items: z.array(z.object({ order: z.number(), projectId: z.string(), state: z.literal('planned') })),
    unknownProjectIds: z.array(z.string()),
    projectIdsChecked: z.boolean(),
    execution: z.object({
      executor: z.literal('customer_browser_session'),
      requiresActiveBrowserSession: z.literal(true),
      serverSideRendering: z.literal(false),
      concurrency: z.literal(1),
    }),
    notice: z.string(),
  }),
  summarize: (a) => `Prepare a render plan for ${a.projectIds.length} project(s)`,
  async handler(args, { actor, deps }) {
    const unique = [...new Set<string>(args.projectIds)];
    let known = unique;
    let checked = false;
    if (deps.projects.existingProjectIds) {
      const existing = new Set(await deps.projects.existingProjectIds(actor, unique));
      known = unique.filter((id) => existing.has(id));
      checked = true;
    }
    const unknown = checked ? unique.filter((id) => !known.includes(id)) : [];
    return {
      status: 'ok' as const,
      planId: hashArgs({ actor: actor.orgId, ids: known }).slice(0, 24),
      rendered: false as const,
      videosRendered: 0 as const,
      items: known.map((id, i) => ({ order: i + 1, projectId: id, state: 'planned' as const })),
      unknownProjectIds: unknown,
      projectIdsChecked: checked,
      execution: { executor: 'customer_browser_session' as const, requiresActiveBrowserSession: true as const, serverSideRendering: false as const, concurrency: 1 as const },
      notice: 'This is a plan only. Nothing has been rendered. Rendering happens one video at a time in the customer\'s own browser and only while SmartVideo is open and signed in; no video exists until that session finishes each one. Do not report any of these as done.',
    };
  },
});
