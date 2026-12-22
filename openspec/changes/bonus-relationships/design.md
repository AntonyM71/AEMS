# Design

## Context

- Bonuses are per-move rows in `availableBonuses` (`sheet_id`, `move_id`, `name`, `score`). The builder presents them as per-name columns shared by every move (see the "bonus type" requirement in `scoresheet-builder`), and the seed script creates one row per extra key on a move.
- The scribe toggles chips in `ScoredMove.tsx` through `updateScoredMoveBonuses`; scores are summed by the server and by `scoringUtils.ts` over whatever bonuses are scored, so scoring maths needs no change.
- `POST /addUpdateScoresheet/{id}` takes the whole moves and bonuses lists and upserts, with 409s for edits to scored items.
- `docs/formal-models/scoring-ranking.als` models scoring and ranking, including `BonusDef` and `ScoredBonus`.

## Goals / Non-Goals

**Goals:** relationships are data on the scoresheet; the scribe applies them with no names or score thresholds in code; invalid sets cannot be saved.

**Non-Goals:** server-side enforcement of includes (an included bonus may be removed on its own, so a submission with Huge and no Air is valid); head judge or arena UI changes; auto-removing an included bonus when its superset is removed.

## Decisions

**1. Store relationships by bonus name per scoresheet, in their own table.** `bonusRelationships(id, sheet_id FK, kind 'includes'|'excludes', bonus_name, related_bonus_name)` with a unique constraint on the four columns. Alternatives: `includes_bonus_id` / `excludes_bonus_id` columns on `availableBonuses` would repeat the same relationship on every move and need a per-move rewrite whenever the builder edits it; a per-name table matches how operators think (a bonus type column). Names are stable keys because bonus types are only added or deleted, never renamed. A third option, a `bonusTypes` table (id, sheet, name, display order) referenced by `availableBonuses` and by relationships through real foreign keys, gives referential integrity and renames, but means regrouping existing rows, the seed script, `addUpdateScoresheet` and the builder's name-keyed state. That is deferred to its own change, to be made when bonus type renaming is wanted; the relationship table is small enough to re-key then.

**2. `excludes` is stored once and read as symmetric.** The API and builder normalise a pair to one row; the scribe treats it as both directions. `includes` is directional.

**3. Validation lives in one server function** run inside the `addUpdateScoresheet` transaction before any write: names exist among the sheet's bonuses, no self-pair, includes graph acyclic (depth-first search), and no excluded pair inside any bonus's include closure (the bonus plus everything it transitively includes). The `409`/`422` response applies nothing, matching the existing rejection style. The relationships ride in the existing request (`relationships: list`), and a new `GET /scoresheet/{id}/relationships` returns them (the generated client gives RTK Query hooks via `buildApi.sh`). Scribe and builder both read it.

**4. The scribe rule is one pure function** `applyBonusRelationships(tapped, moveBonuses, scoredOnMove, relationships)` returning the new scored set, unit tested without React. Steps: add the tapped bonus; add its transitive includes that the move offers, with `score > 0` and not already scored; remove scored bonuses excluded by anything in the added set. The `score > 0` condition is the existing "zero-score chip is disabled" rule, not a special case, so Space Godzilla (Air 0) needs no exception. Because validation forbids contradictions, an added include never conflicts with the tapped bonus; if it conflicts with a bonus already scored, the exclusion removes that older bonus.

**5. Builder UI** adds a "Bonus relationships" panel below the column header: one row per bonus type with multi-select "Includes" and "Excludes" dropdowns whose options are the other bonus types, each label followed by an info icon with an MUI `Tooltip` card. Excludes edits write both directions in UI state and are normalised on save. State follows the builder's existing local-then-"Update Scoresheet" pattern, so the unsaved-changes warning covers it. Deleting a bonus type filters its relationships.

**6. Seeding and backfill.** `Server/data/icf_*.json` files already allow an object form with `moves`; they gain an optional `bonus_relationships` (`{"includes": [["Huge","Air"]], "excludes": [["Clean","SuperClean"]]}`) that `seed_scoresheet` writes. Seeding skips existing scoresheets, so an Alembic migration creates the table and inserts the same pairs for every scoresheet that has all the named bonuses. The migration is the only place that matches names, one time. Custom scoresheets that happen to use those names also get the pairs; assumed acceptable, and operators can remove them in the builder. Squirt sheets (Clean, SuperClean, Heli) gain only the Clean/SuperClean exclusion.

**7. Formal model.** A separate Alloy model, `docs/formal-models/bonus-relationships.als`, holds the validation rules and the tap rule. It checks that a valid set means a tap never leaves two mutually exclusive bonuses on a move, and that the tapped bonus and the offered bonuses it includes stay scored. It also shows an instance where an invalid set breaks this, which is why the server rejects such sets. The model is separate from `scoring-ranking.als` because the rules do not change scoring (it sums whatever is scored), and putting them there would run them under that model's expensive ranking facts.

**8. The server rejects mutually exclusive bonuses in a submission.** `submit_scores` runs the check after the lock check and before the stale-submission watermark advances, so a rejected submission changes nothing, including the watermark. It looks up the submitted bonuses' names and scoresheet, then the scoresheet's `excludes` rows, and fails when one scored move carries both names of a pair; the endpoint maps that to `422` with the pair named. The pair test is a pure function, unit tested; the rejection itself is proven in the e2e `@api` tier. A run stored before this change with both bonuses stays as stored; its next resubmission is rejected until the judge removes one, which the scribe screen does on the next tap. Only the scribe submits scores, and it never sends such a pair, so a 422 here means a client bug or a hand-made request.

## Risks / Trade-offs

- A bonus excluded by an include's closure silently disappearing could surprise a scribe → the chip state is visible immediately and reversible by tapping.
- Backfilled relationships on a custom sheet that reuses these names → visible and editable in the builder.
- Name keys break if renaming bonus types is later added → renaming would need to update relationships; noted in the builder spec as add/delete only.

## Open Questions

None blocking. Assumed: included bonuses score in full; `excludes` is symmetric; superseding PR #592 means closing it, with its tests' scenarios carried into this change.
