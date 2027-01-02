# Spec Delta

## MODIFIED Requirements

### Requirement: A scribe records moves for the current athlete's run
The scribe screen SHALL present one control per move on the current athlete's scoresheet. Tapping a direction on a directional move SHALL add a scored move for that judge, athlete, and run. A timed move's control SHALL be a hold button: holding it starts a visible count of seconds, and releasing it adds a scored instance of that move carrying the whole seconds held, rounded down.

#### Scenario: A judge taps a move's direction
- **WHEN** a scribe taps a direction button on a move card
- **THEN** a new scored move is added to that judge's list for the current athlete and run, using that move and direction

#### Scenario: A judge holds a timed move's button
- **WHEN** a scribe presses a timed move's button, holds it for 3.8 seconds and releases it
- **THEN** a new scored instance of that move is added to the judge's list carrying 3 seconds

#### Scenario: A hold longer than a run
- **WHEN** a scribe holds a timed move's button for longer than 60 seconds and releases it
- **THEN** the instance added carries 60 seconds

#### Scenario: A hold shorter than one second
- **WHEN** a scribe presses a timed move's button and releases it after 0.6 seconds
- **THEN** an instance carrying 0 seconds is added, which the scribe can correct with the seconds controls or remove

#### Scenario: A second hold adds a second instance
- **WHEN** a scribe holds and releases a timed move's button twice in one run
- **THEN** the judge's list holds two separate instances of that move, each with its own seconds

#### Scenario: Finger slides off the button
- **WHEN** a scribe's finger moves off the button during a hold without lifting
- **THEN** the count continues until the finger lifts, and the instance records the full hold

#### Scenario: Timed move on a locked run
- **WHEN** the current run is locked
- **THEN** the timed move's hold button is disabled like every other move control

## ADDED Requirements

### Requirement: A scored timed move's seconds can be corrected
Each scored instance of a timed move on the scribe screen SHALL show its recorded seconds with controls to change them by one second at a time, not below zero. Only bonuses worth more than zero on the scoresheet SHALL be offered on an instance. When more instances are scored than count toward the run, the ones that do not count SHALL be visibly marked as not counting.

#### Scenario: Correcting a late release
- **WHEN** a scribe increases a timed instance from 3 to 4 seconds
- **THEN** that instance shows 4 seconds and the run's live score updates

#### Scenario: Seconds stop at the length of a run
- **WHEN** a scribe raises a timed instance that already carries 60 seconds
- **THEN** the control to add a second is disabled and the instance stays at 60 seconds

#### Scenario: Third instance marked as not counting
- **WHEN** a judge has scored three instances of a timed move for 4, 2 and 1 seconds
- **THEN** the 1-second instance is marked as not counting and the other two are not

### Requirement: A scored timed move can be removed
Each scored instance of a timed move SHALL be removable from the scribe screen by the same double-click pattern as any scored move, so an accidental press of the hold button can be undone. Removing an instance SHALL submit the judge's updated list to the server and update the live score, and SHALL clear that instance's bonuses. A single click SHALL NOT remove it.

#### Scenario: Removing an accidental instance
- **WHEN** a scribe double-clicks the remove control on a timed instance
- **THEN** that instance disappears from the list, the live score updates, and the updated move list reaches the server

#### Scenario: Single click does not remove
- **WHEN** a scribe single-clicks the remove control on a timed instance
- **THEN** a warning is shown and the instance remains

#### Scenario: Removing a counted instance promotes the next
- **WHEN** a judge has instances of 4, 2 and 1 seconds and removes the 4-second instance
- **THEN** the 2-second and 1-second instances both count and neither is marked as not counting

#### Scenario: Locked run
- **WHEN** the current run is locked
- **THEN** the remove control on a timed instance is disabled

