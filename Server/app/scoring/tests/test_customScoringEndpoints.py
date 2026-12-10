import asyncio
import json
import time
import uuid
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import UUID

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Session

from app.scoring.customScoringEndpoints import (
    ScoredMovesAndBonusesResponse,
    UpdatedRideMetaData,
    _load_multipliers,
    assemble_phase_scores,
    check_run_is_locked,
    copy_message_to_db,
    get_athlete_moves_and_bonuses,
    get_heat_info_logic,
    get_moves_from_server,
    on_run_status,
    update_athlete_score,
)
from app.scoring.scoring_logic import (
    AddUpdateScoredMovesRequest,
    AthleteScoreInfo,
    AthleteScores,
    JudgeScores,
    PydanticScoredBonuses,
    PydanticScoredMoves,
    RunScores,
)
from db.models import (
    Athlete,
    AthleteHeat,
    Event,
    Phase,
    RunMultiplier,
    RunStatus,
    ScoredBonuses,
    ScoredMoves,
)

# Create a type alias to ensure the import is used
ResponseType = ScoredMovesAndBonusesResponse


def _route_multiplier_queries(
    mock_db_session: Session, rows: list[RunMultiplier]
) -> None:
    """Send `query(RunMultiplier)` to `rows`; every other model keeps the default."""
    default = mock_db_session.query.return_value
    multipliers = MagicMock()
    multipliers.join.return_value = multipliers
    multipliers.filter.return_value = multipliers
    multipliers.all.return_value = rows
    mock_db_session.query.side_effect = lambda model: (
        multipliers if model is RunMultiplier else default
    )


@pytest.fixture
def mock_athlete() -> Athlete:
    return Athlete(
        id=UUID("c7476320-6c48-11ee-b962-0242ac120002"),
        first_name="Test",
        last_name="Athlete",
        bib="123",
    )


@pytest.fixture
def mock_event() -> Event:
    return Event(id=UUID("8fa0fe12-12e3-4020-892a-ffffe96f676d"), name="Test Event")


@pytest.fixture
def mock_phase(mock_event: Event) -> Phase:
    return Phase(
        id=UUID("942e908e-b074-48b7-926a-59b9dd214dc7"),
        event_id=mock_event.id,
        name="Test Phase",
        number_of_runs=2,
        number_of_runs_for_score=1,
        number_of_judges=3,
        scoresheet=UUID("3e1104be-6a11-4541-a6e2-00445cd94421"),
        event=mock_event,
    )


@pytest.fixture
def mock_athlete_heat(mock_athlete: Athlete, mock_phase: Phase) -> AthleteHeat:
    return AthleteHeat(
        id=UUID("e2d65876-01b5-4607-8caf-ad0740f9e3e2"),
        heat_id=UUID("8fa0fe12-12e3-4020-892a-ffffe96f676d"),
        athlete_id=mock_athlete.id,
        phase_id=mock_phase.id,
        last_phase_rank=1,
        athletes=mock_athlete,
        phases=mock_phase,
    )


def test_get_heat_info_logic(
    mock_db_session: Session,
    mock_athlete_heat: AthleteHeat,
    mock_athlete: Athlete,
    mock_event: Event,
) -> None:
    # Configure mock database response
    mock_db_session.query.return_value.where.return_value.all.return_value = [
        mock_athlete_heat
    ]

    # Call the function
    result = get_heat_info_logic(
        heat_id="8fa0fe12-12e3-4020-892a-ffffe96f676d", db=mock_db_session
    )

    # Verify the result
    assert len(result) == 1
    assert result[0].athlete_heat_id == mock_athlete_heat.id
    assert result[0].heat_id == mock_athlete_heat.heat_id
    assert result[0].athlete_id == mock_athlete_heat.athlete_id
    assert result[0].first_name == mock_athlete.first_name
    assert result[0].last_name == mock_athlete.last_name
    assert result[0].bib == mock_athlete.bib
    assert result[0].event_name == mock_event.name


def test_check_run_is_locked_returns_true_when_locked(mock_db_session: Session) -> None:
    # Configure mock database response
    mock_db_session.query.return_value.filter.return_value.first.return_value = (
        RunStatus(
            id=UUID("e2d65876-01b5-4607-8caf-ad0740f9e3e2"),
            heat_id=UUID("8fa0fe12-12e3-4020-892a-ffffe96f676d"),
            athlete_id=UUID("c7476320-6c48-11ee-b962-0242ac120002"),
            run_number=1,
            phase_id=UUID("942e908e-b074-48b7-926a-59b9dd214dc7"),
            locked=True,
            did_not_start=False,
        )
    )

    # Call the function
    result = check_run_is_locked(
        db=mock_db_session,
        heat_id="8fa0fe12-12e3-4020-892a-ffffe96f676d",
        athlete_id="c7476320-6c48-11ee-b962-0242ac120002",
        run_number="1",
        phase_id="942e908e-b074-48b7-926a-59b9dd214dc7",
    )

    # Verify the result
    assert result is True


def test_check_run_is_locked_returns_false_when_not_locked(
    mock_db_session: Session,
) -> None:
    # Configure mock database response
    mock_db_session.query.return_value.filter.return_value.first.return_value = (
        RunStatus(
            id=UUID("e2d65876-01b5-4607-8caf-ad0740f9e3e2"),
            heat_id=UUID("8fa0fe12-12e3-4020-892a-ffffe96f676d"),
            athlete_id=UUID("c7476320-6c48-11ee-b962-0242ac120002"),
            run_number=1,
            phase_id=UUID("942e908e-b074-48b7-926a-59b9dd214dc7"),
            locked=False,
            did_not_start=False,
        )
    )

    # Call the function
    result = check_run_is_locked(
        db=mock_db_session,
        heat_id="8fa0fe12-12e3-4020-892a-ffffe96f676d",
        athlete_id="c7476320-6c48-11ee-b962-0242ac120002",
        run_number="1",
        phase_id="942e908e-b074-48b7-926a-59b9dd214dc7",
    )

    # Verify the result
    assert result is False


