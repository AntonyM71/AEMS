# Spec Delta

## MODIFIED Requirements

### Requirement: A move defines a name, direction, and point values
A move on a scoresheet SHALL have a name, a direction (`LR`, `FB`, `S`, or `T`), an F/L point value, and an R/B point value. A move with direction `S` (single) SHALL have its R/B value fixed at zero and its R/B field disabled, since a single-direction move is never scored in reverse. A move with direction `T` (timed) SHALL likewise have its R/B value fixed at zero and disabled, and its F/L value is the points per second. A move SHALL NOT be added to the scoresheet without a name.

#### Scenario: Adding a move without a name
- **WHEN** an operator tries to add a move with no name entered
- **THEN** an error is shown and the move is not added

#### Scenario: Switching a move to single direction
- **WHEN** an operator sets a move's direction to Single
- **THEN** its R/B value is reset to zero and the R/B field becomes disabled

#### Scenario: Switching a move to timed
- **WHEN** an operator sets a move's direction to Timed
- **THEN** its R/B value is reset to zero, the R/B field becomes disabled, and the F/L field is labelled as points per second

#### Scenario: Switching a move away from single direction
- **WHEN** an operator changes a move's direction from Single or Timed to L/R or F/B
- **THEN** its R/B field becomes enabled again

### Requirement: Default scoresheets are available without manual setup
The server SHALL seed its configured default scoresheets, with their moves and bonuses, on startup and in CI setup, skipping any scoresheet whose name already exists. The defaults SHALL include an ICF 2026 squirt scoresheet that uses the mystery multiplier, carries every Appendix 4 move with Mystery/Mush as a timed move worth 20 per second, and carries a Clean, Super Clean and Heli bonus entry on every move, worth the move's base value where Appendix 5 allows that bonus and zero where it does not (a zero entry shows as unavailable on the judging screens, as on the surface scoresheets). Each Mystery Exit level, which Appendix 4 allows in four directions, SHALL be seeded as two moves, one scored left or right and one front or back, so each direction is awardable once per run. An operator SHALL NOT need to author a scoresheet from scratch before scoring can begin.

#### Scenario: Starting the server for the first time
- **WHEN** the server starts against a database with no scoresheets
- **THEN** the configured default scoresheets, moves, and bonuses are created

#### Scenario: Restarting the server
- **WHEN** the server starts and a default scoresheet's name already exists
- **THEN** that scoresheet is left unchanged and not duplicated

#### Scenario: Squirt sheet bonuses equal the base value
- **WHEN** the seeded squirt scoresheet is read
- **THEN** Split Wheel is worth 50 with Clean, Super Clean and Heli each worth 50, Spin is worth 5 with Clean and Super Clean worth 5 and Heli worth 0, Screwing Around is worth 100 with only Clean worth 100, and Bow Pirouette's three bonuses are all worth 0

#### Scenario: Mystery Exit is seeded per direction pair
- **WHEN** the seeded squirt scoresheet is read
- **THEN** Mystery Exit 2 appears as one left/right move and one front/back move, each worth 40, with every bonus worth 0

#### Scenario: Squirt sheet uses the multiplier
- **WHEN** the seeded squirt scoresheet is read
- **THEN** it is marked as using the mystery multiplier and the surface scoresheets are not

## ADDED Requirements

### Requirement: A scoresheet declares whether it uses the mystery multiplier
A scoresheet SHALL carry a flag stating whether runs scored against it record a mystery multiplier. The flag SHALL default to off, SHALL be editable in the scoresheet builder, and SHALL be returned with the scoresheet so the judging screens can read it.

#### Scenario: New scoresheet defaults to off
- **WHEN** an operator creates a scoresheet
- **THEN** it does not use the mystery multiplier until the operator turns the flag on

#### Scenario: Turning the flag on
- **WHEN** an operator turns on the mystery multiplier for a scoresheet and saves
- **THEN** reading the scoresheet back reports the flag as on

#### Scenario: Saving before the setting has loaded
- **WHEN** an operator saves a scoresheet edit before the scoresheet's saved mystery multiplier setting has loaded, or after loading it failed
- **THEN** the save leaves the stored setting unchanged

#### Scenario: Turning the setting off keeps recorded depths
- **WHEN** an operator turns the setting off for a scoresheet that has runs with recorded depths and saves
- **THEN** those runs score without a multiplier until the setting is turned on again, and the recorded depths are not deleted

