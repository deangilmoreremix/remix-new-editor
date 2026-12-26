/**
 * Entry of the SmartVideo agent tools for the Postmill backend (remix-new-editor = SmartVideo AI, smartvid.app, app id `smartvid`).
 * Built by `npm run build:postmill-agent-tools` into tools/postmill-agent-tools/dist/smartvideo-agent-tools.mjs; that file's ABSOLUTE PATH inside
 * the Postmill image is the value of SMARTVIDEO_AGENT_TOOLS_MODULE (docs/postmill/DEPLOYMENT_CONFIGURATION.md). It is imported by patch 0003's hook
 * inside the Postmill backend process, where `pg` is installed (it is left external, not bundled). A bad or missing setting throws at import time so the
 * backend does not boot with half a tool set. All behaviour lives in services/postmill/host-agent-tools (createFromEnv); this file only supplies what is
 * SmartVideo AI's own: its app id, its factory builder and its saved-project converter.
 */
import { createFromEnv } from '../../services/postmill/host-agent-tools/src/fromEnv'
import { buildFactoryProjects } from '../../src/features/personalization/shared/personalization/bulkVideoFactory'
import { projectStateFromRow } from '../../src/features/personalization/shared/personalization/supabaseProjectPersistence'
import { projectToMaster } from '../../src/features/personalization/shared/personalization/postmillMasters'

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}
const databaseUrl = env.DATABASE_URL
if (!databaseUrl) throw new Error('DATABASE_URL is missing (the Postmill runtime database URL; it is Postmill\'s own and already set).')

const pgName = 'pg'
const pg: { Pool: new (o: { connectionString: string; max: number }) => { query(text: string, params?: unknown[]): Promise<{ rows: any[]; rowCount: number | null }> } } =
  ((await import(pgName)) as any).default ?? (await import(pgName))
const pool = new pg.Pool({ connectionString: databaseUrl, max: 3 })

export const createSmartVideoTools = createFromEnv({
  env,
  appId: 'smartvid',
  sql: { query: async (text, params) => { const r = await pool.query(text, params as unknown[]); return { rows: r.rows, rowCount: r.rowCount ?? r.rows.length } } },
  buildFactoryProjects: buildFactoryProjects as never,
  rowToMaster: (row) => projectToMaster(projectStateFromRow(row)),
})