def test_get_athlete_moves_and_bonuses(mock_db_session: Session) -> None:
    # Create mock data for database models
    mock_db_moves = [
        ScoredMoves(
            id=UUID("e2d65876-01b5-4607-8caf-ad0740f9e3e2"),
            move_id=UUID("17e3baf1-ce39-4a1f-971b-efea37d84aae"),
            heat_id=UUID("8fa0fe12-12e3-4020-892a-ffffe96f676d"),
            run_number="1",
            phase_id=UUID("942e908e-b074-48b7-926a-59b9dd214dc7"),
            judge_id="meg",
            athlete_id=UUID("c7476320-6c48-11ee-b962-0242ac120002"),
            direction="B",
        )
    ]

    mock_db_bonuses = [
        ScoredBonuses(
            id=UUID("6a6ec3f8-a251-44c6-b7df-93543a7a5dbe"),
            move_id=UUID("e2d65876-01b5-4607-8caf-ad0740f9e3e2"),
            bonus_id=UUID("3883d4f2-7592-45a2-b7d4-22ca20d546b3"),
            judge_id="meg",
        )
    ]

    # Configure mock database responses for moves
    moves_query = mock_db_session.query.return_value
    moves_query.filter.return_value.filter.return_value.filter.return_value.filter.return_value.all.return_value = mock_db_moves

    # Configure mock database responses for bonuses
    bonuses_query = mock_db_session.query.return_value
    bonuses_query.filter.return_value.all.return_value = mock_db_bonuses

    # Reset query for moves since both queries use the same mock
    mock_db_session.query.reset_mock()
    _route_multiplier_queries(
        mock_db_session,
        [
            RunMultiplier(
                heat_id=UUID("8fa0fe12-12e3-4020-892a-ffffe96f676d"),
                athlete_id=UUID("c7476320-6c48-11ee-b962-0242ac120002"),
                phase_id=UUID("942e908e-b074-48b7-926a-59b9dd214dc7"),
                run_number=1,
                judge_id="meg",
                multiplier=1.8,
            )
        ],
    )

    # Call the function
    result = get_athlete_moves_and_bonuses(
        heat_id="8fa0fe12-12e3-4020-892a-ffffe96f676d",
        athlete_id="c7476320-6c48-11ee-b962-0242ac120002",
        run_number="1",
        judge_id="meg",
        db=mock_db_session,
    )

    # Verify the result matches the expected response type
    assert isinstance(result, ResponseType)
    assert len(result.moves) == 1
    assert len(result.bonuses) == 1
    assert result.moves[0].id == mock_db_moves[0].id
    assert result.moves[0].move_id == mock_db_moves[0].move_id
    assert result.bonuses[0].id == mock_db_bonuses[0].id
    assert result.bonuses[0].bonus_id == mock_db_bonuses[0].bonus_id
    assert result.mystery_multipliers == {"meg": 1.8}


def test_get_athlete_moves_and_bonuses_without_judge_id(
    mock_db_session: Session,
) -> None:
    # Create mock data for database models
    mock_db_moves = [
        ScoredMoves(
            id=UUID("e2d65876-01b5-4607-8caf-ad0740f9e3e2"),
            move_id=UUID("17e3baf1-ce39-4a1f-971b-efea37d84aae"),
            heat_id=UUID("8fa0fe12-12e3-4020-892a-ffffe96f676d"),
            run_number="1",
            phase_id=UUID("942e908e-b074-48b7-926a-59b9dd214dc7"),
            judge_id="meg",
            athlete_id=UUID("c7476320-6c48-11ee-b962-0242ac120002"),
            direction="B",
        ),
        ScoredMoves(
            id=UUID("e2d65876-01b5-4607-8caf-ad0740f9e3e2"),
            move_id=UUID("17e3baf1-ce39-4a1f-971b-efea37d84aae"),
            heat_id=UUID("8fa0fe12-12e3-4020-892a-ffffe96f676d"),
            run_number="1",
            phase_id=UUID("942e908e-b074-48b7-926a-59b9dd214dc7"),
            judge_id="charlie",
            athlete_id=UUID("c7476320-6c48-11ee-b962-0242ac120002"),
            direction="B",
        ),
    ]

    mock_db_bonuses = [
        ScoredBonuses(
            id=UUID("6a6ec3f8-a251-44c6-b7df-93543a7a5dbe"),
            move_id=UUID("e2d65876-01b5-4607-8caf-ad0740f9e3e2"),
            bonus_id=UUID("3883d4f2-7592-45a2-b7d4-22ca20d546b3"),
            judge_id="meg",
        )
    ]

    # Configure mock database responses for moves (without judge_id filter)
    moves_query = mock_db_session.query.return_value
    moves_query.filter.return_value.filter.return_value.filter.return_value.all.return_value = mock_db_moves

    # Configure mock database responses for bonuses
    bonuses_query = mock_db_session.query.return_value
    bonuses_query.filter.return_value.all.return_value = mock_db_bonuses
    _route_multiplier_queries(mock_db_session, [])

    # Call the function without judge_id
    result = get_athlete_moves_and_bonuses(
        heat_id="8fa0fe12-12e3-4020-892a-ffffe96f676d",
        athlete_id="c7476320-6c48-11ee-b962-0242ac120002",
        run_number="1",
        judge_id=None,
        db=mock_db_session,
    )

    # Verify the result matches the expected response type
    assert isinstance(result, ResponseType)
    assert len(result.moves) == 2
    assert len(result.bonuses) == 1
    assert result.moves[0].id == mock_db_moves[0].id
    assert result.moves[0].move_id == mock_db_moves[0].move_id
    assert result.moves[1].id == mock_db_moves[1].id
    assert result.moves[1].move_id == mock_db_moves[1].move_id
    assert result.bonuses[0].id == mock_db_bonuses[0].id


