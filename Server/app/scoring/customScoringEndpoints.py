import json
import logging
from math import inf
from uuid import UUID

import anyio.to_thread
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    status,
)
from pydantic import BaseModel, ConfigDict, TypeAdapter
from sqlalchemy import ColumnElement, Text, cast, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import InstrumentedAttribute, Query, Session

from app.common.socket_manager import sio
from app.scoresheetEndpoints import (
    PydanticAvailableBonuses,
    PydanticAvailableMoves,
)
from app.scoring.scoring_logic import (
    AddUpdateScoredMovesRequest,
    AthleteMovesWithJudgeInfo,
    AthleteScores,
    AthleteScoresWithAthleteInfo,
    PydanticRunStatus,
    PydanticScoredBonusesResponse,
    PydanticScoredMovesResponse,
    RunScores,
    calculate_heat_scores,
    calculate_rank,
    check_athlete_started_at_least_one_ride,
    organise_moves_by_athlete_run_judge,
)
from db.client import get_transaction_session, transaction_session_context_manager
from db.models import (
    Athlete,
    AthleteHeat,
    AvailableBonuses,
    AvailableMoves,
    Phase,
    RunMultiplier,
    RunStatus,
    RunUpdate,
    ScoredBonuses,
    ScoredMoves,
    ScoreSheet,
)

scoring_router = APIRouter(tags=["scoring"])


class HeatInfoResponse(BaseModel):
    athlete_heat_id: UUID
    heat_id: UUID
    athlete_id: UUID
    phase_id: UUID
    number_of_runs: int
    number_of_runs_for_score: int
    scoresheet: UUID
    first_name: str
    last_name: str
    affiliation: str | None = None
    bib: str
    last_phase_rank: int | None = None
    event_name: str

    model_config = ConfigDict(from_attributes=True)


@scoring_router.get(
    "/getHeatInfo/{heat_id}",
)
def get_heat_info(
    heat_id: str,
    db: Session = Depends(get_transaction_session),
) -> list[HeatInfoResponse]:
    return get_heat_info_logic(heat_id=heat_id, db=db)


def get_heat_info_logic(heat_id: str, db: Session) -> list[HeatInfoResponse]:
    heat_info = db.query(AthleteHeat).where(AthleteHeat.heat_id == heat_id).all()

    heat_info_response = [
        HeatInfoResponse(
            athlete_heat_id=h.__dict__["id"],
            heat_id=h.__dict__["heat_id"],
            athlete_id=h.__dict__["athlete_id"],
            phase_id=h.__dict__["phase_id"],
            number_of_runs_for_score=h.phases.number_of_runs_for_score,
            number_of_runs=h.phases.number_of_runs,
            scoresheet=h.phases.scoresheet,
            first_name=h.athletes.first_name,
            last_name=h.athletes.last_name,
            affiliation=h.athletes.affiliation,
            bib=h.athletes.bib,
            last_phase_rank=h.last_phase_rank,
            event_name=h.phases.event.name,
        )
        for h in heat_info
    ]
    heat_info_response.sort(key=lambda x: int(x.bib))
    heat_info_response.sort(
        key=lambda x: -x.last_phase_rank if x.last_phase_rank else -inf
    )  # minus sign to order paddlers in ascending order, i.e. highest scoring paddler last
    return heat_info_response


class PhaseResponse(BaseModel):
    id: UUID
    event_id: UUID
    name: str
    number_of_runs: int
    number_of_runs_for_score: int
    number_of_judges: int
    scoresheet: UUID

    model_config = ConfigDict(from_attributes=True)


@scoring_router.get(
    "/getHeatInfo/{heat_id}/phase",
)
def get_heat_phases(
    heat_id: str,
    db: Session = Depends(get_transaction_session),
) -> list[PhaseResponse]:
    heat_info = db.query(AthleteHeat).where(AthleteHeat.heat_id == heat_id).all()

    phases = {h.phase_id for h in heat_info}
    phase_info = db.query(Phase).where(Phase.id.in_(list(phases))).all()
    return TypeAdapter(list[PhaseResponse]).validate_python(phase_info)


