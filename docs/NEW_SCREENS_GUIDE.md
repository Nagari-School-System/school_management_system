# New screens and how to use them

This guide describes the local implementation for the assigned school-management work. Use synthetic records only.

## Local workflow

1. Start Django with `DEBUG=True` and the Vite frontend.
2. Open `http://127.0.0.1:5173/login`.
3. Sign in with an account issued for the relevant role.
4. Use the role-filtered navigation. The API repeats all authorization checks.

## Attendance scanner - `/attendance/scanner`

Staff can scan or type a school barcode, verify the identity card details, and see whether the arrival was recorded or was a duplicate. If the API is unavailable, the token is kept in a small local retry queue. Use **Sync now** after reconnecting. Identity details are cleared when a new scan begins.

## Attendance review - `/attendance/review`

Staff can filter attendance records, enter an absence reason or note, and save a reviewed correction. The server records the reviewing staff member and writes an audit event.

## Results and publication - `/academics`

Teachers and academic administrators can review assigned assessment rosters and enter scores. The new topic and lesson-note APIs support draft notes, administrator approval, and staff-only drafts. Report-card publication rejects missing assessment scores, calculates the configured weighted total, marks the card published, and records the publication event.

Each publication creates a numbered revision with an optional correction reason; academic administrators can review the revision history through the report-card revisions API.

## Schedule editor and preview - `/scheduling`

Scheduling administrators can filter the timetable by class, teacher, or hall, inspect a publication preview, and publish a version. Lesson edits use an `updated_at` version check, reject locked lessons, and return conflict explanations without replacing the original entry.

## Parent workspace - `/parent-portal`

Parents can switch only among currently linked children and review attendance, published grades, fee balances, library loans, transport, and calendar items. Parent preferences and in-app notifications are available through the family API. Removing a `ParentStudent` link is checked on every request and immediately denies access.

## Practice and mock exams - `/practice`

Students see only rights-confirmed, approved question sets. They can start a practice or timed mock attempt, autosave answers, resume an in-progress attempt, submit once, and review server-scored feedback. Answer keys and explanations are omitted while an attempt is active; duplicate submissions return a conflict.

The practice screen also includes approved reading passages and a weekly revision plan derived from weak released scores and upcoming exam dates. Teachers can request a class topic summary without seeing unrelated classes. The local seed includes original JAMB/WAEC-style demo material across 10 subjects with 50 new questions (55 approved questions including the earlier starter set).

## Operations - `/operations`

Authorized operations roles can review leave, inventory, library, and protected-record summaries. Guarded APIs support leave creation with overlap checks, stock-in/out with underflow protection, library returns, and transport reassignment. Sensitive discipline and medical notes are restricted to operations roles; payroll remains preparatory. The operations API also accepts monthly staff performance records with a 1-5 rating, notes, reviewer, and draft/final status.

## Local demonstration

The seeded local student account is `test.student` with password `NagariStudent!2026`. The local parent and administrator fixtures are documented in the handoff message, and all sample records are synthetic. Do not commit local credentials or push this work to GitHub.
