# Acceptance and recovery record

**Decision on 22 December 2026 — no-go for production.** The local synthetic rehearsal passed. No school approval, off-site restore, hosted deployment or end-user training is implied. The integration branch combines PRs #21–#28 and #30 for review, including Silver's #22. See the [verification matrix](VERIFICATION.md). Do not deploy it while the gates below are unresolved.

## Evidence and limitations

Run `python -m pip install -r requirements-test.txt`, `python manage.py test`, `python manage.py makemigrations --check --dry-run` and `python rehearse_restore.py`. Use a clean checkout and local environment. Run `npm ci` and `npm run build` in frontend. The rehearsal creates temporary SQLite files, ignores .env and hosted DB settings, and uses only synthetic accounts. It compares all table counts, integrity, foreign keys, grade totals and invoice receipts. A fresh in-memory Fernet key encrypts a quiescent copy. Restore opens a second file and exercises recovery codes. The temporary key and files are disposable, so this is not a persistent backup tool.

Local run on 22 December 2026 matched 82 table counts, three grade groups and one invoice report. Decrypt, restore and comparison took 0.033 seconds. Including restored role checks took 8.020 seconds. These fixture timings do not predict hosted recovery time. Both databases passed seven role sign-ins and 14 read requests each. See the CI Django job for repeat runs.

| Role and training owner | Automated checks before and after restore | Supervised exercise pending |
| --- | --- | --- |
| Administrator, platform lead | Terms and classes | Enroll and replace a test factor, confirm revoked access |
| Principal, safeguarding lead | Attendance review and invoices | Reject unlisted collection, approve a live verified handover |
| Accountant, finance lead | Arrears export and invoices | Post a partial receipt, reverse it, reconcile totals |
| Teacher, academic lead | Review and assessment list | Remove an assignment and verify review denial |
| Parent, registrar | Family dashboard and invoices | Switch siblings, unlink one and repeat |
| HR, operations lead | Operations and notices | Confirm restricted notes and leave authority |
| Student, class teacher | Own portal and practice library | Verify published results and practice without coaching |

The release coordinator schedules a private staging session by role. Give each tester a fictional account, demonstrate the exercise, then have them repeat it independently. Record role, build, pass/fail, defect reference and retraining date only. Keep identities and contact details in the school directory. The automated walkthrough is an API test. Browser, mobile, printer and physical reader checks remain pending.

## Open gates and approvals

- Phase 0 planning approved per [decision register](decisions.md). Production decisions D01–D09 remain pending.
- Phase 1 awaits admissions acceptance, the operator enrollment window and reader commissioning. Review #21 and #22 together. Existing eligible accounts transition individually under the [enrollment runbook](AUTH.md). Password-only sessions end at enrollment.
- Phase 2 awaits safeguarding and registrar approval. The integration uses the timestamped queue from #24 instead of the older token-only retry. No raw-token queue migration is provided. Test offline conflict review and collection screens before enabling either flag.
- Phase 3 awaits academic review of the published timetable, hall adjacency exceptions, roster accuracy and simultaneous booking tests on PostgreSQL.
- Phase 4 awaits finance reconciliation against approved fixtures and family access review. The combined parent summary excludes reversed payments.
- Phase 5 awaits teacher sample approval and school consent rules. Keep both coach flags disabled. Only a local deterministic provider has been tested.
- Phase 6 awaits operations training and a hosted restore drill. The open integration risks are unverified PostgreSQL concurrency, deployment configuration and device compatibility. No known failing local tests remain. Issues #3, #6, #7 and #10 have implementation evidence in the verification matrix. School acceptance is separate. Phase 7 remains deferred.
- The school head and release coordinator record final go/no-go only after all applicable owners sign. A failed check, missing evidence or unresolved access issue keeps the release on hold.

## Hosted recovery procedure

1. Platform lead owns encrypted scheduled backups. Assign an independent recovery operator and store recovery keys separately from the archive. Before launch agree recovery targets, frequency, retention and deletion with the school data lead. Keep an encrypted copy in a separate restricted off-site account. Track job completion, archive size, checksum and restore drill date. Never upload a backup or recovery key to GitHub.
2. During rehearsal use synthetic staging only. Record the UTC start and commit. Block writes and jobs. Capture the source migration list and aggregate counts, released grades, paid amounts excluding reversals and attendance totals. Use a consistent PostgreSQL custom-format dump from an unpooled connection, passing credentials through the approved secret manager. Encrypt before transfer and verify the archive checksum.
3. Recover the selected archive into a restricted workspace. Verify checksum, decrypt privately and provision a new empty isolated PostgreSQL database. Confirm its database and host independently. Disable notification providers, scanner keys and public ingress. Restore with pg_restore using --exit-on-error, --no-owner and --no-privileges against the new target only. Never clean or overwrite the source.
4. Start matching application code, confirm migration state, verify sequence continuity and compare all source counts and sample reports. Repeat the role matrix and denied-access tests. Record elapsed time and discrepancies. The recovery operator and data lead sign off privately. Dispose of temporary copies under the approved retention policy.

## Monitoring, escalation and rollback

Platform support checks /healthz, /readyz, migration failures, 5xx responses, login failures and backup freshness after every deploy. Use request IDs and UTC timestamps. Route access anomalies to the data lead immediately, failed departures to safeguarding, financial discrepancies to finance, and schedule conflicts to the academic lead. The school head owns escalation if the primary role is unavailable. Use private support channels for incident detail.

On any access leak, failed reconciliation, duplicate posting or unsafe release, suspend affected writes and disable offline, release and coaching flags. Preserve audit logs and the current database. Restore the last compatible frontend and API builds together. Keep MFA enforced and avoid legacy payment totals or token regeneration. If compatibility is uncertain, keep the service restricted, rehearse a separate restore and reconcile writes since the backup before any cutover. Reopen only after the responsible owner verifies the affected workflows. See [MFA](AUTH.md), [gate](ATTENDANCE.md), [schedules](TIMETABLE.md), [fees](FEES.md) and [coach](COACH.md).
