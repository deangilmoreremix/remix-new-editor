// Lexer-based, fail-closed guard: one assertion per hostile or tricky input, plus the false-positive cases that must stay allowed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { checkMigrationSql, checkAdminSql, tokenize, splitStatements, SqlLexError } from '../guard.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const wrap = (body) => `BEGIN;\nSET LOCAL search_path = postmill, extensions;\n${body};\nCOMMIT;`
const ok = (body, msg = body) => { const r = checkMigrationSql(wrap(body)); assert.equal(r.ok, true, `${msg} -> ${JSON.stringify(r.violations)}`) }
const no = (body, why, msg = body) => {
  const r = checkMigrationSql(wrap(body))
  assert.equal(r.ok, false, `should be rejected: ${msg}`)
  if (why) assert.match(r.violations.map((v) => v.why).join(' | '), why, msg)
}

test('lexer: comments (line, block, nested) never hide or fake statements', () => {
  ok('/* DROP TABLE x; */ CREATE TABLE "A" (id int)')
  ok('/* outer /* inner */ DROP TABLE public.x; */ CREATE TABLE "A" (id int)', 'nested comment is one comment')
  ok('CREATE TABLE "A" (id int) -- ; DROP TABLE public.x\n')
  ok('CREATE TABLE "A" (id int, -- comment with ; and \'quote\n b int)')
  no('DROP/**/TABLE "A"', /DROP/)
  no('CREATE TABLE "A" (id int) /* unterminated', /tokenized/)
  no('/* /* only one level closed */ CREATE TABLE "A" (id int)', /tokenized/)
  no('CREATE TABLE "A" (id int)--\n; DROP TABLE public.x', /DROP/)
})

test('lexer: quoted identifiers are names, not keywords or schemas', () => {
  ok('CREATE TABLE "Role" ("role" text, "user" text, "database" text, "extension" text, "execute" text, "drop" text, "truncate" text, "public" text)')
  ok('CREATE TABLE "User" ("select" text, "from" text, "grant" text)')
  ok('CREATE TABLE "Ünïcode" ("é" text)')
  ok('CREATE TABLE "weird ""quote"" ; DROP" (id int)')
  ok('CREATE TABLE t (role text, owner text)', 'unquoted non-reserved words as column names')
  no('CREATE TABLE "public"."X" (id int)', /outside the postmill schema/)
  no('CREATE TABLE "Public"."X" (id int)', /outside the postmill schema/)
  no('CREATE TABLE "POSTMILL"."X" (id int)', /outside the postmill schema/, 'quoted upper-case POSTMILL is a different schema')
  ok('CREATE TABLE "postmill"."X" (id int)')
  ok('CREATE TABLE POSTMILL.x (id int)', 'unquoted folds to lower case')
  no('CREATE TABLE "X" (id int REFERENCES "public"."User"(id))', /public/)
  no('CREATE TABLE "unterminated (id int)', /tokenized/)
  no('CREATE TABLE "" (id int)', /tokenized/)
})

test('lexer: string literals, E-strings and escapes', () => {
  ok(`CREATE TABLE "A" (a text DEFAULT 'DROP TABLE public.x; --')`)
  ok(`CREATE TABLE "A" (a text DEFAULT 'it''s; DROP TABLE public.x')`)
  ok(`CREATE TABLE "A" (a text DEFAULT E'it\\'s; DROP TABLE public.x; --')`, 'backslash-escaped quote inside an E-string')
  ok(`CREATE TABLE "A" (a text DEFAULT E'back\\\\')`, 'escaped backslash then closing quote')
  ok(`CREATE TABLE "A" (a text DEFAULT 'public.x' , b text DEFAULT 'auth.users')`)
  ok(`CREATE TABLE "A" (a bytea DEFAULT X'DEADBEEF', b bit(3) DEFAULT B'101')`)
  ok(`CREATE TABLE "A" (a text DEFAULT U&'d\\0061t')`)
  // plain '...' is not a backslash-escape string: the quote after \ closes it and the rest is real SQL.
  no(`CREATE TABLE "A" (a text DEFAULT 'x\\'); DROP TABLE public.x; --')`, /DROP/)
  no(`CREATE TABLE "A" (a text DEFAULT 'unterminated)`, /tokenized/)
  no(`CREATE TABLE "A" (a text DEFAULT E'unterminated\\')`, /tokenized/)
  // identifier ending in e before a quote is NOT an E-string prefix
  no(`CREATE TABLE "A" (a text DEFAULT cafe'x\\'); DROP TABLE public.x; --')`, /DROP|not allowed|tokenized/)
})

