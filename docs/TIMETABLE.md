# Timetable constraints

The generation API in school/views.py calls school/scheduling.py directly. The compatibility wrapper in school/services.py calls the same engine. Before changing it, 11 timetable tests on the local SQLite fixture took 3.179 seconds, including 0.521 seconds for expected entry count. These small fixtures support retaining CP-SAT. They do not predict production runtime.

After migration, set Room.kind and SubjectAssignment.required_room_kind to matching strings for specialist rooms. A blank requirement accepts any room. Set StaffProfile.daily_limit (default 8) and preferred_day (Monday 1 to Friday 5). Mark doubles only for even weekly requirements. Both periods must touch without a break and share a room. Regenerate pairs together.

School leadership can PATCH /api/timetable/entries/ID/ with updated_at from the last GET and locked true or false. Submit movement separately with the refreshed timestamp. A stale edit or locked move returns 409. The generator forces locked sessions into their existing slots and keeps their IDs. Check the reported room, term, load, availability and lock constraints if solving fails. The old schedule stays intact on failure. Back up rules before reversing the additive migration.

## Exam publication

Apply examplan migrations. Register candidates per paper, configure primary and overflow rooms and add Window entries in Django admin with local school times and available staff. The solver requires one active invigilator per occupied hall. Overlapping published exams reserve staff, halls and candidates. Same-class separation is best effort. Inspect adjacent counts and review seating before using the allocations.

Leadership POSTs /api/exams/ID/plans/?expected=0 to generate and publish the first allocation atomically. Pass the current version on regeneration. Missing capacity, availability or conflicts return 409 and leave earlier publications intact. A successful response returns version and unresolved adjacent count. Draft seating does not replace published family views. Withdrawing candidate registration or unlinking a guardian removes access.

GET the same route with export=halls or export=duties and optional version=1 to download a CSV using school record IDs. Times are school local. Keep prior snapshots for reconciliation. To revert an allocation, restore its inputs and publish a new version. Suspend publication before rolling back code and preserve the snapshot table.

### Editing and publishing

Select the term and class. Filter by teacher or hall and use Print preview for the current view. Leadership can drag a lesson or activate Move and choose a destination by keyboard. Unlock protected lessons before moving. On conflict the grid stays unchanged. Refresh before retrying a stale edit. Edited rows become drafts and are hidden from families until republished.

Review all classes before confirming Publish entire term. The POST to /api/timetable/{term}/publish/ requires the version string from GET /api/timetable/{term}/. Changes anywhere in that term invalidate the preview. Check a student account after release. Run checks/scheduleui.cjs with Node, playwright-core and installed Chrome after building frontend to reproduce the mobile conflict test.
