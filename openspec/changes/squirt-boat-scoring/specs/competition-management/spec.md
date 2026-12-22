# Spec Delta

## ADDED Requirements

### Requirement: An athlete's mystery depths follow their scores when they are moved
When an athlete's scores are carried to a new heat and phase, the mystery depths every judge recorded for that athlete SHALL be carried with them. When the scores are deleted instead, those depths SHALL be deleted in the same operation. A moved athlete's run scores SHALL be the same after the move as before it.

#### Scenario: Scores are preserved
- **WHEN** a judge scored an athlete's run at 10 points with a depth of 1.6, and the athlete is moved to a heat whose phase uses the same scoresheet
- **THEN** the run is still scored 16 in the destination heat, and no depth for that athlete remains against the heat they left

#### Scenario: Scores are cleared
- **WHEN** an athlete with recorded depths is moved to a phase that uses a different scoresheet
- **THEN** the athlete's depths for the heat and phase they left are deleted along with their moves, and moving the athlete back later does not bring an old depth back

### Requirement: A depth already recorded at the destination blocks carrying scores into it
The server SHALL treat a destination heat and phase that already holds a recorded depth for the athlete as already holding scores for that athlete, even when it holds no scored moves, and SHALL keep what is recorded there and delete what would have been carried.

#### Scenario: The destination holds only a depth
- **WHEN** an athlete is moved into a heat and phase where that athlete already has a recorded depth but no scored moves
- **THEN** the depth recorded there is unchanged, the scores and depths from the heat they left are deleted, and the move does not fail
