## MODIFIED Requirements

### Requirement: Operators add events, phases, and heats to a competition inline
The webapp SHALL let an operator add a new event, a new phase (with its run count, scoring-run count, judge count, and scoresheet), or a new heat, from within the corresponding selector, without navigating away. These inline "Add" controls SHALL be shown only on the Admin page. The Judging, Chief Judge, Scribe, and heat-PDF-generation pages SHALL show the same selectors without any inline add control.

#### Scenario: A newly added phase becomes selectable
- **GIVEN** an operator is on the Admin page
- **WHEN** they submit the "Add Phase" form with a name and scoresheet
- **THEN** the new phase is created and appears as an option in the phase selector

#### Scenario: A newly added heat is created and the form resets
- **GIVEN** an operator is on the Admin page
- **WHEN** they submit the "Add Heat" form with a name
- **THEN** the new heat is created, the heat list is refreshed, and the name field is cleared

#### Scenario: No add controls outside the Admin page
- **GIVEN** an operator is on the Judging, Chief Judge, Scribe, or heat-PDF-generation page
- **WHEN** they view a competition, event, phase, or heat selector
- **THEN** no inline "Add" form is shown for that selector

### Requirement: Operators edit an existing phase's or heat's details in place
The webapp SHALL let an operator reopen the currently selected phase's or heat's details in an edit dialog, change its fields, and save the change. The edit control SHALL be shown only on the Admin page. The Judging, Chief Judge, Scribe, and heat-PDF-generation pages SHALL show the phase or heat selector without an edit control.

#### Scenario: Editing a phase's name updates the selector
- **GIVEN** an operator is on the Admin page
- **WHEN** they open the edit dialog for the selected phase, change its name, and submit
- **THEN** the phase selector shows the updated name

#### Scenario: Editing a heat's name updates it
- **GIVEN** an operator is on the Admin page
- **WHEN** they open the edit dialog for the selected heat, change its name, and submit
- **THEN** the server receives the update and the heat is renamed

#### Scenario: No edit control outside the Admin page
- **GIVEN** an operator is on the Judging, Chief Judge, Scribe, or heat-PDF-generation page
- **WHEN** a phase or heat is selected
- **THEN** no edit control is shown for it
