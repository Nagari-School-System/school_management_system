# Edited pages

This document tracks the portal pages changed for the assigned work. It is kept alongside the implementation so reviewers can see which existing journeys were affected.

## Existing pages

| Page | Route | Assigned work | Planned changes |
| --- | --- | --- | --- |
| Dashboard | `/dashboard` | T05, T06, T11, T15 | Role-aware work summaries, attendance status, published academic information, family and operational shortcuts. |
| Student records | `/my-records` | T05, T06, T11, T13, T15 | Published results, attendance/review status, practice history, library and transport records. |
| Attendance scanner and review | `/attendance/scanner`, `/attendance/review` | T05 | Identity confirmation, offline sync state, absence reasons, conflict/retry handling, and staff review approval. |
| Academics | `/academics` | T06 | Topic-aware assessments, moderation, publication state, corrections, and report-card consistency. |
| Schedule & exams | `/scheduling` | T09 | Filters, editing, lock/conflict feedback, previews, and publication versions. |
| Fees | `/finance` | T11 | Parent-facing fee history and sibling-aware context where permitted. |
| Announcements | `/announcements` | T11 | Audience targeting, parent notification preferences, and deduplicated notices. |
| Operations | `/operations` | T15 | New HR/operations overview for leave, inventory, library, and protected-record summaries. |
| Parent portal | `/parent-portal` | T11 | New linked-child switcher with scoped attendance, released results, fees, library, and transport cards. |
| Practice | `/practice` | T12, T13 | Approved question sets, autosaved attempts, timed mock support, server scoring, and post-submit feedback. |

## Access rules

The frontend hides unavailable navigation, but the Django API remains the authorization boundary. Student and parent records must be scoped to the authenticated profile and linked children; drafts, private notes, and sensitive operational records must not leak through list, detail, or export endpoints.

## Review checklist

- Check desktop and mobile layouts.
- Check loading, empty, error, retry, and conflict states.
- Check an allowed account, an unrelated account, and a revoked relationship.
- Confirm that published portal values match the relevant staff preview and PDF output.
- Confirm that the parent route denies unlinked accounts and the operations route denies students, parents, teachers, and accountants.
