#!/bin/sh
# On start: the volume's folders, the instance's own secrets (generated once, kept in the volume), the database
# migrated, then the server. The first visit opens the onboarding; DECROCHE_DEMO=1 loads the example company instead.
set -e

mkdir -p /var/decroche/sessions /var/decroche/voices /var/decroche/hf

if [ ! -f /var/decroche/secrets.env ]; then
    printf 'APP_SECRET=%s\nMCP_STATE_KEY=%s\n' "$(php -r 'echo bin2hex(random_bytes(16));')" "$(php -r 'echo bin2hex(random_bytes(24));')" > /var/decroche/secrets.env
    chmod 600 /var/decroche/secrets.env
fi
set -a
. /var/decroche/secrets.env
set +a

# A model key is needed for AI actions, but the instance must keep running so a customer can
# configure their own key in Settings. Never crash on a missing provider key: report it plainly
# and let model-backed features fail with their own notice instead of taking down the app.
if [ -z "${AI_API_KEY:-}" ]; then
    echo "WARNING: AI_API_KEY is empty. AI-backed features are disabled until a provider key is configured in Settings (or AI_API_KEY is set)." >&2
fi

if [ "${DECROCHE_DEMO:-0}" = "1" ]; then
    php bin/console app:install --demo --language="${DECROCHE_LANGUAGE:-en}" --no-interaction
else
    php bin/console app:install --no-interaction
fi

# The cached voices not heard for 30 days go (they are also pruned now and then while the app runs).
php bin/console app:prune-voices --no-interaction || true

# Kyutai's Pocket TTS, the personas' open voices, in the background.
if [ -x "${POCKET_TTS:-}" ]; then
    /app/docker/pocket-tts.sh &
fi

exec docker-php-entrypoint "$@"
