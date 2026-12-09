"""Signs test requests the way netlify/functions/_shared/directorGate.mjs does."""
import time

from director.entrypoint.api.gate import sign

SECRET = "director-gate-test-secret-0123456789abcdef"


def signed(method, path, user="user_alice", secret=SECRET, ts=None):
    ts = str(int(time.time()) if ts is None else ts)
    return {
        "X-Director-User": user,
        "X-Director-Ts": ts,
        "X-Director-Sig": sign(secret, method, path, ts, user),
    }


class TestConfig:
    DEBUG = False
    TESTING = True
    SECRET_KEY = "test-secret"
    LOGGING_CONFIG = {"version": 1, "disable_existing_loggers": False}
    DB_TYPE = "sqlite"
    ENV_PREFIX = "SERVER"
    DIRECTOR_GATE_SECRET = SECRET
