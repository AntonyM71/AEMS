## Why

The ICF term is "chief judge". The app, PDFs, docs and code used a different term for the same role (issue #576).

## What Changes

- User-visible text says "Chief Judge": the judging-page button, the scribe lock message and mismatch banner, the overlay controller's Follow switch and messages, and the heat-PDF legend.
- GLOSSARY.md, the docs, the ADRs and the specs use "Chief Judge".
- Code, files, the `/ChiefJudge` route, the `/chief_judge_selection` socket namespace and its events, `followChiefJudge` and test ids use the same term. The old route no longer exists, so a bookmark to it returns 404.
- No database column, enum, API schema or OpenAPI operation carried the old term, so there is no migration.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `judging-workflow`, `broadcast-overlays`, `competition-management`, `scoring`: wording only; requirements that name the role use "chief judge", and the requirements whose titles named the role are renamed.

## Impact

- The Webapp roles, broadcast, arena and redux code, the Server broadcast endpoints, their tests, e2e specs and selectors, docs and ADRs.
- Socket clients must use the renamed namespace and events; the Webapp and the Server are renamed together.
