// Database safety guard for the shared Postmill service.
//
// Postmill lives in a dedicated `postmill` schema inside the EXISTING SmartVideo Supabase database. Nothing here talks to a
// database: it only decides whether a SQL file, a connection string or a command is allowed to be used against it.
// Zero dependencies (node:*) so it runs anywhere, including CI-less review.

export const SCHEMA = 'postmill';

// ───────────────────────────── SQL lexer ─────────────────────────────
// The guard is FAIL-CLOSED and token based, not keyword-regex based. SQL is first tokenized the way PostgreSQL does it
// (comments incl. nested /* */, 'strings' with '' escapes, E'' strings with backslash escapes, B/X/N/U& strings,
// "quoted identifiers" with "" escapes, $tag$ dollar-quoted bodies, $1 parameters, psql :'variables'). Anything that does
// not lex cleanly (unterminated quote or comment, stray backslash = psql meta-command, stray $) is a violation, and every
// statement must then match an explicit allow-list of token shapes. Unknown means rejected.

export class SqlLexError extends Error {}

const ID_START = /[A-Za-z_\u0080-￿]/
const ID_PART = /[A-Za-z0-9_$\u0080-￿]/
const OP_CHAR = /[+\-*/<>=~!@#%^&|`?]/
const NUM = /(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/y
const DOLLAR_TAG = /\$(?:[A-Za-z_\u0080-￿][A-Za-z0-9_\u0080-￿]*)?\$/y

/**
 * Token: { t: 'word'|'qident'|'string'|'dollar'|'num'|'param'|'psqlvar'|'op'|'punct', v: raw text, n: normalized value, start, end }.
 * `n` is the lower-cased text for an unquoted word, the unescaped content for a quoted identifier or string.
 */
export function tokenize(sql) {
  const toks = []
  const n = sql.length
  let i = 0
  const err = (m, at = i) => { throw new SqlLexError(`${m} (offset ${at})`) }
  const push = (t, start, end, norm, extra) => toks.push({ t, v: sql.slice(start, end), n: norm, start, end, ...extra })
  const readQuoted = (open, q, backslash) => {
    let j = open + 1; let out = ''
    for (;;) {
      if (j >= n) err(q === "'" ? 'unterminated string literal' : 'unterminated quoted identifier', open)
      const d = sql[j]
      if (backslash && d === '\\') { out += sql.slice(j, j + 2); j += 2; continue }
      if (d === q) { if (sql[j + 1] === q) { out += q; j += 2; continue } return { value: out, end: j + 1 } }
      out += d; j++
    }
  }
  while (i < n) {
    const c = sql[i]
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f' || c === '\v') { i++; continue }
    if (c === '\0') err('NUL byte')
    if (c === '-' && sql[i + 1] === '-') { while (i < n && sql[i] !== '\n' && sql[i] !== '\r') i++; continue }
    if (c === '/' && sql[i + 1] === '*') {
      let depth = 1; let j = i + 2
      while (j < n && depth > 0) { if (sql.startsWith('/*', j)) { depth++; j += 2 } else if (sql.startsWith('*/', j)) { depth--; j += 2 } else j++ }
      if (depth) err('unterminated block comment')
      i = j; continue
    }
    if (c === '\\') err('backslash outside a quoted string (psql meta-command?)')
    if (ID_START.test(c)) {
      let j = i + 1
      while (j < n && ID_PART.test(sql[j])) j++
      const w = sql.slice(i, j); const lw = w.toLowerCase()
      if (sql[j] === "'" && (lw === 'e' || lw === 'b' || lw === 'x' || lw === 'n')) {
        const r = readQuoted(j, "'", lw === 'e'); push('string', i, r.end, r.value, { prefix: lw }); i = r.end; continue
      }
      if (lw === 'u' && sql[j] === '&' && (sql[j + 1] === "'" || sql[j + 1] === '"')) {
        const q = sql[j + 1]; const r = readQuoted(j + 1, q, false); push(q === "'" ? 'string' : 'qident', i, r.end, r.value, { prefix: 'u&' }); i = r.end; continue
      }
      push('word', i, j, lw); i = j; continue
    }
    if (c === '"') { const r = readQuoted(i, '"', false); if (r.value === '') err('zero-length quoted identifier'); push('qident', i, r.end, r.value); i = r.end; continue }
    if (c === "'") { const r = readQuoted(i, "'", false); push('string', i, r.end, r.value); i = r.end; continue }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(sql[i + 1] ?? ''))) { NUM.lastIndex = i; const m = NUM.exec(sql); push('num', i, i + m[0].length, m[0]); i += m[0].length; continue }
    if (c === '$') {
      if (/[0-9]/.test(sql[i + 1] ?? '')) { let j = i + 1; while (/[0-9]/.test(sql[j] ?? '')) j++; push('param', i, j, sql.slice(i, j)); i = j; continue }
      DOLLAR_TAG.lastIndex = i
      const m = DOLLAR_TAG.exec(sql)
      if (!m) err('stray $')
      const e = sql.indexOf(m[0], i + m[0].length)
      if (e < 0) err(`unterminated dollar-quoted string ${m[0]}`)
      push('dollar', i, e + m[0].length, sql.slice(i + m[0].length, e)); i = e + m[0].length; continue
    }
    if (c === ':') {
      if (sql[i + 1] === ':') { push('op', i, i + 2, '::'); i += 2; continue }
      const q = sql[i + 1]
      if (q === "'" || q === '"') { const e = sql.indexOf(q, i + 2); if (e < 0) err('unterminated psql variable'); push('psqlvar', i, e + 1, sql.slice(i + 2, e)); i = e + 1; continue }
      if (q && ID_START.test(q)) { let j = i + 2; while (j < n && ID_PART.test(sql[j])) j++; push('psqlvar', i, j, sql.slice(i + 1, j)); i = j; continue }
      push('punct', i, i + 1, ':'); i++; continue
    }
    if ('()[],.;'.includes(c)) { push('punct', i, i + 1, c); i++; continue }
    if (OP_CHAR.test(c)) {
      let j = i + 1
      while (j < n && OP_CHAR.test(sql[j]) && !(sql[j] === '-' && sql[j + 1] === '-') && !(sql[j] === '/' && sql[j + 1] === '*')) j++
      push('op', i, j, sql.slice(i, j)); i = j; continue
    }
    err(`unexpected character ${JSON.stringify(c)}`)
  }
  return toks
}

