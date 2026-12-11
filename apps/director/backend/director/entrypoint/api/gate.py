"""The Netlify gate: Director answers only requests that the host app's Netlify function signed.

Director has no sign-in of its own and spends the server's provider keys, so its public Beam address must not answer
anyone who finds it. The Netlify function ``director-api`` (``netlify/functions/_shared/directorGate.mjs``) verifies the
caller's Clerk session and the SmartVideo purchase first, and only then signs the request it forwards:

    X-Director-User  the verified Clerk user id
    X-Director-Ts    unix seconds when it was signed
    X-Director-Sig   hex HMAC-SHA256(DIRECTOR_GATE_SECRET, "v1\\n" + METHOD + "\\n" + path + "\\n" + ts + "\\n" + user)

``path`` is the percent-decoded request path without the query string. This middleware wraps the whole WSGI app
(Flask routes and Socket.IO alike) and refuses with 401 anything that is not signed, is signed with another key, names
another method, path or user, or is older than ``MAX_AGE_SECONDS``. Only ``GET``/``HEAD /health`` stays open, and it
touches no database.

The user id from a valid signature is put in ``environ["director.owner_id"]``; routes read it with ``current_owner()``.
An unsigned ``X-Director-User`` header is never trusted.
"""
import hashlib
import hmac
import json
import logging
import os
import re
import time

logger = logging.getLogger(__name__)

VERSION = "v1"
MIN_SECRET_LENGTH = 32
MAX_AGE_SECONDS = 90  # the Netlify proxy gives up after 24 s; this leaves room for a cold start, not for replays later
MAX_FUTURE_SECONDS = 30  # clock skew between Netlify and Beam
OPEN_PATHS = frozenset({"/health"})
OWNER_KEY = "director.owner_id"
USER_ID_RE = re.compile(r"^[A-Za-z0-9_.:|-]{1,128}$")
DEV_OWNER = "local-dev"


def canonical(method: str, path: str, ts: str, user_id: str) -> bytes:
    return "\n".join([VERSION, method.upper(), path, ts, user_id]).encode("utf-8")


def sign(secret: str, method: str, path: str, ts: str, user_id: str) -> str:
    return hmac.new(secret.encode("utf-8"), canonical(method, path, ts, user_id), hashlib.sha256).hexdigest()


def request_path(environ) -> str:
    """The decoded path as the client asked for it (WSGI hands PATH_INFO over as latin-1 bytes)."""
    raw = environ.get("PATH_INFO") or "/"
    try:
        return raw.encode("latin-1").decode("utf-8")
    except (UnicodeEncodeError, UnicodeDecodeError):
        return raw


def verify(environ, secret: str, now: float = None, max_age: int = MAX_AGE_SECONDS):
    """The signed user id, or None. Never raises."""
    if not secret or len(secret) < MIN_SECRET_LENGTH:
        return None
    user_id = environ.get("HTTP_X_DIRECTOR_USER", "")
    ts = environ.get("HTTP_X_DIRECTOR_TS", "")
    sig = environ.get("HTTP_X_DIRECTOR_SIG", "")
    if not user_id or not ts or not sig or not USER_ID_RE.match(user_id) or not ts.isdigit() or len(ts) > 12:
        return None
    current = time.time() if now is None else now
    age = current - int(ts)
    if age > max_age or age < -MAX_FUTURE_SECONDS:
        return None
    want = sign(secret, environ.get("REQUEST_METHOD", "GET"), request_path(environ), ts, user_id)
    if not hmac.compare_digest(want.encode("ascii"), sig.strip().lower().encode("ascii", "replace")):
        return None
    return user_id


def _deny(start_response, status="401 Unauthorized", message="Director is only reachable through SmartVideo."):
    body = json.dumps({"error": "DIRECTOR_GATE", "message": message}).encode("utf-8")
    start_response(status, [("Content-Type", "application/json"), ("Content-Length", str(len(body))), ("Cache-Control", "no-store")])
    return [body]


class DirectorGate:
    """WSGI middleware. ``dev_open`` (local development only) lets unsigned requests through as ``local-dev``."""

    def __init__(self, wsgi_app, secret: str, dev_open: bool = False, clock=time.time):
        self.wsgi_app = wsgi_app
        self.secret = secret or ""
        self.dev_open = dev_open
        self.clock = clock
        if not dev_open and len(self.secret) < MIN_SECRET_LENGTH:
            logger.error(
                "DIRECTOR_GATE_SECRET is missing or shorter than %d characters: every request except /health is refused.",
                MIN_SECRET_LENGTH,
            )

    def __call__(self, environ, start_response):
        environ.pop(OWNER_KEY, None)
        method = (environ.get("REQUEST_METHOD") or "GET").upper()
        path = request_path(environ).rstrip("/") or "/"
        if method in ("GET", "HEAD") and path in OPEN_PATHS:
            return self.wsgi_app(environ, start_response)
        owner = verify(environ, self.secret, now=self.clock())
        if owner is None and self.dev_open:
            owner = DEV_OWNER
        if owner is None:
            return _deny(start_response)
        environ[OWNER_KEY] = owner
        return self.wsgi_app(environ, start_response)


def gate_settings(app_config) -> tuple:
    """(secret, dev_open) for this app. The dev opening never applies with SERVER_ENV=production."""
    secret = getattr(app_config, "DIRECTOR_GATE_SECRET", None) or os.getenv("DIRECTOR_GATE_SECRET", "")
    production = os.getenv("SERVER_ENV", "local") == "production"
    dev_open = (not production) and os.getenv("DIRECTOR_GATE_DISABLED", "") == "1"
    return secret, dev_open


def current_owner():
    """The verified user id of the current request (or socket handshake), or None."""
    from flask import request

    return request.environ.get(OWNER_KEY)
