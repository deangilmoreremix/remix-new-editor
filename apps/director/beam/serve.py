"""Runs the vendored Director backend on Beam.

The Netlify gate lives in the app itself now (``director/entrypoint/api/gate.py``, applied in ``create_app``), so every
entry point, this one and ``server.py`` alike, refuses requests that the host app's Netlify function did not sign. This
file only refuses to start an open or weakly protected backend, and makes sure the data directory exists.

The old static ``X-Director-Gate`` header and Netlify's ``x-nf-sign`` are no longer accepted: neither says which user is
asking, and Director now keeps each user's sessions apart.
"""
import os

from director.entrypoint.api.gate import MIN_SECRET_LENGTH

if len(os.environ.get("DIRECTOR_GATE_SECRET", "")) < MIN_SECRET_LENGTH:
    # A long random secret (for example `openssl rand -hex 32`) cannot be guessed by trial, which is why the gate has no rate limit.
    raise SystemExit("DIRECTOR_GATE_SECRET must be at least 32 characters; refusing to start an open or weakly protected Director backend.")
if os.environ.get("SERVER_ENV") != "production":
    raise SystemExit("SERVER_ENV must be production on Beam (no Flask debugger, no reloader, no dev gate opening).")

from director.entrypoint.api.server import app  # noqa: E402  (after the checks above)

if __name__ == "__main__":
    db_path = os.environ.get("SQLITE_DB_PATH", "/data/director.db")
    if os.environ.get("DB_TYPE", "sqlite") == "sqlite":
        os.makedirs(os.path.dirname(db_path), exist_ok=True)
    app.run(host=os.environ.get("SERVER_HOST", "0.0.0.0"), port=int(os.environ.get("SERVER_PORT", "8000")))
