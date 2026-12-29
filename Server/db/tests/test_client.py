from unittest.mock import patch

import db.client as client


def test_engine_is_created_with_pool_pre_ping() -> None:
    """Stale pooled connections (e.g. after a Postgres restart) must be
    discarded on checkout rather than failing the first request."""
    with (
        patch.object(client, "engine", None),
        patch.object(client, "session", None),
        patch.object(client, "create_engine") as create_engine,
        patch.object(client, "sessionmaker"),
    ):
        client.setup_database()

    assert create_engine.call_args.kwargs["pool_pre_ping"] is True
