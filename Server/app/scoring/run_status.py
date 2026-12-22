"""Locked Run and Did Not Start state for each run.

Every read and write of the run status table goes through here. Writers leave
the commit to the caller so a status change can join a larger transaction.
"""

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from db.models import RunStatus


@dataclass(frozen=True)
class RunKey:
    heat_id: str
    phase_id: str
    athlete_id: str
    run_number: int


def _runs_of_athlete(
    heat_id: UUID | str, phase_id: UUID | str, athlete_id: UUID | str
) -> tuple:
    return (
        RunStatus.heat_id == heat_id,
        RunStatus.phase_id == phase_id,
        RunStatus.athlete_id == athlete_id,
    )


def is_run_locked(db: Session, run: RunKey) -> bool:
    locked = db.scalar(
        select(RunStatus.locked).where(
            *_runs_of_athlete(run.heat_id, run.phase_id, run.athlete_id),
            RunStatus.run_number == run.run_number,
        )
    )
    return bool(locked)


def set_run_status(
    db: Session,
    run: RunKey,
    *,
    status_id: UUID | str,
    locked: bool,
    did_not_start: bool,
) -> None:
    """Upserts on the run key; `status_id` is kept only when the row is new."""
    upsert = pg_insert(RunStatus).values(
        id=status_id,
        heat_id=run.heat_id,
        phase_id=run.phase_id,
        athlete_id=run.athlete_id,
        run_number=run.run_number,
        locked=locked,
        did_not_start=did_not_start,
    )
    db.execute(
        upsert.on_conflict_do_update(
            index_elements=["heat_id", "phase_id", "athlete_id", "run_number"],
            set_={
                "locked": upsert.excluded.locked,
                "did_not_start": upsert.excluded.did_not_start,
            },
        )
    )


def athlete_has_run_status(
    db: Session,
    *,
    heat_id: UUID | str,
    phase_id: UUID | str,
    athlete_id: UUID | str,
) -> bool:
    found = db.scalar(
        select(RunStatus.id)
        .where(*_runs_of_athlete(heat_id, phase_id, athlete_id))
        .limit(1)
    )
    return found is not None


def move_athlete_run_statuses(
    db: Session,
    *,
    athlete_id: UUID | str,
    source_heat_id: UUID | str,
    source_phase_id: UUID | str,
    destination_heat_id: UUID | str,
    destination_phase_id: UUID | str,
) -> None:
    db.execute(
        update(RunStatus)
        .where(*_runs_of_athlete(source_heat_id, source_phase_id, athlete_id))
        .values(heat_id=destination_heat_id, phase_id=destination_phase_id)
    )


def delete_athlete_run_statuses(
    db: Session,
    *,
    heat_id: UUID | str,
    phase_id: UUID | str,
    athlete_id: UUID | str,
) -> None:
    db.execute(
        delete(RunStatus).where(*_runs_of_athlete(heat_id, phase_id, athlete_id))
    )