@pytest.mark.asyncio
async def test_get_moves_from_server_returns_moves_and_metadata(
    mock_db_session: Session,
) -> None:
    heat_id = str(uuid.uuid4())
    athlete_id = str(uuid.uuid4())
    judge_id = str(uuid.uuid4())
    phase_id = str(uuid.uuid4())
    metadata = UpdatedRideMetaData(
        heat_id=heat_id,
        athlete_id=athlete_id,
        run_number=1,
        judge_id=judge_id,
        phase_id=phase_id,
    )
    # get_athlete_moves_and_bonuses chains 3 unconditional filters plus a 4th
    # since judge_id is truthy here, then .all()
    mock_db_session.query.return_value.filter.return_value.filter.return_value.filter.return_value.filter.return_value.all.return_value = []
    # the bonuses query has exactly one .filter() before .all()
    mock_db_session.query.return_value.filter.return_value.all.return_value = []

    with patch(
        "app.scoring.customScoringEndpoints.transaction_session_context_manager"
    ) as mock_context_manager:
        mock_context_manager.return_value.__enter__.return_value = mock_db_session
        mock_context_manager.return_value.__exit__.return_value = None

        result = await get_moves_from_server(metadata)

    assert result["heat_id"] == heat_id
    assert result["athlete_id"] == athlete_id
    assert result["movesAndBonuses"]["moves"] == []
    assert result["movesAndBonuses"]["bonuses"] == []


def test_check_run_is_locked_returns_false_when_no_status(
    mock_db_session: Session,
) -> None:
    # Configure mock database response
    mock_db_session.query.return_value.filter.return_value.first.return_value = None

    # Call the function
    result = check_run_is_locked(
        db=mock_db_session,
        heat_id="8fa0fe12-12e3-4020-892a-ffffe96f676d",
        athlete_id="c7476320-6c48-11ee-b962-0242ac120002",
        run_number="1",
        phase_id="942e908e-b074-48b7-926a-59b9dd214dc7",
    )

    # Verify the result
    assert result is False


def _v7(ms: int, suffix: int = 0) -> UUID:
    ts_hex = f"{ms:012x}"
    tail_hex = f"{suffix:018x}"[-18:]
    return UUID(
        f"{ts_hex[:8]}-{ts_hex[8:12]}-7{tail_hex[:3]}-a{tail_hex[3:6]}-{tail_hex[6:18]}"
    )


PHASE_ID = "942e908e-b074-48b7-926a-59b9dd214dc7"
_A = "c7476320-6c48-11ee-b962-0242ac120001"
_B = "c7476320-6c48-11ee-b962-0242ac120002"
_C = "c7476320-6c48-11ee-b962-0242ac120003"


def _make_athlete(
    athlete_id: str,
    bib: int,
    affiliation: str | None = None,
) -> Athlete:
    return Athlete(
        id=UUID(athlete_id),
        first_name="First",
        last_name="Last",
        affiliation=affiliation,
        bib=str(bib),
    )


def _make_score(
    athlete_id: str,
    ranking: int | None,
    dns_per_run: list[bool],
) -> AthleteScores:
    return AthleteScores(
        athlete_id=UUID(athlete_id),
        run_scores=[
            RunScores(
                run_number=i + 1,
                judge_scores=[
                    JudgeScores(
                        judge_id="j",
                        score_info=AthleteScoreInfo(
                            score=10.0, highest_scoring_move=10.0
                        ),
                    )
                ],
                mean_run_score=10.0,
                highest_scoring_move=10.0,
                locked=False,
                did_not_start=dns,
            )
            for i, dns in enumerate(dns_per_run)
        ],
        highest_scoring_move=10.0,
        ranking=ranking,
        total_score=50.0,
    )