/** Tokens grouped into statements at top-level `;`. Throws SqlLexError if the SQL does not lex. */
export function statementsOf(sql) {
  const out = []; let cur = []
  for (const t of tokenize(sql)) {
    if (t.t === 'punct' && t.v === ';') { if (cur.length) out.push(cur); cur = [] } else cur.push(t)
  }
  if (cur.length) out.push(cur)
  return out
}

/** Split SQL into statements (source text, comments outside the statement dropped). Throws SqlLexError on malformed SQL. */
export function splitStatements(sql) {
  return statementsOf(sql).map((T) => sql.slice(T[0].start, T[T.length - 1].end))
}

const text = (T) => T.map((t) => t.v).join(' ').replace(/\s+/g, ' ')
const isName = (t) => !!t && (t.t === 'word' || t.t === 'qident')
const isW = (t, w) => !!t && t.t === 'word' && t.n === w
const isP = (t, p) => !!t && t.t === 'punct' && t.v === p

/** Parse `a`, `a.b`, `a.b.c` starting at i. Returns { parts, end } (end exclusive) or null. */
function parseName(T, i) {
  if (!isName(T[i])) return null
  const parts = [T[i].n]; let j = i + 1
  while (isP(T[j], '.') && isName(T[j + 1])) { parts.push(T[j + 1].n); j += 2 }
  return { parts, end: j }
}

/** Index of the `)` matching the `(` at i, or -1. */
function matchParen(T, i) {
  let d = 0
  for (let j = i; j < T.length; j++) { if (isP(T[j], '(')) d++; else if (isP(T[j], ')')) { d--; if (d === 0) return j } }
  return -1
}

/** Canonical form for allow-list matching: simple quoted identifiers equal their unquoted spelling; "Mixed" stays quoted. */
function canon(T) {
  return T.map((t) => {
    if (t.t === 'word') return t.n
    if (t.t === 'qident') return /^[a-z_][a-z0-9_$]*$/.test(t.n) && !t.prefix ? t.n : `"${t.n}"`
    if (t.t === 'string') return `'${t.n}'`
    if (t.t === 'psqlvar') return `:'${t.n}'`
    return t.v
  }).join(' ')
}