class UpdatingLockedRunError(Exception):
    pass


class StaleSubmissionError(Exception):
    pass


def _advance_watermark_if_newer(
    db: Session,
    heat_id: str,
    athlete_id: str,
    phase_id: str,
    run_number: str,
    judge_id: str,
    request_id: UUID,
) -> bool:
    watermark_upsert = pg_insert(RunUpdate).values(
        heat_id=heat_id,
        athlete_id=athlete_id,
        phase_id=phase_id,
        run_number=run_number,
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
    db: Session,
    *,
    heat_id: str,
    athlete_id: str,
    phase_id: str,
    run_number: str,
    judge_id: str,
    multiplier: float | None,
) -> None:
    """Stores the judge's depth for the run, or clears it when none is sent."""
    db.query(RunMultiplier).filter(
        RunMultiplier.heat_id == heat_id,
        RunMultiplier.athlete_id == athlete_id,
        RunMultiplier.phase_id == phase_id,
        RunMultiplier.run_number == run_number,
        RunMultiplier.judge_id == judge_id,
    ).delete()
    if multiplier is not None:
        db.add(
            RunMultiplier(
                heat_id=heat_id,
                athlete_id=athlete_id,
                phase_id=phase_id,
                run_number=run_number,
                judge_id=judge_id,
                multiplier=multiplier,
            )
        )


def _persist_athlete_score(
    db: Session,
    heat_id: str,
    athlete_id: str,
    run_number: str,
    judge_id: str,
    phase_id: str,
    scored_moves_list: AddUpdateScoredMovesRequest,
) -> "UpdatedRideMetaData":
    with db.begin():
        run_is_locked = check_run_is_locked(
            db=db,
            heat_id=heat_id,
            athlete_id=athlete_id,
            run_number=run_number,
            phase_id=phase_id,
        )
        if run_is_locked:
            msg = "Score Update not processed as the run is locked"
            raise UpdatingLockedRunError(msg)

        is_newest_submission = _advance_watermark_if_newer(
            db=db,
            heat_id=heat_id,
            athlete_id=athlete_id,
            phase_id=phase_id,
            run_number=run_number,
            judge_id=judge_id,
            request_id=scored_moves_list.request_id,
        )
        if not is_newest_submission:
            msg = "Score Update not processed as a newer submission already applied"
            raise StaleSubmissionError(msg)

        scored_moves = (
            db.query(ScoredMoves.id)
            .filter(ScoredMoves.heat_id == heat_id)
            .filter(ScoredMoves.athlete_id == athlete_id)
            .filter(ScoredMoves.run_number == run_number)
            .filter(ScoredMoves.judge_id == judge_id)
        )

        delete_scored_bonuses_statement = ScoredBonuses.__table__.delete().where(
            ScoredBonuses.move_id.in_(scored_moves)
        )
        db.execute(delete_scored_bonuses_statement)
        delete_scored_moves_statement = ScoredMoves.__table__.delete().where(
            ScoredMoves.id.in_(scored_moves)
        )
        db.execute(delete_scored_moves_statement)

        db.bulk_save_objects(
            [
                ScoredMoves(
                    **move.model_dump(),
                    judge_id=judge_id,
                    heat_id=heat_id,
                    phase_id=phase_id,
                    athlete_id=athlete_id,
                    run_number=run_number,
                )
                for move in scored_moves_list.moves
            ]
        )
        db.bulk_save_objects(
            [
                ScoredBonuses(
                    **bonus.model_dump(),
                    judge_id=judge_id,
                )
                for bonus in scored_moves_list.bonuses
            ]
        )
        _replace_run_multiplier(
            db,
            heat_id=heat_id,
            athlete_id=athlete_id,
            phase_id=phase_id,
            run_number=run_number,
            judge_id=judge_id,
            multiplier=scored_moves_list.mystery_multiplier,
        )

        db.commit()
        return UpdatedRideMetaData(
            heat_id=heat_id,
            athlete_id=athlete_id,
            run_number=run_number,
            judge_id=judge_id,
            phase_id=phase_id,
        )