class TestAssemblePhaseScores:
    def test_a_single_scored_athlete_is_returned_with_its_rank(self) -> None:
        got = assemble_phase_scores(
            PHASE_ID,
            [_make_score(_A, ranking=1, dns_per_run=[False])],
            [_make_athlete(_A, bib=1)],
            number_of_runs=2,
        )

        assert [s.athlete_id for s in got.scores] == [UUID(_A)]
        assert got.scores[0].ranking == 1
        assert got.scores[0].bib_number == 1
        assert str(got.phase_id) == PHASE_ID

    def test_a_scored_athlete_sorts_above_one_with_no_moves(self) -> None:
        got = assemble_phase_scores(
            PHASE_ID,
            [_make_score(_A, ranking=1, dns_per_run=[False])],
            [_make_athlete(_A, bib=1), _make_athlete(_B, bib=2)],
            number_of_runs=2,
        )

        assert [s.athlete_id for s in got.scores] == [UUID(_A), UUID(_B)]
        assert got.scores[0].ranking == 1
        assert got.scores[1].ranking is None

    def test_scored_then_no_moves_then_dns(self) -> None:
        got = assemble_phase_scores(
            PHASE_ID,
            [
                _make_score(_A, ranking=1, dns_per_run=[False]),
                _make_score(_C, ranking=None, dns_per_run=[True]),
            ],
            [
                _make_athlete(_A, bib=1),
                _make_athlete(_B, bib=2),
                _make_athlete(_C, bib=3),
            ],
            number_of_runs=2,
        )

        assert [s.athlete_id for s in got.scores] == [UUID(_A), UUID(_B), UUID(_C)]
        assert [s.ranking for s in got.scores] == [1, None, None]

    def test_two_scored_athletes_then_a_dns(self) -> None:
        got = assemble_phase_scores(
            PHASE_ID,
            [
                _make_score(_A, ranking=1, dns_per_run=[False]),
                _make_score(_B, ranking=2, dns_per_run=[False]),
                _make_score(_C, ranking=None, dns_per_run=[True]),
            ],
            [
                _make_athlete(_A, bib=1),
                _make_athlete(_B, bib=2),
                _make_athlete(_C, bib=3),
            ],
            number_of_runs=2,
        )

        assert [s.athlete_id for s in got.scores] == [UUID(_A), UUID(_B), UUID(_C)]
        assert [s.ranking for s in got.scores] == [1, 2, None]

    def test_athletes_with_no_moves_are_ordered_by_bib(self) -> None:
        got = assemble_phase_scores(
            PHASE_ID,
            [],
            [
                _make_athlete(_A, bib=3),
                _make_athlete(_B, bib=1),
                _make_athlete(_C, bib=2),
            ],
            number_of_runs=2,
        )

        assert [s.bib_number for s in got.scores] == [1, 2, 3]
        assert all(s.ranking is None for s in got.scores)

    def test_dns_athletes_are_ordered_by_bib(self) -> None:
        got = assemble_phase_scores(
            PHASE_ID,
            [
                _make_score(_A, ranking=None, dns_per_run=[True]),
                _make_score(_B, ranking=None, dns_per_run=[True]),
                _make_score(_C, ranking=None, dns_per_run=[True]),
            ],
            [
                _make_athlete(_A, bib=3),
                _make_athlete(_B, bib=1),
                _make_athlete(_C, bib=2),
            ],
            number_of_runs=2,
        )

        assert [s.bib_number for s in got.scores] == [1, 2, 3]

    def test_athletes_sharing_a_rank_are_ordered_by_bib(self) -> None:
        got = assemble_phase_scores(
            PHASE_ID,
            [
                _make_score(_A, ranking=1, dns_per_run=[False]),
                _make_score(_B, ranking=1, dns_per_run=[False]),
            ],
            [_make_athlete(_A, bib=5), _make_athlete(_B, bib=2)],
            number_of_runs=2,
        )

        assert [s.bib_number for s in got.scores] == [2, 5]
        assert [s.ranking for s in got.scores] == [1, 1]

    def test_a_shared_rank_keeps_the_gap_to_the_next_make_athlete(self) -> None:
        got = assemble_phase_scores(
            PHASE_ID,
            [
                _make_score(_A, ranking=1, dns_per_run=[False]),
                _make_score(_B, ranking=1, dns_per_run=[False]),
                _make_score(_C, ranking=3, dns_per_run=[False]),
            ],
            [
                _make_athlete(_A, bib=1),
                _make_athlete(_B, bib=2),
                _make_athlete(_C, bib=3),
            ],
            number_of_runs=2,
        )

        assert [s.ranking for s in got.scores] == [1, 1, 3]
        assert [s.bib_number for s in got.scores] == [1, 2, 3]

    def test_an_athlete_missing_from_the_scores_is_synthesised_with_its_bio(
        self,
    ) -> None:
        got = assemble_phase_scores(
            PHASE_ID,
            [_make_score(_A, ranking=1, dns_per_run=[False])],
            [_make_athlete(_A, bib=1), _make_athlete(_B, bib=2)],
            number_of_runs=2,
        )

        synthesised = next(s for s in got.scores if s.athlete_id == UUID(_B))
        assert synthesised.ranking is None
        assert synthesised.run_scores == []
        assert synthesised.first_name == "First"
        assert synthesised.bib_number == 2

    def test_a_score_for_an_athlete_not_in_the_phase_is_dropped(self) -> None:
        got = assemble_phase_scores(
            PHASE_ID,
            [
                _make_score(_A, ranking=1, dns_per_run=[False]),
                _make_score(_B, ranking=2, dns_per_run=[False]),
            ],
            [_make_athlete(_A, bib=1)],
            number_of_runs=2,
        )

        assert [s.athlete_id for s in got.scores] == [UUID(_A)]

    def test_an_empty_phase_returns_no_scores(self) -> None:
        got = assemble_phase_scores(PHASE_ID, [], [], number_of_runs=2)

        assert got.scores == []
        assert str(got.phase_id) == PHASE_ID

    def test_affiliation_is_carried_into_the_response(self) -> None:
        got = assemble_phase_scores(
            PHASE_ID,
            [_make_score(_A, ranking=1, dns_per_run=[False])],
            [_make_athlete(_A, bib=1, affiliation="Team GB")],
            number_of_runs=2,
        )

        assert got.scores[0].affiliation == "Team GB"

    def test_an_athlete_who_started_only_some_runs_ranks_above_a_full_dns(
        self,
    ) -> None:
        # _A ran only run 2; _B did not start any run. _A's bib is higher, so
        # if _A were wrongly bucketed as DNS the two would swap (DNS sorts by
        # bib).
        got = assemble_phase_scores(
            PHASE_ID,
            [
                _make_score(_A, ranking=1, dns_per_run=[True, False]),
                _make_score(_B, ranking=None, dns_per_run=[True, True]),
            ],
            [_make_athlete(_A, bib=9), _make_athlete(_B, bib=1)],
            number_of_runs=2,
        )

        assert [s.athlete_id for s in got.scores] == [UUID(_A), UUID(_B)]
        assert [s.ranking for s in got.scores] == [1, None]

    def test_a_dns_entrant_with_no_scored_moves_is_bucketed_as_dns(self) -> None:
        # _B never scored a move, so no AthleteScores reaches assemble - only
        # run statuses, and every one is did_not_start. _B must land in the DNS
        # bucket (after the unscored _C) with did_not_start runs in the payload,
        # not sorted among the unscored competitors by bib.
        run_statuses = [
            RunStatus(
                athlete_id=UUID(_B), run_number=1, locked=True, did_not_start=True
            ),
            RunStatus(
                athlete_id=UUID(_B), run_number=2, locked=False, did_not_start=True
            ),
        ]

        got = assemble_phase_scores(
            PHASE_ID,
            [_make_score(_A, ranking=1, dns_per_run=[False])],
            [
                _make_athlete(_A, bib=1),
                _make_athlete(_B, bib=5),
                _make_athlete(_C, bib=9),
            ],
            run_statuses,
            number_of_runs=2,
        )

        assert [s.athlete_id for s in got.scores] == [UUID(_A), UUID(_C), UUID(_B)]
        dns = got.scores[-1]
        assert dns.ranking is None
        assert [r.did_not_start for r in dns.run_scores] == [True, True]

    def test_a_locked_run_with_no_scored_moves_is_a_locked_zero_run(self) -> None:
        # _B's head judge locked run 1 with nothing scored: it is a real zero,
        # not a DNS, so _B stays out of the DNS bucket and run 1 reports 0.
        run_statuses = [
            RunStatus(
                athlete_id=UUID(_B), run_number=1, locked=True, did_not_start=False
            ),
            RunStatus(
                athlete_id=UUID(_B), run_number=2, locked=True, did_not_start=True
            ),
        ]

        got = assemble_phase_scores(
            PHASE_ID,
            [_make_score(_A, ranking=1, dns_per_run=[False])],
            [_make_athlete(_A, bib=1), _make_athlete(_B, bib=5)],
            run_statuses,
            number_of_runs=2,
        )

        assert [s.athlete_id for s in got.scores] == [UUID(_A), UUID(_B)]
        runs = got.scores[-1].run_scores
        assert [(r.run_number, r.locked, r.did_not_start) for r in runs] == [
            (1, True, False),
            (2, True, True),
        ]
        assert [r.mean_run_score for r in runs] == [0, 0]

    def test_a_did_not_start_run_stays_when_a_later_run_is_locked(self) -> None:
        run_statuses = [
            RunStatus(
                athlete_id=UUID(_B), run_number=0, locked=True, did_not_start=True
            ),
            RunStatus(
                athlete_id=UUID(_B), run_number=1, locked=True, did_not_start=False
            ),
        ]

        got = assemble_phase_scores(
            PHASE_ID,
            [_make_score(_A, ranking=1, dns_per_run=[False])],
            [_make_athlete(_A, bib=1), _make_athlete(_B, bib=5)],
            run_statuses,
            number_of_runs=2,
        )

        runs = got.scores[-1].run_scores
        assert [(r.run_number, r.did_not_start) for r in runs] == [
            (0, True),
            (1, False),
        ]

    def test_a_did_not_start_run_shows_while_a_later_run_is_unlocked(self) -> None:
        run_statuses = [
            RunStatus(
                athlete_id=UUID(_B), run_number=0, locked=True, did_not_start=True
            ),
            RunStatus(
                athlete_id=UUID(_B), run_number=1, locked=False, did_not_start=False
            ),
        ]

        got = assemble_phase_scores(
            PHASE_ID,
            [_make_score(_A, ranking=1, dns_per_run=[False])],
            [_make_athlete(_A, bib=9), _make_athlete(_B, bib=1)],
            run_statuses,
            number_of_runs=2,
        )

        # _B is still riding, so it is not bucketed as DNS (which sorts last).
        assert [s.athlete_id for s in got.scores] == [UUID(_A), UUID(_B)]
        runs = got.scores[-1].run_scores
        assert [(r.run_number, r.did_not_start) for r in runs] == [(0, True)]

    def test_an_entrant_is_dns_only_once_every_run_of_the_phase_is(self) -> None:
        # _B has no moves. With bib 1 it sorts ahead of the unscored _C (bib 5)
        # unless it is bucketed as DNS, which sorts last.
        def order(statuses: list[RunStatus]) -> list[UUID]:
            got = assemble_phase_scores(
                PHASE_ID,
                [_make_score(_A, ranking=1, dns_per_run=[False])],
                [
                    _make_athlete(_A, bib=9),
                    _make_athlete(_B, bib=1),
                    _make_athlete(_C, bib=5),
                ],
                statuses,
                number_of_runs=2,
            )

            return [s.athlete_id for s in got.scores]

        def dns_run(n: int) -> RunStatus:
            return RunStatus(
                athlete_id=UUID(_B), run_number=n, locked=True, did_not_start=True
            )

        # No status yet for run 1: _B may still ride it.
        assert order([dns_run(0)]) == [UUID(_A), UUID(_B), UUID(_C)]
        assert order([dns_run(0), dns_run(1)]) == [UUID(_A), UUID(_C), UUID(_B)]

    def test_an_entrant_with_only_an_unlocked_run_status_stays_unscored(self) -> None:
        run_statuses = [
            RunStatus(
                athlete_id=UUID(_B), run_number=1, locked=False, did_not_start=False
            )
        ]

        got = assemble_phase_scores(
            PHASE_ID,
            [_make_score(_A, ranking=1, dns_per_run=[False])],
            [_make_athlete(_A, bib=1), _make_athlete(_B, bib=5)],
            run_statuses,
            number_of_runs=2,
        )

        assert got.scores[-1].run_scores == []

    def test_a_full_phase_orders_ranked_then_unscored_then_dns(self) -> None:
        # A realistic field: a tie for 1st, two clear places, a tie for 5th,
        # a paddler who ran only one run, two who recorded nothing, and one
        # who did not start. Bibs are shuffled so every sort matters.
        ids = [f"c7476320-6c48-11ee-b962-0242ac1200{n:02d}" for n in range(10, 19)]
        first_a, first_b, third, fourth, fifth_a, fifth_b, blank_a, dns, blank_b = ids

        athletes = [
            _make_athlete(first_a, bib=4),
            _make_athlete(first_b, bib=2),
            _make_athlete(third, bib=7),
            _make_athlete(fourth, bib=1),
            _make_athlete(fifth_a, bib=9),
            _make_athlete(fifth_b, bib=5),
            _make_athlete(blank_a, bib=3),
            _make_athlete(dns, bib=6),
            _make_athlete(blank_b, bib=8),
        ]
        ranked_scores = [
            _make_score(first_a, ranking=1, dns_per_run=[False, False]),
            _make_score(first_b, ranking=1, dns_per_run=[False, False]),
            _make_score(third, ranking=3, dns_per_run=[False, False]),
            _make_score(fourth, ranking=4, dns_per_run=[True, False]),
            _make_score(fifth_a, ranking=5, dns_per_run=[False, False]),
            _make_score(fifth_b, ranking=5, dns_per_run=[False, False]),
            _make_score(dns, ranking=None, dns_per_run=[True, True]),
        ]

        got = assemble_phase_scores(PHASE_ID, ranked_scores, athletes, number_of_runs=2)

        # ranked (by rank then bib), then no-moves (by bib), then DNS (by bib)
        assert [s.athlete_id for s in got.scores] == [
            UUID(first_b),  # rank 1, bib 2
            UUID(first_a),  # rank 1, bib 4
            UUID(third),  # rank 3
            UUID(fourth),  # rank 4, ran one run - still ranked
            UUID(fifth_b),  # rank 5, bib 5
            UUID(fifth_a),  # rank 5, bib 9
            UUID(blank_a),  # no moves, bib 3
            UUID(blank_b),  # no moves, bib 8
            UUID(dns),  # did not start, bib 6
        ]
        assert [s.ranking for s in got.scores] == [1, 1, 3, 4, 5, 5, None, None, None]
        assert [s.bib_number for s in got.scores[:6]] == [2, 4, 7, 1, 5, 9]
        assert got.scores[6].run_scores == []
        assert got.scores[7].run_scores == []


