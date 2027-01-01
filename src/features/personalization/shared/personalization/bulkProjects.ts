/**
 * Editable SmartVideo projects for Postmill Bulk Create rows.
 *
 * Bulk Create used to render MP4s from in-memory input props only: a row could not be opened, edited or saved afterwards. This module
 * saves ONE project per ready row through the saved-project store the app already uses for every personalization project
 * (`POST /api/personalization/project`, table `personalization_saved_projects`: no new table, no migration, no second store). The row
 * is built by the same `factoryProjectRow` the AI agent's `saveFactoryProjects` uses, so a saved row opens in the personalization
 * editor like any other project and can itself be a master.
 *
 *   - Saving a project NEVER renders anything and never calls a paid service. Rendering stays the bounded, sequential, cancelable step.
 *   - Idempotent: the factory project id (master + the row's values) is written into `source.id` (`bulk:<id>`); a row whose project already
 *     exists is found again (`GET ?list=true&sourceId=`) and is not written twice, so a double click, a re-start or a resume never duplicates.
 *   - A few requests at a time (default 3) and cancelable; a failure is reported per row and never stops the batch.
 *   - `projectUrl` is the link the dialog's "Open project" uses: `<this app>/social?openBulkProject=<saved row id>`; SocialPage opens that
 *     project in the personalization editor (`openBulkProject`).
 */
import { FACTORY_ORIGIN_STUDIO, factoryProjectRow, factorySourceId } from '../../../../../services/postmill/host-agent-tools/src/factoryProjectRow'
import type { SaveProjectsContext, SavedProjectResult } from '../../../../../services/postmill/bridge/src/runner'
import { loadProject, type PersonalizationProjectState } from './supabaseProjectPersistence'
import type { PreviewInputProps } from './preview/types'

export const BULK_PROJECT_ROUTE = '/api/personalization/project'
/** The query parameter of the page link that opens a saved bulk project. */
export const OPEN_BULK_PROJECT_PARAM = 'openBulkProject'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** `https://<app>/social?openBulkProject=<id>`; null where the page is not https (a link the dialog could not use) or the id is not a row id. */
export function bulkProjectUrl(origin: string | null | undefined, projectId: string): string | null {
  if (!origin || !UUID.test(projectId)) return null
  try {
    const u = new URL('/social', origin)
    if (u.protocol !== 'https:') return null
    u.searchParams.set(OPEN_BULK_PROJECT_PARAM, projectId)
    return u.toString()
  } catch { return null }
}

/** The id from `?openBulkProject=<uuid>` (or null). */
export function readOpenBulkProject(search: string): string | null {
  const v = new URLSearchParams(search.startsWith('?') ? search : `?${search}`).get(OPEN_BULK_PROJECT_PARAM)
  return v && UUID.test(v) ? v : null
}

const rowId = (body: unknown): string | null => {
  const project = (body as { project?: unknown } | null)?.project
  const row = (Array.isArray(project) ? project[0] : project) as { id?: unknown } | null | undefined
  return typeof row?.id === 'string' && UUID.test(row.id) ? row.id : null
}

export interface SaveBulkProjectsOptions {
  fetchImpl?: typeof fetch
  /** The app's own origin for `projectUrl` (default: this window's). */
  origin?: () => string | null
  /** How many projects are saved at once (default 3). */
  concurrency?: number
}

function failure(status: number): string {
  if (status === 401 || status === 403) return 'Sign in again to save the project.'
  return `The project could not be saved (HTTP ${status}).`
}