@scoring_router.post(
    "/addUpdateAthleteScore/{heat_id}/{athlete_id}/{run_number}/{judge_id}"
)
async def update_athlete_score(
    heat_id: str,
    athlete_id: str,
    run_number: str,
    judge_id: str,
    phase_id: str,
    scored_moves_list: AddUpdateScoredMovesRequest,
    db: Session = Depends(get_transaction_session),
) -> None:
    try:
        websocket_message = await anyio.to_thread.run_sync(
            _persist_athlete_score,
            db,
            heat_id,
            athlete_id,
            run_number,
            judge_id,
            phase_id,
            scored_moves_list,
        )
        scored_data = await get_moves_from_server(websocket_message)
        await sio.emit(
            "current_scores",
            scored_data,
            namespace="/current_scores",
        )
    except (UpdatingLockedRunError, StaleSubmissionError) as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e)) from e
    except Exception as e:
        logging.exception("Error Updating Score")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e)
        ) from e


class ScoredMovesAndBonusesResponse(BaseModel):
    moves: list[PydanticScoredMovesResponse]
    bonuses: list[PydanticScoredBonusesResponse]
    mystery_multipliers: dict[str, float] = {}

    model_config = ConfigDict(from_attributes=True)


class UpdatedRideMetaData(BaseModel):
    heat_id: str
    athlete_id: str
    run_number: int
    judge_id: str
    phase_id: str


class ScoredMovesAndBonusesResponseWithMetaData(UpdatedRideMetaData):
    movesAndBonuses: ScoredMovesAndBonusesResponse  # noqa: N815


def _fetch_moves_and_bonuses_for_ride(metadata: UpdatedRideMetaData) -> dict:
    with transaction_session_context_manager() as db:
        scored_moves_and_bonuses = get_athlete_moves_and_bonuses(
            heat_id=metadata.heat_id,
            athlete_id=metadata.athlete_id,
            run_number=metadata.run_number,
            judge_id=metadata.judge_id,
            db=db,
        )

        return ScoredMovesAndBonusesResponseWithMetaData(
            movesAndBonuses=scored_moves_and_bonuses,
            heat_id=metadata.heat_id,
            athlete_id=metadata.athlete_id,
            run_number=metadata.run_number,
            phase_id=metadata.phase_id,
            judge_id=metadata.judge_id,
        ).model_dump(mode="json")


async def get_moves_from_server(metadata: UpdatedRideMetaData) -> dict:
    """Runs the blocking DB read in a worker thread so it doesn't stall the event loop."""
    return await anyio.to_thread.run_sync(_fetch_moves_and_bonuses_for_ride, metadata)


@scoring_router.get(
    "/getAthleteMovesAndBonuses/{heat_id}/{athlete_id}/{run_number}",
)
def get_athlete_moves_and_bonuses(
    heat_id: str,
    athlete_id: str,
    run_number: int,
    judge_id: str | None = None,
    db: Session = Depends(get_transaction_session),
) -> ScoredMovesAndBonusesResponse:
    query = (
        db.query(ScoredMoves)
        .filter(ScoredMoves.heat_id == heat_id)
        .filter(ScoredMoves.athlete_id == athlete_id)
        .filter(ScoredMoves.run_number == run_number)
    )
    if judge_id is not None and judge_id.strip():
        query = query.filter(ScoredMoves.judge_id == judge_id)
    moves = query.all()
    pydantic_moves = TypeAdapter(list[PydanticScoredMovesResponse]).validate_python(
        moves
    )

    move_ids = [m.id for m in pydantic_moves]

    bonuses = db.query(ScoredBonuses).filter(ScoredBonuses.move_id.in_(move_ids)).all()
    pydantic_bonuses = TypeAdapter(list[PydanticScoredBonusesResponse]).validate_python(
        bonuses
    )

    multipliers = _applied_multipliers(db).filter(
        RunMultiplier.heat_id == heat_id,
        RunMultiplier.athlete_id == athlete_id,
        RunMultiplier.run_number == run_number,
    )
    if judge_id is not None and judge_id.strip():
        multipliers = multipliers.filter(RunMultiplier.judge_id == judge_id)

    return ScoredMovesAndBonusesResponse.model_validate(
        {
            "moves": pydantic_moves,
            "bonuses": pydantic_bonuses,
            "mystery_multipliers": {
                m.judge_id: float(m.multiplier) for m in multipliers.all()
            },
        }
    )


