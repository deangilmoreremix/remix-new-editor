#!/bin/sh
# SmartSales AI on Beam.
#
# Same job as upstream's entrypoint.sh, with two differences:
#   1. state lives on the Beam disk (DECROCHE_DATA, /data/decroche by default) instead of the image volume,
#      so the database, sessions, generated voices, Pocket TTS models and the instance secrets survive a restart;
#   2. the port comes from Beam ($PORT), so FrankenPHP's SERVER_NAME is set here rather than baked into the image.
#
# The upstream entrypoint is left untouched: `docker compose up` keeps working exactly as upstream documents.
set -e

DATA="${DECROCHE_DATA:-/data/decroche}"
mkdir -p "$DATA/sessions" "$DATA/voices" "$DATA/hf"
# The Beam disk is mounted root-owned; the frankenphp user must be able to write the database and the voices.
if [ "$(id -u)" = "0" ]; then
    chown -R "$(id -u www-data):$(id -g www-data)" "$DATA" 2>/dev/null || true
fi

# The instance's own secrets: generated once, kept on the disk (never in git, never in a Netlify/Beam env var).
if [ ! -f "$DATA/secrets.env" ]; then
    printf 'APP_SECRET=%s\nMCP_STATE_KEY=%s\n' \
        "$(php -r 'echo bin2hex(random_bytes(16));')" \
        "$(php -r 'echo bin2hex(random_bytes(24));')" > "$DATA/secrets.env"
    chmod 600 "$DATA/secrets.env"
fi
set -a
. "$DATA/secrets.env"
set +a

# The workspace already holds the platform's OpenAI key as the Beam secret OPENAI_API_KEY (shared by the other AI studios).
# Use it when AI_API_KEY was not passed explicitly, so the operator injects one secret, not a copy of it.
if [ -z "${AI_API_KEY:-}" ] && [ -n "${OPENAI_API_KEY:-}" ]; then
    AI_API_KEY="$OPENAI_API_KEY"
    export AI_API_KEY
fi

# Without a model, nothing works: say so plainly instead of starting an instance whose every call fails.
if [ -z "${AI_API_KEY:-}" ]; then
    echo "AI_API_KEY is empty: set it as a Beam secret (or in the --env-file) and deploy again." >&2
    exit 1
fi

# The host layer needs the SSO secret shared with netlify/functions/smartsales-session.js.
# Export the default: PHP's getenv('SMARTSALES_HOSTED') only sees exported variables, so an operator who omits it would silently
# get a non-hosted instance (public manager registration, no handshake requirement) despite the check below passing.
SMARTSALES_HOSTED="${SMARTSALES_HOSTED:-1}"
export SMARTSALES_HOSTED
if [ "$SMARTSALES_HOSTED" = "1" ] && [ -z "${SMARTSALES_SSO_SECRET:-}" ]; then
    echo "SMARTSALES_SSO_SECRET is empty: set the same 32+ character value used by the Netlify function." >&2
    exit 1
fi

# Migrations run on every start; they are idempotent (Doctrine) and fast on a small SQLite file.
php bin/console doctrine:migrations:migrate --no-interaction --allow-no-migration || {
    echo "migrations failed; refusing to serve a half-set-up instance" >&2
    exit 1
}

if [ "${DECROCHE_DEMO:-0}" = "1" ]; then
    php bin/console app:install --demo --language="${DECROCHE_LANGUAGE:-en}" --no-interaction
else
    php bin/console app:install --no-interaction
fi

php bin/console app:prune-voices --no-interaction || true

# Kyutai's Pocket TTS, the personas' open voices, in the background (about 700 MB of RAM once a language is chosen).
if [ -x "${POCKET_TTS:-}" ]; then
    /app/docker/pocket-tts.sh &
fi

# Beam exposes $PORT (8080 in the documented deploy). FrankenPHP reads SERVER_NAME at start.
if [ -n "${PORT:-}" ]; then
    SERVER_NAME=":$PORT"
    export SERVER_NAME
fi

exec docker-php-entrypoint "$@"
