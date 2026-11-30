"""Runs the vendored Director backend behind a shared-secret gate.

Director has no authentication of its own, and it spends the server's OpenAI/VideoDB keys, so a public URL must not
answer anyone who finds it. Every request except GET /health (and CORS preflights) needs one of:

* ``x-nf-sign``: the HS256 signature Netlify adds to a *signed proxy redirect* (``signed = "DIRECTOR_GATE_SECRET"``);
  it is verified with the same secret and must name ``netlify`` as issuer; or
* ``X-Director-Gate``: the secret itself, for the Express backend's proxy (``DIRECTOR_GATE_SECRET``).

The gate wraps the WSGI app, so it also covers Socket.IO. A browser cannot hold the secret, so the chat socket is only
reachable through a server that adds it; that is deliberate.
"""
import hmac
import os

import jwt  # PyJWT, already a Director dependency

from director.entrypoint.api.server import app

SECRET = os.environ.get("DIRECTOR_GATE_SECRET", "")
OPEN_PATHS = {"/health"}


def _allowed(environ) -> bool:
    path = (environ.get("PATH_INFO") or "/").rstrip("/") or "/"
    if environ.get("REQUEST_METHOD") == "OPTIONS" or path in OPEN_PATHS:
        return True
    plain = environ.get("HTTP_X_DIRECTOR_GATE", "")
    if plain and hmac.compare_digest(plain.encode(), SECRET.encode()):
        return True
    signed = environ.get("HTTP_X_NF_SIGN", "")
    if signed:
        try:
            claims = jwt.decode(signed, SECRET, algorithms=["HS256"], options={"require": ["iss"]})
            return claims.get("iss") == "netlify"
        except jwt.PyJWTError:
            return False
    return False


class Gate:
    def __init__(self, wsgi):
        self.wsgi = wsgi

    def __call__(self, environ, start_response):
        if _allowed(environ):
            return self.wsgi(environ, start_response)
        body = b'{"error":"Director is only reachable through the host app."}'
        start_response("401 Unauthorized", [("Content-Type", "application/json"), ("Content-Length", str(len(body)))])
        return [body]


if len(SECRET) < 32:
    # A long random secret (for example `openssl rand -hex 32`) cannot be guessed by trial, which is why the gate has no rate limit.
    raise SystemExit("DIRECTOR_GATE_SECRET must be at least 32 characters; refusing to start an open or weakly protected Director backend.")

app.wsgi_app = Gate(app.wsgi_app)

if __name__ == "__main__":
    os.makedirs(os.path.dirname(os.environ.get("SQLITE_DB_PATH", "/data/director.db")), exist_ok=True)
    app.run(host=os.environ.get("SERVER_HOST", "0.0.0.0"), port=int(os.environ.get("SERVER_PORT", "8000")))