test('lexer: dollar-quoted bodies are opaque literals but never smuggle code', () => {
  ok('CREATE TABLE "A" (a text DEFAULT $$a; DROP TABLE public.x; --$$)')
  ok('CREATE TABLE "A" (a text DEFAULT $tag$ $$ ; DROP TABLE public.x $tag$)')
  no('CREATE TABLE "A" (a text DEFAULT $$unterminated)', /tokenized/)
  no('DO $$ BEGIN EXECUTE \'drop table public.x\'; END $$', /Dynamic SQL/)
  no('DO $body$ BEGIN PERFORM 1; END $body$', /Dynamic SQL/)
  no('CREATE FUNCTION f() RETURNS void AS $f$ BEGIN EXECUTE format(\'drop table %I\', \'x\'); END $f$ LANGUAGE plpgsql', /Dynamic SQL/)
  no('CREATE FUNCTION f() RETURNS int AS $$ select 1 $$ LANGUAGE sql', /FUNCTION/)
  no('EXECUTE stmt', /Dynamic SQL/)
  no('CREATE TABLE "A" (a int DEFAULT $1)', /Bind parameter/)
})

test('lexer: psql meta-commands, variables and stray characters are rejected', () => {
  assert.throws(() => tokenize('\\i /etc/passwd'), SqlLexError)
  assert.throws(() => splitStatements('select 1 \\gexec'), SqlLexError)
  no("CREATE TABLE \"A\" (a int)\n\\! rm -rf /", /tokenized/)
  no("CREATE TABLE \"A\" (a text DEFAULT :'x')", /psql variable/)
  assert.equal(checkMigrationSql('BEGIN; SET LOCAL search_path = postmill; CREATE TABLE "A" (a int); \u0000 COMMIT;').ok, false)
})

test('schema-qualified names: only postmill, and pgvector names in extensions', () => {
  for (const s of ['public', 'auth', 'storage', 'realtime', 'vault', 'cron', 'net', 'graphql', 'supabase_migrations', 'pgbouncer', 'smartcrm', 'agentos', 'bba', 'subwaytakes', 'drizzle', 'pg_catalog', 'information_schema', 'someother']) {
    no(`CREATE TABLE ${s}."X" (id int)`, /outside the postmill schema/, `create in ${s}`)
    no(`ALTER TABLE ${s}.x ADD COLUMN y int`, /outside the postmill schema/, `alter in ${s}`)
    no(`CREATE INDEX i ON ${s}.x (a)`, /outside the postmill schema/, `index in ${s}`)
    no(`CREATE TYPE ${s}.t AS ENUM ('a')`, /outside the postmill schema/, `type in ${s}`)
    no(`CREATE TABLE "X" (a int REFERENCES ${s}.t(id))`, new RegExp(s), `reference to ${s}`)
    no(`CREATE TABLE "X" (a ${s}.mytype)`, new RegExp(s), `type from ${s}`)
  }
  no('CREATE TABLE extensions."X" (id int)', /outside the postmill schema/, 'DDL in extensions')
  no('ALTER TABLE extensions.t ADD COLUMN y int', /outside the postmill schema/)
  no('CREATE TABLE "X" (a int REFERENCES extensions.t(id))', /extensions/)
  no('CREATE TABLE "X" (a int DEFAULT extensions.uuid_generate_v4())', /extensions|Call/)
  no('CREATE TABLE "X" (a int REFERENCES db.public.t(id))', /Catalog-qualified/)
  no('CREATE TABLE "X" (a int REFERENCES public . t (id))', /public/, 'whitespace around the dot')
  no('CREATE TABLE "X" (a int REFERENCES public/**/./**/t (id))', /public/, 'comments around the dot')
  ok('CREATE TABLE "X" ("e" extensions.vector(3))')
  ok('CREATE TABLE "X" ("e" "extensions"."vector"(3))')
  ok('CREATE TABLE "X" (a int REFERENCES postmill."Y"(id))')
  ok('CREATE INDEX i ON "X" USING hnsw ("e" extensions.vector_cosine_ops)')
  ok('CREATE INDEX i ON "X" USING ivfflat ("e" extensions.vector_l2_ops) WITH (lists = 100)')
})

