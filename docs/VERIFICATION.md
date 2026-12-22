# Silver branch acceptance review

22 December 2026 · Source branch c730e85 · Integrated candidate PR #29

The source branch passed its 43 existing tests. Passing those tests alone did not cover the issue checklists. For the additional automated scenarios, run `python manage.py test school.test_silver_acceptance` from the integrated branch after installing requirements-test.txt. Use only fictional data.

| Issue | Verified in the integrated candidate | Outstanding work |
| --- | --- | --- |
| #3 | Profiles, classes and enrolment models exist | Admissions UI, row validation, repeat import, approval, transfers, archive and denied access tests |
| #6 | Scanner layout at 390 px, server replay, collector rejection and scoped correction tests | Verify an end-to-end offline retry and denied collection in the browser. Provide the collection approval and conflict resolution screens |
| #7 | Published grade snapshots, weighted average and withheld corrections | Demonstrate moderation, rank controls, amendment history, missing marks and matching PDF output |
| #10 | Server tests for stale edits, locked lessons and rollback. Filters and a publish action in the browser | Keyboard and drag editing, locking controls, stale publication protection, mobile preview and print parity |
| #12 | Linked siblings, unrelated learner exclusion, revoked link, duplicate alerts and private draft exclusion | School family walkthrough pending |
| #13 | Draft and licence filters, hidden solutions, resume, timeout, duplicate submit and historic score after key change | Trial only original questions pending school licensing approval |
| #14 | Scoped topic summaries, empty history, timed practice, saved-answer resume, keyboard submission and hidden mock hints | Real learner usability review pending |
| #16 | Leave collision, repeat return, stock underflow, route change, restricted notes and dashboard comparisons | Operational owner training and broader UI walkthrough pending |

For the browser smoke check, use a 390 × 844 viewport with synthetic responses. Open an empty-history student account, start a mock using Enter, select a radio option with Space, wait for the answer PATCH, reload, resume and submit using Enter. Confirm the answer persists, review appears and no hint button appears. Check the teacher scanner at the same width. The local smoke check used headless Chrome with simulated API responses. Server tests exercised Django independently.

Do not merge the source branch as a substitute for the integrated changes. Keep production on hold until the open items and the release gates in [HANDOVER.md](HANDOVER.md) are resolved.
