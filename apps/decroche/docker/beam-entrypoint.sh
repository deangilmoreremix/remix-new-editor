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
if [ -z "${AI_API_KEY:-}" ] && [ -n "${OPENAI_API_KEY:-}" ] && [ "${AI_PROVIDER_MODE:-byok}" = "platform" ]; then
    AI_API_KEY="$OPENAI_API_KEY"
    export AI_API_KEY
fi

# Who pays for the model: AI_PROVIDER_MODE=byok (default) means every customer saves their OWN OpenAI key and AI_API_KEY is
# never used; "platform" uses AI_API_KEY (and the customer's own key when they have one); "disabled" sends nothing. Export the
# default so PHP's getenv() sees it, whatever the operator forgot.
AI_PROVIDER_MODE="${AI_PROVIDER_MODE:-byok}"
export AI_PROVIDER_MODE
case "$AI_PROVIDER_MODE" in
    byok|platform|disabled) ;;
    *) echo "AI_PROVIDER_MODE must be byok, platform or disabled (got '$AI_PROVIDER_MODE')." >&2; exit 1 ;;
esac
# Only platform mode needs a platform key. byok and disabled boot without one: AI features stay off until a customer adds a key.
if [ "$AI_PROVIDER_MODE" = "platform" ] && [ -z "${AI_API_KEY:-}" ]; then
    echo "AI_PROVIDER_MODE=platform needs AI_API_KEY (a Beam secret or the --env-file); deploy again." >&2
    exit 1
fi
if [ "$AI_PROVIDER_MODE" = "byok" ] && [ -z "${SMARTSALES_OPENAI_KEY_ENCRYPTION_KEY:-${OPENAI_ENCRYPTION_KEY:-}}" ]; then
    echo "WARNING: AI_PROVIDER_MODE=byok but no encryption key is set (SMARTSALES_OPENAI_KEY_ENCRYPTION_KEY): customers cannot save a key, so AI stays off." >&2
fi

# SmartSales sells OpenAI: upstream's baked-in default provider is the Hugging Face router, which would receive (and reject) a customer's
# OpenAI key because the key is only ever sent to AI_BASE_URL's host. When the operator did not choose a provider, pin OpenAI and its models.
if [ -z "${AI_BASE_URL:-}" ]; then
    AI_BASE_URL="https://api.openai.com/v1"
    : "${AI_PERSONA_MODEL:=gpt-5.4-mini}" "${AI_COACH_MODEL:=gpt-5.4-mini}" "${AI_WRITER_MODEL:=gpt-5.4-mini}"
    : "${AI_PERSONA_REASONING:=low}" "${AI_COACH_REASONING:=low}" "${AI_WRITER_REASONING:=low}"
    export AI_BASE_URL AI_PERSONA_MODEL AI_COACH_MODEL AI_WRITER_MODEL AI_PERSONA_REASONING AI_COACH_REASONING AI_WRITER_REASONING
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

# This image only ever serves customers' workspaces, which are built from their own business: the example company, its team and
# its calls (DECROCHE_DEMO=1) belong to a local trial, so they are never installed here, whatever the environment says.
if [ "${DECROCHE_DEMO:-0}" = "1" ]; then
    echo "DECROCHE_DEMO is ignored on the hosted image: no example data is installed" >&2
fi
php bin/console app:install --no-interaction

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
