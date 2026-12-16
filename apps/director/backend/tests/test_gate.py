"""The Netlify gate: only requests signed by the host app's Netlify function reach Director's routes."""
import time

import pytest

from director.entrypoint.api import create_app
from director.entrypoint.api.gate import DirectorGate, sign, verify
from gate_helpers import SECRET, TestConfig, signed

# The same vectors are checked in netlify/functions/_shared/directorProxy.nodetest.mjs, so both sides sign alike.
VECTOR_SECRET = "director-gate-test-vector-0123456789abcdef"


def test_signature_matches_the_netlify_side():
    assert sign(VECTOR_SECRET, "POST", "/api/render/agent/subtitle", "1700000000", "user_2TestVector") == (
        "76da932c981594a5e3afcda1e6758c0f7f87b8274f25c591733b410b31ddd6f1"
    )
    assert sign(VECTOR_SECRET, "GET", "/session/café 1", "1700000000", "user_2TestVector") == (
        "07058be183bc6220ade9f54a350177fcff13f1e06aa4a1e2f1373d9d15da7d63"
    )


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setenv("SQLITE_DB_PATH", str(tmp_path / "director.db"))
    monkeypatch.delenv("DIRECTOR_GATE_DISABLED", raising=False)
    app = create_app(app_config=TestConfig)
    with app.test_client() as c:
        yield c


def test_health_is_open_and_touches_no_database(client, monkeypatch):
    def boom(*a, **k):
        raise AssertionError("/health must not open the database")

    monkeypatch.setattr("director.handler.load_db", boom)
    monkeypatch.setattr("director.entrypoint.api.routes.load_db", boom)
    res = client.get("/health")
    assert res.status_code == 200
    assert res.get_json()["status"] == "ok"
    assert "config" not in res.get_json()


@pytest.mark.parametrize("method,path", [
    ("GET", "/config/check"),
    ("GET", "/session"),
    ("GET", "/session/abc"),
    ("DELETE", "/session/abc"),
    ("POST", "/agent"),
    ("POST", "/api/render/agent/subtitle"),
    ("POST", "/api/agents/agent/summarize"),
    ("GET", "/videodb/collection"),
    ("POST", "/health"),
    ("OPTIONS", "/session"),
    ("GET", "/socket.io/?EIO=4&transport=polling"),
])
def test_unsigned_requests_are_refused(client, method, path):
    res = client.open(path, method=method)
    assert res.status_code == 401
    assert res.get_json()["error"] == "DIRECTOR_GATE"


def test_an_unsigned_user_header_is_not_trusted(client):
    res = client.get("/session", headers={"X-Director-User": "user_alice"})
    assert res.status_code == 401


def test_a_signed_request_gets_through_and_names_its_user(client):
    res = client.get("/session", headers=signed("GET", "/session"))
    assert res.status_code == 200
    assert res.get_json() == []


@pytest.mark.parametrize("change", ["secret", "method", "path", "user", "stale", "future", "garbage"])
def test_a_tampered_or_stale_signature_is_refused(client, change):
    headers = signed("GET", "/session")
    if change == "secret":
        headers = signed("GET", "/session", secret="another-secret-of-sufficient-length-000000")
    elif change == "method":
        headers = signed("DELETE", "/session")
    elif change == "path":
        headers = signed("GET", "/session/other")
    elif change == "user":
        headers["X-Director-User"] = "user_mallory"
    elif change == "stale":
        headers = signed("GET", "/session", ts=int(time.time()) - 600)
    elif change == "future":
        headers = signed("GET", "/session", ts=int(time.time()) + 600)
    elif change == "garbage":
        headers["X-Director-Sig"] = "not-hex"
    assert client.get("/session", headers=headers).status_code == 401


def test_a_user_id_with_a_line_break_is_refused():
    ts = str(int(time.time()))
    user = "user_a\nGET"
    environ = {
        "REQUEST_METHOD": "GET", "PATH_INFO": "/session",
        "HTTP_X_DIRECTOR_USER": user, "HTTP_X_DIRECTOR_TS": ts,
        "HTTP_X_DIRECTOR_SIG": sign(SECRET, "GET", "/session", ts, user),
    }
    assert verify(environ, SECRET) is None


def test_without_a_strong_secret_everything_but_health_is_refused(monkeypatch, tmp_path):
    monkeypatch.setenv("SQLITE_DB_PATH", str(tmp_path / "director.db"))
    monkeypatch.delenv("DIRECTOR_GATE_SECRET", raising=False)

    class NoSecret(TestConfig):
        DIRECTOR_GATE_SECRET = ""

    app = create_app(app_config=NoSecret)
    with app.test_client() as c:
        assert c.get("/health").status_code == 200
        assert c.get("/session", headers=signed("GET", "/session", secret="")).status_code == 401
    short = DirectorGate(lambda e, s: [b""], "too-short")
    assert verify({"HTTP_X_DIRECTOR_USER": "u"}, "too-short") is None
    assert short.secret == "too-short"


def test_the_dev_opening_never_applies_in_production(monkeypatch, tmp_path):
    monkeypatch.setenv("SQLITE_DB_PATH", str(tmp_path / "director.db"))
    monkeypatch.setenv("DIRECTOR_GATE_DISABLED", "1")
    monkeypatch.setenv("SERVER_ENV", "production")
    app = create_app(app_config=TestConfig)
    with app.test_client() as c:
        assert c.get("/session").status_code == 401
    monkeypatch.setenv("SERVER_ENV", "local")
    app = create_app(app_config=TestConfig)
    with app.test_client() as c:
        assert c.get("/session").status_code == 200