class HeatScoresResponse(BaseModel):
    heat_id: UUID
    scores: list[AthleteScoresWithAthleteInfo]


class PhaseScoresResponse(BaseModel):
    phase_id: UUID
    scores: list[AthleteScoresWithAthleteInfo]


@scoring_router.get(
    "/getHeatScores/{heat_id}",
)
def get_heat_scores(
    heat_id: str,
    db: Session = Depends(get_transaction_session),
) -> HeatScoresResponse:
    return calculate_heat_scores_response(heat_id=heat_id, db=db)


_SCORED_MOVES = TypeAdapter(list[PydanticScoredMovesResponse])
_SCORED_BONUSES = TypeAdapter(list[PydanticScoredBonusesResponse])


def _as_json_array(*columns: InstrumentedAttribute) -> ColumnElement[str]:
    """All selected rows as one JSON array of objects keyed by column name.

    Pydantic parses the array in Rust; on a large phase that is several times
    faster than building a Python row or ORM entity per scored move.
    """
    pairs = [part for column in columns for part in (column.key, column)]
    return cast(
        func.coalesce(func.json_agg(func.json_build_object(*pairs)), "[]"), Text
    )


def _load_scored_moves(
    db: Session, scope: ColumnElement[bool]
) -> list[PydanticScoredMovesResponse]:
    payload = db.execute(
        select(
            _as_json_array(
                ScoredMoves.id,
                ScoredMoves.move_id,
                ScoredMoves.heat_id,
                ScoredMoves.run_number,
                ScoredMoves.phase_id,
                ScoredMoves.judge_id,
                ScoredMoves.athlete_id,
                ScoredMoves.direction,
                ScoredMoves.seconds,
            )
        ).where(scope)
    ).scalar_one()
    return _SCORED_MOVES.validate_json(payload)


def _load_scored_bonuses(
    db: Session, scope: ColumnElement[bool]
) -> list[PydanticScoredBonusesResponse]:
    """Bonuses on the scored moves selected by ``scope``."""
    payload = db.execute(
        select(
            _as_json_array(
                ScoredBonuses.id,
                ScoredBonuses.move_id,
                ScoredBonuses.bonus_id,
                ScoredBonuses.judge_id,
            )
        )
        .select_from(ScoredBonuses)
        .join(ScoredMoves, ScoredBonuses.move_id == ScoredMoves.id)
        .where(scope)
    ).scalar_one()
    return _SCORED_BONUSES.validate_json(payload)


def _applied_multipliers(db: Session) -> Query[RunMultiplier]:
    """Stored depths whose phase scores on a sheet that uses the multiplier.

    A depth stays stored when the sheet's flag is off but never applies, so
    turning the flag back on restores it.
    """
    return (
        db.query(RunMultiplier)
        .join(Phase, RunMultiplier.phase_id == Phase.id)
        .join(ScoreSheet, Phase.scoresheet == ScoreSheet.id)
        .filter(ScoreSheet.uses_mystery_multiplier.is_(True))
    )


def _load_multipliers(
    db: Session, scope: ColumnElement[bool]
) -> dict[tuple[UUID, int, str], float]:
    """Applied depths keyed by (athlete_id, run_number, judge_id)."""
    return {
        (m.athlete_id, m.run_number, m.judge_id): float(m.multiplier)
        for m in _applied_multipliers(db).filter(scope).all()
    }


