# Spec Delta

## ADDED Requirements

### Requirement: The server rejects a submission scoring mutually exclusive bonuses on one move
The server SHALL reject a judge's score submission in which any one scored move carries two bonuses whose names the scoresheet declares mutually exclusive. It SHALL respond with an error naming the pair, and SHALL NOT persist any of the submission or advance the judge's stale-submission watermark. Including a bonus without the bonuses it includes SHALL remain valid.

#### Scenario: Clean and SuperClean on one move
- **WHEN** a submission scores both Clean and SuperClean on the same move of a scoresheet that declares them mutually exclusive
- **THEN** the server rejects it, and the judge's previously stored moves and bonuses for that run are unchanged

#### Scenario: Clean and SuperClean on different moves
- **WHEN** a submission scores Clean on one move and SuperClean on another
- **THEN** the server accepts it

#### Scenario: A superset without its included bonus
- **WHEN** a submission scores Huge without Air on a move of a scoresheet that says Huge includes Air
- **THEN** the server accepts it

## MODIFIED Requirements

### Requirement: A bonus is scored by tapping its chip and toggles off on a second tap
Tapping an available bonus's chip on a scored move SHALL score that bonus on that move; tapping an already-scored bonus's chip SHALL remove it. A bonus whose configured score is zero SHALL be shown disabled and cannot be toggled. Scoring a bonus SHALL also apply the current scoresheet's bonus relationships, matched by bonus name: it SHALL score every bonus the tapped bonus includes (following includes through other included bonuses) that the move offers with a score above zero and has not already scored, and it SHALL remove from the move every scored bonus that the tapped bonus, or any bonus scored with it, is mutually exclusive with. Removing a bonus SHALL NOT remove the bonuses it includes. A bonus scored because another includes it SHALL remain independently toggleable.

#### Scenario: Scoring a bonus
- **WHEN** a judge taps an unscored bonus's chip on a move
- **THEN** that bonus is added, linked to that move

#### Scenario: Un-scoring a bonus
- **WHEN** a judge taps an already-scored bonus's chip on a move
- **THEN** that bonus is removed from that move

#### Scenario: Zero-value bonus
- **WHEN** a bonus's configured score is 0
- **THEN** its chip is shown disabled and does not respond to taps

#### Scenario: A superset also scores the bonus it includes
- **WHEN** the scoresheet says Huge includes Air and a judge taps Huge on a move that offers Air with a score above zero
- **THEN** both Huge and Air are scored on that move

#### Scenario: A move that gives the included bonus no points is unaffected
- **WHEN** the scoresheet says Huge includes Air and a judge taps Huge on a move whose Air score is 0
- **THEN** only Huge is scored

#### Scenario: Includes are followed through chains
- **WHEN** the scoresheet says A includes B and B includes C and a judge taps A on a move that offers all three
- **THEN** A, B and C are all scored

#### Scenario: Removing a superset keeps the included bonus
- **WHEN** Huge and Air are scored on a move and the judge taps Huge to remove it
- **THEN** Air remains scored

#### Scenario: The included bonus stays independently toggleable
- **WHEN** Huge and Air are scored on a move and the judge taps Air
- **THEN** Air is removed and Huge remains scored

#### Scenario: Mutually exclusive bonuses replace each other
- **WHEN** the scoresheet says Clean and SuperClean are mutually exclusive, SuperClean is scored on a move, and the judge taps Clean
- **THEN** Clean is scored and SuperClean is removed

#### Scenario: A scoresheet without relationships behaves as before
- **WHEN** the scoresheet declares no relationships and a judge taps a bonus
- **THEN** only that bonus is added
