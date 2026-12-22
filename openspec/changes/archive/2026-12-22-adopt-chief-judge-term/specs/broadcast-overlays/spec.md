## MODIFIED Requirements

### Requirement: The live score card shows DNS for a did-not-start run
The live run score display SHALL show "DNS" instead of a numeric score when the run status for the displayed athlete's run is marked `did_not_start`.

#### Scenario: Chief judge marks the run as did-not-start
- **WHEN** a run-status update for the currently displayed athlete's run sets `did_not_start` true
- **THEN** the live score display changes from a numeric value to "DNS"

### Requirement: Phase results show "-" for a run nobody has scored
The phase results table SHALL show, for each run in the phase, the run's score to two decimal places, "DNS" for a did-not-start run, or "-" for a run with no score yet. A run has no score yet when the phase scores list it with no judge scores and it is not locked, even though they give it a score of 0. A locked run with no judge scores was ridden without a scored move, so it SHALL show its score.

#### Scenario: Unridden third run
- **WHEN** a phase has 3 runs and an athlete has judge scores for runs 1 and 2 only
- **THEN** the athlete's run 3 cell shows "-", not "0.00"

#### Scenario: Ridden run that scored nothing
- **WHEN** the judges scored an athlete's run and its mean score is 0
- **THEN** that run's cell shows "0.00"

#### Scenario: Locked run with no scored moves
- **WHEN** the chief judge locks an athlete's run that no judge recorded a move for
- **THEN** that run's cell shows "0.00"

### Requirement: The controller offers a Follow chief judge mode
The overlay controller SHALL offer a switch between Manual mode and Follow chief judge mode, with Manual as the default, and SHALL carry the chosen mode in the emitted broadcast_control state as `followChiefJudge`.

In Follow chief judge mode, the controller SHALL:
- disable its competition, heat, paddler, and run pickers, leaving the event and phase pickers usable;
- show an info message saying those pickers are disabled because the displays are following the chief judge, naming the chief judge's current athlete and run once known.

Switching mode SHALL NOT change any visibility flag.

#### Scenario: Switching to Follow
- **WHEN** the operator switches the controller to Follow chief judge mode
- **THEN** the controller emits a broadcast_control state with `followChiefJudge` true and its visibility flags unchanged, and the competition, heat, paddler, and run pickers cannot be used while the event and phase pickers can

#### Scenario: The info message names the followed athlete
- **WHEN** the controller is in Follow chief judge mode and the chief judge is on an athlete's second run
- **THEN** the info message names that athlete and run 2

#### Scenario: Switching back to Manual
- **WHEN** the operator switches the controller from Follow chief judge mode back to Manual
- **THEN** the controller emits a broadcast_control state with `followChiefJudge` false, the info message disappears, and every picker is usable again

### Requirement: Display pages follow the chief judge's position when told to
When the most recent broadcast_control state has `followChiefJudge` true, the arena and broadcast overlay pages SHALL take the competition, heat, athlete, and run they display from the most recent position published on `/chief_judge_selection`. They SHALL take everything else, including the event, phase, and visibility flags, from the broadcast_control state.

Until a chief judge position has been received, they SHALL use the broadcast_control state's own selection. When `followChiefJudge` is false, they SHALL ignore the chief judge's position entirely.

On entering follow, a display page SHALL request the chief judge's current position, so that it does not wait for the chief judge's next change.

#### Scenario: Chief judge steps to the next paddler while followed
- **WHEN** `followChiefJudge` is true and the chief judge steps to the next paddler
- **THEN** the arena page shows that paddler's surname, without the controller emitting anything

#### Scenario: Heat summary follows the chief judge's heat
- **WHEN** `followChiefJudge` is true, `showHeatSummary` is true, and the chief judge moves to a different heat
- **THEN** the arena's heat summary shows the chief judge's new heat

#### Scenario: Phase results stay with the operator
- **WHEN** `followChiefJudge` is true and `showPhaseResults` is true
- **THEN** the arena's phase results show the phase selected on the controller, regardless of the chief judge's selection

#### Scenario: Chief judge changes paddler while in Manual mode
- **WHEN** `followChiefJudge` is false and the chief judge steps to a different paddler
- **THEN** the arena page keeps showing the athlete from the broadcast_control state

#### Scenario: Follow switched on with no chief judge position yet
- **WHEN** `followChiefJudge` becomes true and no chief judge screen is open
- **THEN** the arena page keeps showing the broadcast_control state's athlete

#### Scenario: Follow switched on while a chief judge is already on an athlete
- **WHEN** a chief judge screen is open on an athlete and `followChiefJudge` becomes true
- **THEN** the arena page requests the chief judge's position and shows that athlete, without the chief judge changing anything

### Requirement: Display pages recover the current control state on connect
Every client that subscribes to the broadcast control stream SHALL request the current control state each time its `/broadcast_control` connection is established, including after a reconnect. An open overlay controller SHALL answer each request by emitting its current broadcast_control state again. With no controller open, the requester SHALL keep the default control state.

