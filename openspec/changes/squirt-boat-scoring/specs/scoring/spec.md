# Spec Delta

## ADDED Requirements

### Requirement: A judge's run total is multiplied by their recorded mystery depth
A judge MAY record one mystery multiplier for an athlete's run: any tenth from 1.0 to 2.0, so the Appendix 6 depths (1.0, 1.2, 1.4, 1.6, 1.8, 2.0) and the values between them. That judge's total for the run (moves plus bonuses plus timed moves) SHALL be multiplied by it and rounded to two decimal places before the mean across judges is taken. A run with no recorded multiplier SHALL be scored as if the multiplier were 1.0.

#### Scenario: One judge records a depth
- **WHEN** a judge scores moves worth 345 on a run and records a multiplier of 1.6
- **THEN** that judge's total for the run is 552

#### Scenario: Judges record different depths
- **WHEN** two judges each score moves worth 100 on the same run, one recording 1.2 and the other 2.0, in a phase configured for two judges
- **THEN** the run's score is the mean of 120 and 200, which is 160

#### Scenario: No depth recorded
- **WHEN** a judge scores moves worth 100 on a run and records no multiplier
- **THEN** that judge's total for the run is 100

#### Scenario: A value between two depths
- **WHEN** a judge scores moves worth 100 on a run and records a multiplier of 1.5
- **THEN** that judge's total for the run is 150

#### Scenario: Floating-point products are rounded
- **WHEN** a judge scores moves worth 45 on a run and records a multiplier of 1.4
- **THEN** that judge's total for the run is 63.00, not 62.99999999999999

#### Scenario: A value outside the allowed range
- **WHEN** a submission carries a multiplier below 1.0, above 2.0, or not a whole number of tenths such as 1.55
- **THEN** the submission is rejected and the judge's previously stored moves and multiplier are unchanged

### Requirement: The highest-scoring move is taken before the multiplier
An athlete's highest-scoring move, used as the final tie-break criterion, SHALL be the highest single move-plus-bonuses value any judge scored, without the mystery multiplier applied.

#### Scenario: Multiplied run, unmultiplied move
- **WHEN** a judge scores a single move worth 200 and records a multiplier of 2.0
- **THEN** the run's score is 400 and the athlete's highest-scoring move is 200

### Requirement: A timed move scores seconds times its value, best two instances counting
A scoresheet move MAY be timed instead of directional. A scored timed move SHALL carry a whole number of seconds and be worth seconds × the move's point value. Each scored instance of a timed move SHALL count separately, as an exception to the once-per-direction rule, but only the two highest-valued instances SHALL count toward the run. A timed move's instance value SHALL be eligible as the highest-scoring move.

#### Scenario: Three instances, best two count
- **WHEN** a judge scores a timed move worth 20 per second three times, for 4, 2 and 1 seconds
- **THEN** the run counts 80 and 40 and not 20, contributing 120

#### Scenario: Bonus on a timed move
- **WHEN** a judge scores a bonus on an instance of a timed move
- **THEN** the bonus's value is added to that instance's value before the best two are chosen

#### Scenario: Timed move as the highest-scoring move
- **WHEN** a judge's only scored moves are a timed move for 5 seconds at 20 per second and a directional move worth 50
- **THEN** the athlete's highest-scoring move is 100

#### Scenario: Zero seconds
- **WHEN** a judge scores a timed move with 0 seconds
- **THEN** that instance is worth 0 and does not displace a higher-valued instance

### Requirement: A judge's multiplier is stored and read back with their moves
The mystery multiplier SHALL be submitted in the same request as the judge's moves and bonuses for that heat, athlete, run and judge, stored under that judge, and returned with that judge's moves when they are read back. A locked run SHALL reject a multiplier change exactly as it rejects a move change.

#### Scenario: Multiplier read back
- **WHEN** a judge submits moves with a multiplier of 1.8 and the run is later read back for that judge
- **THEN** the response carries the moves and a multiplier of 1.8

#### Scenario: Locked run
- **WHEN** a judge submits a changed multiplier for a run the chief judge has locked
- **THEN** the submission is rejected and the stored multiplier is unchanged

#### Scenario: Heat scores report each judge's multiplier
- **WHEN** heat scores are calculated for a run two judges scored
- **THEN** each judge's entry in the run's scores carries the multiplier that judge recorded, or 1.0 when they recorded none

### Requirement: A stored depth applies only on a scoresheet that uses the multiplier
A mystery multiplier SHALL affect a run's score, and SHALL be returned when a judge's moves are read back, only when the scoresheet the athlete is scored against has the mystery multiplier turned on. For any other scoresheet a stored depth SHALL be kept but have no effect and SHALL NOT be returned, so turning the setting off and on again loses nothing.

#### Scenario: The setting is turned off after a depth was recorded
- **WHEN** a judge recorded a depth of 1.4 for a run and the scoresheet's mystery multiplier setting is then turned off
- **THEN** heat scores and phase scores for that run use a multiplier of 1.0, and the judge's moves are read back with no depth

#### Scenario: The setting is turned back on
- **WHEN** the scoresheet's mystery multiplier setting is turned on again
- **THEN** the depth recorded earlier applies again, and the run scores as before

#### Scenario: A depth submitted for a scoresheet without the setting
- **WHEN** a submission carries a depth for an athlete whose scoresheet does not use the multiplier
- **THEN** the submission is accepted, the run scores as if no depth were recorded, and no depth is returned on read-back

### Requirement: A move is timed by its definition on the scoresheet
Whether a scored move is timed SHALL be decided by the move's direction on the scoresheet, not by the direction the client submitted. A scored move whose scoresheet move is timed SHALL score as a timed move whatever direction it carries, and a scored move whose scoresheet move is not timed SHALL score as an ordinary move, ignoring any seconds it carries.

#### Scenario: A timed move submitted with an ordinary direction
- **WHEN** a judge's submission scores the timed Mystery/Mush move, worth 20 per second, with direction L and 3 seconds
- **THEN** that instance is worth 60 and counts toward the best two like any other timed instance

#### Scenario: An ordinary move submitted with seconds
- **WHEN** a judge's submission scores an ordinary left/right move worth 30 with direction L and 30 seconds
- **THEN** that move is worth 30, and the seconds have no effect on its score

### Requirement: A timed instance's seconds are limited to the length of a run
A scored timed move SHALL carry between 0 and 60 seconds, the length of a squirt run. A submission carrying more SHALL be rejected, and the judge's previously stored moves and depth SHALL be unchanged.

#### Scenario: The longest allowed instance
- **WHEN** a judge submits a timed instance of 60 seconds
- **THEN** the submission is accepted and the instance is worth 60 times the move's points per second

#### Scenario: More than a run's length
- **WHEN** a judge submits a timed instance of 61 seconds
- **THEN** the submission is rejected and the judge's previously stored moves and depth are unchanged

