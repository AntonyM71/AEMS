# Coding Standards

Reviewers enforce these on every diff. Mechanical rules live in the linters (ruff, eslint, tsc) and CI; this file holds the judgement calls.

## Functional first

Write functions over data: pure where possible, state passed in and results returned, side effects at the edges (routers, socket handlers, DB sessions).

Reserve classes for problems that are genuinely object-oriented: a stateful resource with a lifecycle, or a protocol with several interchangeable implementations. Pydantic models, SQLAlchemy models and React components are the framework's shape, not a design choice.

Keep each module on one paradigm. A class sitting among plain functions without a reason from the problem is the smell to flag in review.

## Where tests go

Write each test in the cheapest tier that can fail for the right reason.

| Tier | Lives in | Needs | Proves |
| --- | --- | --- | --- |
| Backend unit | `Server/app/<area>/tests/` | the Python environment only; the database session is mocked | scoring and ranking logic, parsing, and what a route does with the outcome of its collaborators |
| Frontend unit | beside the code (`__tests__/`, `*.spec.ts`) | Jest, with MSW for the API | Redux behaviour and what the user sees |
| End to end | `e2e/tests/` | the whole stack on real Postgres, no mocking | user workflows, socket flows, and any rule only a database can prove |
| End to end, `@api` subset | tagged `@api` in `e2e/tests/` | the backend and Postgres only; no frontend, no browser | database rules reached through the API: stale submissions, upserts, replace in one transaction, locks, moving an athlete between heats |
| Performance | `Server/performance/` | real Postgres, its own CI job | speed and event-loop behaviour, not correctness |

- A unit test never needs a database or a network. A test that needs Postgres is an end-to-end test. Reach a database rule through the API with Playwright's `request` and tag it `@api`; use a browser only for a user workflow.
- Patch a collaborator at its interface (`submit_scores`, `set_run_status`) and assert what the caller does with the result. Do not assert on query shapes or on how a mocked session was called.
- Prove each rule once, in the tier that can prove it. A rule covered end to end needs no mocked-session copy.

## Comments and docstrings

Comments are a last resort. If something is already visible in the code — a name, a type, a default — don't restate it; that's usually a sign the code should change instead:

- Comment says what a value **is** → rename it. `d = 5  # elapsed days` → `elapsed_days = 5`
- Comment says what a block **does** → extract a function named for it. `# check if eligible` + 10 lines → `if is_eligible_for_discount(user):`
- Comment says what a condition **means** → extract an explanatory variable. `# expired and empty` above `if a and b:` → `if is_expired_and_empty:`
- Docstring repeats the signature → delete the repeat. Python type hints and TS types already carry the name and type; an `Args:`/`@param` block that just re-types `moves (list[Move]): the moves` adds nothing. Keep only what the signature can't say — units, valid ranges, invariants, side effects — or drop the block entirely:
  ```python
  def score_run(moves: list[Move], bonuses: list[Bonus]) -> float:
      """Score is capped at 100; bonuses apply after move deductions."""
  ```
  not
  ```python
  def score_run(moves: list[Move], bonuses: list[Bonus]) -> float:
      """
      Calculate the score for a run.

      Args:
          moves (list[Move]): The list of moves performed.
          bonuses (list[Bonus]): The list of bonuses awarded.

      Returns:
          float: The calculated score.
      """
  ```

Write a comment only for what code can't say by itself: *why* (a non-obvious constraint or the reason for a workaround), a warning of a real consequence, or a public contract for callers who won't read the implementation (FastAPI docstrings, exported Webapp hooks/components). Keep those to one or two lines — the docstring's job is the contract, not a tutorial.

Don't write: commented-out code (delete it — git has the history), changelog/attribution notes (that's the commit message), commit-hash or PR-number references (`see commit abc1234`, `fixed in #123`) as a stand-in for explaining *why* — state the reason directly in the comment instead, since the hash rots the moment history is rewritten and the reader has to leave the code to learn anything, or section banners or closing-brace comments (break the function down into helper functions instead).

Keep what you do write true — fix or delete a comment in the same change that makes it stop matching the code. And write it like prose: active voice, positive form, concrete, no needless words.

## ADRs

An ADR records the decision and the options weighed against it, so keep implementation out of it: no SQL, no schema or column names, no code snippets, no pinned dependency versions, no file paths. Those belong in the change's `design.md`, which is where an implementing agent looks for them, and which won't drift out of step with the code the way a second copy in an ADR does.