test('foreign-key actions are not DML; real DML is rejected', () => {
  ok('CREATE TABLE "B" (id int primary key, a int REFERENCES "A"(id) ON DELETE CASCADE)')
  ok('CREATE TABLE "B" (a int REFERENCES "A"(id) ON DELETE CASCADE ON UPDATE CASCADE)')
  ok('CREATE TABLE "B" (a int REFERENCES "A"(id) ON DELETE SET NULL ON UPDATE NO ACTION)')
  ok('CREATE TABLE "B" (a int REFERENCES "A"(id) ON DELETE SET DEFAULT ON UPDATE RESTRICT)')
  ok('ALTER TABLE "B" ADD CONSTRAINT "fk" FOREIGN KEY ("a") REFERENCES "A"("id") ON DELETE CASCADE ON UPDATE CASCADE')
  no('CREATE TABLE "B" (a int REFERENCES "A"(id) ON DELETE FOO)', /referential action/)
  no('DELETE FROM "A"', /DELETE/)
  no('DELETE FROM "A" CASCADE', /DELETE/)
  no('UPDATE "A" SET x = 1', /UPDATE/)
  no('INSERT INTO "A" VALUES (1)', /INSERT/)
  no('CREATE TABLE "B" (a int CHECK ((SELECT count(*) FROM "A") > 0))', /SELECT|Call/)
  no('CREATE TABLE "B" AS SELECT * FROM "A"', /allow-list|SELECT/)
  no('CREATE TABLE "B" (LIKE "A")', /LIKE/)
  no('CREATE TABLE "B" (a int) INHERITS ("A")', /allow-list/)
  no('CREATE TEMP TABLE "B" (a int)', /allow-list/)
  no('CREATE UNLOGGED TABLE "B" (a int)', /allow-list/)
})

test('DROP, TRUNCATE, ALTER ROLE/DATABASE/SYSTEM, extensions, schemas, dynamic SQL and unsupported statements', () => {
  no('DROP TABLE "A"', /DROP/); no('DROP TABLE postmill."A"', /DROP/); no('DROP TABLE public.x', /DROP.*public/); no('DROP SCHEMA postmill CASCADE', /DROP/)
  no('DROP INDEX i', /DROP/); no('DROP TYPE "T"', /DROP/); no('DROP EXTENSION vector', /DROP/); no('DROP ROLE postmill_runtime', /DROP/)
  no('TRUNCATE "A"', /TRUNCATE/); no('TRUNCATE postmill."A"', /TRUNCATE/); no('TRUNCATE public.customer_canary', /TRUNCATE.*public/)
  no('ALTER ROLE postmill_runtime SUPERUSER', /ALTER ROLE/); no('ALTER ROLE postmill_runtime SET search_path = public', /ALTER ROLE/)
  no('ALTER USER postgres PASSWORD \'x\'', /ALTER USER/); no('ALTER DATABASE postgres SET search_path = public', /ALTER DATABASE/)
  no('ALTER SYSTEM SET fsync = off', /ALTER SYSTEM/)
  no('CREATE EXTENSION vector', /CREATE EXTENSION/); no('CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA postmill', /CREATE EXTENSION/)
  no('ALTER EXTENSION vector SET SCHEMA postmill', /ALTER EXTENSION/); no('ALTER EXTENSION vector UPDATE', /ALTER EXTENSION/)
  no('CREATE SCHEMA other', /CREATE SCHEMA/); no('CREATE SCHEMA IF NOT EXISTS postmill', /CREATE SCHEMA/); no('CREATE SCHEMA postmill AUTHORIZATION postgres', /CREATE SCHEMA/)
  no('ALTER SCHEMA postmill RENAME TO x', /ALTER SCHEMA/)
  no('GRANT ALL ON "A" TO anon', /GRANT/); no('REVOKE ALL ON "A" FROM postmill_runtime', /REVOKE/)
  for (const s of ['VACUUM "A"', "COMMENT ON TABLE \"A\" IS 'x'", 'CREATE VIEW v AS SELECT 1', 'CREATE SEQUENCE s', 'CREATE POLICY p ON "A" USING (true)', 'ALTER TABLE "A" ENABLE ROW LEVEL SECURITY', 'SELECT 1', 'SELECT pg_sleep(10)', 'CALL p()', 'PREPARE x AS SELECT 1', 'LOCK TABLE "A"', 'SET ROLE postgres', 'RESET ALL', 'COPY "A" FROM PROGRAM \'id\'', 'REINDEX TABLE "A"', 'CREATE INDEX CONCURRENTLY i ON "A" (a)', 'SAVEPOINT s', 'ROLLBACK'])
    no(s, null)
  no('ALTER TABLE "A" DROP COLUMN x', /ADD COLUMN or ADD CONSTRAINT/); no('ALTER TABLE "A" RENAME TO "B"', /ADD COLUMN/)
  no('ALTER TABLE "A" ALTER COLUMN x TYPE int', /ADD COLUMN/); no('ALTER TABLE "A" OWNER TO postgres', /ADD COLUMN/)
  no('ALTER TABLE "A" ADD COLUMN x int, DROP COLUMN y', /ADD COLUMN/); no('ALTER TABLE "A" ADD COLUMN x int, ALTER COLUMN y SET NOT NULL', /ADD COLUMN/)
  ok('ALTER TABLE "A" ADD COLUMN x int, ADD COLUMN y text')
  no('CREATE TABLE "A" (a int DEFAULT pg_sleep(1))', /Call to pg_sleep/); no(`CREATE TABLE "A" (a int DEFAULT nextval('public.s'))`, /Call to nextval/)
  no(`CREATE TABLE "A" (a int DEFAULT 'public.s'::regclass)`, /REGCLASS/)
  no('CREATE TABLE "A" (a int DEFAULT dblink_exec(\'x\'))', /Call to dblink_exec/)
  ok('CREATE TABLE "A" (a timestamp(3) DEFAULT CURRENT_TIMESTAMP, b varchar(10) DEFAULT lower(\'X\'), c uuid DEFAULT gen_random_uuid())')
})