/** The `saveProjects` hook of the bridge host: see the header. */
export function createSaveBulkProjects(o: SaveBulkProjectsOptions = {}) {
  const fetchImpl = o.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a))
  const origin = o.origin ?? (() => (typeof window !== 'undefined' ? window.location.origin : null))
  const concurrency = Math.max(1, Math.min(o.concurrency ?? 3, 6))

  /** The saved row id of this factory project when it already exists. Throws when the store cannot answer (never "no"). */
  async function findExisting(sourceId: string, signal: AbortSignal): Promise<string | null> {
    const res = await fetchImpl(`${BULK_PROJECT_ROUTE}?list=true&sourceId=${encodeURIComponent(sourceId)}`, { credentials: 'same-origin', signal })
    if (!res.ok) throw new Error(failure(res.status))
    const rows = ((await res.json().catch(() => null)) as { projects?: unknown } | null)?.projects
    if (!Array.isArray(rows)) return null
    // The route answers with the caller's unfiltered list when no row carries a source id: only an exact match counts.
    const hit = rows.find((r) => (r as { source?: { id?: unknown; originStudio?: unknown } })?.source?.id === sourceId
      && (r as { source?: { originStudio?: unknown } }).source?.originStudio === FACTORY_ORIGIN_STUDIO)
    return rowId({ project: hit })
  }

  async function saveOne(masterId: string, p: SaveProjectsContext<PreviewInputProps>['projects'][number], signal: AbortSignal): Promise<SavedProjectResult> {
    const sid = factorySourceId(p.id)
    if (!sid) return { rowIndex: p.rowIndex, projectId: null, projectUrl: null, error: 'This row has no usable project id.' }
    try {
      let id = await findExisting(sid, signal)
      if (!id) {
        const res = await fetchImpl(BULK_PROJECT_ROUTE, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', signal,
          body: JSON.stringify({ project: factoryProjectRow(masterId, { id: p.id, idempotencyKey: p.idempotencyKey, label: p.label, inputProps: p.inputProps }) }),
        })
        if (!res.ok) throw new Error(failure(res.status))
        id = rowId(await res.json().catch(() => null))
        if (!id) throw new Error('The project store did not return the saved project.')
      }
      return { rowIndex: p.rowIndex, projectId: id, projectUrl: bulkProjectUrl(origin(), id) }
    } catch (e) {
      if (signal.aborted) return { rowIndex: p.rowIndex, projectId: null, projectUrl: null, error: 'Cancelled before the project was saved.' }
      return { rowIndex: p.rowIndex, projectId: null, projectUrl: null, error: e instanceof Error ? e.message : 'The project could not be saved.' }
    }
  }

  return async function saveProjects(ctx: SaveProjectsContext<PreviewInputProps>): Promise<SavedProjectResult[]> {
    const out: SavedProjectResult[] = []
    let next = 0
    const worker = async () => {
      while (!ctx.signal.aborted) {
        const p = ctx.projects[next++]
        if (!p) return
        const r = await saveOne(ctx.masterId, p, ctx.signal)
        out.push(r)
        ctx.onSaved(r)
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, ctx.projects.length) }, worker))
    return out
  }
}

export interface OpenBulkProjectDeps {
  load?: (projectId: string) => Promise<{ ok: boolean; data?: PersonalizationProjectState; error?: string }>
  /** Opens the personalization editor (default: the app's `openPersonalization`, loaded when first needed). */
  open?: (options: Record<string, unknown>) => void | Promise<void>
}

/**
 * Opens one saved bulk project in the existing personalization editor. The editor restores it from the saved-project store by its
 * source id (`bulk:<id>`) exactly as it restores any project, so an edit saves back to the same row.
 */
export async function openBulkProject(projectId: string, deps: OpenBulkProjectDeps = {}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!UUID.test(projectId)) return { ok: false, error: 'That is not a project id.' }
  const loaded = await (deps.load ?? ((id) => loadProject({ projectId: id })))(projectId)
  const state = loaded.data
  if (!loaded.ok || !state || !state.sourceDemoId) return { ok: false, error: loaded.error || 'That project could not be found.' }
  const media = state.previewVideo?.url || state.sourceMedia || null
  const source = {
    sourceType: 'studio-project',
    id: state.sourceDemoId,
    title: state.previewVideo?.title || state.ctaHeadline || 'Bulk Create project',
    mediaType: media ? 'video' : 'prompt-only',
    sourceMedia: media,
    poster: state.previewVideo?.poster ?? null,
    shortPrompt: '', fullPrompt: '', originalPrompt: '',
    sourceMetadata: { originStudio: state.originStudio || FACTORY_ORIGIN_STUDIO, bulkProjectId: projectId },
  }
  const open = deps.open ?? (async (opts: Record<string, unknown>) => { (await import('../../mount.jsx')).openPersonalization(opts) })
  await open({ source, access: 'authenticated', originStudio: state.originStudio || FACTORY_ORIGIN_STUDIO, resume: true })
  return { ok: true }
}
