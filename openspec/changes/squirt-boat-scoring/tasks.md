# Tasks

Groups 1 to 3 are the server, each landing its own tests. Group 4 regenerates the API client
and is the hinge to the webapp in groups 5 to 7. Group 8 is the seeded sheet. Group 9 is the
stack-level check. The Timer's 15 s squirt warning is deliberately not here (see the workflow
follow-up). Server scoring (group 2) and the client mirror (group 5) share one fixture
file written in 2.1 so the two cannot drift.

## 1. Schema and migration

- [x] 1.1 Add `seconds` (nullable int) to `ScoredMoves`, `uses_mystery_multiplier` (bool,
      default false) to `ScoreSheet`, and a `RunMultiplier` model on table `runMultipliers`
      keyed like `RunUpdate` with a `multiplier` numeric column, in `Server/db/models.py`.
      Verify with `alembic revision --autogenerate` producing exactly those three changes
- [x] 1.2 Write the Alembic revision (nullable column, boolean with server default, new table
      with FKs matching `runUpdates`) and verify `alembic upgrade head` then `alembic downgrade -1`
      then `upgrade head` all succeed against the dev database
- [x] 1.3 Add `uses_mystery_multiplier` to `ScoreSheetCreate`/`ScoreSheetResponse` in
      `app/crud/schemas.py` and `seconds: int | None` to `PydanticScoredMoves` and
      `PydanticScoredMovesResponse`, widening the direction `Literal` to include `"T"`. Verify
      `app/crud/tests/test_scoresheet.py` gains a case that creates a sheet with the flag on and
      reads it back on, and that the existing create-without-flag case reads back off

- [x] 1.4 Let the scoresheet save endpoint carry what the builder spec needs: accept the
      timed direction `T` on `PydanticAvailableMoves` in `app/scoresheetEndpoints.py` (the same
      model validates a sheet's moves when heat and phase scores are computed, so without it a
      timed move makes those endpoints fail validation), and accept an optional
      `uses_mystery_multiplier` on `AddUpdateScoresheetRequest`, written to the scoresheet in
      the same transaction. Verify tests in `test_scoresheet_endpoints.py` save a timed move
      with the flag on and assert the stored direction and the flag update, and that omitting
      the flag leaves the scoresheet untouched

## 2. Run scoring

- [x] 2.1 Write `Server/app/scoring/tests/fixtures/squirt_scoring_cases.json`: a list of cases,
      each with available moves (incl. one `T` move at 20/s), available bonuses, one judge's
      scored moves (with `seconds` on `T` instances), scored bonuses, a multiplier or null, and
      the expected `score` and `highest_scoring_move`. Cover: the Appendix 5 example (Super
      Clean Heli Split Wheel = 200); 345 × 1.6 = 552 with highest move 200; 45 × 1.4 = 63.00
      (a float-rounding case) and 100 × 1.5 = 150; three Mush instances
      4/2/1 s counting 120; a bonus on a Mush instance counted before best-two; a 0 s instance;
      no multiplier = 1.0. Verify the file parses and each case's expected score is derived by
      hand in a comment-free `note` field
- [x] 2.2 In `scoring_logic.py`, add the `T` branch to `_score_judge_run`: each instance scores
      `seconds × fl_score + distinct bonuses`, the top `TIMED_INSTANCES_COUNTED = 2` are appended
      to `move_totals` (with a `ponytail:` note that the two is from Appendix 4 and not
      configurable). Verify the Mush cases in 2.1 pass via a parametrised test in
      `test_scoring_logic.py` that loads the fixture
- [x] 2.3 Add `mystery_multiplier: float = 1.0` to `JudgeMoves` and `JudgeScores`; multiply the
      judge's sum by it and round to two decimals in `_score_judge_run` while leaving
      `highest_scoring_move` unmultiplied.
      Verify the multiplier cases in 2.1 pass and the existing `test_scoring_logic.py` and
      `test_scoring_edge_cases.py` suites are unchanged and green
- [x] 2.4 Thread multipliers into `organise_moves_by_athlete_run_judge` (a dict keyed on
      athlete, run, judge) and through `calculate_heat_scores` so `_score_run`'s mean uses
      multiplied judge totals. Verify a new test with two judges at 1.2 and 2.0 on moves worth
      100 in a two-judge phase yields a run score of 160 and that each `JudgeScores` entry
      carries its multiplier

