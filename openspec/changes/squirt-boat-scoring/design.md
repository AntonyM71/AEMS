# Design

## Context

See proposal.md for why. The pieces this builds on:

- A judge's run is one request: `POST /addUpdateAthleteScore/{heat}/{athlete}/{run}/{judge}`
  carries the judge's whole move and bonus list, and `_persist_athlete_score` deletes and
  rewrites it inside one transaction after a lock check and a stale-submission watermark
  (`runUpdates`). Anything new a judge records per run should ride in that request so it gets
  the same guarantees.
- `_score_judge_run` in `scoring_logic.py` groups scored moves by (move, direction), sums
  `move value + distinct bonuses` per group, and returns the sum and the highest group value.
  `_score_run` takes the mean across judges. The webapp mirrors this in
  `utils/scoringUtils.ts` for the scribe's live score and the chief judge's per-judge totals,
  so every scoring rule lands twice.
- A move's `direction` (`LR`, `FB`, `S`) already decides both how its card renders
  (`MoveCard.tsx` looks up `directionButtons[direction]`) and which value it scores
  (`fl_score` for F/L/S, `rb_score` for R/B). `S` is already a "kind" more than a direction.
- Bonuses are per-move rows on `availableBonuses` with their own `score`. The seed script
  turns each extra key on a move's JSON entry into one such row.
- The scribe computes nothing on the server between keystrokes; it submits on every local
  change and shows a client-side total.

## Goals / Non-Goals

**Goals:**
- Score an ICF squirt run correctly from the existing scribe, chief judge and results flows.
- Leave surface-boat scoring byte-for-byte unchanged: no new required fields, no migration
  that rewrites rows, a missing multiplier is 1.0.
- Keep the server and client scoring mirrors in step with the same test vectors.

**Non-Goals:**
- Enforcing bonus eligibility (Heli only on Clean/Super Clean). Judge discipline, as today.
- Squirt-specific results PDF or overlay layouts. Run scores arrive already multiplied.
- Fractional seconds, or a per-move "best N" other than two.
- The Appendix 8 progression formula.

## Decisions

### Timed moves are a fourth `direction`, `T`

A Mush needs a different card (hold button), a different stored datum (seconds), different
scoring (seconds × value, best two, no dedupe) and no R/B value. Every one of those already
hangs off `direction` for `S`, so `T` slots in beside it: `MoveCard` gets a `T` branch, the
scoring code gets a `T` branch, the builder's direction select gets a "Timed" option that
disables R/B exactly as "Single" does. The Pydantic `Literal` on scored move direction gains
`"T"`.

Alternative: a separate `kind` column on `availableMoves`. Cleaner in name, but it would be a
second axis that must always agree with `direction` (a timed move has no direction), and every
place that switches on direction would need a second switch. Rejected.

`fl_score` is the points per second (20 on the ICF sheet). `rb_score` is fixed at zero, as for
`S`.

### Seconds live on the scored move

`scoredMoves.seconds`, nullable integer, set only on `T` instances. The alternative of a
separate table keyed on the scored move id adds a join for a single integer. A scored move
already is "one instance of one move by one judge", which is exactly the grain of a Mush.

Whole seconds, rounded down from the hold. Appendix 4 says only "calculated in seconds"; the
rules body never mentions Mush and rounds nothing but the final run score. Rounding down is the
conservative reading and keeps the stepper an integer. If a chief judge rules otherwise it is a
one-line change in the scribe; the server stores whatever integer it is sent.

### Best two instances, as an exception to the dedupe

`_score_judge_run` currently builds `ids_by_move_and_direction` and scores one value per
group. For a `T` move the group's members are not duplicates but instances: each scores
`seconds × fl_score + its own distinct bonuses`, the values are sorted, and the top two are
appended to `move_totals`. The highest-scoring-move candidate is each instance's value. The
"two" is a module constant with a `ponytail:` note; nothing in the rules suggests it varies.

The client mirror (`calculateSingleJudgeRunScore`) gets the same branch. One shared JSON fixture
of judge inputs and expected outputs is checked by both `test_scoring_logic.py` and
`scoringUtils.spec.ts`, so the mirrors cannot drift on these cases.