@pytest.mark.asyncio
async def test_on_run_status_persists_and_broadcasts(
    mock_db_session: Session,
) -> None:
    payload = {
        "id": str(uuid.uuid4()),
        "heat_id": str(uuid.uuid4()),
        "athlete_id": str(uuid.uuid4()),
        "phase_id": str(uuid.uuid4()),
        "run_number": 1,
        "did_not_start": False,
        "locked": False,
    }

    with (
        patch("app.scoring.customScoringEndpoints.sio.emit") as mock_emit,
        patch(
            "app.scoring.customScoringEndpoints.transaction_session_context_manager"
        ) as mock_context_manager,
    ):
        mock_context_manager.return_value.__enter__.return_value = mock_db_session
        mock_context_manager.return_value.__exit__.return_value = None
        mock_emit.return_value = None
        await on_run_status(sid="test-sid", data=payload)

    mock_emit.assert_awaited_once_with("run_status", payload, namespace="/run_status")


@pytest.mark.asyncio
async def test_on_run_status_keeps_the_event_loop_free_while_writing() -> None:
    """The test above passes whether or not the DB write is offloaded, so it
    would not notice a revert to calling copy_message_to_db on the loop."""
    write_duration_seconds = 0.3
    loop_ticks = 0
    stop = asyncio.Event()

    async def count_loop_ticks() -> None:
        nonlocal loop_ticks
        while not stop.is_set():
            await asyncio.sleep(0.005)
            loop_ticks += 1

    ticker = asyncio.create_task(count_loop_ticks())
    await asyncio.sleep(0.02)
    loop_ticks = 0

    def slow_write(_data: str) -> None:
        time.sleep(write_duration_seconds)

    with (
        patch("app.scoring.customScoringEndpoints.copy_message_to_db", slow_write),
        patch("app.scoring.customScoringEndpoints.sio.emit", new=AsyncMock()),
    ):
        await on_run_status(sid="test-sid", data={"anything": True})

    stop.set()
    await ticker

    # Blocking the loop scores 0-1 ticks; offloading to a worker thread scores
    # roughly write_duration/0.005, measured at 60.
    assert loop_ticks > 5, (
        f"the event loop only advanced {loop_ticks} times while a "
        f"{write_duration_seconds}s database write ran, so on_run_status is "
        "doing that write on the event loop instead of handing it to a worker "
        "thread with anyio.to_thread.run_sync"
    )