## 3. Submission and read-back

- [x] 3.1 Add `mystery_multiplier: float | None = None` to `AddUpdateScoredMovesRequest` with
      a validator accepting only whole tenths from 1.0 to 2.0. Verify tests in
      `test_customScoringEndpoints.py` post 1.5 and succeed, and post 1.55, 0.9 and 2.1 and
      get a 422 each with the stored moves untouched
- [x] 3.2 In `_persist_athlete_score`, after the move rewrite and inside the same transaction,
      upsert the judge's `RunMultiplier` row when the request carries a value and delete it when
      it carries none. Verify tests that: a submitted 1.8 reads back as 1.8; a second submission
      with none removes the row; a submission to a locked run leaves the multiplier unchanged
      (reusing the existing locked-run test shape)
- [x] 3.3 Add `mystery_multipliers` (a map of judge id to value, empty when none) to
      `ScoredMovesAndBonusesResponse` so `get_athlete_moves_and_bonuses` (and therefore the
      socket broadcast built from it) returns each judge's stored value. A map rather than one
      value because the chief judge screen merges every judge's moves into one stream state. Verify the read-back test in 3.2
      asserts on the response body field and the socket test in `test_customScoringEndpoints.py`
      sees the field in the broadcast payload
- [x] 3.4 Load `RunMultiplier` rows in `calculate_heat_scores_response` and in
      `calculate_phase_scores` (rankings, results and PDFs read the phase path) and pass them
      into 2.4. `_load_scored_moves` also selects `seconds`, without which timed moves score 0.
      Verify an endpoint-level test posts two judges with different depths and reads
      `getHeatScores` back with the multiplied mean and per-judge multipliers
- [x] 3.5 Run `uv run ruff check .` and `uv run python -m pytest` in `Server/` and verify both
      are clean

## 4. API contract

- [x] 4.1 Run `./buildApi.sh` from the repo root and verify `Common/openapi.json` and
      `Webapp/src/redux/services/aemsApi.ts` carry `seconds`, `mystery_multiplier`,
      `uses_mystery_multiplier` and the `"T"` direction, with `npm run tsc` clean in `Webapp/`

## 5. Client scoring mirror

- [x] 5.1 Add `"T"` to `AvailableMoveDirections` and `directionType` and `seconds?: number` to
      `scoredMovesType` in `roles/scribe/Interfaces.ts`. Verify `npm run tsc` is clean
- [x] 5.2 Add the timed branch (seconds × `fl_score` + bonuses per instance, best two) and a
      `multiplier` parameter (default 1, applied to the sum only) to
      `calculateSingleJudgeRunScore` in `utils/scoringUtils.ts`, returning which scored-move ids
      are counted so the UI can mark the rest. Verify `scoringUtils.spec.ts` loads the fixture
      from 2.1 and every case matches the server's expected values

## 6. Scribe screen

- [x] 6.1 Add `mysteryMultiplier` to the scoring Redux slice beside `scoredMoves` with a
      reducer, a selector, and inclusion in the existing reset/hydrate actions. Verify a slice
      test shows it defaults to 1 and is set by the hydrate action
- [x] 6.2 Send `mystery_multiplier` in the submit effect in `Scribe.tsx` (null when 1.0 on a
      sheet without the flag), and hydrate it from the read-back in the load effect under the
      existing `skipSubmitForHydration` guard. Verify a `Scribe.test.tsx` case with MSW asserts
      the posted body carries the selected depth, and that loading a run with 1.6 does not post
- [x] 6.3 Add a `DepthSelector` in the info bar rendered only when the athlete's scoresheet has
      `uses_mystery_multiplier`: six segments showing value and Appendix 6 word, aria-pressed on
      the selected one, −0.1 and +0.1 nudge buttons disabled at 1.0 and 2.0, and the whole
      control disabled when the run is locked. Verify an `InfoBar.test.tsx` case shows the
      control on a flagged sheet, hides it otherwise, tapping 1.6 updates the store, and
      nudging 1.4 up gives 1.5 with no segment pressed
