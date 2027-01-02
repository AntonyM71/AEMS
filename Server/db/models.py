import uuid

import sqlalchemy
from sqlalchemy import (
    Boolean,
    Column,
    ForeignKey,
    Integer,
    LargeBinary,
    Numeric,
    String,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import declarative_base, relationship

metadata = sqlalchemy.MetaData(
    naming_convention={
        "ix": "sth_ix_%(column_0_label)s",
        "uq": "sth_uq_%(table_name)s_%(column_0_name)s",
        "fk": "sth_fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
        "pk": "sth_pk_%(table_name)s",
    }
)


Base = declarative_base(metadata=metadata)


class ToDictMixin:
    def to_dict(self) -> dict:
        return {c.name: getattr(self, c.name) for c in self.__table__.columns}


def generate_uuid() -> str:
    return str(uuid.uuid4())


POSTGRES_UUID_DEFAULT = text("gen_random_uuid()")
FK_SCORESHEET_ID = "scoreSheet.id"
FK_COMPETITION_ID = "competition.id"
FK_EVENT_ID = "event.id"
FK_PHASE_ID = "phase.id"
FK_HEAT_ID = "heat.id"
FK_ATHLETE_ID = "athlete.id"


class Competition(ToDictMixin, Base):
    __tablename__ = "competition"
    id = Column(
        UUID(as_uuid=True),
        primary_key=True,
        server_default=POSTGRES_UUID_DEFAULT,
        unique=True,
        nullable=False,
    )
    name = Column(String, nullable=False)
    events = relationship("Event")
    schema = "public"


class Event(Base):
    __tablename__ = "event"
    id = Column(
        UUID(as_uuid=True),
        primary_key=True,
        server_default=POSTGRES_UUID_DEFAULT,
        unique=True,
        nullable=False,
    )
    competition_id = Column(
        UUID(as_uuid=True), ForeignKey(FK_COMPETITION_ID), nullable=False
    )
    competition = relationship("Competition", back_populates="events")
    phases = relationship("Phase", back_populates="event")
    name = Column(String, nullable=False)
    schema = "public"


class Phase(Base):
    __tablename__ = "phase"
    id = Column(
        UUID(as_uuid=True),
        primary_key=True,
        server_default=POSTGRES_UUID_DEFAULT,
        unique=True,
        nullable=False,
    )
    event_id = Column(UUID(as_uuid=True), ForeignKey(FK_EVENT_ID), nullable=False)
    event = relationship("Event", back_populates="phases")
    name = Column(String, nullable=False)
    number_of_runs = Column(Integer, nullable=False, default=3)
    number_of_runs_for_score = Column(Integer, nullable=False, default=2)
    number_of_judges = Column(Integer, nullable=False, default=3)
    scoresheet = Column(
        UUID(as_uuid=True), ForeignKey(FK_SCORESHEET_ID), nullable=False
    )
    athletes = relationship("AthleteHeat", back_populates="phases")

    schema = "public"


class Heat(Base):
    __tablename__ = "heat"
    id = Column(
        UUID(as_uuid=True),
        primary_key=True,
        server_default=POSTGRES_UUID_DEFAULT,
        unique=True,
        nullable=False,
    )
    competition_id = Column(
        UUID(as_uuid=True), ForeignKey(FK_COMPETITION_ID), nullable=False
    )
    name = Column(String, nullable=False)
    schema = "public"
    athletes = relationship("AthleteHeat", back_populates="heats")


class AthleteHeat(Base):
    __tablename__ = "athleteheat"
    id = Column(
        UUID(as_uuid=True),
        primary_key=True,
        server_default=POSTGRES_UUID_DEFAULT,
        unique=True,
        nullable=False,
    )
    heat_id = Column(UUID(as_uuid=True), ForeignKey(FK_HEAT_ID), nullable=False)
    athlete_id = Column(UUID(as_uuid=True), ForeignKey(FK_ATHLETE_ID), nullable=False)
    phase_id = Column(UUID(as_uuid=True), ForeignKey(FK_PHASE_ID), nullable=False)
    heats = relationship("Heat", back_populates="athletes")
    athletes = relationship("Athlete", back_populates="heats")
    phases = relationship("Phase", back_populates="athletes")
    last_phase_rank = Column(Integer, nullable=True)


class Athlete(Base):
    __tablename__ = "athlete"
    id = Column(
        UUID(as_uuid=True),
        primary_key=True,
        server_default=POSTGRES_UUID_DEFAULT,
        unique=True,
        nullable=False,
    )
    heats = relationship("AthleteHeat", back_populates="athletes")

    first_name = Column(String, nullable=False)
    last_name = Column(String, nullable=False)
    affiliation = Column(String, nullable=True)
    bib = Column(String, nullable=False)
    schema = "public"


class ScoreSheet(ToDictMixin, Base):
    __tablename__ = "scoreSheet"
    id = Column(
        UUID(as_uuid=True),
        primary_key=True,
        server_default=POSTGRES_UUID_DEFAULT,
        unique=True,
        nullable=False,
    )
    name = Column(String, nullable=False)
    uses_mystery_multiplier = Column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    schema = "public"


class AvailableMoves(Base):
    __tablename__ = "availableMoves"
    id = Column(
        UUID(as_uuid=True),
        primary_key=True,
        server_default=POSTGRES_UUID_DEFAULT,
        unique=True,
        nullable=False,
    )
    sheet_id = Column(UUID(as_uuid=True), ForeignKey(FK_SCORESHEET_ID), nullable=False)

    name = Column(String, nullable=False)
    fl_score = Column(Integer, nullable=False)
    rb_score = Column(Integer, nullable=False)
    schema = "public"
    direction = Column(String, nullable=False)
    display_order = Column(Integer, nullable=True)


class AvailableBonuses(Base):
    __tablename__ = "availableBonuses"
    id = Column(
        UUID(as_uuid=True),
        primary_key=True,
        server_default=POSTGRES_UUID_DEFAULT,
        unique=True,
        nullable=False,
    )
    sheet_id = Column(UUID(as_uuid=True), ForeignKey(FK_SCORESHEET_ID), nullable=False)
    move_id = Column(
        UUID(as_uuid=True), ForeignKey("availableMoves.id"), nullable=False
    )
    sheet = relationship("ScoreSheet", foreign_keys=[sheet_id])
    move = relationship("AvailableMoves", foreign_keys=[move_id])
    name = Column(String, nullable=False)
    score = Column(Integer, nullable=False)
    display_order = Column(Integer, nullable=True)
    schema = "public"


class BonusRelationship(Base):
    """A scoresheet-wide link between two bonus types, keyed by bonus name.

    `includes`: scoring `bonus_name` also scores `related_bonus_name`.
    `excludes`: the two bonuses are mutually exclusive (stored once, symmetric).
    """

    __tablename__ = "bonusRelationships"
    sheet_id = Column(
        UUID(as_uuid=True), ForeignKey(FK_SCORESHEET_ID), primary_key=True
    )
    kind = Column(String, primary_key=True)
    bonus_name = Column(String, primary_key=True)
    related_bonus_name = Column(String, primary_key=True)
    schema = "public"


class ScoredMoves(Base):
    __tablename__ = "scoredMoves"
    id = Column(
        UUID(as_uuid=True),
        primary_key=True,
        server_default=POSTGRES_UUID_DEFAULT,
        unique=True,
        nullable=False,
    )
    move_id = Column(UUID(as_uuid=True), ForeignKey("availableMoves.id"))
    heat_id = Column(UUID(as_uuid=True), ForeignKey(FK_HEAT_ID))
    heat = relationship("Heat", foreign_keys=[heat_id])
    run_number = Column(Integer, nullable=False)
    phase_id = Column(UUID(as_uuid=True), ForeignKey(FK_PHASE_ID), nullable=False)
    phase = relationship("Phase", foreign_keys=[phase_id])
    move = relationship("AvailableMoves", foreign_keys=[move_id])
    judge_id = Column(String, nullable=False)
    athlete_id = Column(UUID(as_uuid=True), ForeignKey(FK_ATHLETE_ID), nullable=False)
    athlete = relationship("Athlete", foreign_keys=[athlete_id])
    direction = Column(String, nullable=False)
    seconds = Column(Integer, nullable=True)
    schema = "public"


class ScoredBonuses(Base):
    __tablename__ = "scoredBonuses"
    id = Column(
        UUID(as_uuid=True),
        primary_key=True,
        server_default=POSTGRES_UUID_DEFAULT,
        unique=True,
        nullable=False,
    )
    bonus_id = Column(
        UUID(as_uuid=True), ForeignKey("availableBonuses.id"), nullable=False
    )
    move_id = Column(UUID(as_uuid=True), ForeignKey("scoredMoves.id"), nullable=False)
    bonus = relationship("AvailableBonuses", foreign_keys=[bonus_id])
    move = relationship("ScoredMoves", foreign_keys=[move_id])
    judge_id = Column(String, nullable=False)
    schema = "public"


class RunStatus(Base):
    __tablename__ = "runStatus"
    id = Column(
        UUID(as_uuid=True),
        primary_key=True,
        server_default=POSTGRES_UUID_DEFAULT,
        unique=True,
        nullable=False,
    )
    heat_id = Column(UUID(as_uuid=True), ForeignKey(FK_HEAT_ID))
    heat = relationship("Heat", foreign_keys=[heat_id])
    run_number = Column(Integer, nullable=False)
    phase_id = Column(UUID(as_uuid=True), ForeignKey(FK_PHASE_ID), nullable=False)
    phase = relationship("Phase", foreign_keys=[phase_id])
    athlete_id = Column(UUID(as_uuid=True), ForeignKey(FK_ATHLETE_ID), nullable=False)
    athlete = relationship("Athlete", foreign_keys=[athlete_id])
    locked = Column(Boolean, nullable=False)
    did_not_start = Column(Boolean, nullable=False)
    schema = "public"
    __table_args__ = (
        UniqueConstraint(
            "heat_id",
            "phase_id",
            "athlete_id",
            "run_number",
            name="sth_uq_runStatus_run_key",
        ),
    )


class RunUpdate(Base):
    __tablename__ = "runUpdates"
    heat_id = Column(UUID(as_uuid=True), ForeignKey(FK_HEAT_ID), primary_key=True)
    heat = relationship("Heat", foreign_keys=[heat_id])
    athlete_id = Column(UUID(as_uuid=True), ForeignKey(FK_ATHLETE_ID), primary_key=True)
    athlete = relationship("Athlete", foreign_keys=[athlete_id])
    phase_id = Column(UUID(as_uuid=True), ForeignKey(FK_PHASE_ID), primary_key=True)
    phase = relationship("Phase", foreign_keys=[phase_id])
    run_number = Column(Integer, primary_key=True)
    judge_id = Column(String, primary_key=True)
    request_id = Column(UUID(as_uuid=True), nullable=False)
    schema = "public"


class CompetitionImage(Base):
    __tablename__ = "competitionImage"
    competition_id = Column(
        UUID(as_uuid=True), ForeignKey(FK_COMPETITION_ID), primary_key=True
    )
    kind = Column(String, primary_key=True)
    content = Column(LargeBinary, nullable=False)
    content_type = Column(String, nullable=False)


class RunMultiplier(Base):
    __tablename__ = "runMultipliers"
    heat_id = Column(UUID(as_uuid=True), ForeignKey(FK_HEAT_ID), primary_key=True)
    athlete_id = Column(UUID(as_uuid=True), ForeignKey(FK_ATHLETE_ID), primary_key=True)
    phase_id = Column(UUID(as_uuid=True), ForeignKey(FK_PHASE_ID), primary_key=True)
    run_number = Column(Integer, primary_key=True)
    judge_id = Column(String, primary_key=True)
    multiplier = Column(Numeric(2, 1), nullable=False)
    schema = "public"
