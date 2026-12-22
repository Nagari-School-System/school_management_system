# Silver branch acceptance review

22 December 2026 Â· Source branch c730e85 Â· Integrated candidate PR #29

The source branch passed its 43 existing tests. Passing those tests alone did not cover the issue checklists. For the additional automated scenarios, run `python manage.py test school.test_silver_acceptance` from the integrated branch after installing requirements-test.txt. Use only fictional data.

| Issue | Verified in the integrated candidate | Outstanding work |
| --- | --- | --- |
| #3 | Admission preview, confirmation, transfer and archive tests with existing identities | Registrar walkthrough |
| #6 | Conflict and handover APIs plus mobile checks/gateui.cjs with mocked responses | Physical reader and safeguarding sign-off |
| #7 | Approved weekly topics, weighted preview, correction history, frozen PDF and optional rank | School sample and physical print review |
| #10 | Stale version rejection, locks and student parity plus checks/scheduleui.cjs at 390 px | Printer and concurrent hosted edits |
| #12 | Linked siblings, unrelated learner exclusion, revoked link, duplicate alerts and private draft exclusion | School family walkthrough pending |
| #13 | Draft and licence filters, hidden solutions, resume, timeout, duplicate submit and historic score after key change | Trial only original questions pending school licensing approval |
| #14 | Scoped topic summaries, empty history, timed practice, saved-answer resume, keyboard submission and hidden mock hints | Real learner usability review pending |
| #16 | Leave collision, repeat return, stock underflow, route change, restricted notes and dashboard comparisons | Operational owner training and broader UI walkthrough pending |

For the browser smoke check, use a 390 Ã— 844 viewport with synthetic responses. Open an empty-history student account, start a mock using Enter, select a radio option with Space, wait for the answer PATCH, reload, resume and submit using Enter. Confirm the answer persists, review appears and no hint button appears. Check the teacher scanner at the same width. The local smoke check used headless Chrome with simulated API responses. Server tests exercised Django independently.

Do not merge the source branch as a substitute for the integrated changes. Keep production on hold until the open items and the release gates in [HANDOVER.md](HANDOVER.md) are resolved.
