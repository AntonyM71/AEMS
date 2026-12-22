# Tasks

## 1. Server
- [x] 1.1 Add `BonusRelationships` model to `Server/db/models.py` and an Alembic migration creating `bonusRelationships` (unique on sheet, kind, name, related name) that backfills Huge→Air includes and Clean/SuperClean excludes for scoresheets having those bonus names
- [x] 1.2 In `scoresheetEndpoints.py` add `relationships` to `AddUpdateScoresheetRequest`, a `validate_relationships` function (names exist, no self-pair, includes acyclic, no excluded pair within an include closure), and replace the stored set inside the update transaction
- [x] 1.3 Add `GET /scoresheet/{id}/relationships`
- [x] 1.4 Add optional `bonus_relationships` to the seed file format, write it in `seed_scoresheet`, and set it in `icf_2020.json`, `icf_2025.json`, `icf_2026.json`, `icf_squirt_2026.json` (exclusion only) and `nfl.json` where the bonus names exist
- [x] 1.5 Backend unit tests: the validator rejects unknown name, self pair, cycle and contradiction (direct and via chain); seeding writes the relationships and every data file's set passes the validator. Persistence (round trip, a rejected update leaves the stored set unchanged) is proven in the e2e `@api` test (4.3), since it needs Postgres. Migration backfill and downgrade checked by hand against a local database; there is no migration test tier
- [x] 1.6 Run `buildApi.sh` to regenerate `Common/openapi.json` and `aemsApi.ts`

## 1b. Server: reject mutually exclusive bonuses in a submission
- [x] 1b.1 Add a pure `exclusive_pairs_scored` check and call it from `submit_scores` after the lock check and before the watermark; map its error to 422 in `update_athlete_score`
- [x] 1b.2 Unit test the pure check (same move rejected, different moves accepted, superset without included bonus accepted, no relationships accepted)
- [x] 1b.3 e2e `@api`: a submission with Clean and SuperClean on one move is rejected and leaves the stored run unchanged; on different moves it is accepted
- [x] 1b.4 Update existing tests that score Clean and SuperClean together on one move (`squirtRun.spec.ts`, others found by search) to reflect the exclusion

## 2. Webapp: scribe
- [x] 2.1 Add pure `applyBonusRelationships` (transitive includes, `score > 0`, not already scored, then exclusions) with unit tests covering the judging-workflow scenarios, including chain, zero score, and a scoresheet with no relationships
- [x] 2.2 Fetch the current scoresheet's relationships where available bonuses are loaded and use the function in `ScoredMove.tsx`, replacing any name matching
- [x] 2.3 Component tests via MSW: tapping Huge scores Air; Space Godzilla keeps Air off; tapping Clean replaces SuperClean; removing Huge keeps Air

## 3. Webapp: Scoresheet Builder
- [x] 3.1 Add a "Bonus relationships" panel with per-bonus multi-select "Includes" and "Excludes" (symmetric excludes, no self option) and info-icon tooltips explaining superset and mutually exclusive
- [x] 3.2 Load stored relationships, send them with "Update Scoresheet", drop relationships when a bonus type is deleted, and include them in the unsaved-changes check
- [x] 3.3 Builder tests: choosing options and saving sends the relationships; tooltip text appears on hover; deleting a bonus type removes its relationships

## 4. Formal model and docs
- [x] 4.1 Add `docs/formal-models/bonus-relationships.als` modelling the validation rules and the tap rule, with checks that a valid set keeps a move consistent and keeps the tapped bonus and its offered includes scored; run the Alloy checks
- [x] 4.2 Add GLOSSARY.md entries for "superset (includes) bonus" and "mutually exclusive bonus"
- [x] 4.3 Add an e2e `@api` test that the update endpoint rejects a cycle and round-trips valid relationships, and a UI spec that tapping Huge selects Air

## 5. Supersede PR #592
- [ ] 5.1 Close PR #592 and delete branch `fix/54-huge-selects-air` with a comment pointing at this change; reference #54 in the new PR
- [ ] 5.2 Run `/opsx:archive` after merge so the deltas fold into `scoresheet-builder` and `judging-workflow`