def calculate_heat_scores_response(heat_id: str, db: Session) -> HeatScoresResponse:
    pydantic_moves = _load_scored_moves(db, ScoredMoves.heat_id == heat_id)
    run_statuses = db.query(RunStatus).filter(RunStatus.heat_id == heat_id).all()
    athlete_heat = db.query(AthleteHeat).filter(AthleteHeat.heat_id == heat_id).all()
    athletes = db.query(Athlete).filter(
        Athlete.id.in_([a.athlete_id for a in athlete_heat])
    )

    scoresheets = list(set([a.phases.scoresheet for a in athlete_heat]))
    scoresheet_available_moves = (
        db.query(AvailableMoves).filter(AvailableMoves.sheet_id.in_(scoresheets)).all()
    )

    scoresheet_available_bonuses = (
        db.query(AvailableBonuses)
        .filter(AvailableBonuses.sheet_id.in_(scoresheets))
        .all()
    )
    pydantic_bonuses = _load_scored_bonuses(db, ScoredMoves.heat_id == heat_id)

    athlete_moves_list = organise_moves_by_athlete_run_judge(
        moves=pydantic_moves,
        bonuses=pydantic_bonuses,
        multipliers=_load_multipliers(db, RunMultiplier.heat_id == heat_id),
    )
    athlete_moves_with_judges = [
        AthleteMovesWithJudgeInfo(
            athlete_id=a.athlete_id,
            run_moves=a.run_moves,
            number_of_judges=next(
                ath.phases.number_of_judges
                for ath in athlete_heat
                if ath.athlete_id == a.athlete_id
            ),
        )
        for a in athlete_moves_list
    ]

    athlete_scores = calculate_heat_scores(
        athlete_moves_list=athlete_moves_with_judges,
        available_moves=[
            AvailableMoves(**move.model_dump())
            for move in TypeAdapter(list[PydanticAvailableMoves]).validate_python(
                scoresheet_available_moves
            )
        ],
        available_bonuses=[
            AvailableBonuses(**bonus.model_dump())
            for bonus in TypeAdapter(list[PydanticAvailableBonuses]).validate_python(
                scoresheet_available_bonuses
            )
        ],
        run_statuses=TypeAdapter(list[PydanticRunStatus]).validate_python(
            run_statuses if run_statuses else []
        ),
    )
    athlete_scores_with_info: list[AthleteScoresWithAthleteInfo] = []
    for a_info in athletes:
        athlete_score = [a for a in athlete_scores if a.athlete_id == a_info.id]
        athlete_scores_with_info.append(
            AthleteScoresWithAthleteInfo(
                **athlete_score[0].model_dump()
                if athlete_score
                else (
                    AthleteScores(
                        athlete_id=a_info.id, highest_scoring_move=0, run_scores=[]
                    ).model_dump()
                ),
                first_name=a_info.first_name,
                affiliation=a_info.affiliation,
                last_name=a_info.last_name,
                bib_number=a_info.bib,
            )
        )
    athlete_scores_with_info.sort(key=lambda x: int(x.bib_number))
    athlete_scores_with_info.sort(key=lambda x: x.last_phase_rank or 0)
    return HeatScoresResponse(heat_id=heat_id, scores=athlete_scores_with_info)


@scoring_router.get(
    "/getPhaseScores/{phase_id}",
)
def get_phase_scores(
    phase_id: str,
    db: Session = Depends(get_transaction_session),
) -> PhaseScoresResponse:
    return calculate_phase_scores(phase_id=phase_id, db=db)


def _with_athlete_info(
    score: AthleteScores, athlete: Athlete
) -> AthleteScoresWithAthleteInfo:
    return AthleteScoresWithAthleteInfo(
        **score.model_dump(exclude_none=True),
        first_name=athlete.first_name,
        last_name=athlete.last_name,
        affiliation=athlete.affiliation,
        bib_number=athlete.bib,
    )


def _own_run_statuses(
    athlete_id: UUID, run_statuses: list[RunStatus]
) -> list[RunStatus]:
    return sorted(
        (rs for rs in run_statuses if rs.athlete_id == athlete_id),
        key=lambda rs: rs.run_number,
    )


def _score_for_missing_athlete(
    athlete_id: UUID, run_statuses: list[RunStatus]
) -> AthleteScores:
    """Stand-in score for an entrant with no scored moves: a zero-score run for
    each of their locked or did-not-start run statuses, judged one run at a
    time. Whether the athlete started at all is decided separately."""
    zero_runs = [
        RunScores(
            run_number=rs.run_number,
            judge_scores=[],
            mean_run_score=0,
            highest_scoring_move=0,
            locked=rs.locked,
            did_not_start=rs.did_not_start,
        )
        for rs in _own_run_statuses(athlete_id, run_statuses)
        if rs.locked or rs.did_not_start
    ]
    return AthleteScores(
        athlete_id=athlete_id, highest_scoring_move=0, run_scores=zero_runs
    )


