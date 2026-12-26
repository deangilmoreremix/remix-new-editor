/**
 * The `projects` port. `buildFactoryProjects` is the host app's own (bulkVideoFactory.ts, passed in: it lives in each host's src/).
 * `getMaster` reads ONE saved project through the host's own route as the acting customer (`GET /api/personalization/project?id=`,
 * which scopes every row to the signed-in user) and turns the row into a master with the host's own converter (passed in).
 *
 * Not bound: `saveFactoryProjects` and `existingProjectIds`. The host has no write route that is safe to give an agent, so the tools
 * report `persisted: false` and an unchecked render plan. Saving from the browser stays the customer's action.
 */
import type { ActorRef, BuildFactoryProjectsFn, ProjectsPort, SmartVideoHttp } from '../../agent-tools/ports'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function createProjectsPort(o: {
  smartvideoFor(actor: ActorRef): SmartVideoHttp
  buildFactoryProjects: BuildFactoryProjectsFn
  /** The host's `projectToMaster(projectStateFromRow(row))`: null when the row cannot be a master. */
  rowToMaster(row: unknown): unknown | null
}): ProjectsPort {
  return {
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