#### Scenario: Arena page reloads while the controller sits idle in Follow mode
- **WHEN** the controller is idle in Follow chief judge mode, a chief judge screen is on an athlete, and the arena page is reloaded
- **THEN** the arena page recovers `followChiefJudge` from the controller, requests the chief judge's position, and shows the chief judge's athlete

#### Scenario: Arena page reloads while the controller sits idle in Manual mode
- **WHEN** the controller has an athlete selected in Manual mode and is idle, and the arena page is reloaded
- **THEN** the arena page shows that athlete once it reconnects, without anyone touching the controller

#### Scenario: No controller is open
- **WHEN** a display page connects and requests the control state, and no controller is open
- **THEN** the display page keeps showing the default control state

### Requirement: The athlete overview lower third shows the athlete's runs and total
The broadcast overlay SHALL show an athlete overview lower third while `showAthleteOverview` is true. It SHALL be laid out as follows:
- the selected athlete's bib in a tile spanning both rows;
- a first row with the athlete's first name, upper-cased last name and affiliation as text;
- a second row with one cell for every run in the athlete's phase, in run order, each labelled "Run n" above its score, so the graphic keeps one width as runs are scored;
- the athlete's total, labelled "Total", at the end of the second row in a box of the alternate colour.

A run is final once the chief judge locks it or marks it did-not-start. A run that is not final SHALL show "-" instead of its score, so a partly judged score never goes to air. A did-not-start run SHALL show "DNS" in a muted colour. The total SHALL be the sum of the athlete's best final run scores, up to the phase's number of scoring runs, with a did-not-start run counting as zero. Once every run in the athlete's phase is marked did-not-start, the total SHALL show "DNS" instead.

#### Scenario: Athlete with two locked runs
- **WHEN** the operator shows the athlete overview for an athlete in a phase with two scoring runs, whose locked runs scored 340.00 and 512.50
- **THEN** the lower third shows the athlete's bib, name and affiliation, a "Run 1" cell with 340.00 and a "Run 2" cell with 512.50, and 852.50 in the highlighted "Total" box

#### Scenario: A run still being judged
- **WHEN** one of the athlete's runs has scores but is not yet locked
- **THEN** that run's cell shows "-" and the run does not count towards the total

#### Scenario: Before any run is final
- **WHEN** the operator shows the athlete overview for an athlete in a three-run phase with no final runs
- **THEN** the lower third shows "Run 1", "Run 2" and "Run 3" cells, each with "-"

#### Scenario: A locked run that scored nothing
- **WHEN** the chief judge locks an athlete's run that has no scored moves
- **THEN** that run's cell shows "0.00", not "-" or "DNS", and the run counts as zero towards the total

#### Scenario: A did-not-start run
- **WHEN** one of the athlete's runs is marked did-not-start
- **THEN** that run's cell shows "DNS"

#### Scenario: Every run did-not-start
- **WHEN** every run in the athlete's three-run phase is marked did-not-start
- **THEN** each run's cell and the "Total" box show "DNS", not "0.00"

#### Scenario: Did-not-start runs with a run still to ride
- **WHEN** an athlete in a three-run phase has runs 1 and 2 marked did-not-start and run 3 not yet final
- **THEN** runs 1 and 2 show "DNS", run 3 shows "-", and the total shows "0.00", because run 3 may still be ridden

#### Scenario: A newly locked run appears without a reload
- **WHEN** the chief judge locks a run, or marks it did-not-start, while the athlete overview is visible
- **THEN** the run's score or "DNS" replaces its "-", and the updated total appears, as soon as the lock is broadcast, without the operator reloading or re-showing it

### Requirement: The leaderboard tower ranks the selected phase on final runs
While `showLeaderboardTower` is true, the broadcast overlay SHALL show a leaderboard tower for the phase selected on the controller. In Follow chief judge mode, it SHALL still use the controller's phase, as phase results do.

A run SHALL count once the chief judge locks it or marks it did-not-start, as in the athlete overview. An athlete's total SHALL be the sum of their best final run scores, up to the phase's number of scoring runs, with a did-not-start run counting as zero. The tower SHALL list only athletes with at least one final run that isn't did-not-start. It SHALL order them by total, highest first. Athletes with equal totals SHALL be listed in the order of the server's phase results. Places SHALL run 1, 2, 3 and so on down the list.

The tower SHALL have a header with the event name, the phase name, and the number of athletes listed over the number entered in the phase, as "26/32". Each row SHALL show the place, the athlete's bib, their upper-cased surname, and their gap to the leader. The gap SHALL be the athlete's total minus the leader's, with a minus sign and two decimal places, as "−44.33". The leader's row SHALL show "Leader" in place of a gap.

The arena SHALL NOT show the tower.

#### Scenario: Ranking on locked runs only
- **WHEN** athlete A has a locked run scoring 900.00, and athlete B has a locked run scoring 850.00 and an unlocked run with 950.00 so far
- **THEN** the tower lists A in 1st with "Leader" and B in 2nd with "−50.00"