def _missing_athlete_started(
    athlete_id: UUID, run_statuses: list[RunStatus], number_of_runs: int
) -> bool:
    """An entrant with no scored moves did not start only when every run in
    the phase is marked did-not-start."""
    did_not_start_runs = {
        rs.run_number
        for rs in _own_run_statuses(athlete_id, run_statuses)
        if rs.did_not_start
    }

    return len(did_not_start_runs) < number_of_runs


def assemble_phase_scores(
    phase_id: UUID | str,
    ranked_scores: list[AthleteScores],
    athletes: list[Athlete],
    run_statuses: list[RunStatus] | None = None,
    *,
    number_of_runs: int,
) -> PhaseScoresResponse:
    """Order a phase's athletes: ranked (by rank, then bib) first, then
    started-but-unranked and did-not-start athletes, each by bib.

    ``ranked_scores`` is the output of ``calculate_rank``; ``athletes`` is
    every athlete entered in the phase. An athlete with no scored moves gets a
    zero-score run for each locked or did-not-start run, each reported from its
    own status. The athlete counts as did-not-start only when all
    ``number_of_runs`` runs are marked did-not-start.
    """
    run_statuses = run_statuses or []
    scores_by_athlete = {s.athlete_id: s for s in ranked_scores}

    ranked: list[AthleteScoresWithAthleteInfo] = []
    started_unranked: list[AthleteScoresWithAthleteInfo] = []
    did_not_start: list[AthleteScoresWithAthleteInfo] = []
    for entrant in athletes:
        score = scores_by_athlete.get(entrant.id)
        if score is None:
            started = _missing_athlete_started(entrant.id, run_statuses, number_of_runs)
            score = _score_for_missing_athlete(entrant.id, run_statuses)
        else:
            started = check_athlete_started_at_least_one_ride(score)
        athlete = _with_athlete_info(score, entrant)
        if not started:
            did_not_start.append(athlete)
        elif athlete.ranking:
            ranked.append(athlete)
        else:
            started_unranked.append(athlete)

    ranked.sort(key=lambda a: (a.ranking, a.bib_number))
    started_unranked.sort(key=lambda a: a.bib_number)
    did_not_start.sort(key=lambda a: a.bib_number)

    return PhaseScoresResponse(
        phase_id=phase_id,
        scores=[*ranked, *started_unranked, *did_not_start],
    )