- [x] 6.4 Add the `T` branch to `MoveCard.tsx`: a hold button using pointer events with
      `setPointerCapture`, a live tenths-of-a-second readout while held, and on `pointerup` or
      `pointercancel` a new scored move with `seconds = Math.floor(elapsed)`. Verify a
      `MoveCard` test fires pointerdown, advances fake timers 3800 ms, fires pointerup, and asserts
      a scored move with `seconds: 3` is in the store; and that `pointercancel` also ends the hold
- [x] 6.5 In `InfoBar/ScoredMove.tsx`, for a `T` instance show the seconds with −/+ controls
      (floor 0), the instance's points, and a "not counted" marker when its id is not in the
      counted set from 5.2. Verify a test with three instances 4/2/1 s marks only the 1 s one,
      and that tapping + on the 3 s instance changes it to 4 s and re-submits
- [x] 6.6 Make every timed instance removable with the existing double-click remove control
      (single click warns, double click removes the instance and its bonuses, disabled on a
      locked run) and re-submit the list. Verify a test with instances of 4, 2 and 1 s removes
      the 4 s one by double-click, asserts a single click does not, asserts the remaining two
      are both counted, and asserts the posted body no longer contains the removed instance
- [x] 6.7 Extend `CurrentScore` to show the multiplied total and, on flagged sheets, the
      "sum × multiplier" line. Verify an `InfoBar.test.tsx` case with moves worth 345 and depth
      1.6 shows "552.00" and "345 × 1.6"
- [x] 6.8 Run `npm run precommit` in `Webapp/` and verify it is clean

## 7. Chief judge and scoresheet builder

- [x] 7.1 In `chiefJudge.tsx`, read `mystery_multiplier` from the stream payload, pass it to
      `calculateSingleJudgeRunScore`, and show the depth beside each judge's total when the sheet
      is flagged. Verify a chief judge test streams two judges at 1.4 and 1.8 and shows both depths
      with multiplied totals
- [x] 7.2 In `ScoresheetBuilder/EditMove.tsx` and `AddMove.tsx`, add a "Timed" option that
      zeroes and disables R/B like "Single" and relabels F/L as "per second". Verify the builder
      test switches a move to Timed and asserts the R/B field is disabled and zero
- [x] 7.3 Add a "Uses mystery multiplier" checkbox to the scoresheet header in the builder,
      saved with the scoresheet. Verify a builder test toggles it and asserts the PATCH body via MSW

## 8. Seeded squirt scoresheet

- [x] 8.1 Extend `SeedMoveData.Direction` to include `"T"` and let `seed_scoresheet` accept
      either a list of moves or `{"uses_mystery_multiplier": bool, "moves": [...]}`, setting the
      flag on the sheet. Add `"heli"` to `BONUS_ORDER`. Verify `scripts/tests/test_seed_scoresheets.py`
      seeds both shapes and reads the flag back
- [x] 8.2 Write `Server/data/icf_squirt_2026.json` from Appendices 4 and 5: every move with its
      value, `S` for one-direction moves and Trophies, `FB` for Stall and Loop, `LR` otherwise,
      Mystery/Mush as `T` at 20, and each Mystery Exit level as two rows, "Mystery Exit N
      (L/R)" as `LR` and "Mystery Exit N (B/F)" as `FB`, at 20, 40 and 90; Clean/SuperClean/Heli
      keys on every move, each equal to the move's value where Appendix 5B has an X and 0 where
      it does not (Screwing Around: Clean only, Spin: Clean and Super Clean, Heli 0), matching the
      surface sheets' zero-means-unavailable convention. Verify a seed test asserts the Split
      Wheel, Spin, Screwing Around, Bow Pirouette and Mystery Exit scenarios from the
      scoresheet-builder delta and that the sheet is flagged
- [x] 8.3 Verify `python -m scripts.seed_scoresheets` on a fresh database creates the squirt
      sheet and a second run leaves it unchanged

## 9. End to end

- [x] 9.1 Add `e2e/tests/squirtRun.spec.ts`: create a phase on the seeded squirt sheet, score a
      Split Wheel with all three bonuses, hold Mush twice via the UI, pick "Chest" (1.6), read
      `getHeatScores` and assert the run score equals the hand-computed multiplied value and
      the stored multiplier is 1.6. Verify it passes against the running stack
- [x] 9.2 Run the existing `scoreSubmission.spec.ts` and `eventHappyPath.spec.ts` and verify a
      surface-sheet run scores exactly as before