@pytest.mark.asyncio
async def test_update_athlete_score_persists_and_broadcasts(
    mock_db_session: Session,
) -> None:
    heat_id = str(uuid.uuid4())
    athlete_id = str(uuid.uuid4())
    judge_id = str(uuid.uuid4())
    phase_id = str(uuid.uuid4())
    # one .filter() call with 4 conditions, then .first() -- see check_run_is_locked
    mock_db_session.query.return_value.filter.return_value.first.return_value = None
    request = AddUpdateScoredMovesRequest(
        moves=[], bonuses=[], request_id=_v7(1_700_000_000_000)
    )

    with (
        patch("app.scoring.customScoringEndpoints.sio.emit") as mock_emit,
        patch(
            "app.scoring.customScoringEndpoints.get_moves_from_server"
        ) as mock_get_moves,
    ):
        mock_get_moves.return_value = {"heat_id": heat_id}
        await update_athlete_score(
            heat_id=heat_id,
            athlete_id=athlete_id,
            run_number="1",
            judge_id=judge_id,
            phase_id=phase_id,
            scored_moves_list=request,
            db=mock_db_session,
        )

    assert mock_db_session.commit.called
    mock_emit.assert_awaited_once()


@pytest.mark.asyncio
async def test_update_athlete_score_rejects_locked_run(
    mock_db_session: Session,
) -> None:
    heat_id = str(uuid.uuid4())
    athlete_id = str(uuid.uuid4())
    judge_id = str(uuid.uuid4())
    phase_id = str(uuid.uuid4())
    mock_db_session.query.return_value.filter.return_value.first.return_value = (
        RunStatus(
            heat_id=heat_id,
            athlete_id=athlete_id,
            run_number=1,
            phase_id=phase_id,
            locked=True,
            did_not_start=False,
        )
    )
    unbeatable_request_id = _v7(9_999_999_999_999)
    request = AddUpdateScoredMovesRequest(
        moves=[], bonuses=[], request_id=unbeatable_request_id
    )

    with (
        patch("app.scoring.customScoringEndpoints.sio.emit") as mock_emit,
        pytest.raises(HTTPException) as exc_info,
    ):
        await update_athlete_score(
            heat_id=heat_id,
            athlete_id=athlete_id,
            run_number="1",
            judge_id=judge_id,
            phase_id=phase_id,
            scored_moves_list=request,
            db=mock_db_session,
        )

    assert exc_info.value.status_code == 409
    assert not mock_db_session.commit.called
    assert not mock_db_session.bulk_save_objects.called
    mock_emit.assert_not_awaited()


