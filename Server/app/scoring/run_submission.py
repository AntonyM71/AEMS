"""Applies one Judge's score update to a Run.

A submission replaces the Judge's Scored Moves, Scored Bonuses and Mystery
Multiplier for the Run in a single transaction, and is rejected when the Run is
locked, a scored move carries two Mutually Exclusive Bonuses, or a newer
submission from the same Judge already applied.
"""

from collections import defaultdict
from uuid import UUID

from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.scoring.run_status import RunKey, is_run_locked
from app.scoring.scoring_logic import AddUpdateScoredMovesRequest
from db.models import (
    AvailableBonuses,
    BonusRelationship,
    RunMultiplier,
    RunUpdate,
    ScoredBonuses,
    ScoredMoves,
)


class UpdatingLockedRunError(Exception):
    pass


class StaleSubmissionError(Exception):
    pass


class MutuallyExclusiveBonusesError(Exception):
    pass


def exclusive_pairs_scored(
    bonus_names_by_move: dict[UUID, set[str]],
    exclusions: list[tuple[str, str]],
) -> list[tuple[str, str]]:
    """The mutually exclusive pairs that some single scored move carries both of."""
    return sorted(
        {
            pair
            for names in bonus_names_by_move.values()
            for pair in exclusions
            if set(pair) <= names
        }
    )


def _reject_mutually_exclusive_bonuses(
    db: Session, update: AddUpdateScoredMovesRequest
) -> None:
    if not update.bonuses:
        return
    bonus_ids = {bonus.bonus_id for bonus in update.bonuses}
    available = {
        b.id: b
        for b in db.query(AvailableBonuses).filter(AvailableBonuses.id.in_(bonus_ids))
    }
    exclusions = [
        (r.bonus_name, r.related_bonus_name)
        for r in db.query(BonusRelationship).filter(
            BonusRelationship.kind == "excludes",
            BonusRelationship.sheet_id.in_({b.sheet_id for b in available.values()}),
        )
    ]
    names_by_move: dict[UUID, set[str]] = defaultdict(set)
    for bonus in update.bonuses:
        if bonus.bonus_id in available:
            names_by_move[bonus.move_id].add(available[bonus.bonus_id].name)
    pairs = exclusive_pairs_scored(names_by_move, exclusions)
    if pairs:
        described = "; ".join(f"{a} and {b}" for a, b in pairs)
        msg = f"Mutually exclusive bonuses scored on one move: {described}"
        raise MutuallyExclusiveBonusesError(msg)


def _advance_watermark_if_newer(
    db: Session, run: RunKey, judge_id: str, request_id: UUID
) -> bool:
    watermark_upsert = pg_insert(RunUpdate).values(
        heat_id=run.heat_id,
        athlete_id=run.athlete_id,
        phase_id=run.phase_id,
        run_number=run.run_number,
        judge_id=judge_id,
        request_id=request_id,
    )
    watermark_upsert = watermark_upsert.on_conflict_do_update(
        index_elements=["heat_id", "athlete_id", "phase_id", "run_number", "judge_id"],
        set_={"request_id": watermark_upsert.excluded.request_id},
        where=RunUpdate.request_id <= watermark_upsert.excluded.request_id,
    ).returning(RunUpdate.request_id)
    return db.execute(watermark_upsert).first() is not None


def _replace_run_multiplier(
    db: Session, run: RunKey, judge_id: str, multiplier: float | None
) -> None:
    """Stores the judge's depth for the run, or clears it when none is sent."""
    db.query(RunMultiplier).filter(
        RunMultiplier.heat_id == run.heat_id,
        RunMultiplier.athlete_id == run.athlete_id,
        RunMultiplier.phase_id == run.phase_id,
        RunMultiplier.run_number == run.run_number,
        RunMultiplier.judge_id == judge_id,
    ).delete()
    if multiplier is not None:
        db.add(
            RunMultiplier(
                heat_id=run.heat_id,
                athlete_id=run.athlete_id,
                phase_id=run.phase_id,
                run_number=run.run_number,
                judge_id=judge_id,
                multiplier=multiplier,
            )
        )


def _replace_scored_moves(
    db: Session, run: RunKey, judge_id: str, update: AddUpdateScoredMovesRequest
) -> None:
    scored_moves = (
        db.query(ScoredMoves.id)
        .filter(ScoredMoves.heat_id == run.heat_id)
        .filter(ScoredMoves.athlete_id == run.athlete_id)
        .filter(ScoredMoves.run_number == run.run_number)
        .filter(ScoredMoves.judge_id == judge_id)
    )
    db.execute(
        ScoredBonuses.__table__.delete().where(ScoredBonuses.move_id.in_(scored_moves))
    )
    db.execute(ScoredMoves.__table__.delete().where(ScoredMoves.id.in_(scored_moves)))
    db.bulk_save_objects(
        [
            ScoredMoves(
                **move.model_dump(),
                judge_id=judge_id,
                heat_id=run.heat_id,
                phase_id=run.phase_id,
                athlete_id=run.athlete_id,
                run_number=run.run_number,
            )
            for move in update.moves
        ]
    )
    db.bulk_save_objects(
        [
            ScoredBonuses(**bonus.model_dump(), judge_id=judge_id)
            for bonus in update.bonuses
        ]
    )


def _apply(
    db: Session, run: RunKey, judge_id: str, update: AddUpdateScoredMovesRequest
) -> None:
    if is_run_locked(db, run):
        msg = "Score Update not processed as the run is locked"
        raise UpdatingLockedRunError(msg)
    _reject_mutually_exclusive_bonuses(db, update)
    if not _advance_watermark_if_newer(db, run, judge_id, update.request_id):
        msg = "Score Update not processed as a newer submission already applied"
        raise StaleSubmissionError(msg)
    _replace_scored_moves(db, run, judge_id, update)
    _replace_run_multiplier(db, run, judge_id, update.mystery_multiplier)


def submit_scores(
    db: Session, run: RunKey, judge_id: str, update: AddUpdateScoredMovesRequest
) -> None:
    """Commits on success and rolls back on any failure, leaving no partial update."""
    try:
        _apply(db, run, judge_id, update)
        db.commit()
    except Exception:
        db.rollback()
        raise