## 10. Review follow-ups (behaviour fixes)

Found in review and captured as requirements in the deltas. Server first (10.1 to 10.4), then the
webapp (10.5 to 10.8), then the cleanups that change no behaviour (10.9). Bracketed IDs refer to
the journey matrix in group 11. Do 10.1 to 10.9 before group 11, so the journey tests assert the
final behaviour.

- [x] 10.1 Make a moved athlete's depths follow their scores [E1, E2]. In
      `_move_athlete_scores` (`Server/app/crud/athleteheat.py`) re-point `runMultipliers` rows
      from the source heat and phase to the destination on the preserving branch and delete them
      on the discarding branch, filtered on heat, phase and athlete; count a destination
      `runMultipliers` row as occupied in `_destination_is_occupied`. Verify `moveAthlete.spec.ts`
      cases: a 10-point run at depth 1.6 still scores 16 after a same-scoresheet move and nothing
      remains against the old heat; a discarding move leaves no `runMultipliers` row and moving
      the athlete back brings no depth back; a destination holding only a depth is left unchanged
      and the move succeeds
- [x] 10.2 Gate depths on the scoresheet flag [B8, E6]. Replace `_load_multipliers` and the
      read-back's multiplier query with one query joining `runMultipliers` to the phase's
      scoresheet and keeping rows where `uses_mystery_multiplier` is true, used by the heat score,
      phase score and read-back paths. Verify an e2e case: record a depth of 1.4, turn the flag
      off through `addUpdateScoresheet`, and the heat and phase scores use 1.0 and the read-back
      carries no depth; turn it on again and the original score returns; a depth submitted for an
      unflagged sheet is accepted but never applied
- [x] 10.3 Decide timed by the scoresheet move [A10]. In `_score_judge_run` branch on
      `move_data.direction == "T"` instead of the submitted direction. Verify two new cases in the
      shared fixture, asserted by both `test_scoring_logic.py` and `scoringUtils.spec.ts`: the
      timed Mush submitted with direction L and 3 seconds scores 60, and a 30-point left/right
      move submitted with 30 seconds scores 30
- [x] 10.4 Cap a timed instance at 60 seconds on the server [A11]. Add `le=60` to `seconds` on
      `PydanticScoredMoves`. Verify tests in `test_customScoringEndpoints.py`: 60 is accepted,
      61 returns 422 with the stored moves and depth unchanged, and the e2e API test posts 61 and
      gets 422
- [x] 10.5 Cancel a hold that can no longer be valid, and cap it at 60 seconds [C8, C10, A11]. In
      `TimedMoveCard` clear the timer and start time without recording when `isRunLocked` becomes
      true, when the selected paddler or run changes, on unmount and on `onLostPointerCapture`;
      record `Math.min(60, seconds)` on a normal release; stop the seconds stepper's add control
      at 60. Verify `MoveCard.test.tsx` and `ScoredMove` cases: locking mid-hold adds no instance
      and a hold after unlocking counts from its own press; changing the paddler mid-hold adds
      nothing to the new paddler's run; a lost pointer capture adds nothing; a 0.6 second hold
      adds an instance of 0 seconds; a 75 second hold records 60; the add control is disabled at
      60
- [x] 10.6 Disable the depth control while the run is loading [C5]. In `InfoBar.tsx` pass
      `isFetchingScoredMoves` into `DepthSelector` as disabled. Verify an `InfoBar.test.tsx` case
      that renders with `isFetchingScoredMoves` true and asserts every depth button and nudge is
      disabled, and enabled once loading ends
- [x] 10.7 Send the multiplier setting from the builder only once it has loaded [F2]. In
      `ScoresheetBuilder.tsx` omit `uses_mystery_multiplier` from the save request unless the
      scoresheet query has succeeded, and disable the checkbox until then. Verify a
      `ScoresheetBuilder.test.tsx` case that delays the scoresheet response, saves, and asserts the
      request body has no `uses_mystery_multiplier`, and one where the query fails
- [x] 10.8 Regenerate the API client if any request or response schema changed in 10.1 to 10.4:
      run `./buildApi.sh` and verify `npm run tsc` is clean (skip, and say so, when nothing
      changed)