/** Words that are never valid inside a CREATE/ALTER body we accept (subqueries, DML, other DDL, object-reference casts). */
const BODY_FORBIDDEN = new Set(['select', 'insert', 'delete', 'update', 'set', 'execute', 'drop', 'truncate', 'grant', 'revoke', 'copy', 'from', 'union', 'returning', 'like', 'inherits', 'partition', 'tablespace',
  'regclass', 'regproc', 'regprocedure', 'regoper', 'regoperator', 'regnamespace', 'regrole', 'regtype', 'regconfig', 'regdictionary', 'regcollation'])
/** Unquoted words that may be directly followed by `(` (type modifiers and clause keywords), plus the few scalar functions a default may call. */
const PAREN_OK = new Set(['varchar', 'char', 'character', 'varying', 'numeric', 'decimal', 'timestamp', 'timestamptz', 'time', 'timetz', 'interval', 'bit', 'varbit', 'vector', 'halfvec', 'sparsevec',
  'primary', 'key', 'unique', 'check', 'foreign', 'references', 'using', 'with', 'include', 'in', 'and', 'or', 'not', 'on', 'default', 'as', 'enum', 'exists',
  'btree', 'hash', 'gist', 'gin', 'brin', 'spgist', 'hnsw', 'ivfflat'])
const SAFE_FUNCTIONS = new Set(['now', 'gen_random_uuid', 'lower', 'upper', 'coalesce', 'nullif', 'length', 'char_length'])
const INDEX_METHODS = new Set(['btree', 'hash', 'gist', 'gin', 'brin', 'spgist', 'hnsw', 'ivfflat'])
/** Names a migration may take from the `extensions` schema (pgvector types and operator classes). */
const EXTENSION_NAMES = /^(vector|halfvec|sparsevec|(vector|halfvec|sparsevec|bit)_(l1|l2|ip|cosine|hamming|jaccard)_ops)$/

/** Violations for one CREATE/ALTER body. `defined` = indexes of name tokens that are validated separately as definition targets. */
function scanBody(T, defined, bad) {
  let depth = 0
  for (let i = 0; i < T.length; i++) {
    const t = T[i]
    if (t.t === 'punct' && t.v === '(') depth++
    if (t.t === 'punct' && t.v === ')') { depth--; if (depth < 0) { bad('Unbalanced parentheses.'); return } }
  }
  if (depth !== 0) { bad('Unbalanced parentheses.'); return }
  for (let i = 0; i < T.length; i++) {
    const t = T[i]
    if (defined.has(i)) { const p = parseName(T, i); i = p.end - 1; continue }
    if (t.t === 'param' || t.t === 'psqlvar') { bad(`${t.t === 'param' ? 'Bind parameter' : 'psql variable'} ${t.v} is not allowed in a migration.`); continue }
    if (t.t === 'punct' && t.v === '.') { bad('Malformed qualified name.'); continue }
    if (!isName(t)) continue
    const prev = T[i - 1]
    const p = parseName(T, i)
    if (isP(T[p.end], '.')) bad('Malformed qualified name.')
    const afterRefs = isW(prev, 'references')
    if (p.parts.length > 2) bad(`Catalog-qualified name ${p.parts.join('.')} is not allowed.`)
    else if (p.parts.length === 2) {
      const [sch, obj] = p.parts
      if (sch === SCHEMA) { /* own schema */ }
      else if (sch === 'extensions' && EXTENSION_NAMES.test(obj) && !afterRefs) { /* pgvector type / operator class */ }
      else bad(`References schema "${sch}" (${p.parts.join('.')}): only postmill objects and pgvector types in extensions are allowed.`)
      if (isP(T[p.end], '(') && !afterRefs && !(sch === 'extensions' && EXTENSION_NAMES.test(obj))) bad(`Call to ${p.parts.join('.')}() is not allowed.`)
    } else if (t.t === 'word') {
      const w = t.n
      if (w === 'on' && (isW(T[i + 1], 'delete') || isW(T[i + 1], 'update'))) {
        // Foreign-key referential action (ON DELETE CASCADE ...), not a DML statement.
        let j = i + 2
        if (isW(T[j], 'cascade') || isW(T[j], 'restrict')) j += 1
        else if (isW(T[j], 'no') && isW(T[j + 1], 'action')) j += 2
        else if (isW(T[j], 'set') && (isW(T[j + 1], 'null') || isW(T[j + 1], 'default'))) j += 2
        else { bad(`Unsupported referential action after ON ${T[i + 1].n.toUpperCase()}.`); j = i + 2 }
        i = j - 1; continue
      }
      if (BODY_FORBIDDEN.has(w)) bad(`Keyword ${w.toUpperCase()} is not allowed inside a migration statement.`)
      if (isP(T[p.end], '(') && !afterRefs && !PAREN_OK.has(w) && !SAFE_FUNCTIONS.has(w)) bad(`Call to ${w}() is not allowed (only ${[...SAFE_FUNCTIONS].join(', ')} may be used in defaults).`)
    }
    i = p.end - 1
  }
}

