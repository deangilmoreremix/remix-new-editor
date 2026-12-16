// Database safety guard for the shared Postmill service.
//
// Postmill lives in a dedicated `postmill` schema inside the EXISTING SmartVideo Supabase database. Nothing here talks to a
// database: it only decides whether a SQL file, a connection string or a command is allowed to be used against it.
// Zero dependencies (node:*) so it runs anywhere, including CI-less review.

export const SCHEMA = 'postmill';
/** Schemas the Postmill migration may reference besides its own. `extensions` is where Supabase keeps pgvector. */
const READ_ONLY_REFERENCE_SCHEMAS = new Set(['extensions']);

/** Split SQL into statements, ignoring `--` comments and respecting quotes and $$ bodies. */
export function splitStatements(sql) {
  const out = []; let cur = ''; let i = 0; let q = null; let dollar = null
  while (i < sql.length) {
    const c = sql[i]; const two = sql.slice(i, i + 2)
    if (!q && !dollar && two === '--') { while (i < sql.length && sql[i] !== '\n') i++; continue }
    if (!q && !dollar && two === '/*') { const e = sql.indexOf('*/', i + 2); i = e < 0 ? sql.length : e + 2; continue }
    if (dollar) { if (sql.startsWith(dollar, i)) { cur += dollar; i += dollar.length; dollar = null } else { cur += c; i++ } continue }
    if (q) { cur += c; if (c === q) { if (sql[i + 1] === q) { cur += q; i++ } else q = null } i++; continue }
    if (c === "'" || c === '"') { q = c; cur += c; i++; continue }
    const d = /^\$[A-Za-z_]*\$/.exec(sql.slice(i))
    if (d) { dollar = d[0]; cur += d[0]; i += d[0].length; continue }
    if (c === ';') { if (cur.trim()) out.push(cur.trim()); cur = ''; i++; continue }
    cur += c; i++
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

const norm = (s) => s.replace(/\s+/g, ' ').trim()
/** Statement with quoted identifiers and string literals blanked, so a column named "role" or a table "User" is not mistaken for a keyword. */
const bare = (s) => s.replace(/'(?:[^']|'')*'/g, "''").replace(/"(?:[^"]|"")*"/g, '""')

/** Qualified names like "public"."User" or auth.users or storage.objects, outside string literals. */
function qualifiedSchemas(stmt) {
  const noStrings = stmt.replace(/'(?:[^']|'')*'/g, "''")
  const found = new Set()
  for (const m of noStrings.matchAll(/(?:^|[^\w"$.])(?:"([A-Za-z_][\w$]*)"|([A-Za-z_][\w$]*))\s*\.\s*(?:"[^"]+"|[A-Za-z_][\w$]*)/g)) found.add((m[1] ?? m[2]).toLowerCase())
  return [...found]
}

/**
 * Check one migration file's SQL. Allowed: SET [LOCAL] search_path = postmill[, extensions], BEGIN/COMMIT,
 * and CREATE TABLE/INDEX/UNIQUE INDEX/TYPE and ALTER TABLE ... ADD CONSTRAINT / ADD COLUMN that stay in the postmill schema.
 * Everything else (DROP, TRUNCATE, DELETE, UPDATE, INSERT, GRANT, REVOKE, extension changes, functions, triggers, other schemas,
 * qualified references to existing SmartVideo or Supabase-managed schemas) is rejected.
 */
export function checkMigrationSql(sql) {
  const violations = []
  let sawSearchPath = false
  for (const raw of splitStatements(sql)) {
    const s = norm(raw); const u = s.toUpperCase()
    const bad = (why) => violations.push({ statement: s.slice(0, 160), why })
    if (u === 'BEGIN' || u === 'COMMIT') continue
    if (/^SET LOCAL search_path = "?postmill"?(, ?"?extensions"?)?$/i.test(s)) { sawSearchPath = true; continue }
    if (/^CREATE SCHEMA/i.test(s)) { bad('Migrations never create schemas: the postmill schema is prepared once by the approved admin step (admin/00_prepare_postmill.sql).'); continue }
    if (/^(DROP|TRUNCATE|DELETE|UPDATE|INSERT|GRANT|REVOKE|COPY|VACUUM|REINDEX|CLUSTER|REASSIGN|SECURITY|DO)\b/i.test(s)) { bad(`${u.split(' ')[0]} is not allowed in a Postmill migration.`); continue }
    if (/\b(EXTENSION|FUNCTION|PROCEDURE|TRIGGER|POLICY|PUBLICATION|SUBSCRIPTION|ROLE|USER|OWNER TO|DATABASE|EVENT TRIGGER)\b/i.test(bare(s))) { bad('Extensions, functions, triggers, policies, roles and ownership changes need separate reviewed approval.'); continue }
    const ok = /^CREATE (UNIQUE )?INDEX\b/i.test(s) || /^CREATE TABLE\b/i.test(s) || /^CREATE TYPE\b/i.test(s) || /^ALTER TABLE\b/i.test(s)
    if (!ok) { bad('Statement type is not on the allow-list.'); continue }
    if (/^ALTER TABLE\b/i.test(s) && !/\b(ADD CONSTRAINT|ADD COLUMN)\b/i.test(s)) { bad('Only ADD CONSTRAINT / ADD COLUMN are allowed (no DROP/ALTER COLUMN/RENAME).'); continue }
    for (const sch of qualifiedSchemas(s)) {
      if (sch === SCHEMA || READ_ONLY_REFERENCE_SCHEMAS.has(sch)) continue
      // `REFERENCES "Table"(col)` and "Table"."col" forms are table.column, not schema.table: only flag known foreign schemas.
      if (['public', 'auth', 'storage', 'realtime', 'vault', 'cron', 'net', 'graphql', 'graphql_public', 'supabase_migrations', 'pgbouncer', 'drizzle', 'agentos', 'bba', 'smartcrm', 'subwaytakes', 'pg_catalog', 'information_schema'].includes(sch)) bad(`References existing schema "${sch}".`)
    }
  }
  if (!sawSearchPath) violations.push({ statement: '', why: 'Migration must SET LOCAL search_path = postmill[, extensions] so every object lands in postmill.' })
  return { ok: violations.length === 0, violations }
}

/** The Postmill service may only connect to the approved host/database with its own schema and a non-owner role. */
export function checkDatabaseUrl(url, { allowedHost, allowedDatabase = 'postgres', allowOwnerRole = false } = {}) {
  const problems = []
  let u
  try { u = new URL(url) } catch { return { ok: false, problems: ['DATABASE_URL is not a valid URL.'] } }
  if (!/^postgres(ql)?:$/.test(u.protocol)) problems.push('DATABASE_URL must be postgres://.')
  if (!allowedHost) problems.push('POSTMILL_ALLOWED_DB_HOST is not set: refusing to guess which database is approved.')
  else if (!(u.hostname === allowedHost || u.hostname.endsWith(`.${allowedHost}`) || u.hostname.includes(allowedHost))) problems.push(`Host is not the approved database (${allowedHost}).`)
  if (u.searchParams.get('schema') !== SCHEMA) problems.push(`DATABASE_URL must contain schema=${SCHEMA}.`)
  const db = decodeURIComponent(u.pathname.replace(/^\//, ''))
  if (db !== allowedDatabase) problems.push(`Database "${db}" is not the approved database "${allowedDatabase}".`)
  const user = decodeURIComponent(u.username).split('.')[0]
  if (!allowOwnerRole && ['postgres', 'supabase_admin', 'service_role', 'dashboard_user', 'cli_login_postgres'].includes(user)) problems.push(`Role "${user}" is an owner/admin role. Use the restricted postmill_runtime or postmill_migrator role.`)
  return { ok: problems.length === 0, problems }
}

const FORBIDDEN_PRISMA = [
  [/\bdb\s+push\b/, '`prisma db push` can drop columns and data.'],
  [/--accept-data-loss/, '`--accept-data-loss` is never allowed on the shared database.'],
  [/--force-reset/, '`--force-reset` wipes the schema.'],
  [/\bmigrate\s+reset\b/, '`prisma migrate reset` drops and recreates the schema.'],
  [/\bmigrate\s+dev\b/, '`prisma migrate dev` needs a shadow database and can reset.'],
  [/\bprisma-reset\b|\bprisma-db-push\b|\bprisma-migrate-dev\b/, 'Upstream reset/push/dev scripts are disabled for the shared database.'],
  [/\bpm2-run\b|\bpnpm\s+(run\s+)?pm2(\s|$)|dev-entrypoint/, 'Upstream startup (pm2-run / dev-entrypoint.sh) runs migrations or db push automatically. Use services/postmill/bin/start.sh.'],
  [/\bDROP\s+(SCHEMA|DATABASE|TABLE)\b/i, 'Destructive DDL.'],
]

/** Reject a command line (script or CI step) that could reset or push to the shared database. */
export function checkCommand(command) {
  const problems = FORBIDDEN_PRISMA.filter(([re]) => re.test(command)).map(([, why]) => why)
  return { ok: problems.length === 0, problems }
}

/**
 * The one-time admin step (run by a person with approval, not by the app): create the postmill schema, two restricted roles and
 * their grants. Anything else is rejected. Role passwords come from psql variables, never from the file.
 */
export function checkAdminSql(sql) {
  const violations = []
  for (const raw of splitStatements(sql)) {
    const s = norm(raw); const b = bare(s)
    const bad = (why) => violations.push({ statement: s.slice(0, 160), why })
    if (/^(BEGIN|COMMIT)$/i.test(s)) continue
    if (/^CREATE SCHEMA IF NOT EXISTS postmill AUTHORIZATION postmill_migrator$/i.test(s)) continue
    if (/^CREATE ROLE postmill_(migrator|runtime) LOGIN PASSWORD :'[a-z_]+' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS$/i.test(s)) continue
    if (/^ALTER ROLE postmill_(migrator|runtime) SET search_path = postmill, extensions$/i.test(s)) continue
    if (/^GRANT USAGE ON SCHEMA extensions TO postmill_(migrator|runtime)(, postmill_(migrator|runtime))?$/i.test(s)) continue
    if (/^GRANT USAGE ON SCHEMA postmill TO postmill_runtime$/i.test(s)) continue
    if (/^ALTER DEFAULT PRIVILEGES FOR ROLE postmill_migrator IN SCHEMA postmill GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO postmill_runtime$/i.test(s)) continue
    if (/^ALTER DEFAULT PRIVILEGES FOR ROLE postmill_migrator IN SCHEMA postmill GRANT USAGE, SELECT ON SEQUENCES TO postmill_runtime$/i.test(s)) continue
    if (/^REVOKE ALL ON SCHEMA postmill FROM PUBLIC$/i.test(s)) continue
    bad(`Not on the admin allow-list${/\b(DROP|TRUNCATE|DELETE|UPDATE|INSERT|EXTENSION)\b/i.test(b) ? ' (destructive or extension change)' : ''}.`)
  }
  return { ok: violations.length === 0, violations }
}
