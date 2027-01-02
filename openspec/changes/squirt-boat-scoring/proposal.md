# Proposal

## Why

AEMS scores surface-boat freestyle only. ICF squirt-boat events run on the same competition
structure, heats, phases, judges and the 60 s Timer mode that already exists, but score a run
differently in three ways the system cannot express: each judge's sum is multiplied by a mystery
depth multiplier before judges are averaged (ICF rule 10.6.3.b, Appendix 6), the Mystery/Mush
move is worth 20 points per second submerged with the best two counting (Appendix 4), and every
squirt bonus adds the move's own base value rather than a fixed amount (Appendix 5). Today a
squirt event has to be scored on paper beside an AEMS surface event.

Checked against the 2026 appendices and the 2022 competition rules, everything else squirt
needs already works: the run-count-based phase formats, the three-judge mean, the tie-break
ladder, the once-per-direction move rule, and per-move bonus rows whose value can be set to the
move's base value. The seeded ICF 2026 surface sheet was checked move by move against
Appendices 1 to 3 and needs no change. No GitHub issue covers this; it was found by review.

## What Changes

- **Mystery multiplier.** A judge records the deepest submersion of a run as a depth from 1.0
  to 2.0 in tenths, with the six Appendix 6 depths labelled. The server multiplies that
  judge's move and bonus total by it before the judges' mean, and reports it beside the
  judge's score. A run with no recorded depth scores as 1.0, so surface-boat runs are
  unaffected.
- **Timed moves.** A scoresheet move can be marked *timed* instead of having a direction. A
  scored timed move carries whole seconds; it is worth seconds × its point value, each instance
  counts separately, and only the two highest instances count toward the run. On the scribe
  screen a timed move is scored by holding a button for as long as the paddler is under; the
  recorded seconds can be corrected afterwards and an accidental instance can be removed.
- **A scoresheet declares whether it uses the mystery multiplier.** The scribe screen shows
  the depth control only for scoresheets that do, and the scoresheet builder lets an operator
  set the flag and the timed move kind.
- **A seeded ICF 2026 squirt scoresheet** with every move from Appendix 4 and the Clean,
  Super Clean and Heli bonuses, each worth the move's base value where Appendix 5 allows it and zero where it does not. Mystery
  Exit 1, 2 and 3 are "Left or Right / Back or Front" in Appendix 4, four directions the move
  model cannot hold on one row, so each is seeded as two rows (L/R and B/F) to keep the
  once-per-direction rule exact.
- **Chief judge visibility.** The chief judge screen shows each judge's recorded depth next to
  that judge's score, so disagreement between judges is visible before a run is locked.
- Five readings the rules leave open (per-judge rather than per-run depth, the highest-scoring
  move taken unmultiplied, Mush points multiplied with everything else, the 3rd-run tie-break
  in squirt semi-finals, and the held time rounded down) are recorded in design.md as
  decisions to confirm with a chief judge before the first squirt event.

Nothing changes for an existing scoresheet: the new submission fields are optional, a missing
depth means 1.0, and no existing move is timed.

## Capabilities

### New Capabilities

None. Squirt scoring is a set of rules applied by the existing scoring, judging and scoresheet
capabilities, not a separate system.

### Modified Capabilities

- `competition-management`: a moved athlete's recorded mystery depths follow their scores, and
  a depth already at the destination blocks carrying scores into it.
- `scoring`: adds requirements for the per-judge mystery multiplier applied before the judges'
  mean, for a stored depth applying only on a scoresheet that uses the multiplier, for a move
  being timed by its scoresheet definition rather than the submitted direction, for timed moves scored as seconds × value with the best two instances counting (an
  exception to the once-per-direction rule), and for the highest-scoring-move tie-break being
  taken before the multiplier.
- `judging-workflow`: adds requirements for the scribe's depth control on multiplier
  scoresheets, hold-to-time scoring of a timed move with editable seconds, the live score
  showing the multiplied total, the depth submitting with the judge's moves, and the chief judge
  screen showing each judge's depth. Modifies "A scribe records moves for the current
  athlete's run" to cover a timed move's control.
- `scoresheet-builder`: modifies "A move defines a name, direction, and point values" to add
  the timed move kind, and adds a requirement that a scoresheet declares whether it uses the
  mystery multiplier. Modifies "Default scoresheets are available without manual setup" to
  include the ICF 2026 squirt sheet.

## Impact

- **Server**: `app/scoring/scoring_logic.py` (run score, timed moves, multiplier),
  `app/scoring/customScoringEndpoints.py` (submission and read-back carry the depth and
  seconds), `db/models.py` plus one Alembic migration (nullable seconds on scored moves, a
  per-judge-per-run multiplier table, a boolean on the scoresheet), `app/crud/schemas.py`,
  `scripts/seed_scoresheets.py` and a new `data/icf_squirt_2026.json`.
- **Webapp**: `utils/scoringUtils.ts` (the client mirror of the run score), the scribe screen
  (`roles/scribe/`), the chief judge screen, `ScoresheetBuilder/`, and the scoring Redux slice.
- **API contract**: request and response schemas gain optional fields, so `buildApi.sh` must
  run again and regenerate `Common/openapi.json` and `aemsApi.ts`.
- **Database**: one additive migration. Existing rows are untouched.
- **PDFs, broadcast**: no change. They read run scores that arrive already multiplied.
- **Timer**: not changed here. It already has a 60 s squirt mode, but its end-of-run warning
  buzz is fixed at 10 s before the end, and Appendix 7B B.5 wants 15 s for squirt. That is a
  one-line, mode-dependent offset in the Timer and belongs to the `timer-operation`
  capability, so it is a separate change (see tasks.md, workflow follow-up).
- **Moving athletes**: `app/crud/athleteheat.py` re-points or deletes depths with the scores.
- **Out of scope**: enforcing that Heli is only scored on a Clean or Super Clean move (judge
  discipline, as Clean plus Super Clean already is on surface sheets), the Appendix 8
  progression formula, and squirt-specific PDF or overlay layouts.