test('transaction wrapper and search_path are enforced', () => {
  const body = 'CREATE TABLE "A" (id int);'
  assert.equal(checkMigrationSql(`BEGIN;\nSET LOCAL search_path = postmill;\n${body}\nCOMMIT;`).ok, true)
  assert.equal(checkMigrationSql(`BEGIN;\nSET LOCAL search_path TO "postmill", "extensions";\n${body}\nCOMMIT;`).ok, true)
  for (const sp of ['SET LOCAL search_path = public', 'SET LOCAL search_path = postmill, public', 'SET LOCAL search_path = extensions, postmill', 'SET search_path = postmill', 'SET SESSION search_path = postmill', 'SET LOCAL search_path = "Postmill"', 'SET LOCAL search_path = postmill, extensions, public'])
    assert.equal(checkMigrationSql(`BEGIN;\n${sp};\n${body}\nCOMMIT;`).ok, false, sp)
  assert.equal(checkMigrationSql(`${body}`).ok, false, 'no wrapper')
  assert.equal(checkMigrationSql(`SET LOCAL search_path = postmill;\n${body}\nCOMMIT;`).ok, false, 'no BEGIN')
  assert.equal(checkMigrationSql(`BEGIN;\nSET LOCAL search_path = postmill;\n${body}`).ok, false, 'no COMMIT')
  assert.equal(checkMigrationSql(`BEGIN;\nSET LOCAL search_path = postmill;\n${body}\nCOMMIT;\nDROP TABLE public.x;`).ok, false, 'statement after COMMIT')
  assert.equal(checkMigrationSql(`BEGIN;\nSET LOCAL search_path = postmill;\nCOMMIT;\n${body}\nBEGIN;\nCOMMIT;`).ok, false, 'COMMIT in the middle')
  assert.equal(checkMigrationSql(`BEGIN;\n${body}\nSET LOCAL search_path = postmill;\nCOMMIT;`).ok, false, 'search_path not first')
  assert.equal(checkMigrationSql('').ok, false, 'empty')
})

