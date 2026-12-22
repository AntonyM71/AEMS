"""Unit tests for scripts/seed_scoresheets.py.

This script seeds the default scoresheets on every deployment
(docker-compose's server entrypoint) and in CI, and the scoresheet-builder
capability's "default scoresheets available without manual setup" behavior
depends on it. Uses a mocked db session, like the rest of the suite.
"""

from pathlib import Path
from unittest.mock import MagicMock

from sqlalchemy.orm import Session

from app.scoresheetEndpoints import PydanticBonusRelationship, relationship_errors
from db.models import AvailableBonuses, AvailableMoves, BonusRelationship, ScoreSheet
from scripts.seed_scoresheets import parse_scoresheet_file, seed_scoresheet

DATA_DIR = Path(__file__).resolve().parent.parent.parent / "data"


def _saved(mock_db: MagicMock, model: type) -> list:
    saved = []
    for call in mock_db.bulk_save_objects.call_args_list:
        saved.extend(obj for obj in call.args[0] if isinstance(obj, model))
    return saved


def test_seed_scoresheet_skips_when_already_exists() -> None:
    mock_db = MagicMock(spec=Session)
    mock_db.query.return_value.filter.return_value.one_or_none.return_value = (
        ScoreSheet(name="icf_2026")
    )

    seed_scoresheet(mock_db, "icf_2026", "[]")

    mock_db.bulk_save_objects.assert_not_called()
    mock_db.commit.assert_not_called()


def test_seed_scoresheet_creates_expected_moves_and_bonuses() -> None:
    for data_file in DATA_DIR.glob("*.json"):
        expected_moves, expected_flag = parse_scoresheet_file(data_file.read_text())
        mock_db = MagicMock(spec=Session)
        mock_db.query.return_value.filter.return_value.one_or_none.return_value = None

        seed_scoresheet(mock_db, data_file.stem, data_file.read_text())

        scoresheets = _saved(mock_db, ScoreSheet)
        assert [s.name for s in scoresheets] == [data_file.stem]
        assert scoresheets[0].uses_mystery_multiplier == expected_flag

        moves = _saved(mock_db, AvailableMoves)
        assert {m.name for m in moves} == {mv["Move"] for mv in expected_moves}

        bonuses_by_move_id = {}
        for bonus in _saved(mock_db, AvailableBonuses):
            bonuses_by_move_id.setdefault(bonus.move_id, {})[bonus.name] = bonus.score

        for move in moves:
            expected = next(mv for mv in expected_moves if mv["Move"] == move.name)
            assert move.fl_score == expected["Value"]
            expected_rb = (
                0
                if expected["Direction"] == "T"
                else (expected.get("ReverseValue") or expected["Value"])
            )
            assert move.rb_score == expected_rb
            assert move.direction == expected["Direction"]

            expected_bonuses = {
                key: value
                for key, value in expected.items()
                if key not in {"Move", "Value", "ReverseValue", "Direction"}
            }
            assert bonuses_by_move_id.get(move.id, {}) == expected_bonuses

        mock_db.commit.assert_called_once()


def _seed_squirt() -> tuple[dict[str, AvailableMoves], dict[str, dict[str, int]], bool]:
    data_file = DATA_DIR / "icf_squirt_2026.json"
    mock_db = MagicMock(spec=Session)
    mock_db.query.return_value.filter.return_value.one_or_none.return_value = None

    seed_scoresheet(mock_db, data_file.stem, data_file.read_text())

    moves = {m.name: m for m in _saved(mock_db, AvailableMoves)}
    by_id = {m.id: m.name for m in moves.values()}
    bonuses: dict[str, dict[str, int]] = {}
    for bonus in _saved(mock_db, AvailableBonuses):
        bonuses.setdefault(by_id[bonus.move_id], {})[bonus.name] = bonus.score
    return moves, bonuses, _saved(mock_db, ScoreSheet)[0].uses_mystery_multiplier


def test_squirt_scoresheet_bonuses_are_worth_the_moves_base_value() -> None:
    _moves, bonuses, _flag = _seed_squirt()

    assert bonuses["Split Wheel"] == {"Clean": 50, "SuperClean": 50, "Heli": 50}
    assert bonuses["Spin"] == {"Clean": 5, "SuperClean": 5, "Heli": 0}
    assert bonuses["Screwing Around"] == {"Clean": 100, "SuperClean": 0, "Heli": 0}
    assert bonuses["Bow Pirouette"] == {"Clean": 0, "SuperClean": 0, "Heli": 0}


def test_squirt_scoresheet_splits_each_mystery_exit_into_both_direction_pairs() -> None:
    moves, bonuses, _flag = _seed_squirt()

    exits = {n: m for n, m in moves.items() if n.startswith("Mystery Exit 2")}
    assert {n: (m.direction, m.fl_score) for n, m in exits.items()} == {
        "Mystery Exit 2 (L/R)": ("LR", 40),
        "Mystery Exit 2 (B/F)": ("FB", 40),
    }
    assert all(not any(bonuses[n].values()) for n in exits)


def test_squirt_scoresheet_scores_mush_per_second_with_no_reverse_value() -> None:
    moves, _bonuses, _flag = _seed_squirt()

    mush = moves["Mystery/Mush"]
    assert (mush.direction, mush.fl_score, mush.rb_score) == ("T", 20, 0)


def test_only_the_squirt_scoresheet_uses_the_mystery_multiplier() -> None:
    _moves, _bonuses, squirt_flag = _seed_squirt()
    surface = DATA_DIR / "icf_2026.json"
    mock_db = MagicMock(spec=Session)
    mock_db.query.return_value.filter.return_value.one_or_none.return_value = None

    seed_scoresheet(mock_db, surface.stem, surface.read_text())

    assert squirt_flag is True
    assert _saved(mock_db, ScoreSheet)[0].uses_mystery_multiplier is False


def _seeded_relationships(data_file: Path) -> tuple[set[tuple[str, str, str]], set]:
    mock_db = MagicMock(spec=Session)
    mock_db.query.return_value.filter.return_value.one_or_none.return_value = None

    seed_scoresheet(mock_db, data_file.stem, data_file.read_text())

    sheet_id = _saved(mock_db, ScoreSheet)[0].id
    rows = _saved(mock_db, BonusRelationship)
    assert all(r.sheet_id == sheet_id for r in rows)
    bonus_names = {b.name for b in _saved(mock_db, AvailableBonuses)}
    return {(r.kind, r.bonus_name, r.related_bonus_name) for r in rows}, bonus_names


def test_surface_scoresheets_seed_huge_includes_air_and_clean_excludes_superclean() -> (
    None
):
    for name in ("icf_2020", "icf_2025", "icf_2026", "nfl"):
        relationships, _names = _seeded_relationships(DATA_DIR / f"{name}.json")
        assert relationships == {
            ("includes", "Huge", "Air"),
            ("excludes", "Clean", "SuperClean"),
        }, name


def test_squirt_scoresheet_seeds_only_the_clean_superclean_exclusion() -> None:
    relationships, _names = _seeded_relationships(DATA_DIR / "icf_squirt_2026.json")

    assert relationships == {("excludes", "Clean", "SuperClean")}


def test_every_seeded_scoresheet_has_relationships_the_server_would_accept() -> None:
    for data_file in DATA_DIR.glob("*.json"):
        relationships, bonus_names = _seeded_relationships(data_file)
        pydantic = [
            PydanticBonusRelationship(
                kind=kind, bonus_name=name, related_bonus_name=related
            )
            for kind, name, related in relationships
        ]
        assert relationship_errors(bonus_names, pydantic) == [], data_file.name