/** Name of the first foreign schema mentioned in a statement (for readable reasons). */
function foreignSchemas(T) {
  const found = new Set()
  for (let i = 0; i < T.length; i++) {
    if (!isName(T[i])) continue
    const p = parseName(T, i)
    if (p.parts.length >= 2 && p.parts[0] !== SCHEMA) found.add(p.parts[0])
    i = p.end - 1
  }
  return [...found]
}

/** Human reason for a statement that matched no allow-list rule. */
function classify(T, { admin = false } = {}) {
  const words = T.filter((t) => t.t === 'word').map((t) => t.n)
  const [a, b] = words
  const foreign = foreignSchemas(T)
  const sfx = foreign.length ? ` (touches schema ${foreign.map((s) => `"${s}"`).join(', ')})` : ''
  const dynamic = words.includes('execute') || T.some((t) => t.t === 'dollar' && /\bexecute\b/i.test(t.n))
  if (a === 'do' || a === 'execute' || dynamic) return `Dynamic SQL (DO / EXECUTE) is never allowed${sfx}.`
  if (a === 'drop') return `DROP is not allowed${sfx}.`
  if (a === 'truncate') return `TRUNCATE is not allowed${sfx}.`
  if (a === 'alter' && ['role', 'user', 'group', 'database', 'system'].includes(b)) return `ALTER ${b.toUpperCase()} is not allowed${admin ? ' except the two reviewed postmill_* search_path lines' : ''}.`
  if (a === 'alter' && b === 'extension') return 'ALTER EXTENSION is not allowed: the extension is not moved or upgraded by Postmill.'
  if (a === 'create' && b === 'extension') return 'CREATE EXTENSION is not allowed: pgvector already exists in the extensions schema and is never created or moved by Postmill.'
  if (a === 'create' && b === 'schema') return `CREATE SCHEMA is not allowed${admin ? ' other than the one reviewed postmill schema' : ' in a migration (the postmill schema is prepared by the admin step)'}.`
  if (a === 'alter' && b === 'schema') return 'ALTER SCHEMA is not allowed.'
  if (a === 'grant' || a === 'revoke') return `${a.toUpperCase()} is not allowed${admin ? ' other than the reviewed postmill grants' : ' in a migration'}${sfx}.`
  if (['insert', 'update', 'delete', 'copy', 'select', 'with', 'merge'].includes(a)) return `${a.toUpperCase()} (data access) is not allowed in a migration${sfx}.`
  if (['create', 'alter'].includes(a) && ['function', 'procedure', 'trigger', 'policy', 'publication', 'subscription', 'rule', 'view', 'materialized', 'sequence', 'domain', 'operator', 'aggregate', 'event', 'language', 'server', 'foreign'].includes(b)) return `${a.toUpperCase()} ${b.toUpperCase()} needs separate reviewed approval${sfx}.`
  if (['vacuum', 'reindex', 'cluster', 'reassign', 'security', 'comment', 'set', 'reset', 'lock', 'listen', 'notify', 'call', 'prepare', 'deallocate', 'savepoint', 'rollback', 'release', 'abort', 'end', 'start'].includes(a)) return `${a.toUpperCase()} is not on the allow-list${sfx}.`
  return `Statement is not on the allow-list (unsupported statements are rejected)${sfx}.`
}

/** Validate a definition-target name: unqualified or postmill-qualified only. */
function checkDefined(parts, bad) {
  if (parts.length === 1) return
  if (parts.length === 2 && parts[0] === SCHEMA) return
  bad(`Defines or alters an object outside the postmill schema (${parts.join('.')}).`)
}

/**
 * Structural check of one non-transaction migration statement. Returns an array of reasons (empty = allowed).
 * Allowed shapes: CREATE TABLE, CREATE [UNIQUE] INDEX, CREATE TYPE ... AS ENUM, ALTER TABLE ... ADD COLUMN|CONSTRAINT.
 */