test('admin step: token-exact allow-list, immune to comments and quoting tricks', () => {
  const real = readFileSync(join(here, '../admin/00_prepare_postmill.sql'), 'utf8')
  assert.equal(checkAdminSql(real).ok, true)
  assert.equal(checkAdminSql(real + '\n/* ; */ -- GRANT ALL ON SCHEMA public TO postmill_runtime;\n').ok, true, 'comments are ignored')
  assert.equal(checkAdminSql('CREATE SCHEMA IF NOT EXISTS "postmill" AUTHORIZATION "postmill_migrator"').ok, true, 'simple quoted names equal unquoted')
  const bad = [
    'CREATE SCHEMA other', 'CREATE SCHEMA IF NOT EXISTS public AUTHORIZATION postmill_migrator', 'CREATE SCHEMA IF NOT EXISTS "Postmill" AUTHORIZATION postmill_migrator',
    "CREATE ROLE postmill_runtime LOGIN PASSWORD :'migrator_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS",
    "CREATE ROLE postmill_runtime LOGIN PASSWORD 'plain' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS",
    "CREATE ROLE postmill_runtime LOGIN PASSWORD :'runtime_password' SUPERUSER", "CREATE ROLE evil LOGIN PASSWORD :'runtime_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS",
    'ALTER ROLE postmill_runtime SUPERUSER', 'ALTER ROLE postmill_runtime SET search_path = public', 'ALTER ROLE postgres SET search_path = postmill, extensions', 'ALTER DATABASE postgres SET search_path = public', 'ALTER SYSTEM SET fsync = off',
    'CREATE EXTENSION vector', 'ALTER EXTENSION vector SET SCHEMA postmill', 'DROP EXTENSION vector', 'DROP SCHEMA postmill CASCADE', 'DROP ROLE postmill_runtime', 'TRUNCATE postmill."User"',
    'GRANT ALL ON SCHEMA public TO postmill_runtime', 'GRANT CREATE ON SCHEMA postmill TO postmill_runtime', 'GRANT USAGE ON SCHEMA public TO postmill_runtime', 'GRANT USAGE ON SCHEMA auth TO postmill_runtime',
    'GRANT postgres TO postmill_runtime', 'GRANT USAGE ON SCHEMA postmill TO postmill_migrator', 'REVOKE ALL ON SCHEMA public FROM PUBLIC',
    'ALTER DEFAULT PRIVILEGES FOR ROLE postmill_migrator IN SCHEMA postmill GRANT ALL ON TABLES TO postmill_runtime', 'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO postmill_runtime',
    "DO $$ BEGIN EXECUTE 'drop table public.x'; END $$", 'SELECT pg_terminate_backend(1)', 'UPDATE public.x SET a = 1',
    "\\! id", 'GRANT USAGE ON SCHEMA extensions TO postmill_runtime /* unterminated',
  ]
  for (const s of bad) assert.equal(checkAdminSql(s).ok, false, s)
  assert.equal(checkAdminSql("GRANT USAGE ON SCHEMA postmill TO postmill_runtime; -- ok\nGRANT ALL ON SCHEMA public TO postmill_runtime").ok, false, 'second statement after a comment is still checked')
})

test('committed pgvector migration is fully schema-qualified and creates no extension', () => {
  const sql = readFileSync(join(here, '../migrations/0002_postmill_pgvector.sql'), 'utf8')
  assert.equal(checkMigrationSql(sql).ok, true)
  assert.match(sql, /extensions\.vector\(1536\)/)
  assert.match(sql, /extensions\.vector_cosine_ops/)
  assert.doesNotMatch(sql.replace(/--.*$/gm, ''), /CREATE EXTENSION/i)
  // unqualified type / opclass must still be accepted by the guard only because search_path includes extensions; the migration does not rely on it
  assert.doesNotMatch(sql.replace(/extensions\.vector/g, ''), /\bvector\b[^\n]*\(1536\)/)
})

test('carried pgvector patch qualifies every vector reference and issues no DDL', () => {
  const patch = readFileSync(join(here, '../../patches/0002-postmill-pgvector-qualified.patch'), 'utf8')
  const added = patch.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++'))
  const code = added.filter((l) => !/^\+\s*(\/\/|\*|\/\*)/.test(l))
  assert.ok(code.length > 10)
  for (const l of code) {
    assert.doesNotMatch(l, /::vector\b/, l)
    assert.doesNotMatch(l, /(?<!OPERATOR\(extensions\.)<=>(?!\))/, l)
    assert.doesNotMatch(l, /CREATE (EXTENSION|TABLE|INDEX)/i, l)
    assert.doesNotMatch(l, /\bvector_cosine_ops\b(?<!extensions\.vector_cosine_ops)/, l)
  }
  assert.ok(code.some((l) => l.includes('OPERATOR(extensions.<=>)')))
  assert.ok(code.some((l) => l.includes('$1::extensions.vector')))
})
