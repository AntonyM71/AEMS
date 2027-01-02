from app.scoresheetEndpoints import (
    PydanticBonusRelationship,
    normalise_relationships,
    relationship_errors,
)

NAMES = {"Air", "Huge", "Clean", "SuperClean", "Link"}


def _includes(name: str, related: str) -> PydanticBonusRelationship:
    return PydanticBonusRelationship(
        kind="includes", bonus_name=name, related_bonus_name=related
    )


def _excludes(name: str, related: str) -> PydanticBonusRelationship:
    return PydanticBonusRelationship(
        kind="excludes", bonus_name=name, related_bonus_name=related
    )


def test_a_valid_set_has_no_errors() -> None:
    assert (
        relationship_errors(
            NAMES,
            [
                _includes("Huge", "Air"),
                _includes("Air", "Link"),
                _excludes("Clean", "SuperClean"),
            ],
        )
        == []
    )


def test_a_bonus_name_missing_from_the_scoresheet_is_rejected() -> None:
    assert relationship_errors(NAMES, [_includes("Huge", "Heli")]) == [
        "Heli is not a bonus on this scoresheet."
    ]


def test_a_bonus_related_to_itself_is_rejected() -> None:
    assert relationship_errors(NAMES, [_excludes("Clean", "Clean")]) == [
        "Clean cannot be related to itself."
    ]


def test_a_direct_include_cycle_is_rejected() -> None:
    errors = relationship_errors(
        NAMES, [_includes("Huge", "Air"), _includes("Air", "Huge")]
    )

    assert "Air includes itself through a chain of includes." in errors
    assert "Huge includes itself through a chain of includes." in errors


def test_a_cycle_through_a_chain_is_rejected() -> None:
    errors = relationship_errors(
        NAMES,
        [_includes("Huge", "Air"), _includes("Air", "Link"), _includes("Link", "Huge")],
    )

    assert "Huge includes itself through a chain of includes." in errors


def test_including_and_excluding_the_same_bonus_is_rejected() -> None:
    assert relationship_errors(
        NAMES, [_includes("Huge", "Air"), _excludes("Air", "Huge")]
    ) == ["Huge includes Air, which it is mutually exclusive with."]


def test_including_two_mutually_exclusive_bonuses_is_rejected() -> None:
    assert relationship_errors(
        NAMES,
        [
            _includes("Huge", "Clean"),
            _includes("Huge", "SuperClean"),
            _excludes("Clean", "SuperClean"),
        ],
    ) == ["Huge includes both Clean and SuperClean, which are mutually exclusive."]


def test_a_contradiction_reached_through_a_chain_is_rejected() -> None:
    assert relationship_errors(
        NAMES,
        [
            _includes("Huge", "Air"),
            _includes("Air", "Clean"),
            _excludes("Huge", "Clean"),
        ],
    ) == ["Huge includes Clean, which it is mutually exclusive with."]


def test_an_exclusion_given_in_both_directions_is_stored_once() -> None:
    assert normalise_relationships(
        [
            _excludes("SuperClean", "Clean"),
            _excludes("Clean", "SuperClean"),
            _includes("Huge", "Air"),
            _includes("Huge", "Air"),
        ]
    ) == [_excludes("Clean", "SuperClean"), _includes("Huge", "Air")]
