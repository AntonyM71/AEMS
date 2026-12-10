from uuid import UUID, uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.scoring.run_status import RunKey, set_run_status
from app.scoring.run_submission import (
    StaleSubmissionError,
    UpdatingLockedRunError,
    submit_scores,
)
from app.scoring.scoring_logic import (
    AddUpdateScoredMovesRequest,
    PydanticScoredBonuses,
    PydanticScoredMoves,
)
from db.models import RunMultiplier, ScoredBonuses, ScoredMoves
from integration.conftest import Scene, next_uuid7

JUDGE = "judge-1"


def _run(scene: Scene) -> RunKey:
    return RunKey(scene.heat_id, scene.phase_id, scene.athlete_id, 1)


def _update(
    scene: Scene,
    *,
    move_index: int | None = 0,
    with_bonus: bool = False,
    multiplier: float | None = None,
    request_id: UUID | None = None,
) -> AddUpdateScoredMovesRequest:
    moves = []
    bonuses = []
    if move_index is not None:
        scored_move = PydanticScoredMoves(
            id=uuid4(), move_id=scene.move_ids[move_index], direction="L"
        )
        moves.append(scored_move)
        if with_bonus:
            bonuses.append(
                PydanticScoredBonuses(
                    id=uuid4(), bonus_id=scene.bonus_id, move_id=scored_move.id
                )
            )
    return AddUpdateScoredMovesRequest(
        moves=moves,
        bonuses=bonuses,
        mystery_multiplier=multiplier,
        request_id=request_id or next_uuid7(),
    )


def _stored_move_ids(db: Session, judge_id: str = JUDGE) -> set[str]:
    rows = db.scalars(
        select(ScoredMoves.move_id).where(ScoredMoves.judge_id == judge_id)
    )
    return {str(move_id) for move_id in rows}


def test_a_submission_stores_the_judges_moves_and_bonuses(
    db: Session, scene: Scene
) -> None:
    submit_scores(db, _run(scene), JUDGE, _update(scene, with_bonus=True))

    assert _stored_move_ids(db) == {scene.move_ids[0]}
    stored_bonus = db.scalars(select(ScoredBonuses.bonus_id)).all()
    assert [str(b) for b in stored_bonus] == [scene.bonus_id]


def test_a_newer_submission_replaces_the_judges_earlier_one(
    db: Session, scene: Scene
) -> None:
    submit_scores(db, _run(scene), JUDGE, _update(scene, move_index=0, with_bonus=True))
    submit_scores(db, _run(scene), JUDGE, _update(scene, move_index=1))

    assert _stored_move_ids(db) == {scene.move_ids[1]}
    assert db.scalars(select(ScoredBonuses.id)).all() == []


def test_a_submission_leaves_other_judges_untouched(db: Session, scene: Scene) -> None:
    submit_scores(db, _run(scene), "judge-2", _update(scene, move_index=1))

    submit_scores(db, _run(scene), JUDGE, _update(scene, move_index=0))

    assert _stored_move_ids(db, "judge-2") == {scene.move_ids[1]}


def test_a_stale_submission_is_rejected_and_the_newer_one_survives(
    db: Session, scene: Scene
) -> None:
    older = _update(scene, move_index=0)
    newer = _update(scene, move_index=1)
    submit_scores(db, _run(scene), JUDGE, newer)

    run = _run(scene)
    with pytest.raises(StaleSubmissionError):
        submit_scores(db, run, JUDGE, older)

    assert _stored_move_ids(db) == {scene.move_ids[1]}


def test_resubmitting_the_same_request_is_accepted(db: Session, scene: Scene) -> None:
    request_id = next_uuid7()
    submit_scores(db, _run(scene), JUDGE, _update(scene, request_id=request_id))

    submit_scores(
        db, _run(scene), JUDGE, _update(scene, move_index=1, request_id=request_id)
    )

    assert _stored_move_ids(db) == {scene.move_ids[1]}


def test_a_locked_run_rejects_the_submission_and_stores_nothing(
    db: Session, scene: Scene
) -> None:
    set_run_status(db, _run(scene), status_id=uuid4(), locked=True, did_not_start=False)

    run = _run(scene)
    update = _update(scene, multiplier=2.0)
    with pytest.raises(UpdatingLockedRunError):
        submit_scores(db, run, JUDGE, update)

    assert _stored_move_ids(db) == set()
    assert db.scalars(select(RunMultiplier.multiplier)).all() == []


def test_the_mystery_multiplier_is_stored_then_cleared_when_not_sent(
    db: Session, scene: Scene
) -> None:
    submit_scores(db, _run(scene), JUDGE, _update(scene, multiplier=1.6))
    stored = db.scalars(select(RunMultiplier.multiplier)).all()
    assert [float(m) for m in stored] == [1.6]

    submit_scores(db, _run(scene), JUDGE, _update(scene))

    assert db.scalars(select(RunMultiplier.multiplier)).all() == []
