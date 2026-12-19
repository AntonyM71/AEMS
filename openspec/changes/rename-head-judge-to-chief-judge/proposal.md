## Why

The ICF term is "chief judge". The app, PDFs and docs say "head judge" (issue #576).

## What Changes

- User-visible text says "Chief Judge": the judging-page button, the scribe lock message and mismatch banner, the overlay controller's Follow switch and messages, and the heat-PDF legend.
- GLOSSARY.md and the specs use "Chief Judge" (the glossary no longer lists it under _Avoid_).
- Not renamed: routes, the `/head_judge_selection` socket namespace and events, `followHeadJudge`, test ids, files and code identifiers.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `judging-workflow`, `broadcast-overlays`, `competition-management`, `scoring`: wording only; requirements that name the role use "chief judge".

## Impact

- `Webapp/src/components/roles/JudgingPage.tsx`, `scribe/Scribe.tsx`, `scribe/HeadJudgeMismatchBanner.tsx`, `broadcast/controller.tsx`, `Server/app/competition_management/pdfEndpoints.py`, their tests and e2e text matchers.
- No API, schema or socket change. The in-flight `scribe-head-judge-mismatch-warning` change uses the old wording and needs the same rename when archived.
