/**
 * The `projects` port. `buildFactoryProjects` is the host app's own (bulkVideoFactory.ts, passed in: it lives in each host's src/).
 * `getMaster` reads ONE saved project through the host's own route as the acting customer (`GET /api/personalization/project?id=`,
 * which scopes every row to the signed-in user) and turns the row into a master with the host's own converter (passed in).
 *
 * `saveFactoryProjects` and `existingProjectIds` (slice H) go through the same store, as the same customer: `GET ?list=true&sourceId=` and
 * `POST /api/personalization/project` (the host's SECURITY DEFINER upsert, which scopes every row to the signed-in user). They are bound ONLY
 * when `withStore` is true (env `POSTMILL_AGENT_PROJECT_STORE=1`), because the host must first accept the actor token on exactly those two
 * routes (today it accepts it on read routes only). Unbound, the tools report `persisted: false` and an unchecked render plan, as before.
 * Idempotent by factory project id: the id is written into the row's `source.id` (see factoryProjectRow.ts); a project whose id is already
 * there is not written again. Nothing is rendered, sent or paid for.
 */
import type { ActorRef, BuildFactoryProjectsFn, ProjectsPort, SmartVideoHttp } from '../../agent-tools/ports'
import { ToolUserError } from '../../agent-tools/permissions'
import { FACTORY_ORIGIN_STUDIO, factoryProjectRow, factorySourceId } from './factoryProjectRow'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function createProjectsPort(o: {
  smartvideoFor(actor: ActorRef): SmartVideoHttp
  buildFactoryProjects: BuildFactoryProjectsFn
  /** The host's `projectToMaster(projectStateFromRow(row))`: null when the row cannot be a master. */
  rowToMaster(row: unknown): unknown | null
  /** Bind `saveFactoryProjects` / `existingProjectIds` (the host accepts the actor token on the project store routes). Default false. */
  withStore?: boolean
}): ProjectsPort {
  const sourceOf = (row: unknown): string => {
    const src = (row as { source?: { id?: unknown; originStudio?: unknown } } | null)?.source
    return src && src.originStudio === FACTORY_ORIGIN_STUDIO && typeof src.id === 'string' ? src.id : ''
  }
  /** Does this customer already have a saved project stored under this factory id? Throws when the store cannot answer (never "no"). */
  const exists = async (actor: ActorRef, projectId: string): Promise<boolean> => {
    const sid = factorySourceId(projectId)
    if (!sid) return false
    const res = await o.smartvideoFor(actor).request({ method: 'GET', path: '/api/personalization/project', query: { list: 'true', sourceId: sid } })
    if (res.status !== 200) throw new ToolUserError('projects_unavailable', 'The saved-project store could not be read, so nothing was changed.')
    const rows = (res.body as { projects?: unknown } | null)?.projects
    // The host answers with the caller's unfiltered list when no row carries a source id; only an exact match counts.
    return Array.isArray(rows) && rows.some((r) => sourceOf(r) === sid)
  }
  const inflight = new Map<string, Promise<boolean>>()
  const store: Pick<ProjectsPort, 'saveFactoryProjects' | 'existingProjectIds'> = {
    async existingProjectIds(actor, ids) {
      const out: string[] = []
      for (const id of [...new Set(ids)].slice(0, 200)) if (await exists(actor, id)) out.push(id)
      return out
    },
    async saveFactoryProjects(actor, masterId, projects) {
      if (projects.length > 200) throw new ToolUserError('too_many_projects', 'At most 200 projects can be saved in one call.')
      const savedIds: string[] = []
      for (const p of projects) {
        const sid = factorySourceId(p.id)
        if (!sid) continue
        const slot = `${actor.userId}\u0000${sid}`
        const running = inflight.get(slot)
        const work = running ?? (async () => {
          if (await exists(actor, p.id)) return true
          const res = await o.smartvideoFor(actor).request({ method: 'POST', path: '/api/personalization/project', body: { project: factoryProjectRow(masterId, p) } })
          if (res.status !== 200 || (res.body as { ok?: unknown } | null)?.ok !== true) throw new ToolUserError('projects_not_saved', 'The saved-project store did not accept the project, so it was not saved.')
          return true
        })()
        if (!running) { inflight.set(slot, work); work.then(() => inflight.delete(slot), () => inflight.delete(slot)) }
        if (await work) savedIds.push(p.id)
      }
      return { savedIds }
    },
  }
  return {
    ...(o.withStore ? store : {}),
    buildFactoryProjects: o.buildFactoryProjects,
    async getMaster(actor, masterId) {
      if (!UUID.test(String(masterId))) return null
      const res = await o.smartvideoFor(actor).request({ method: 'GET', path: '/api/personalization/project', query: { id: masterId } })
      if (res.status !== 200) return null
      const row = (res.body as { project?: unknown; data?: unknown } | null)?.project ?? (res.body as { data?: unknown } | null)?.data
      return row ? o.rowToMaster(row) : null
    },
  }
}