- [x] 10.9 Remove the duplication that changes no behaviour: replace `Scribe.tsx`'s hand-written
      hydration mapping with `convertListToScoredMovesType`; add one `useUsesMysteryMultiplier`
      hook used by `InfoBar` and `JudgeCard`; compute the unmultiplied sum in `JudgeCard` only
      when the scoresheet uses the multiplier. Verify the existing scribe, chief judge and
      builder suites pass unchanged and `eslint` reports nothing new on the touched files

## 11. Journey tests (no behaviour change)

Each task adds tests for hypotheses the matrix rated amber, so the mystery logic is asserted
rather than assumed. A task that finds the code wrong stops and reports it before changing
behaviour.

- [x] 11.1 Scoring unit cases [A6 to A9, A12]. In `test_scoring_logic.py` and
      `test_scoring_edge_cases.py`, and in the shared fixture where both sides apply: two athletes
      tied on total score with different depths are ranked by their unmultiplied highest move; of
      two judges only one recorded a depth, so the run is the mean of 16 and 10; three judges
      configured and one scored 10 at 1.6, so the run is 5.33; a did-not-start run with a stored
      depth scores 0; Mystery Exit 2 in both its left/right and front/back forms both count. Verify
      all pass on server and client
- [x] 11.2 Persistence journeys [B4, B5]. Add e2e cases: a depth submitted with an empty move
      list is stored, returned on read-back and does not change any score; two concurrent
      submissions for one judge's run with different depths end with the newer one's depth, never
      a mix. Verify both pass against the running stack
- [x] 11.3 Mixed heat [B10, C16]. Add an e2e case with a surface athlete and a squirt athlete in
      one heat and judges scoring both: the squirt athlete's run is multiplied, the surface
      athlete's is not, and a depth recorded for the surface athlete has no effect. Add a
      `Scribe.test.tsx` case that moves from the squirt athlete to the surface athlete and asserts
      the depth control disappears and the posted body carries no depth. Verify both pass
- [x] 11.4 Scribe journeys [C4, C11, C18]. In `Scribe.test.tsx`: moving between two athletes with
      recorded depths of 1.2 and 1.8 shows each one's own depth and never posts the other's; a
      failed submission keeps the chosen depth on screen and the next successful submission
      carries it. In `MoveCard.test.tsx`: holding Space for 2 seconds and releasing it adds a 2
      second instance, and a key repeat does not restart the hold. Verify all pass
- [x] 11.5 Chief judge and broadcast [D3, D5]. In `chiefJudge.test.tsx`: opening the screen on a
      run where judges 1 and 2 already have depths 1.4 and 1.8 (loaded, not streamed) shows both
      depths and the multiplied totals. Add a test for `LiveRunScore` that a judge's streamed
      moves with a depth produce the multiplied total in the overlay. Verify both pass
- [x] 11.6 Results and upload [D7, F3]. In `test_pdfEndpoints.py` follow the existing pattern to
      assert the phase results PDF prints the multiplied run score for a squirt run. In
      `test_upload_endpoint.py` or `e2e/tests` assert that creating a competition from an upload
      with the `icf_squirt_2026` scoresheet gives every phase that scoresheet's id. Verify both pass
- [x] 11.7 Real-device and layout check [C17, C19]. On a physical tablet (or, if none is
      available, record that and use touch emulation) hold the Mush button for about 3 seconds,
      slide the finger off it and release, pick a depth, and score a full run; capture the scribe
      screen at 768 wide in portrait and in dark mode. Verify by recording the result of each step
      and attaching the screenshots to the change or noting what could not be checked
- [x] 11.8 Final gate. Run `uv run ruff check .` and `uv run python -m pytest` in `Server/`,
      `npm run tsc` and the full `npx jest` in `Webapp/`, the squirt, move-athlete and score
      submission e2e specs against a stack set up as the `e2e-devcontainer-setup` memory
      describes, and `openspec validate squirt-boat-scoring --strict`; verify all pass

## Workflow follow-up

- Open a GitHub issue for squirt scoring linking this change, since none exists.
- Open a separate change for the Timer's end-of-run warning buzz: 15 s before the end in
  squirt mode (Appendix 7B B.5), 10 s in float mode, against `timer-operation`.
- Before the first squirt event, confirm the five readings under "Readings to confirm with a
  chief judge" in design.md and record the rulings there.
- Archive the change after review and merge; `openspec archive` folds the three deltas into
  `openspec/specs/`.
