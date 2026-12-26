# Timetable constraints

The generation API in school/views.py calls school/scheduling.py directly. The compatibility wrapper in school/services.py calls the same engine. Before changing it, 11 timetable tests on the local SQLite fixture took 3.179 seconds, including 0.521 seconds for expected entry count. These small fixtures support retaining CP-SAT. They do not predict production runtime.

After migration, set Room.kind and SubjectAssignment.required_room_kind to matching strings for specialist rooms. A blank requirement accepts any room. Set StaffProfile.daily_limit (default 8) and preferred_day (Monday 1 to Friday 5). Mark doubles only for even weekly requirements. Both periods must touch without a break and share a room. Regenerate pairs together.

School leadership can PATCH /api/timetable/entries/ID/ with updated_at from the last GET and locked true or false. Submit movement separately with the refreshed timestamp. A stale edit or locked move returns 409. The generator forces locked sessions into their existing slots and keeps their IDs. Check the reported room, term, load, availability and lock constraints if solving fails. The old schedule stays intact on failure. Back up rules before reversing the additive migration.
