## MODIFIED Requirements

### Requirement: A bonus belongs to the move and judge it was scored with
A judge SHALL score bonuses only on their own moves in the run they are submitting, and each scored bonus SHALL be stored under that judge. A submission containing a bonus whose move is not one of the moves in the same submission SHALL be rejected as invalid, and none of it SHALL be saved. A bonus attached to any copy of a duplicated move SHALL count for that move, once per distinct bonus.

#### Scenario: Bonus on the second copy of a duplicated move
- **WHEN** a judge scores the same move and direction twice and a bonus on only the second copy
- **THEN** the move counts once, with the bonus added

#### Scenario: Same bonus on both copies
- **WHEN** a judge scores the same bonus on both copies of a duplicated move
- **THEN** the bonus is added once

#### Scenario: Bonus on a move outside the submission
- **WHEN** a judge submits a bonus whose move is not among the moves in that submission, whether it belongs to another ride or does not exist
- **THEN** the submission is rejected with an invalid-request error and nothing from it is saved
