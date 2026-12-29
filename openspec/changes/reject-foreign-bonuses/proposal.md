# Proposal

## Why

The scoring rules say a judge scores bonuses only on their own moves, in the run they are
submitting. The judging app always does this, but the server never checks it (#563). A bonus
whose `move_id` belongs to another judge's, athlete's or run's move is stored under the
submitting judge and then ignored by scoring, yet it stays in the database until the other ride
is resubmitted. A bonus whose `move_id` does not exist fails the foreign key and surfaces as a
500.

## What Changes

- `POST /addUpdateAthleteScore/...` rejects a submission with `422 Unprocessable Entity` when any
  bonus's `move_id` is not the `id` of a move in the same request. Nothing is saved.
- The check lives on the request model, so it runs before the submission is applied and needs no
  database.

## Capabilities

### Modified Capabilities

- `scoring`: the "A bonus belongs to the move and judge it was scored with" requirement now
  states the rejection and adds a scenario for it.

## Impact

- **Server**: `AddUpdateScoredMovesRequest` in `app/scoring/scoring_logic.py`.
- **API contract**: the route can now answer 422 for this case; FastAPI already documents 422 for
  it, so `openapi.json` and the generated client are unchanged.
