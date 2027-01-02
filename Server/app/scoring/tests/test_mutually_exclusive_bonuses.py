from uuid import uuid4

from app.scoring.run_submission import exclusive_pairs_scored

CLEAN_SUPERCLEAN = ("Clean", "SuperClean")


def test_both_bonuses_of_a_pair_on_one_move_are_reported() -> None:
    move = uuid4()

    assert exclusive_pairs_scored(
        {move: {"Clean", "SuperClean", "Air"}}, [CLEAN_SUPERCLEAN]
    ) == [CLEAN_SUPERCLEAN]


def test_the_pair_on_different_moves_is_allowed() -> None:
    assert (
        exclusive_pairs_scored(
            {uuid4(): {"Clean"}, uuid4(): {"SuperClean"}}, [CLEAN_SUPERCLEAN]
        )
        == []
    )


def test_a_superset_without_its_included_bonus_is_allowed() -> None:
    # Includes are not enforced: Huge alone is valid even when Huge includes Air.
    assert exclusive_pairs_scored({uuid4(): {"Huge"}}, [CLEAN_SUPERCLEAN]) == []


def test_a_scoresheet_without_exclusions_allows_anything() -> None:
    assert exclusive_pairs_scored({uuid4(): {"Clean", "SuperClean"}}, []) == []


def test_a_pair_on_two_moves_is_reported_once() -> None:
    assert exclusive_pairs_scored(
        {uuid4(): {"Clean", "SuperClean"}, uuid4(): {"Clean", "SuperClean"}},
        [CLEAN_SUPERCLEAN],
    ) == [CLEAN_SUPERCLEAN]
