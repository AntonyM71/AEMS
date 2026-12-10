from uuid import uuid4

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.scoring.run_status import (
    RunKey,
    athlete_has_run_status,
    delete_athlete_run_statuses,
    is_run_locked,
    move_athlete_run_statuses,
    set_run_status,
)
from db.models import Heat, RunStatus
from integration.conftest import Scene


def _run(scene: Scene, run_number: int = 1) -> RunKey:
    return RunKey(
        heat_id=scene.heat_id,
        phase_id=scene.phase_id,
        athlete_id=scene.athlete_id,
        run_number=run_number,
    )


def _status_rows(db: Session, run: RunKey) -> list[RunStatus]:
    return list(
        db.scalars(
            select(RunStatus)
            .where(RunStatus.heat_id == run.heat_id)
            .where(RunStatus.athlete_id == run.athlete_id)
            .where(RunStatus.run_number == run.run_number)
        )
    )


def test_a_run_with_no_status_is_not_locked(db: Session, scene: Scene) -> None:
    assert is_run_locked(db, _run(scene)) is False


def test_locking_a_run_locks_only_that_run(db: Session, scene: Scene) -> None:
    set_run_status(
        db, _run(scene, 1), status_id=uuid4(), locked=True, did_not_start=False
    )

    assert is_run_locked(db, _run(scene, 1)) is True
    assert is_run_locked(db, _run(scene, 2)) is False


def test_setting_a_status_twice_updates_one_row(db: Session, scene: Scene) -> None:
    run = _run(scene)
    set_run_status(db, run, status_id=uuid4(), locked=True, did_not_start=False)
    set_run_status(db, run, status_id=uuid4(), locked=False, did_not_start=True)

    [row] = _status_rows(db, run)
    assert (row.locked, row.did_not_start) == (False, True)
    assert is_run_locked(db, run) is False


def test_athlete_has_run_status_only_after_one_is_set(
    db: Session, scene: Scene
) -> None:
    where = {
        "heat_id": scene.heat_id,
        "phase_id": scene.phase_id,
        "athlete_id": scene.athlete_id,
    }
    assert athlete_has_run_status(db, **where) is False

    set_run_status(db, _run(scene), status_id=uuid4(), locked=True, did_not_start=False)

    assert athlete_has_run_status(db, **where) is True


def test_moving_an_athletes_statuses_re_points_them_to_the_new_heat(
    db: Session, scene: Scene
) -> None:
    run = _run(scene)
    set_run_status(db, run, status_id=uuid4(), locked=True, did_not_start=False)
    new_heat = Heat(
        id=uuid4(),
        competition_id=db.get(Heat, scene.heat_id).competition_id,
        name="Next",
    )
    db.add(new_heat)
    db.flush()

    move_athlete_run_statuses(
        db,
        athlete_id=scene.athlete_id,
        source_heat_id=scene.heat_id,
        source_phase_id=scene.phase_id,
        destination_heat_id=new_heat.id,
        destination_phase_id=scene.phase_id,
    )

    moved = RunKey(str(new_heat.id), scene.phase_id, scene.athlete_id, 1)
    assert is_run_locked(db, moved) is True
    assert is_run_locked(db, run) is False


def test_deleting_an_athletes_statuses_unlocks_their_runs(
    db: Session, scene: Scene
) -> None:
    run = _run(scene)
    set_run_status(db, run, status_id=uuid4(), locked=True, did_not_start=False)

    delete_athlete_run_statuses(
        db,
        heat_id=scene.heat_id,
        phase_id=scene.phase_id,
        athlete_id=scene.athlete_id,
    )

    assert (
        db.scalar(
            select(func.count())
            .select_from(RunStatus)
            .where(RunStatus.athlete_id == scene.athlete_id)
        )
        == 0
    )