function checkMigrationStatement(T) {
  const why = []; const bad = (m) => why.push(m)
  const defined = new Set()
  const w = (k) => T[k]
  let i = 0
  const eat = (word) => { if (isW(w(i), word)) { i++; return true } return false }
  const eatSeq = (...ws) => { if (ws.every((x, k) => isW(w(i + k), x))) { i += ws.length; return true } return false }
  const defName = () => { const p = parseName(T, i); if (!p) return null; for (let k = i; k < p.end; k++) defined.add(k); i = p.end; checkDefined(p.parts, bad); return p }
  let matched = false
  if (eat('create')) {
    if (eat('table')) {
      eatSeq('if', 'not', 'exists')
      if (defName() && isP(w(i), '(') && matchParen(T, i) === T.length - 1) matched = true
    } else if (isW(w(i), 'unique') || isW(w(i), 'index')) {
      eat('unique')
      if (eat('index')) {
        eatSeq('if', 'not', 'exists')
        if (!isW(w(i), 'on') && isName(w(i))) i = parseName(T, i).end // index name (schema-local; Postgres puts it in the table's schema)
        if (eat('on')) {
          eat('only')
          if (defName()) {
            if (eat('using')) { if (isName(w(i)) && INDEX_METHODS.has(w(i).n) && w(i).t === 'word') i++; else bad('Unsupported index method.') }
            if (isP(w(i), '(')) {
              i = matchParen(T, i) + 1
              if (i > 0) {
                while (i < T.length && (isW(w(i), 'include') || isW(w(i), 'with')) && isP(w(i + 1), '(')) i = matchParen(T, i + 1) + 1
                if (i === T.length) matched = true
              }
            }
          }
        }
      }
    } else if (eat('type')) {
      if (defName() && eatSeq('as', 'enum') && isP(w(i), '(') && matchParen(T, i) === T.length - 1) {
        const inner = T.slice(i + 1, -1)
        if (inner.every((t, k) => (k % 2 === 0 ? t.t === 'string' : isP(t, ',')))) matched = true
        else bad('Enum labels must be plain string literals.')
      }
    }
  } else if (eat('alter') && eat('table')) {
    eatSeq('if', 'exists'); eat('only')
    if (defName()) {
      // depth-0 comma separated actions, each must be ADD COLUMN | ADD CONSTRAINT
      let depth = 0; let start = i; let ok = i < T.length
      for (let k = i; k <= T.length; k++) {
        const t = T[k]
        if (k === T.length || (depth === 0 && isP(t, ','))) {
          if (!(isW(T[start], 'add') && (isW(T[start + 1], 'column') || isW(T[start + 1], 'constraint')))) ok = false
          start = k + 1; continue
        }
        if (isP(t, '(')) depth++; else if (isP(t, ')')) depth--
      }
      if (ok) matched = true
      else bad('ALTER TABLE may only ADD COLUMN or ADD CONSTRAINT (no DROP / ALTER COLUMN / RENAME / SET / ENABLE / OWNER).')
    }
  }
  if (!matched) { why.push(classify(T)); return why }
  scanBody(T, defined, bad)
  return why
}

/** Statement shapes of the transaction wrapper. */
const isBegin = (T) => T.length === 1 && isW(T[0], 'begin')
const isCommit = (T) => T.length === 1 && isW(T[0], 'commit')
const isSearchPath = (T) => /^set local search_path (=|to) postmill( , extensions)?$/.test(canon(T))

/**
 * Check one migration file's SQL. The file must be exactly: BEGIN; SET LOCAL search_path = postmill[, extensions]; <statements>; COMMIT;
 * where each statement is CREATE TABLE / CREATE [UNIQUE] INDEX / CREATE TYPE ... AS ENUM / ALTER TABLE ... ADD COLUMN|CONSTRAINT that
 * defines objects only in postmill and references only postmill objects and pgvector types/operator classes in `extensions`.
 * Everything else, and anything that does not lex, is rejected.
 */
