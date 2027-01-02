## MODIFIED Requirements

### Requirement: The judging page offers one entry point per judge slot plus chief judge and commentator roles
The judging page SHALL show one "Scribe N" entry point per judge configured on the selected heat's phase(s) (using the highest `number_of_judges` across those phases, minimum 1), plus one "Chief Judge" entry point and one "Commentator" entry point.

#### Scenario: Phase configured for multiple judges
- **WHEN** a heat's phase has `number_of_judges` set to a value greater than 1
- **THEN** the judging page shows that many "Scribe N" buttons, numbered from 1

#### Scenario: No phase data yet
- **WHEN** a heat is selected but its phase data has not loaded
- **THEN** the judging page shows at least one "Scribe" entry point

### Requirement: Role entry points are disabled when the heat has no paddlers
The judging page SHALL disable every role entry point (scribe, chief judge, commentator) and show a warning when the selected heat has no athletes entered.

#### Scenario: Heat with no paddlers
- **WHEN** the selected heat has zero athletes
- **THEN** a "Cannot Judge a heat with no paddlers" warning is shown and the scribe, chief judge, and commentator buttons are all disabled

#### Scenario: Heat with paddlers
- **WHEN** the selected heat has at least one athlete
- **THEN** the warning is not shown and the role entry points are enabled

### Requirement: A locked run blocks scribe scoring
The scribe screen SHALL disable move entry and show a notice when the current athlete's run is locked, and SHALL NOT submit scores while it is locked.

#### Scenario: Run is locked
- **WHEN** the current athlete's run status is locked
- **THEN** the scribe screen shows "Run has been locked by chief judge", move controls are disabled, and no score submission is sent

### Requirement: A scored move shows its name and bonuses from the athlete's scoresheet
On the scribe screen and the chief judge screen, each scored move SHALL show the name of its move and that move's available bonuses, taken from the moves and bonuses of the current athlete's scoresheet. A scored move SHALL show "Unknown" only when the scoresheet's moves have loaded and do not include that move. While the scoresheet's moves or bonuses are still loading, the screen SHALL show a loading placeholder instead of "Unknown".

#### Scenario: A scored move on the athlete's scoresheet shows its name
- **WHEN** a scribe scores a move from the current athlete's scoresheet
- **THEN** the scored move list shows that move's name and direction, with a chip for each bonus available on that move

#### Scenario: Scoresheet data still loading
- **WHEN** the scored move list is shown before the scoresheet's moves or bonuses have loaded
- **THEN** a loading placeholder is shown and no scored move shows "Unknown"

#### Scenario: A scored move not on the scoresheet
- **WHEN** the scoresheet's moves have loaded and a scored move refers to a move that is not among them
- **THEN** that scored move shows "Unknown"

#### Scenario: Chief judge view of a judge's scored moves
- **WHEN** the chief judge views a judge's scored moves for the selected athlete and run
- **THEN** each scored move shows its move name and bonuses from the athlete's scoresheet

### Requirement: Scoresheet moves and bonuses load again after a network reconnect
When the browser regains its network connection, the scribe screen and the chief judge screen SHALL fetch the current scoresheet's moves and bonuses again, so that data that failed to load during the outage appears without a page refresh. A reconnect SHALL NOT fetch the scribe's own scored moves and bonuses again. Doing so could overwrite moves scored during the outage that the server has not yet accepted.

#### Scenario: Scoresheet data recovers after a failed load
- **WHEN** loading the scoresheet's bonuses fails during a network outage and the browser then comes back online
- **THEN** the bonuses load again and the scored move list shows them without a page refresh

#### Scenario: The scribe's own scores are not fetched again on reconnect
- **WHEN** the browser comes back online while a scribe has scored moves on screen
- **THEN** those scored moves are not replaced with data fetched from the server because of the reconnect

### Requirement: Removing a scored move requires a double click and clears its bonuses
A scored move SHALL only be removed on a double click of its remove control; a single click SHALL show a warning instead. Removing a scored move SHALL also remove any bonuses scored on it.

#### Scenario: Single click on remove
- **WHEN** a judge single-clicks a scored move's remove control
- **THEN** a "Double Click to delete" warning is shown and the move is not removed

#### Scenario: Double click on remove
- **WHEN** a judge double-clicks a scored move's remove control
- **THEN** the scored move and every bonus scored on it are removed

