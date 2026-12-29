# Tasks

## 1. Server

- [x] 1.1 Add a validator on `AddUpdateScoredMovesRequest` rejecting a bonus whose `move_id` is not a submitted move's `id`
- [x] 1.2 Add DB-free unit tests for the validator

## 2. e2e

- [x] 2.1 Add an `@api` test: a bonus on another judge's move and on a nonexistent move are each rejected with 422, and the judge's stored score is unchanged
