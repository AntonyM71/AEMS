# Proposal

## Why

A huge move is always an air move, so scribes tap Air every time they tap Huge. Doing both under
time pressure is slow and Air gets forgotten (#54). Space Godzilla must not be affected: it is
huge but not an air move, and its scoresheets set Air to 0.

## What Changes

- Scoring the Huge bonus on a scored move also scores that move's Air bonus, when the move has an
  Air bonus worth more than zero and it is not already scored.
- Air stays independently toggleable, and removing Huge leaves Air as it is.

## Capabilities

### Modified Capabilities

- `judging-workflow`: adds a requirement that scoring Huge also scores Air where Air is worth points.

## Impact

- **Webapp**: `components/roles/scribe/InfoBar/ScoredMove.tsx` only.
- **Server / API contract**: none. Space Godzilla is excluded by its existing Air score of 0, so no
  move names are hard-coded.