export function checkMigrationSql(sql) {
  const violations = []
  let stmts
  try { stmts = statementsOf(sql) } catch (e) {
    if (!(e instanceof SqlLexError)) throw e
    return { ok: false, violations: [{ statement: '', why: `SQL could not be tokenized, so it is rejected (fail-closed): ${e.message}` }] }
  }
  if (!stmts.length) return { ok: false, violations: [{ statement: '', why: 'Empty migration.' }] }
  const add = (T, why) => violations.push({ statement: text(T).slice(0, 160), why })
  if (!isBegin(stmts[0])) add(stmts[0], 'Migration must start with BEGIN.')
  if (!(stmts[1] && isSearchPath(stmts[1]))) violations.push({ statement: stmts[1] ? text(stmts[1]).slice(0, 160) : '', why: 'Migration must SET LOCAL search_path = postmill[, extensions] right after BEGIN so every object lands in postmill.' })
  if (stmts.length < 3 || !isCommit(stmts[stmts.length - 1])) add(stmts[stmts.length - 1], 'Migration must end with COMMIT.')
  stmts.forEach((T, k) => {
    if (k === 0 && isBegin(T)) return
    if (k === 1 && isSearchPath(T)) return
    if (k === stmts.length - 1 && isCommit(T) && k > 0) return
    if (isBegin(T) || isCommit(T) || isSearchPath(T)) { add(T, 'Transaction control and SET LOCAL search_path may appear only once, at the start and end.'); return }
    for (const why of checkMigrationStatement(T)) add(T, why)
  })
  return { ok: violations.length === 0, violations }
}

/** The Postmill service may only connect to the approved host/database with its own schema and a non-owner role. */
export function checkDatabaseUrl(url, { allowedHost, allowedDatabase = 'postgres', allowOwnerRole = false } = {}) {
  const problems = []
  let u
  try { u = new URL(url) } catch { return { ok: false, problems: ['DATABASE_URL is not a valid URL.'] } }
  if (!/^postgres(ql)?:$/.test(u.protocol)) problems.push('DATABASE_URL must be postgres://.')
  if (!allowedHost) problems.push('POSTMILL_ALLOWED_DB_HOST is not set: refusing to guess which database is approved.')
  else {
    // Approved: the exact host, a sub-domain of it, the project's direct host (db.<ref>.supabase.co), or Supabase's pooler, where the
    // project ref is the username suffix (postmill_runtime.<ref>) because every project shares the pooler host names.
    const [, userRef = ''] = decodeURIComponent(u.username).split(/\.(.*)/s)
    const direct = u.hostname === allowedHost || u.hostname.endsWith(`.${allowedHost}`) || u.hostname === `db.${allowedHost}.supabase.co`
    const pooler = /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(u.hostname) && userRef === allowedHost
    if (!(direct || pooler)) problems.push(`Host is not the approved database (${allowedHost}).`)
  }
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
 * their grants. Anything else is rejected. Role passwords come from psql variables (:'migrator_password' / :'runtime_password'),
 * never from the file. Token based like checkMigrationSql: comments and quoting cannot smuggle a statement past it.
 */
const ADMIN_ALLOWED = [
  /^(begin|commit)$/,
  /^create schema if not exists postmill authorization postmill_migrator$/,
  /^create role postmill_migrator login password :'migrator_password' nosuperuser nocreatedb nocreaterole nobypassrls$/,
  /^create role postmill_runtime login password :'runtime_password' nosuperuser nocreatedb nocreaterole nobypassrls$/,
  /^alter role postmill_(migrator|runtime) set search_path = postmill , extensions$/,
  /^grant usage on schema extensions to postmill_(migrator|runtime)( , postmill_(migrator|runtime))?$/,
  /^grant usage on schema postmill to postmill_runtime$/,
  /^alter default privileges for role postmill_migrator in schema postmill grant select , insert , update , delete on tables to postmill_runtime$/,
  /^alter default privileges for role postmill_migrator in schema postmill grant usage , select on sequences to postmill_runtime$/,
  /^revoke all on schema postmill from public$/,
]

export function checkAdminSql(sql) {
  let stmts
  try { stmts = statementsOf(sql) } catch (e) {
    if (!(e instanceof SqlLexError)) throw e
    return { ok: false, violations: [{ statement: '', why: `SQL could not be tokenized, so it is rejected (fail-closed): ${e.message}` }] }
  }
  const violations = []
  for (const T of stmts) {
    if (ADMIN_ALLOWED.some((re) => re.test(canon(T)))) continue
    violations.push({ statement: text(T).slice(0, 160), why: `Not on the admin allow-list: ${classify(T, { admin: true })}` })
  }
  return { ok: violations.length === 0, violations }
}
