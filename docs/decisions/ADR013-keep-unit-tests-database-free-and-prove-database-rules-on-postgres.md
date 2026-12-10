# Architectural Decision Record: Keep Unit Tests Database-Free and Prove Database Rules on Postgres

## Context:

The backend unit tests replace the database session with a mock, so they run in seconds on any machine. A mock cannot show that a rule enforced by the database works. The rules that decide whether a judge's score is accepted are of that kind: a submission is rejected when a newer one from the same judge has already applied, and a judge's earlier scores are replaced in the same transaction that records the new ones. Tests with a mocked session could only check the shape of the queries, and broke whenever the code was restructured without changing what it does.

## Options Considered:

### 1. Mock everything

Keep asserting on query shapes. Fast and needs nothing running, but a wrong rule and a right rule can pass the same test.

### 2. Run every backend test against Postgres

Faithful, but every contributor needs a migrated database for every run, the suite gets slower, and tests that have nothing to do with the database pay for it.

### 3. Two tiers (Chosen Option)

Unit tests stay database-free and are the default. A separate integration suite proves database-dependent rules against a real Postgres, using the same pattern as the performance suite: excluded from the default run, run explicitly, and given its own CI job.

## Decision:

Adopt option 3. Unit tests never need a database. A rule that only a database can prove goes in the integration suite, which runs each test inside a transaction that is rolled back, so the database is left as it was found. Unit tests of the code that calls such a rule replace it at its interface and check only what the caller does with the outcome.

## Consequences:

### Positive:

- The default test run stays fast and runs anywhere.
- The rules that decide whether a score is accepted are proved on the database that enforces them.
- Restructuring the code behind an interface no longer breaks tests that only checked how it was built.

### Negative:

- A plain local test run no longer covers those rules; they are checked by the integration suite and its CI job.
- Contributors need a migrated Postgres to run the integration suite. A scratch database avoids disturbing a shared development one.
- Coverage for the modules the integration suite exercises is reported separately from the unit run.