#### Scenario: Actions disabled
- **WHEN** chip actions are disabled for a scored move (e.g. on the chief judge's read-only display, or while the run is locked)
- **THEN** no remove control is shown for that move

### Requirement: The chief judge screen shows each judge's live moves, bonuses, and mean score
The chief judge screen SHALL display every configured judge's currently scored moves and bonuses for the selected athlete and run, updating live as each judge scores, and SHALL show the athlete's score as the mean of the judges' individual totals — or "DNS" when the run is marked did-not-start.

#### Scenario: One judge scores
- **WHEN** a single judge scores a move on the current athlete's run
- **THEN** the chief judge screen shows that judge's move and displays the score as that judge's total

#### Scenario: A second judge scores
- **WHEN** a second judge then scores a different move on the same run
- **THEN** the chief judge screen keeps each judge's moves in a separate list and displays the score as the mean of both judges' totals

#### Scenario: A judge re-scores
- **WHEN** a judge who already has scored moves for this run sends an updated set
- **THEN** the chief judge screen replaces that judge's prior moves with the new set rather than adding to them

#### Scenario: Run marked did-not-start
- **WHEN** the current athlete's run is marked did-not-start
- **THEN** the chief judge screen shows "DNS" instead of a numeric score

### Requirement: The chief judge can lock a run, and the control reflects only server-confirmed state
The chief judge screen SHALL offer a control to lock or unlock the current athlete's run, and that control's displayed state SHALL change only once the server confirms the new run status, not immediately on click.

#### Scenario: Chief judge locks a run
- **WHEN** the chief judge clicks "Lock Run"
- **THEN** a lock request for that heat/athlete/run is sent, the button still reads "Lock Run" until the server confirms, and it changes to "Unlock Run" once the server broadcasts the confirmed locked status

### Requirement: The chief judge can mark a run did-not-start, but not while it is locked
The chief judge screen SHALL offer a control to toggle did-not-start for the current athlete's run, and SHALL refuse to change did-not-start while the run is locked, showing an error instead.

#### Scenario: Setting DNS while locked
- **WHEN** the chief judge attempts to set DNS on a run that is currently locked
- **THEN** an error "Please unlock run before setting DNS" is shown, the run's DNS state is not changed, and no run status update is sent

#### Scenario: Setting DNS while unlocked
- **WHEN** the chief judge attempts to set DNS on a run that is not locked
- **THEN** a did-not-start update for that heat/athlete/run is sent

### Requirement: Run status changes broadcast to every subscriber in real time
Emitting a run status change (lock state or did-not-start) over the `/run_status` Socket.IO namespace SHALL persist it and broadcast the confirmed value to every subscriber on that namespace, including scribe screens for the same run.

#### Scenario: Chief judge locks a run while a scribe has it open
- **WHEN** the chief judge locks a run
- **THEN** the scribe screen for that same athlete/run receives the update and shows the run as locked

### Requirement: Score submissions broadcast to the chief judge in real time
Submitting a judge's scored moves and bonuses SHALL cause the server to broadcast that judge's updated moves and bonuses, for that heat/athlete/run, over the `/current_scores` Socket.IO namespace.

#### Scenario: A scribe submits a score
- **WHEN** a scribe's scored moves and bonuses are persisted
- **THEN** the server broadcasts that judge's updated moves and bonuses on `/current_scores`, scoped to that heat, athlete, and run

### Requirement: The chief judge screen publishes its current position in real time
The chief judge screen SHALL publish its current position over the `/chief_judge_selection` Socket.IO namespace whenever any part of that position changes. The position is the selected competition, heat, athlete, and run number; the screen does not publish its event or phase selection. The screen SHALL also publish its position again whenever any client on that namespace requests it. The server SHALL relay each published position to every client connected to that namespace.

#### Scenario: Chief judge moves to the next paddler
- **WHEN** the chief judge steps to the next paddler in the heat
- **THEN** a position naming that paddler's athlete, together with the chief judge's current competition, heat, and run, is published on `/chief_judge_selection`

#### Scenario: Chief judge changes run
- **WHEN** the chief judge changes the selected run
- **THEN** a position carrying the new run number is published on `/chief_judge_selection`

#### Scenario: Chief judge changes phase only
- **WHEN** the chief judge changes their selected phase without changing heat, paddler, or run
- **THEN** no new position is published

#### Scenario: A late joiner asks for the current position
- **WHEN** a client connects to `/chief_judge_selection` and requests the current position while a chief judge screen is open
- **THEN** the chief judge screen publishes its current position again, without waiting for it to change

#### Scenario: Server relays a published position
- **WHEN** a client publishes a position on `/chief_judge_selection`
- **THEN** every client connected to that namespace receives it
