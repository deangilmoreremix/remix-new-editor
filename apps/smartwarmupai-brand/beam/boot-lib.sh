# Functions entrypoint.sh uses before anything starts. Kept apart so they can be run on their own (see README.md, "Checks").
# Nothing here prints a secret's value: a refusal names the variable only.

# Secrets the pod cannot run safely without. CLERK_* are required because nobody can sign in without them
# (registration and password sign-in are off; every account comes from a SmartVideo Clerk login).
SWAI_REQUIRED_SECRETS=(KMS_LOCAL_MASTER_KEY CREDENTIALS_ENCRYPTION_KEY AUTH_SECRET PORTAL_EDGE_TOKEN INTERNAL_API_TOKEN
  POSTGRES_APP_PASSWORD CLERK_ISSUER CLERK_SECRET_KEY CLERK_AUTHORIZED_PARTIES)

# SHA-256 of the values published in upstream Warmbly's repository and in ../native-stack/env.sh (only the hashes are
# kept here, so the published values do not appear in this file). A secret equal to one of them is refused.
declare -A SWAI_PUBLISHED_SHA256=(
  [KMS_LOCAL_MASTER_KEY]=9bec39b74d3f2d5508a5a3b04d0ca67764329b0e29589f17c107dc89a6d1edff
  [CREDENTIALS_ENCRYPTION_KEY]=a8ae6e6ee929abea3afcfc5258c8ccd6f85273e0d4626d26c7279f3250f77c8e
  [AUTH_SECRET]=1e4617ba999c5394fa5d84643df61ed2772dbe6f300e28711b256f977780d27a
  [INTERNAL_API_TOKEN]=486c7e8132888f1bbc9cb9165533394615e283500a51bfdfee509e8fe42b869a
  [PORTAL_EDGE_TOKEN]=b352b6928fc903a95b2d47e5c7e5b3a466b7b00616975340dd2388b074164f10
  [POSTGRES_APP_PASSWORD]=147e12317a47271134248e16d627610482534945ed2135f32599b815c55894bb
)

# Formats of the Clerk settings. A DNS label is lower-case letters, digits and inner hyphens.
SWAI_LABEL='[a-z0-9]([a-z0-9-]*[a-z0-9])?'
# The Frontend API origin: https://clerk.<domain> in production, https://<name>.clerk.accounts.dev in development; an
# optional trailing slash (the backend trims it) and nothing else after the host: no path, query, port or user part.
SWAI_CLERK_ISSUER_RE="^https://(clerk\.($SWAI_LABEL\.)+[a-z]{2,}|($SWAI_LABEL\.)+clerk\.accounts\.dev)/?\$"
SWAI_CLERK_SECRET_KEY_RE='^sk_(live|test)_[[:graph:]]+$'
# One origin of CLERK_AUTHORIZED_PARTIES: https://host[:port], no path.
SWAI_ORIGIN_RE="^https://($SWAI_LABEL\.)*$SWAI_LABEL(:[0-9]{1,5})?\$"

# swai_check_secrets prints one line per problem and returns non-zero if there is any.
swai_check_secrets() {
  local v val bad=0 hash party ok
  local -a parties
  for v in "${SWAI_REQUIRED_SECRETS[@]}"; do
    val="${!v:-}"
    if [ -z "$val" ]; then echo "missing required secret $v" >&2; bad=1; continue; fi
    if [ -n "${SWAI_PUBLISHED_SHA256[$v]:-}" ]; then
      hash=$(printf %s "$val" | sha256sum | cut -d' ' -f1)
      if [ "$hash" = "${SWAI_PUBLISHED_SHA256[$v]}" ]; then
        echo "secret $v holds a published development value; generate a real one (README.md)" >&2; bad=1; continue
      fi
    fi
    case "$v" in
      KMS_LOCAL_MASTER_KEY)
        # The backend trims trailing newlines and spaces before decoding; so does this check.
        while [[ "$val" =~ [[:space:]]$ ]]; do val="${val%?}"; done
        if [ "$(printf %s "$val" | base64 -d 2>/dev/null | wc -c)" != 32 ]; then
          echo "secret $v must be 32 random bytes in base64 (openssl rand -base64 32)" >&2; bad=1
        fi ;;
      CREDENTIALS_ENCRYPTION_KEY)
        [[ "$val" =~ ^[0-9a-fA-F]{64}$ ]] || { echo "secret $v must be 64 hex characters (openssl rand -hex 32)" >&2; bad=1; } ;;
      AUTH_SECRET|INTERNAL_API_TOKEN|PORTAL_EDGE_TOKEN)
        [ "${#val}" -ge 32 ] || { echo "secret $v must be at least 32 characters (openssl rand -hex 32)" >&2; bad=1; } ;;
      POSTGRES_APP_PASSWORD)
        # Letters and digits only, so it goes into the connection URL and the SQL below without quoting.
        [[ "$val" =~ ^[A-Za-z0-9]{24,}$ ]] || { echo "secret $v must be at least 24 letters or digits (openssl rand -hex 24)" >&2; bad=1; } ;;
      CLERK_ISSUER)
        [[ "$val" =~ $SWAI_CLERK_ISSUER_RE ]] ||
          { echo "secret $v must be the Clerk Frontend API URL (https://clerk.<domain> or https://<name>.clerk.accounts.dev, no path)" >&2; bad=1; } ;;
      CLERK_SECRET_KEY)
        [[ "$val" =~ $SWAI_CLERK_SECRET_KEY_RE ]] ||
          { echo "secret $v must be a Clerk secret key (sk_live_... or sk_test_...) with no spaces" >&2; bad=1; } ;;
      CLERK_AUTHORIZED_PARTIES)
        # Comma-separated; the backend trims spaces around each origin, so this does too. No empty entries.
        ok=1
        [[ "$val" == *, || "$val" == *[[:cntrl:]]* ]] && ok=0
        IFS=, read -r -a parties <<<"$val"
        for party in "${parties[@]}"; do
          party="${party#"${party%%[![:space:]]*}"}"; party="${party%"${party##*[![:space:]]}"}"
          [[ "$party" =~ $SWAI_ORIGIN_RE ]] || ok=0
        done
        [ "$ok" = 1 ] || { echo "secret $v must be comma-separated origins like https://smartvid.app (https, no path)" >&2; bad=1; } ;;
    esac
  done
  return "$bad"
}