### Requirement: The scribe records a mystery depth on scoresheets that use the multiplier
When the current athlete's scoresheet uses the mystery multiplier, the scribe screen SHALL show a depth control with one segment for each of the six Appendix 6 depths from "No mystery" (1.0) to "Head under" (2.0), labelled by name, defaulting to 1.0 for a run with no recorded depth, SHALL let the judge nudge the value up or down by 0.1 between 1.0 and 2.0, and SHALL show the selected depth's name, or its value when it is between two of the six. On a scoresheet that does not use the multiplier, no depth control SHALL be shown.

#### Scenario: Squirt scoresheet
- **WHEN** the current athlete's scoresheet uses the mystery multiplier
- **THEN** the scribe screen shows the six-depth control with 1.0 selected for a fresh run

#### Scenario: Nudging between two depths
- **WHEN** a scribe with 1.4 (Waist under) selected nudges the value up once
- **THEN** 1.5 is selected, no named depth is highlighted, and the new value submits to the server

#### Scenario: Nudge stops at the ends
- **WHEN** the selected value is 1.0 or 2.0
- **THEN** the nudge in the direction that would leave the range is disabled

#### Scenario: Surface scoresheet
- **WHEN** the current athlete's scoresheet does not use the mystery multiplier
- **THEN** no depth control is shown

#### Scenario: Depth is loaded with the run
- **WHEN** the scribe screen loads a judge's previously recorded run whose depth was 1.6
- **THEN** the control shows 1.6 selected and that load does not itself trigger a submission

### Requirement: The depth submits with the judge's moves and is applied to the live score
Changing the depth SHALL submit to the server in the same way and the same request as a move change. The scribe screen's live score SHALL show the judge's multiplied total and the arithmetic behind it (the unmultiplied sum and the multiplier).

#### Scenario: Depth changed
- **WHEN** a scribe selects a different depth
- **THEN** a request carrying the judge's full current move list and the new depth reaches the server

#### Scenario: Live score shows the multiplication
- **WHEN** a judge's moves sum to 345 and the selected depth is 1.6
- **THEN** the live score shows 552.00 together with "345 × 1.6"

### Requirement: The chief judge screen shows each judge's recorded depth
On a scoresheet that uses the mystery multiplier, the chief judge screen SHALL show each judge's recorded depth beside that judge's total, and that judge's total SHALL be the multiplied value.

#### Scenario: Judges disagree on depth
- **WHEN** two judges have scored the same run and recorded depths of 1.4 and 1.8
- **THEN** the chief judge screen shows 1.4 beside the first judge's total and 1.8 beside the second's

#### Scenario: Depth updates live
- **WHEN** a judge changes their depth for the current run
- **THEN** the chief judge screen shows the new depth and the updated total without a reload

### Requirement: A hold that can no longer be valid ends without recording an instance
A hold on a timed move's button SHALL end without adding an instance when the run becomes locked, when the selected paddler or run changes, or when the browser takes the pointer from the button. A later hold SHALL count only from its own press.

#### Scenario: The run locks during a hold
- **WHEN** a scribe is holding a timed move's button and the chief judge locks the run
- **THEN** the count stops, no instance is added for that hold, and after the run is unlocked a new hold counts from its own press

#### Scenario: The paddler changes during a hold
- **WHEN** a scribe is holding a timed move's button and the selected paddler or run changes
- **THEN** the count stops and no instance is added to the newly selected paddler's run

#### Scenario: The browser cancels the pointer
- **WHEN** the browser cancels or releases the pointer from a timed move's button during a hold without a normal release
- **THEN** the count stops without adding an instance

### Requirement: The depth control is disabled while the run's recorded data is loading
While the scribe screen is loading what is already recorded for the selected paddler and run, the depth control SHALL be disabled, so a depth chosen at that moment cannot be lost when the loaded data replaces it.

#### Scenario: Depth tapped while loading
- **WHEN** the scribe screen is loading the selected paddler's recorded run
- **THEN** the depth control cannot be changed, and it becomes usable when the loaded depth is shown