#### Scenario: An athlete with no final run
- **WHEN** an athlete in the phase has only a run still being judged
- **THEN** the athlete is not on the tower and the header count does not include them

#### Scenario: An athlete whose only final run is did-not-start
- **WHEN** an athlete's only final run is marked did-not-start
- **THEN** the athlete is not on the tower

#### Scenario: Best two of three
- **WHEN** a phase counts the best 2 of 3 runs and an athlete's locked runs scored 300.00, 500.00 and 400.00
- **THEN** the athlete's total on the tower is 900.00

#### Scenario: Follow chief judge mode
- **WHEN** the controller is in Follow chief judge mode and the chief judge moves to a heat in a different phase
- **THEN** the tower keeps showing the phase selected on the controller

### Requirement: The leaderboard tower climbs a newly scored athlete up the board
While the tower is on air and "Climb on new scores" is on, a climb SHALL play when the chief judge locks a run for an athlete in the tower's phase that moves that athlete up the board. This includes an athlete appearing on the board for the first time. During a climb, the tower SHALL:
1. show one continuous run of places around the athlete, in place of the pinned and rotating layout;
2. highlight the athlete's row at their old place, or below the last athlete if they are new to the board;
3. pull the row inwards, with a callout beside it showing the athlete's full name, "Run n" for the locked run, and that run's score;
4. move the row up one place at a time to its new place, slowing down for the last few places, while the window follows the row;
5. move each athlete it passes down one place, updating their place and gap;
6. if the athlete moves from below the cut line to above it, mark the athlete pushed below the line;
7. after the row reaches its new place, return it to the column, hold the view for about 4 seconds, and then go back to the normal layout with the athlete's row marked briefly.

A lock that does not move the athlete up SHALL update the tower in place with no climb. So SHALL a did-not-start, a run being unlocked, any lock while "Climb on new scores" is off, and any lock while reduced motion is requested. A lock that arrives during a climb SHALL play its own climb, if it earns one, after the current climb finishes. When one reload of the scores covers several locks, only the last of them SHALL climb; the others SHALL update in place.

#### Scenario: A new athlete enters the bubble
- **WHEN** places through is 10, 26 athletes are on the board, and the chief judge locks the first run of an athlete not yet on the board, scoring enough for 9th
- **THEN** the athlete's row starts below 26th place and climbs one place at a time to 9th, with a callout showing their full name, "Run 1" and the run's score
- **AND** the athlete who was 10th, and so moves to 11th, is marked as pushed below the line

#### Scenario: Improving on a second run
- **WHEN** an athlete in 15th locks a second run that lifts their total to 4th
- **THEN** their row climbs from 15th to 4th, and the callout shows "Run 2" and that run's score

#### Scenario: A lock that doesn't move the athlete up
- **WHEN** the chief judge locks a run that leaves the athlete's total unchanged
- **THEN** the tower plays no climb

#### Scenario: Climb switched off
- **WHEN** "Climb on new scores" is off and the chief judge locks a run that moves an athlete from 15th to 4th
- **THEN** the tower redraws with the athlete in 4th and plays no climb

#### Scenario: Two locks in quick succession
- **WHEN** a run that moves its athlete up is locked while another athlete's climb is still playing
- **THEN** the second climb starts after the first has finished

#### Scenario: Two locks within a second
- **WHEN** the chief judge locks two runs that each move their athlete up, within one second of each other
- **THEN** only the athlete whose run was locked second climbs, and the other athlete appears in their new place

### Requirement: The leaderboard tower updates as runs become final
The tower SHALL update when a lock, did-not-start or unlock is broadcast for any athlete in its phase, without the operator reloading the page or re-showing the tower. Broadcasts that arrive within about a second of each other SHALL be handled with one reload of the phase's scores. The tower SHALL also reload the scores each time its connection for run broadcasts is re-established, so that a broadcast missed while it was disconnected is still caught. It SHALL NOT otherwise reload the scores on a timer.

#### Scenario: Run marked did-not-start
- **WHEN** the chief judge marks an athlete's run did-not-start while the tower is on air
- **THEN** the tower redraws with that run counting as zero, without a reload

#### Scenario: Run unlocked
- **WHEN** the chief judge unlocks a run that was on the tower
- **THEN** the tower redraws without that run's score, without a reload

#### Scenario: Several locks at once
- **WHEN** the chief judge locks three runs in the tower's phase within one second
- **THEN** the tower reloads the phase's scores once and redraws with all three

#### Scenario: Reconnecting after a missed lock
- **WHEN** the overlay's connection drops, a run is locked while it is down, and the connection comes back
- **THEN** the tower reloads the phase's scores and shows the locked run

#### Scenario: Nothing happening
- **WHEN** the tower is the only graphic on air, and no run in its phase is locked, unlocked or marked did-not-start for several minutes
- **THEN** the tower makes no requests for the phase's scores