# swai_pg_start starts Postgres on DATA/pg (port 15432, socket in /tmp, loopback only) and leaves the role `warmbly`
# as an ordinary, non-superuser login that owns the database warmbly_dev, with POSTGRES_APP_PASSWORD as its password.
# Needs DATA, PGBIN, POSTGRES_APP_PASSWORD and an as_pg function that runs a command as the postgres OS user.
#
# An existing data directory (from the earlier image, which made `warmbly` a superuser with a fixed password and let any
# local connection in without one) is converted in place: nothing is dropped or rewritten, the role keeps owning all the
# data, and only its attributes, its password and the access rules change. Running it again changes nothing more.
swai_pg_start() {
  local pgdata="$DATA/pg"
  if [ ! -f "$pgdata/PG_VERSION" ]; then
    as_pg "$PGBIN/initdb" -D "$pgdata" --auth-local=peer --auth-host=scram-sha-256 >/dev/null
  fi
  # Rewritten on every boot: the postgres superuser only over the local socket as the postgres OS user, and the app role
  # only with its password, only from loopback, and only to its own database. Nothing else gets in.
  cat >"$pgdata/pg_hba.conf" <<'EOF'
# Written by entrypoint.sh on every boot; edits here are replaced.
local   all          postgres                 peer
host    warmbly_dev  warmbly   127.0.0.1/32   scram-sha-256
host    warmbly_dev  warmbly   ::1/128        scram-sha-256
EOF
  chown postgres:postgres "$pgdata/pg_hba.conf"; chmod 600 "$pgdata/pg_hba.conf"
  rm -f "$pgdata/postmaster.pid"
  as_pg "$PGBIN/pg_ctl" -D "$pgdata" -o "-p 15432 -c max_locks_per_transaction=256 -c listen_addresses=127.0.0.1 -k /tmp -c password_encryption=scram-sha-256" \
    -l "$pgdata/log" -w start >/dev/null
  # The password goes in on stdin (printf is a shell builtin), never on a command line where ps could show it.
  { printf '\\set pw %s\n' "'$POSTGRES_APP_PASSWORD'"
    cat <<'SQL'
SELECT NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'warmbly') AS create_role \gset
\if :create_role
CREATE ROLE warmbly LOGIN;
\endif
ALTER ROLE warmbly WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'pw';
SELECT NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'warmbly_dev') AS create_db \gset
\if :create_db
CREATE DATABASE warmbly_dev OWNER warmbly;
\endif
ALTER DATABASE warmbly_dev OWNER TO warmbly;
SQL
  } | as_pg psql -X -q -v ON_ERROR_STOP=1 -h /tmp -p 15432 -U postgres -d postgres >/dev/null
  # While warmbly was a superuser, nothing else should have created tables in its database; if anything did (someone
  # working as postgres in a shell), hand it to warmbly so the app, now without superuser rights, can still use it.
  as_pg psql -X -q -v ON_ERROR_STOP=1 -h /tmp -p 15432 -U postgres -d warmbly_dev >/dev/null <<'SQL'
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT n.nspname, c.relname, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
      AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg\_%'
      AND c.relowner <> 'warmbly'::regrole
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e')
      AND NOT (c.relkind = 'S' AND EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype IN ('a', 'i')))
  LOOP
    EXECUTE format('ALTER %s %I.%I OWNER TO warmbly',
      CASE r.relkind WHEN 'v' THEN 'VIEW' WHEN 'm' THEN 'MATERIALIZED VIEW' WHEN 'S' THEN 'SEQUENCE' WHEN 'f' THEN 'FOREIGN TABLE' ELSE 'TABLE' END,
      r.nspname, r.relname);
    RAISE NOTICE 'gave % to warmbly', r.relname;
  END LOOP;
END $$;
SQL
}

# swai_primary_db is the backend's connection string for the app role.
swai_primary_db() {
  printf 'postgres://warmbly:%s@127.0.0.1:15432/warmbly_dev?sslmode=disable' "$POSTGRES_APP_PASSWORD"
}