@pytest.mark.parametrize(
    ("request_id", "expect_valid"),
    [
        (str(_v7(1_700_000_000_000)), True),
        (str(uuid.uuid1()), False),
        (str(uuid.uuid4()), False),
        ("not-a-uuid", False),
    ],
)
def test_identifier_validation_accepts_only_v7(
    client: TestClient,
    mock_db_session: Session,
    request_id: str,
    expect_valid: bool,  # noqa: FBT001
) -> None:
    heat_id, athlete_id, judge_id, phase_id = (str(uuid.uuid4()) for _ in range(4))
    mock_db_session.query.return_value.filter.return_value.first.return_value = None
    mock_db_session.execute.return_value.first.return_value = ("won",)

    response = client.post(
        f"/addUpdateAthleteScore/{heat_id}/{athlete_id}/1/{judge_id}"
        f"?phase_id={phase_id}",
        json={"moves": [], "bonuses": [], "request_id": request_id},
    )

    if expect_valid:
        assert response.status_code != 422
    else:
        assert response.status_code == 422


def test_identifier_validation_rejects_a_missing_identifier(
    client: TestClient, mock_db_session: Session
) -> None:
    heat_id, athlete_id, judge_id, phase_id = (str(uuid.uuid4()) for _ in range(4))

    response = client.post(
        f"/addUpdateAthleteScore/{heat_id}/{athlete_id}/1/{judge_id}"
        f"?phase_id={phase_id}",
        json={"moves": [], "bonuses": []},
    )

    assert response.status_code == 422


@pytest.mark.asyncio
async def test_update_athlete_score_rejects_a_stale_submission(
    mock_db_session: Session,
) -> None:
    heat_id, athlete_id, judge_id, phase_id = (str(uuid.uuid4()) for _ in range(4))
    mock_db_session.query.return_value.filter.return_value.first.return_value = None
    mock_db_session.execute.return_value.first.return_value = None
    request = AddUpdateScoredMovesRequest(
        moves=[], bonuses=[], request_id=_v7(1_700_000_000_000)
    )

    with (
        patch("app.scoring.customScoringEndpoints.sio.emit") as mock_emit,
        pytest.raises(HTTPException) as exc_info,
    ):
        await update_athlete_score(
            heat_id=heat_id,
            athlete_id=athlete_id,
            run_number="1",
            judge_id=judge_id,
            phase_id=phase_id,
            scored_moves_list=request,
            db=mock_db_session,
        )

    assert exc_info.value.status_code == 409
    assert not mock_db_session.bulk_save_objects.called
    assert not mock_db_session.commit.called
    mock_emit.assert_not_awaited()


@pytest.mark.asyncio
async def test_update_athlete_score_persists_a_winning_submission(
    mock_db_session: Session,
) -> None:
    heat_id, athlete_id, judge_id, phase_id = (str(uuid.uuid4()) for _ in range(4))
    move_id = uuid.uuid4()
    bonus_id = uuid.uuid4()
    move = PydanticScoredMoves(id=uuid.uuid4(), move_id=move_id, direction="L")
    bonus = PydanticScoredBonuses(id=uuid.uuid4(), bonus_id=bonus_id, move_id=move_id)
    mock_db_session.query.return_value.filter.return_value.first.return_value = None
    mock_db_session.execute.return_value.first.return_value = (_v7(1_700_000_000_001),)
    request = AddUpdateScoredMovesRequest(
        moves=[move], bonuses=[bonus], request_id=_v7(1_700_000_000_001)
    )

    with (
        patch("app.scoring.customScoringEndpoints.sio.emit") as mock_emit,
        patch(
            "app.scoring.customScoringEndpoints.get_moves_from_server"
        ) as mock_get_moves,
    ):
        mock_get_moves.return_value = {"heat_id": heat_id}
        await update_athlete_score(
            heat_id=heat_id,
            athlete_id=athlete_id,
            run_number="1",
            judge_id=judge_id,
            phase_id=phase_id,
            scored_moves_list=request,
            db=mock_db_session,
        )

    assert mock_db_session.commit.called
    saved_moves, saved_bonuses = (
        call.args[0] for call in mock_db_session.bulk_save_objects.call_args_list
    )
    assert [m.move_id for m in saved_moves] == [move_id]
    assert [b.bonus_id for b in saved_bonuses] == [bonus_id]
    mock_emit.assert_awaited_once()


@pytest.mark.asyncio
async def test_update_athlete_score_unrelated_failure_stays_500(
    mock_db_session: Session,
) -> None:
    heat_id, athlete_id, judge_id, phase_id = (str(uuid.uuid4()) for _ in range(4))
    request = AddUpdateScoredMovesRequest(
        moves=[], bonuses=[], request_id=_v7(1_700_000_000_000)
    )

    with (
        patch(
            "app.scoring.customScoringEndpoints._persist_athlete_score",
            side_effect=RuntimeError("boom"),
        ),
        pytest.raises(HTTPException) as exc_info,
    ):
        await update_athlete_score(
            heat_id=heat_id,
            athlete_id=athlete_id,
            run_number="1",
            judge_id=judge_id,
            phase_id=phase_id,
            scored_moves_list=request,
            db=mock_db_session,
        )

    assert exc_info.value.status_code == 500


def test_copy_message_to_db_upserts_on_the_run_key(
    mock_db_session: Session,
) -> None:
    payload = {
        "id": str(uuid.uuid4()),
        "heat_id": str(uuid.uuid4()),
        "athlete_id": str(uuid.uuid4()),
        "phase_id": str(uuid.uuid4()),
        "run_number": 1,
        "did_not_start": True,
        "locked": True,
    }

    with patch(
        "app.scoring.customScoringEndpoints.transaction_session_context_manager"
    ) as mock_context_manager:
        mock_context_manager.return_value.__enter__.return_value = mock_db_session
        mock_context_manager.return_value.__exit__.return_value = None
        copy_message_to_db(json.dumps(payload))

    assert mock_db_session.commit.called
    executed_statement = mock_db_session.execute.call_args[0][0]
    compiled = executed_statement.compile(dialect=postgresql.dialect())
    assert "ON CONFLICT" in str(compiled)
    assert "DO UPDATE SET" in str(compiled)
    assert set(compiled.params) >= {
        "heat_id",
        "phase_id",
        "athlete_id",
        "run_number",
        "locked",
        "did_not_start",
    }
    assert compiled.params["locked"] is True
    assert compiled.params["did_not_start"] is True


