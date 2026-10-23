# School management system review

Reviewed the Django API, React client, deployment settings, and repository contents on 2026-10-23. This was a static review; automated tests and live payment/database flows were not run.

## Changes made

- Removed local environment settings, SQLite databases, generated Django static files, frontend build output, and Python bytecode from Git tracking. The local files remain in the working directory. `.gitignore` now excludes these generated and machine-specific files.
- Restricted grade roster and grade-write endpoints to academic administrators and teachers assigned to the relevant subject, term, and class. Grade batches are validated before any writes.
- Added an optional class association to assessments so the grade-entry endpoint can identify a roster. Older records can be resolved when exactly one matching subject assignment exists; ambiguous assessments need a class assigned.
- Scoped invoices to the student or parent, allowed finance roles to review invoices, and restricted payment initialization to an authenticated student or parent who is linked to that invoice.
- Required staff JWT credentials for web-based barcode scans, added optional device-key authentication for unattended scanners, and limited the device label length.
- Filtered announcements by publication window and audience, scoped student/parent timetable results, and limited seating-plan student details to linked students and authorized staff.
- Added row locking when recording payments and changing library loans to reduce double-processing when concurrent requests arrive.

## Remaining work and risks

- `.env` and local database files were present in Git history. Removing them from the current index does not erase old commits. Rotate any real credentials that were ever stored in `.env`; consider history cleanup before publishing or mirroring this repository.
- Production settings still allow `DEBUG=True` by default outside Render. Set `DEBUG=False`, a unique `SECRET_KEY`, explicit `ALLOWED_HOSTS` and CORS origins, and production database credentials in every deployed environment.
- Hardware scanner authentication currently uses one shared secret. Store it outside source control, use HTTPS, and rotate it if a device is lost. Per-device credentials and rate limiting are not implemented.
- Paystack checkout initialization exists, but a production callback/webhook flow and live-provider verification are not wired into this project.
- The project has not been exercised against a live PostgreSQL database or through complete browser workflows. The existing Django and frontend checks should be run before release.
- A number of non-academic features are represented by models/services without complete UI and API workflows; treat the README feature list as project scope, not proof that every workflow is production-ready.
