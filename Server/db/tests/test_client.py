from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from sqlalchemy import text

import db.client as client


def test_session_survives_dead_pooled_connection(tmp_path: Path) -> None:
    """A pooled connection killed behind the pool's back (as a Postgres
    restart does) must be discarded on checkout rather than failing the next
    request. Uses a file-backed SQLite DB so no Postgres is needed."""
    settings = SimpleNamespace(connection_string=f"sqlite:///{tmp_path / 'db.sqlite'}")
    with (
        patch.object(client, "engine", None),
        patch.object(client, "session", None),
        patch.object(client, "settings", settings),
    ):
        client.setup_database()
        try:
            with client.transaction_session_context_manager() as db:
                assert db.execute(text("SELECT 1")).scalar() == 1

            # Kill the connection the pool is holding, without telling the pool.
            raw = client.engine.raw_connection()
            dbapi_connection = raw.dbapi_connection
            raw.close()  # returns it to the pool
            dbapi_connection.close()

            with client.transaction_session_context_manager() as db:
                assert db.execute(text("SELECT 1")).scalar() == 1
        finally:
            client.engine.dispose()


def test_engine_enables_pool_pre_ping() -> None:
    with (
        patch.object(client, "engine", None),
        patch.object(client, "session", None),
        patch.object(client, "create_engine") as create_engine,
        patch.object(client, "sessionmaker"),
    ):
        client.setup_database()
    assert create_engine.call_args.kwargs["pool_pre_ping"] is True