@pytest.mark.parametrize("value", [None, 1.0, 1.1, 1.5, 1.6, 2.0])
def test_a_multiplier_that_is_a_tenth_from_one_to_two_is_accepted(
    value: float | None,
) -> None:
    request = AddUpdateScoredMovesRequest(
        moves=[],
        bonuses=[],
        request_id=_v7(1_700_000_000_000),
        mystery_multiplier=value,
    )

    assert request.mystery_multiplier == value


@pytest.mark.parametrize("value", [0.9, 2.1, 1.55, 0.0, -1.0, 3.0])
def test_a_multiplier_outside_one_to_two_in_tenths_is_rejected(value: float) -> None:
    request_id = _v7(1_700_000_000_000)

    with pytest.raises(ValueError, match="whole tenth"):
        AddUpdateScoredMovesRequest(
            moves=[],
            bonuses=[],
            request_id=request_id,
            mystery_multiplier=value,
        )


def _timed_move_request(seconds: int) -> AddUpdateScoredMovesRequest:
    ride = {
        "heat_id": uuid.uuid4(),
        "athlete_id": uuid.uuid4(),
        "phase_id": uuid.uuid4(),
        "run_number": 0,
        "judge_id": "1",
    }
    return AddUpdateScoredMovesRequest(
        moves=[
            {
                "id": uuid.uuid4(),
                "move_id": uuid.uuid4(),
                "direction": "T",
                "seconds": seconds,
                **ride,
            }
        ],
        bonuses=[],
        request_id=_v7(1_700_000_000_000),
    )


def test_a_timed_instance_of_sixty_seconds_is_accepted() -> None:
    assert _timed_move_request(60).moves[0].seconds == 60


def test_a_timed_instance_over_sixty_seconds_is_rejected() -> None:
    with pytest.raises(ValueError, match="less than or equal to 60"):
        _timed_move_request(61)


async def _submit(mock_db_session: Session, multiplier: float | None) -> list:
    heat_id, athlete_id, judge_id, phase_id = (str(uuid.uuid4()) for _ in range(4))
    mock_db_session.query.return_value.filter.return_value.first.return_value = None
    mock_db_session.execute.return_value.first.return_value = (_v7(1_700_000_000_001),)
    request = AddUpdateScoredMovesRequest(
        moves=[],
        bonuses=[],
        request_id=_v7(1_700_000_000_001),
        mystery_multiplier=multiplier,
    )
    with (
        patch("app.scoring.customScoringEndpoints.sio.emit"),
        patch(
            "app.scoring.customScoringEndpoints.get_moves_from_server"
        ) as mock_get_moves,
    ):
        mock_get_moves.return_value = {"heat_id": heat_id}
        await update_athlete_score(
            heat_id=heat_id,
            athlete_id=athlete_id,
            run_number="1",
            judge_id=judge_id,
            phase_id=phase_id,
            scored_moves_list=request,
            db=mock_db_session,
        )
    return [judge_id, mock_db_session.add.call_args_list]


@pytest.mark.asyncio
async def test_a_submitted_multiplier_is_stored_under_the_submitting_judge(
    mock_db_session: Session,
) -> None:
    judge_id, adds = await _submit(mock_db_session, 1.8)

    (stored,) = (c.args[0] for c in adds if isinstance(c.args[0], RunMultiplier))
    assert (stored.judge_id, stored.multiplier, stored.run_number) == (
        judge_id,
        1.8,
        "1",
    )


@pytest.mark.asyncio
async def test_a_submission_without_a_multiplier_stores_none(
    mock_db_session: Session,
) -> None:
    _judge_id, adds = await _submit(mock_db_session, None)

    assert not [c for c in adds if isinstance(c.args[0], RunMultiplier)]
    assert mock_db_session.commit.called


@pytest.mark.asyncio
async def test_a_locked_run_rejects_a_changed_multiplier(
    mock_db_session: Session,
) -> None:
    heat_id, athlete_id, judge_id, phase_id = (str(uuid.uuid4()) for _ in range(4))
    mock_db_session.query.return_value.filter.return_value.first.return_value = (
        RunStatus(
            heat_id=heat_id,
            athlete_id=athlete_id,
            run_number=1,
            phase_id=phase_id,
            locked=True,
            did_not_start=False,
        )
    )
    request = AddUpdateScoredMovesRequest(
        moves=[],
        bonuses=[],
        request_id=_v7(9_999_999_999_999),
        mystery_multiplier=2.0,
    )

    with (
        patch("app.scoring.customScoringEndpoints.sio.emit"),
        pytest.raises(HTTPException) as exc_info,
    ):
        await update_athlete_score(
            heat_id=heat_id,
            athlete_id=athlete_id,
            run_number="1",
            judge_id=judge_id,
            phase_id=phase_id,
            scored_moves_list=request,
            db=mock_db_session,
        )

    assert exc_info.value.status_code == 409
    assert not mock_db_session.add.called
    assert not mock_db_session.commit.called


def test_loaded_multipliers_are_keyed_by_athlete_run_and_judge(
    mock_db_session: Session,
) -> None:
    athlete_id = UUID("c7476320-6c48-11ee-b962-0242ac120002")
    _route_multiplier_queries(
        mock_db_session,
        [
            RunMultiplier(
                heat_id=uuid.uuid4(),
                athlete_id=athlete_id,
                phase_id=uuid.uuid4(),
                run_number=1,
                judge_id="meg",
                multiplier=1.4,
            )
        ],
    )

    got = _load_multipliers(mock_db_session, RunMultiplier.heat_id == uuid.uuid4())

    assert got == {(athlete_id, 1, "meg"): 1.4}
