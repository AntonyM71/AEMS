# Proposal

## Why

Issue #54 asks that scoring Huge also scores Air. PR #592 does this in the scribe by matching the bonus names `"huge"` and `"air"` and, to spare Space Godzilla, by skipping Air when it scores 0. That does not generalise: another pair (or a custom scoresheet) needs code, and the rule is invisible to scoresheet authors. Clean and Super Clean being mutually exclusive has the same shape and no support at all. Relationships between bonuses should be data on the scoresheet.

## What Changes

- A scoresheet can declare, per bonus **name**, that one bonus **includes** another (a superset: Huge includes Air) and that two bonuses are **mutually exclusive** (Clean and Super Clean). Relationships apply to every move on the scoresheet that offers both bonuses.
- The scribe screen applies them generically: scoring a bonus also scores the bonuses it includes (transitively, in full), and scoring a bonus removes any bonus it excludes. Included bonuses stay independently toggleable, and removing a superset leaves them alone. No name matching and no score threshold in the UI.
- The server rejects a score submission that scores both bonuses of a mutually exclusive pair on one move, so a client cannot store what the scribe screen prevents. Includes are not enforced: an included bonus stays independently removable.
- The Scoresheet Builder shows an "Includes" and an "Excludes" dropdown for each bonus type, each with an info icon and hover card explaining the term.
- The server stores the relationships, returns them with the scoresheet, accepts them in the scoresheet update, and rejects invalid sets (unknown or self-referencing names, include cycles, contradictions).
- Default scoresheets declare Huge includes Air and Clean excludes SuperClean. An Alembic migration backfills the same on existing scoresheets that have those bonus names.
- Supersedes `huge-selects-air` in PR #592 (fixes #54): close that PR and discard its change folder; this change keeps its scenarios.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `scoresheet-builder`: bonus relationships are authored, validated, persisted and seeded.
- `judging-workflow`: tapping a bonus applies the scoresheet's include and exclude relationships, and the server rejects a submission scoring two mutually exclusive bonuses on one move.

## Impact

- Server: new `bonusRelationships` table and model, Alembic migration with backfill, `scoresheetEndpoints.py` (GET plus validation in the update), `seed_scoresheets.py` and `Server/data/*.json`.
- Contract: `Common/openapi.json` and the generated `aemsApi.ts` (via `buildApi.sh`).
- Webapp: `ScoredMove.tsx` (generic rule), a small pure helper for it, Scoresheet Builder (`ScoresheetBuilder.tsx`, a new relationships panel).
- Server scoring: `run_submission.py` gains the mutually exclusive check before anything is written.
- Not changed: scoring maths, which still sums every scored bonus.