### The multiplier is a per-judge-per-run row in its own table

`runMultipliers (heat_id, athlete_id, phase_id, run_number, judge_id) → multiplier`, written
in `_persist_athlete_score` alongside the move rewrite. A row is upserted when the request
carries a multiplier and deleted when it carries none, so a judge clearing back to 1.0 leaves
no stale row.

Alternatives:
- A column on `runUpdates`, which already has this exact key. It is the stale-submission
  watermark; piggybacking scoring data on it couples two concerns, and a watermark row's
  lifetime is not a scoring row's lifetime. Rejected for a few lines saved.
- Storing the depth as a scored move. A multiplier is not additive; every reader would need to
  special-case it out of the sum. Rejected.
- Chief-judge-only entry. Rule 10.6.3 applies the multiplier per IJCFR before averaging, and
  the recommended UX (each judge records, chief judge sees disagreement) needs per-judge
  values. Rejected.

Appendix 6 describes "a scale of 1.0, 1.1, 1.2 (...) to 2.0" and then defines six anchor
depths, so the multiplier is any tenth from 1.0 to 2.0 rather than only the six anchors. It is
stored as a numeric with one decimal place and validated as `round(m * 10)` in 10 to 20 with
`m * 10` within rounding error of an integer, so 1.55 is rejected and 1.5 is not.

The request model `AddUpdateScoredMovesRequest` gains `mystery_multiplier: float | None`
with that validation. Read-back `ScoredMovesAndBonusesResponse` (and so the socket broadcast)
gains `mystery_multipliers`, a map of judge id to value, because the chief judge screen merges
every judge's moves into one stream state and needs each judge's depth from it; `JudgeMoves`
and `JudgeScores` gain a single `mystery_multiplier` for the heat score table. Both the heat
and the phase score paths load the multipliers, since rankings read the phase path. The scoresheet's flag is not consulted
server-side: a multiplier is applied whenever one is stored.

### Multiply the judge's total, not the move values

`_score_judge_run` returns `score = round(sum(move_totals) × multiplier, 2)` and
`highest_scoring_move = max(move_totals)`, unmultiplied. Rule 10.6.3.b multiplies "this
result", the judge's sum, and the tie-break is "highest scoring move including bonuses", which
is a move's value, not a run's. Keeping the move unmultiplied also keeps the tie-break
comparable between judges who recorded different depths.

The per-judge total is rounded to two decimals because the chief judge screen shows it
directly: 45 × 1.4 is 62.99999999999999 in floating point, and the run mean's own rounding
does not help a number displayed before it is averaged. The client mirror rounds the same way.

### Scoresheet flag `uses_mystery_multiplier`

A boolean on `scoreSheet`, default false, exposed on the scoresheet CRUD schemas and set by a
checkbox in the builder. The scribe shows the depth control when the current athlete's sheet
has it on; the chief judge shows the depth column on the same condition.

Alternative: infer "squirt" from the presence of a `T` move. Works for the ICF sheet and
nothing else, and ties two unrelated rules together. Rejected.

Mystery Exit 1, 2 and 3 are "Left or Right / Back or Front" in Appendix 4. Rule 10.3.2 awards
a move once per direction per run, so four directions means up to four awards per level, which
one `LR` row (two directions) would cap at two. Each level is seeded as two rows, "Mystery Exit
N (L/R)" as `LR` and "Mystery Exit N (B/F)" as `FB`, instead of adding a four-way direction.
Split Wheel's "Left to Right or Right to Left" is two directions and stays one `LR` row; the
judges agree which button means which, and the row name carries no extra cost.

The seed file format is extended, not replaced: a data file may be the existing list of moves
or an object `{"uses_mystery_multiplier": true, "moves": [...]}`. Existing files are unchanged.

### Scribe UI

The approved mockup (session scratchpad, `squirt-scribe.html`) is the reference:

- Depth control: six segments under the score in the info bar, each showing the value and the
  Appendix 6 word ("1.6 / Chest"), with −0.1 and +0.1 nudge buttons either side for the values
  between anchors (a nudged value highlights no segment and shows its number). Lives in Redux beside `scoredMoves` so the existing
  submit-on-change effect in `Scribe.tsx` picks it up with no second effect; the hydration
  guard that stops a loaded run echoing back to the server covers it for free.