def calculate_phase_scores(phase_id: str, db: Session) -> PhaseScoresResponse:
    pydantic_moves = _load_scored_moves(db, ScoredMoves.phase_id == phase_id)
    run_statuses = db.query(RunStatus).filter(RunStatus.phase_id == phase_id).all()
    phase = db.query(Phase).filter(Phase.id == phase_id).one_or_none()
    if phase is None:
        msg = f"Phase with id : {phase_id} does not exist "
        raise ValueError(msg)
    athlete_heat = db.query(AthleteHeat).filter(AthleteHeat.phase_id == phase_id).all()
    athletes: list[Athlete] = (
        db.query(Athlete)
        .filter(Athlete.id.in_([a.athlete_id for a in athlete_heat]))
        .all()
    )
    scoresheets = list(set([a.phases.scoresheet for a in athlete_heat]))
    scoresheet_available_moves = (
        db.query(AvailableMoves).filter(AvailableMoves.sheet_id.in_(scoresheets)).all()
    )

    scoresheet_available_bonuses = (
        db.query(AvailableBonuses)
        .filter(AvailableBonuses.sheet_id.in_(scoresheets))
        .all()
    )
    pydantic_bonuses = _load_scored_bonuses(db, ScoredMoves.phase_id == phase_id)

    athlete_moves_list = organise_moves_by_athlete_run_judge(
        moves=pydantic_moves,
        bonuses=pydantic_bonuses,
        number_of_runs=phase.number_of_runs,
        multipliers=_load_multipliers(db, RunMultiplier.phase_id == phase_id),
    )
    athlete_moves_with_judges = [
        AthleteMovesWithJudgeInfo(
            athlete_id=a.athlete_id,
            run_moves=a.run_moves,
            number_of_judges=phase.number_of_judges,
        )
        for a in athlete_moves_list
    ]

    athlete_scores = calculate_heat_scores(
        athlete_moves_list=athlete_moves_with_judges,
        available_moves=[
            AvailableMoves(**move.model_dump())
            for move in TypeAdapter(list[PydanticAvailableMoves]).validate_python(
                scoresheet_available_moves
            )
        ],
        available_bonuses=[
            AvailableBonuses(**bonus.model_dump())
            for bonus in TypeAdapter(list[PydanticAvailableBonuses]).validate_python(
                scoresheet_available_bonuses
            )
        ],
        run_statuses=TypeAdapter(list[PydanticRunStatus]).validate_python(run_statuses),
        scoring_runs=phase.number_of_runs_for_score,
    )

    athlete_scores_with_rank = calculate_rank(
        athlete_scores, bib_numbers={a.id: a.bib for a in athletes}
    )
    return assemble_phase_scores(
        phase_id,
        athlete_scores_with_rank,
        athletes,
        run_statuses,
        number_of_runs=phase.number_of_runs,
    )


class RunStatusSchema(BaseModel):
    id: UUID
    heat_id: UUID
    run_number: int
    phase_id: UUID
    athlete_id: UUID
    locked: bool
    did_not_start: bool

    model_config = ConfigDict(from_attributes=True)


@sio.on("connect", namespace="/current_scores")
async def on_current_scores_connect(sid: str, environ: dict) -> None:
    logging.info("Socket.IO /current_scores: client connected: %s", sid)


@sio.on("disconnect", namespace="/current_scores")
async def on_current_scores_disconnect(sid: str) -> None:
    logging.info("Socket.IO /current_scores: client disconnected: %s", sid)


@sio.on("run_status", namespace="/run_status")
async def on_run_status(sid: str, data: dict) -> None:
    logging.info("Socket.IO /run_status: received message from %s", sid)
    await anyio.to_thread.run_sync(copy_message_to_db, json.dumps(data))
    await sio.emit("run_status", data, namespace="/run_status")


@sio.on("connect", namespace="/run_status")
async def on_run_status_connect(sid: str, environ: dict) -> None:
    logging.info("Socket.IO /run_status: client connected: %s", sid)


@sio.on("disconnect", namespace="/run_status")
async def on_run_status_disconnect(sid: str) -> None:
    logging.info("Socket.IO /run_status: client disconnected: %s", sid)


def copy_message_to_db(data: str) -> None:
    run_status = RunStatusSchema.model_validate_json(data)
    with transaction_session_context_manager() as db:
        upsert_statement = pg_insert(RunStatus).values(
            id=run_status.id,
            heat_id=run_status.heat_id,
            run_number=run_status.run_number,
            phase_id=run_status.phase_id,
            athlete_id=run_status.athlete_id,
            locked=run_status.locked,
            did_not_start=run_status.did_not_start,
        )
        upsert_statement = upsert_statement.on_conflict_do_update(
            index_elements=["heat_id", "phase_id", "athlete_id", "run_number"],
            set_={
                "locked": upsert_statement.excluded.locked,
                "did_not_start": upsert_statement.excluded.did_not_start,
            },
        )
        db.execute(upsert_statement)
        db.commit()


def check_run_is_locked(
    db: Session, heat_id: str, athlete_id: str, run_number: str, phase_id: str
) -> bool:
    existing_run_status = (
        db.query(RunStatus)
        .filter(
            RunStatus.heat_id == heat_id,
            RunStatus.run_number == run_number,
            RunStatus.phase_id == phase_id,
            RunStatus.athlete_id == athlete_id,
        )
        .first()
    )
    return bool(existing_run_status and existing_run_status.locked)
