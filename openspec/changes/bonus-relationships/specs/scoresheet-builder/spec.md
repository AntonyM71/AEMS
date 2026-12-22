# Spec Delta

## ADDED Requirements

### Requirement: A bonus type can include another bonus type or exclude it
For each bonus type, an operator SHALL be able to choose, in an "Includes" dropdown, other bonus types of the same scoresheet that scoring it also scores (it is a superset of them), and, in an "Excludes" dropdown, other bonus types it is mutually exclusive with. The "Includes" and "Excludes" columns SHALL each have an info icon whose hover card explains the term: that scoring the bonus also scores the included bonuses, which still count in full and can be toggled on their own; and that scoring one of two mutually exclusive bonuses removes the other. Exclusion SHALL be symmetric: choosing B in A's "Excludes" SHALL show A in B's "Excludes". A bonus type SHALL NOT be offered as related to itself. Deleting a bonus type SHALL remove every relationship that mentions it. Relationships are defined once per bonus type name and apply to every move on the scoresheet that offers the bonus types involved.

#### Scenario: Declaring a superset
- **WHEN** an operator chooses Air in Huge's "Includes" dropdown and updates the scoresheet
- **THEN** the scoresheet records that Huge includes Air, and the dropdown shows it after reload

#### Scenario: Declaring mutual exclusion
- **WHEN** an operator chooses SuperClean in Clean's "Excludes" dropdown
- **THEN** SuperClean's "Excludes" dropdown also shows Clean

#### Scenario: Explaining the terms
- **WHEN** an operator hovers the info icon next to "Includes" or "Excludes"
- **THEN** a card explains what a superset or mutually exclusive bonus means

#### Scenario: Deleting a related bonus type
- **WHEN** an operator deletes a bonus type that other bonus types include or exclude
- **THEN** those relationships are removed with it

### Requirement: The server validates and persists bonus relationships
The server SHALL store a scoresheet's bonus relationships as pairs of bonus type names, return them with the scoresheet, and accept them as part of the scoresheet update, replacing the stored set. It SHALL reject the entire update, applying nothing, when a relationship names a bonus type that no bonus on the scoresheet has, relates a bonus type to itself, makes bonus types include each other directly or through a chain, or declares two bonus types both mutually exclusive and, directly or through included bonuses, included together.

#### Scenario: Relationships round trip
- **WHEN** a scoresheet update includes Huge includes Air and Clean excludes SuperClean
- **THEN** reading the scoresheet returns both relationships

#### Scenario: Unknown bonus name rejected
- **WHEN** a scoresheet update names a bonus type that no bonus on the scoresheet has
- **THEN** the server rejects the update and makes no changes

#### Scenario: Include cycle rejected
- **WHEN** a scoresheet update says A includes B and B includes A
- **THEN** the server rejects the update and makes no changes

#### Scenario: Contradiction rejected
- **WHEN** a scoresheet update says A includes B and A excludes B, or A includes B and C, and B excludes C
- **THEN** the server rejects the update and makes no changes

## MODIFIED Requirements

### Requirement: Default scoresheets are available without manual setup
The server SHALL seed its configured default scoresheets, with their moves, bonuses and bonus relationships, on startup and in CI setup, skipping any scoresheet whose name already exists. The ICF scoresheets SHALL declare that Huge includes Air and that Clean and SuperClean are mutually exclusive. A migration SHALL add the same relationships to existing scoresheets that have those bonus type names. An operator SHALL NOT need to author a scoresheet from scratch before scoring can begin.

#### Scenario: Starting the server for the first time
- **WHEN** the server starts against a database with no scoresheets
- **THEN** the configured default scoresheets, moves, bonuses, and bonus relationships are created

#### Scenario: Restarting the server
- **WHEN** the server starts and a default scoresheet's name already exists
- **THEN** that scoresheet is left unchanged and not duplicated

#### Scenario: Upgrading an existing database
- **WHEN** the migration runs on a database holding a scoresheet with Huge, Air, Clean and SuperClean bonuses
- **THEN** that scoresheet gains Huge includes Air and Clean excludes SuperClean