- Timed card: a `T` branch in `MoveCard` rendering a hold button. Pointer events with
  `setPointerCapture` so a finger drifting off the button keeps the hold; `pointerup` and
  `pointercancel` both end it. `Math.floor` of the elapsed seconds goes onto a new scored
  move with `seconds` set.
- Scored instance row: `ScoredMove` gets a seconds stepper (−/+, floor 0) and a "not counted"
  state for instances beyond the best two, computed by the same client scoring function.
- Removing a Mush: an accidental press leaves a 0 s (or short) instance, so every timed row
  keeps the existing remove control from `ScoredMove`, with its double-click guard and the
  bonus clean-up it already does. No separate undo or confirm path. Removal flows through the
  same submit-on-change effect, so the server's rewrite drops the instance; and because "not
  counted" is computed from the list, removing a counted instance promotes the next one.
- Live score: `CurrentScore` shows the multiplied total and, when a multiplier sheet is in use,
  the `sum × multiplier` line beneath it.

### Chief judge

`useJudgeScores` already builds a per-judge total from the socket stream; the stream payload
gains `mystery_multiplier`, the total is multiplied, and the per-judge box shows the depth
beside it on multiplier sheets.

## Risks / Trade-offs

- [Two scoring mirrors drift] → shared fixture file consumed by both test suites (see above).
- [A `T` move on a sheet whose judges use an old webapp build] → the old `MoveCard` has no
  `T` branch and would throw. All tablets at a venue run the same build from the venue server,
  and the squirt sheet is new, so this cannot meet existing data. No guard added.
- [Judge forgets to set the depth] → defaults to 1.0, and the chief judge sees every judge's
  depth, so a 1.0 beside two 1.6s is visible before the run is locked.
- [Hold button pressed by accident] → it adds an instance of 0 seconds worth 0; the row is
  visible and deletable like any scored move.
- [Multiplier arrives for a surface sheet] → applied. Nothing in the server knows the sheet's
  flag; the scribe never shows the control on such sheets, so this needs a hand-built request.
  Acceptable; the alternative is a per-request scoresheet lookup on the hot path.
- [Migration on a live venue database] → three additive statements (nullable column, boolean
  with default, new table). No data rewrite; rollback is the reverse.

## Readings to confirm with a chief judge

The rules do not settle these. Each is implemented as below; confirm before the first squirt
event, and if a chief judge rules differently, each is a contained change.

- **Depth per judge.** Rule 10.6.3.b speaks of "the deepest mystery move level of the run",
  which reads as one fact per run. Recording it per judge follows the order of 10.6.3 (each
  judge's sum, multiplied, then averaged), but when judges disagree on depth
  `mean(sᵢ × mᵢ)` differs from `m × mean(sᵢ)`. The chief judge screen shows every judge's depth
  so disagreement is visible before a run is locked.
- **Mush multiplied.** Appendix 4 says Mush's best two "count for technical score", and
  "technical score" is not defined in the rules text. Mush is a basic move in the 10.6.3.a sum,
  so it is multiplied with everything else.
- **Highest move unmultiplied.** See the decision above; the tie-break text says "including
  bonuses" and nothing about the multiplier.
- **Third-highest run in semi-finals.** Appendix 8 applies the 3rd-run tie-break to
  non-attainable features only, and squirt has no such classification. The existing run-count
  rule applies it to every 3-run phase, so squirt semis use it.
- **Held time rounded down.** Appendix 4 says only "calculated in seconds".

## Out of scope for this change

The Timer's end-of-run warning buzz is fixed at 10 s before the end (`end_warning_buzz_time` in
`Timer/src/timer.py`), where Appendix 7B B.5 and rules 5.2.5 want 15 s for squirt. That is a
mode-dependent offset in a different service and capability (`timer-operation`), so it is
tracked as a separate follow-up rather than widening this change.

## Review follow-ups

A review of the first implementation found six behaviours the specs did not pin down. Each is now
a requirement; these are the design choices behind them.

### A moved athlete's depths travel with their scores

