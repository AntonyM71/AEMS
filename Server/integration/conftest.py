"""Real-Postgres tests for the rules a mocked session cannot prove.

Needs a migrated database at CONNECTION_STRING (`alembic upgrade head`). Every
test runs inside a transaction that is rolled back afterwards, so nothing
persists, even though the code under test commits.
"""

import time
from collections.abc import Generator
from dataclasses import dataclass
from itertools import count
from uuid import UUID, uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.config import settings
from db.models import (
    Athlete,
    AvailableBonuses,
    AvailableMoves,
    Competition,
    Event,
    Heat,
    Phase,
    ScoreSheet,
)

_uuid7_counter = count()


def next_uuid7() -> UUID:
    """Later calls sort after earlier ones, as the server's stale check expects."""
    ts_hex = f"{int(time.time() * 1000):012x}"
    tail_hex = f"{next(_uuid7_counter):018x}"[-18:]
    return UUID(
        f"{ts_hex[:8]}-{ts_hex[8:]}-7{tail_hex[:3]}-a{tail_hex[3:6]}-{tail_hex[6:]}"
    )


@pytest.fixture(scope="session")
def engine():  # noqa: ANN201
    engine = create_engine(settings.connection_string)
    yield engine
    engine.dispose()


@pytest.fixture
def db(engine) -> Generator[Session]:  # noqa: ANN001
    connection = engine.connect()
    outer = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    yield session
    session.close()
    outer.rollback()
    connection.close()


@dataclass
class Scene:
    heat_id: str
    phase_id: str
    athlete_id: str
    move_ids: list[str]
    bonus_id: str


@pytest.fixture
def scene(db: Session) -> Scene:
    competition = Competition(id=uuid4(), name="Integration Competition")
    event = Event(id=uuid4(), competition_id=competition.id, name="Integration Event")
    scoresheet = ScoreSheet(id=uuid4(), name="Integration Scoresheet")
    phase = Phase(
        id=uuid4(),
        event_id=event.id,
        name="Integration Phase",
        scoresheet=scoresheet.id,
    )
    heat = Heat(id=uuid4(), competition_id=competition.id, name="Integration Heat")
    athlete = Athlete(id=uuid4(), first_name="Ada", last_name="Test", bib="1")
    db.add_all([competition, event, scoresheet])
    db.flush()
    db.add_all([phase, heat, athlete])
    db.flush()
    moves = [
        AvailableMoves(
            id=uuid4(),
            sheet_id=scoresheet.id,
            name=name,
            fl_score=10,
            rb_score=20,
            direction="LR",
        )
        for name in ("Cartwheel", "Loop")
    ]
    db.add_all(moves)
    db.flush()
    bonus = AvailableBonuses(
        id=uuid4(), sheet_id=scoresheet.id, move_id=moves[0].id, name="Clean", score=5
    )
    db.add(bonus)
    db.commit()
    return Scene(
        heat_id=str(heat.id),
        phase_id=str(phase.id),
        athlete_id=str(athlete.id),
        move_ids=[str(m.id) for m in moves],
        bonus_id=str(bonus.id),
    )
