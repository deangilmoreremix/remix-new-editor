"""Director sessions belong to the user the Netlify gate signed for: list, get, delete and run touch only their own."""
import sqlite3
from unittest.mock import patch

import pytest

from director.db.sqlite.db import SQLiteDB
from director.db.sqlite.initialize import CREATE_CONVERSATIONS_TABLE, CREATE_CONTEXT_MESSAGES_TABLE
from director.entrypoint.api import create_app
from director.handler import ChatHandler, SessionAccessError, SessionHandler
from director.core.session import Session
from gate_helpers import TestConfig, signed


@pytest.fixture
def db_path(tmp_path, monkeypatch):
    path = str(tmp_path / "director.db")
    monkeypatch.setenv("SQLITE_DB_PATH", path)
    monkeypatch.setenv("DB_TYPE", "sqlite")
    return path


@pytest.fixture
def client(db_path):
    app = create_app(app_config=TestConfig)
    with app.test_client() as c:
        yield c


def seed(db_path, session_id, owner):
    db = SQLiteDB(db_path)
    db.create_session(session_id=session_id, video_id=None, collection_id=None, owner_id=owner)
    db.add_or_update_msg_to_conv(session_id=session_id, conv_id="c1", msg_id=f"m-{session_id}", msg_type="input",
                                 agents=[], actions=[], content=[{"type": "text", "text": f"hello from {owner}"}])


def test_existing_rows_keep_working_and_get_no_owner(tmp_path):
    """An old database (sessions table without owner_id) is migrated in place; its rows are kept and hidden."""
    path = str(tmp_path / "old.db")
    conn = sqlite3.connect(path)
    conn.execute("CREATE TABLE sessions (session_id TEXT PRIMARY KEY, video_id TEXT, collection_id TEXT, created_at INTEGER, updated_at INTEGER, metadata JSON)")
    conn.execute(CREATE_CONVERSATIONS_TABLE)
    conn.execute(CREATE_CONTEXT_MESSAGES_TABLE)
    conn.execute("INSERT INTO sessions VALUES ('legacy', NULL, NULL, 1, 1, '{}')")
    conn.commit()
    conn.close()

    db = SQLiteDB(path)
    assert db.get_session_owner("legacy") == (True, None)
    assert db.get_sessions("user_alice") == []
    assert db.get_session("legacy", "user_alice") == {}
    assert db.get_sessions(None) == [] and db.get_session("legacy", None) == {}
    columns = {r[1] for r in sqlite3.connect(path).execute("PRAGMA table_info(sessions)")}
    assert "owner_id" in columns


def test_list_get_and_delete_only_see_the_callers_sessions(client, db_path):
    seed(db_path, "s-alice", "user_alice")
    seed(db_path, "s-bob", "user_bob")

    listed = client.get("/session", headers=signed("GET", "/session", "user_alice")).get_json()
    assert [s["session_id"] for s in listed] == ["s-alice"]

    mine = client.get("/session/s-alice", headers=signed("GET", "/session/s-alice", "user_alice"))
    assert mine.status_code == 200
    assert mine.get_json()["conversation"][0]["content"][0]["text"] == "hello from user_alice"

    theirs = client.get("/session/s-bob", headers=signed("GET", "/session/s-bob", "user_alice"))
    assert theirs.status_code == 404

    refused = client.delete("/session/s-bob", headers=signed("DELETE", "/session/s-bob", "user_alice"))
    assert refused.status_code == 404
    assert SQLiteDB(db_path).get_session("s-bob", "user_bob")

    deleted = client.delete("/session/s-alice", headers=signed("DELETE", "/session/s-alice", "user_alice"))
    assert deleted.status_code == 200
    assert SQLiteDB(db_path).get_session_owner("s-alice") == (False, None)


def test_a_signature_for_one_user_cannot_be_reused_for_another(client, db_path):
    seed(db_path, "s-bob", "user_bob")
    headers = signed("GET", "/session/s-bob", "user_alice")
    headers["X-Director-User"] = "user_bob"
    assert client.get("/session/s-bob", headers=headers).status_code == 401


def test_a_run_cannot_write_into_someone_elses_session(db_path):
    seed(db_path, "s-bob", "user_bob")
    seed(db_path, "legacy-like", None)
    handler = ChatHandler(db=SQLiteDB(db_path))
    for sid in ("s-bob", "legacy-like"):
        with pytest.raises(SessionAccessError):
            handler.chat({"session_id": sid, "conv_id": "c2", "content": "hi"}, owner_id="user_alice")
    with pytest.raises(SessionAccessError):
        handler.chat({"session_id": "new", "conv_id": "c2", "content": "hi"}, owner_id=None)
    convs = SQLiteDB(db_path).get_conversations("s-bob")
    assert len(convs) == 1  # nothing was added to Bob's session


def test_a_new_run_creates_the_session_for_its_caller(db_path):
    db = SQLiteDB(db_path)
    handler = ChatHandler(db=db)
    session = Session(db=db, session_id="fresh", conv_id="c1", owner_id="user_alice")
    handler.claim_session(session)
    assert db.get_session_owner("fresh") == (True, "user_alice")
    assert [s["session_id"] for s in SessionHandler(db, owner_id="user_alice").get_sessions()] == ["fresh"]
    assert SessionHandler(db, owner_id="user_bob").get_sessions() == []


def test_a_client_chosen_msg_id_cannot_overwrite_a_message_in_another_session(db_path):
    seed(db_path, "s-bob", "user_bob")
    handler = ChatHandler(db=SQLiteDB(db_path))
    with patch("director.handler.ReasoningEngine"), patch.object(ChatHandler, "add_videodb_state"):
        handler.chat({"session_id": "s-alice", "conv_id": "c9", "msg_id": "m-s-bob", "content": [{"type": "text", "text": "x"}]}, owner_id="user_alice")
    bob = SQLiteDB(db_path).get_conversations("s-bob")
    assert [m["msg_id"] for m in bob] == ["m-s-bob"]
    assert bob[0]["content"][0]["text"] == "hello from user_bob"


def test_render_agent_runs_as_the_signed_user(client):
    with patch("director.entrypoint.api.routes.ChatHandler") as handler_cls:
        handler_cls.return_value.execute_agent.return_value = {"status": "success"}
        path = "/api/render/agent/subtitle"
        res = client.post(path, json={"collection_id": "c", "video_id": "v"}, headers=signed("POST", path, "user_alice"))
    assert res.status_code == 200
    assert handler_cls.return_value.execute_agent.call_args.kwargs["owner_id"] == "user_alice"


def test_render_agent_on_someone_elses_session_is_not_found(client):
    with patch("director.entrypoint.api.routes.ChatHandler") as handler_cls:
        handler_cls.return_value.execute_agent.side_effect = SessionAccessError("Session not found.")
        path = "/api/render/agent/subtitle"
        res = client.post(path, json={"collection_id": "c", "video_id": "v", "session_id": "s-bob"}, headers=signed("POST", path))
    assert res.status_code == 404