`runMultipliers` carries the same key as the scores (heat, athlete, phase, run, judge), so
`_move_athlete_scores` re-points those rows on the preserving branch and deletes them on the
discarding branch, in the same transaction. The occupancy check counts a destination row in
`runMultipliers` as occupied: re-pointing onto an existing key would otherwise violate the primary
key and fail the whole move. This builds on `preserve-scores-on-athlete-move`, which defines when
scores are preserved; its change should be archived first, and the `competition-management` delta
here is written as ADDED so it does not depend on that ordering. The watermark rows in `runUpdates`
are not moved today either; that is a pre-existing gap and stays out of scope.

### The scoresheet flag gates depths on the server

Heat scores, phase scores and the read-back all load depths through one query that joins
`runMultipliers` to the phase's scoresheet and keeps rows only where `uses_mystery_multiplier` is
true. One source of truth means the scribe, chief judge, PDFs and broadcast cannot disagree, and
turning the flag off and on again loses nothing because rows are never deleted by it. The
alternative, having the scribe stop sending a depth when the flag is off, leaves depths that are
already stored inflating scores.

### Timed is a property of the scoresheet move

`_score_judge_run` already holds the available move, so it checks `move_data.direction == "T"`
instead of the submitted direction, matching the client's `isTimedMove`. A mismatched submission
now scores the same on the server and the client. Validating submitted directions against every
move's directions more broadly is separate, and ordinary moves already trust the client's
direction.

### A hold is cancelled, not completed, when it stops being valid

The hold card cancels on a run lock, on a paddler or run change, on unmount and on
`lostpointercapture`, clearing its timer and start time without recording. A disabled button may
never receive `pointerup`, so cancelling cannot rely on the release handler. A hold under one
second still adds a 0 s instance: it is visible, correctable and removable, and dropping it would
hide a real short submersion from the scribe.

### The builder never sends a setting it has not loaded

The save request carries `uses_mystery_multiplier` only once the scoresheet query has succeeded.
The server already treats an omitted field as "leave it alone", and the checkbox stays disabled
until the setting is known.

### Seconds are capped at one run, and the depth control waits for loading

A timed instance carries at most 60 seconds, the length of a squirt run. A stuck hold or a bad
client can otherwise record hundreds of seconds, which would silently inflate a score. The
server rejects more with a 422, the seconds stepper stops at 60 and a hold records at most 60,
so the scribe screen never offers a value the server refuses. The depth control is disabled
while the paddler's recorded run is loading: the submit effect already refuses to send during a
load, so a tap made then was dropped without any sign, and the loaded value then replaced it.

### Results show the multiplied score only

Heat and phase results and the PDFs print the run score, which is already multiplied, and do not
show each judge's depth. The depth is visible to scribes and the chief judge during the run.
Showing it in the results would be a separate change.

### Accepted limits

These were checked and are left as they are: a depth recorded for a judge slot beyond the
configured judges is counted by the server but not shown by the chief judge, which lists only the
configured slots; the heat score path keys depths without the phase, relying on one phase per
athlete per heat as the rest of the heat path does; two tablets on one judge number overwrite
each other as a whole payload, depth included; a hold in progress is lost on a page reload; the
chief judge's average and the server's can differ by a cent only at exactly representable ties,
which needs about eight judges; and best-two applies per timed move, which matters only if a
sheet ever carries two.

### Cleanups with no behaviour change

Scribe hydration uses `convertListToScoredMovesType` instead of its own copy, and the scoresheet
flag lookup in `InfoBar` and `JudgeCard` becomes one shared hook. The extra scoring pass for the
unmultiplied sum runs only when the scoresheet uses the multiplier. A map for `isTimedMove` was
considered and declined: it replaces a lookup over a few dozen moves with more code and no
measurable gain.

## Migration Plan

One Alembic revision: add `scoredMoves.seconds` (nullable int), add
`scoreSheet.uses_mystery_multiplier` (bool, server default false), create `runMultipliers`
with a composite primary key on (heat, athlete, phase, run, judge) and foreign keys matching
`runUpdates`. Run `alembic upgrade head`, then the seed script adds the squirt sheet on next
start. Downgrade drops the table and the two columns.
