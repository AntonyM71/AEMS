from collections.abc import Generator
from contextlib import contextmanager
from typing import Any

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings

engine = None
session = None


def setup_database() -> None:
    global engine, session
    if engine is None:
        # pool_pre_ping discards connections killed by a Postgres restart
        # instead of failing the first request that checks one out.
        engine = create_engine(settings.connection_string, pool_pre_ping=True)
        session = sessionmaker(engine)


def get_transaction_session() -> Generator[Session, Any]:
    setup_database()
    try:
        db = session()
        yield db
    finally:
        db.close()


@contextmanager
def transaction_session_context_manager() -> Generator[Session, Any]:
    yield from get_transaction_session()
