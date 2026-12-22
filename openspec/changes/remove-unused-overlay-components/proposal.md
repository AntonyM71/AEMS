# Proposal

## Why

`SlidingWrapper`, `Cards/ICFLogo.tsx` (`SlidingImageCard`) and `Cards/AthleteCardWithAnimation.tsx` are mounted by no page, so they are dead code (issue #455). `SlidingWrapper` is only imported by `ICFLogo.tsx`; the other two are imported by nothing.

## What Changes

- Delete the three components and `SlidingWrapper.test.tsx`.
- Narrow the "Sliding containers" requirement to `SlidingModal`, the only one still used (by `arena.tsx`).
- Drop the stale references in `Components.md` and `docs/arena-known-issues.md`.

No behaviour changes: no page renders any of them.

## Capabilities

### Modified Capabilities

- `broadcast-overlays`: the sliding-container requirement covers `SlidingModal` only.
