# Nagari Frontend Redesign Brief

This document is the product and interface brief for redesigning the Nagari school-management frontend in Google Stitch. It describes the current portal pages, users, content, actions, states, and relationships. The redesign should improve hierarchy, navigation, accessibility, and responsive behavior without changing the underlying permissions or business rules.

## Product context

Nagari is a school portal for students, parents, teachers, principals, administrators, accountants, and HR/operations staff. It brings together the school day, attendance, academic results, examinations, fees, announcements, family access, practice learning, and operational records.

The redesign should feel trustworthy, calm, practical, and education-focused. It must work well on a phone first, while still giving staff enough density for desktop data-entry work.

## Design direction

- Use a clear editorial dashboard style: strong page titles, short supporting descriptions, meaningful whitespace, and compact data cards.
- Keep the visual language warm and human rather than looking like an accounting or enterprise-admin application.
- Use a restrained palette: deep forest or ink for navigation and headings, warm off-white surfaces, soft green for success and active states, amber for attention, and red only for errors or destructive actions.
- Use one consistent type scale, radius system, border treatment, icon style, and button hierarchy.
- Make primary actions obvious and keep secondary actions quiet.
- Use tables for staff workflows where scanning and comparison matter; use cards for student and parent summaries.
- Every page needs loading, empty, error, retry, success, permission-denied, and mobile states where applicable.
- Never communicate a draft, private note, unpublished result, or sensitive record as if it were public.

## Users and access model

| Role | Main needs | Primary areas |
| --- | --- | --- |
| Student | See the school day, records, results, fees, notices, practice and exams | Overview, My records, Practice, Schedule & exams, Fees, Announcements |
| Parent | Monitor linked children and family information | Overview, Family portal, Schedule & exams, Fees, Announcements |
| Teacher | Record attendance, enter grades, create learning content, view assigned classes | Overview, Attendance, Academics, Question bank, Schedule, Announcements |
| Principal | Review and publish school-wide academic and operational information | All staff areas, Operations, Admin console |
| Super admin | Configure and administer the whole school system | All areas plus Django admin console |
| Accountant | Review fees and support attendance/communications workflows | Overview, Attendance, Fees, Announcements |
| HR | Attendance and operational/people records | Overview, Attendance, Operations, Announcements |

The frontend can hide links that do not apply to a role, but the backend remains the authorization boundary. A redesign must not imply that a user can see another student's records, an unrelated family, a private teacher note, draft questions, unpublished grades, or sensitive medical/disciplinary information.

## Global shell

### Signed-out shell

Use a simple branded header with the Nagari wordmark, a short utility link, and a focused content area. The signed-out shell contains the login and access-request pages and should not display school records or the authenticated navigation.

### Authenticated shell

The authenticated experience consists of:

1. A responsive sidebar or compact mobile drawer.
2. A persistent Nagari brand/home link.
3. Role-aware navigation links.
4. A page title area with a mobile menu control.
5. A notification bell with unread count and a notification popover.
6. The authenticated user's name, role, avatar initial, and sign-out action.
7. A skip-to-content link and keyboard-visible focus states.

On small screens, the sidebar becomes a drawer with a backdrop. The notification popover must not cover the entire page and must be dismissible by keyboard and touch.

## Page inventory

### 1. Sign in — `/login`

Audience: all users.

Purpose: authenticate with the school-issued username and password.

Content:

- Nagari wordmark and school-portal tagline.
- Short value statement about timetables, records, notices, and fees.
- Username field.
- Password field with show/hide control.
- Primary “Sign in” button.
- “Request access” link.

Behavior and states:

- Show an inline invalid-credentials message without clearing the form.
- Show a network error when the portal cannot be reached.
- Show a loading state while signing in.
- Return the user to the originally requested protected page after successful authentication.
- Keep the page usable with keyboard-only input and screen readers.

### 2. Request access — `/signup`

Audience: signed-out visitors.

Purpose: explain that accounts are created by a school administrator; it is not a public self-registration form.

Content:

- “Already part of a school?” instruction to contact the school administrator.
- “Setting up a school?” call to action for the Nagari team.
- Link back to sign in.

Design this as a clear informational page, not a form that suggests an account will be created immediately.

### 3. Overview dashboard — `/dashboard`

Audience: all authenticated roles.

Student view:

- Greeting and current date in Africa/Lagos time.
- Current academic term, class, and admission number.
- Today’s timetable: time, subject, room, and teacher.
- Link to the full weekly schedule.
- Upcoming examination with subject, date, room, and seat when available.
- Fee balance and next due date.
- Term attendance rate and present-day count.
- Latest school notices.

Staff and administrator view:

- Welcome header.
- Latest notices.
- Role-specific work-area shortcuts such as academics and grades, fees and invoices, admin console, and school notices.

States:

- Show skeletons or meaningful loading text for timetable, fees, attendance, exams, and notices.
- Show independent empty states for no lessons, no upcoming exam, no outstanding invoice, and no notices.
- If one source fails, keep available sections visible and show a non-blocking error notice.

### 4. Student records — `/my-records`

Audience: students only.

Purpose: give a student a reliable personal record view.

Content:

- Student name, class, admission number, and attendance summary.
- Attendance counts: present, absent, late, and excused.
- Published results grouped by subject/assessment with score and maximum score.
- Library loans with due dates and status.
- Transport route and pickup stop.

Do not show unpublished grades, private comments, or records belonging to another student. Use cards on mobile and a balanced grid on desktop.

### 5. Attendance scanner — `/attendance/scanner`

Audience: staff, teachers, principals, accountants, and HR.

Purpose: record arrival attendance from a barcode or typed token.

Content and actions:

- Scanner input with a clear focus state.
- Scan/submit action.
- Identity confirmation card showing the matched student's name, admission number, class, and photo/identity details when provided.
- Result state: recorded, already recorded, invalid token, denied collection, or connection failure.
- Offline queue count and “Sync now” action.

The local workflow stores failed scans for retry when offline. Show that the scan is queued, distinguish pending from synced, and do not claim success until the server confirms it. Clear old identity details when a new scan begins.

### 6. Attendance review — `/attendance/review`

Audience: staff roles.

Purpose: review and correct attendance records after collection.

Content and actions:

- Date filter.
- Status filter: present, absent, late, or excused.
- Table columns: student, admission number, date, status, collection method, recorded by, and notes.
- Editable absence reason/note field.
- Save review action with clear success feedback.

Show stale/conflict or permission errors inline. Preserve the selected filters after saving. On mobile, convert table rows into stacked records with the edit action visible.

### 7. Academics and grades — `/academics`

Audience: super admin, principal, and teacher.

Purpose: manage assessments, enter grades, create topic-aware lesson notes, approve content, and publish results.

Content and workflows:

- Assessment list with subject, class, term, date, and maximum score.
- Assessment roster view with student names, admission numbers, and editable scores.
- Bulk grade entry with validation against the assessment maximum.
- Learning-topic creation scoped to assigned subjects.
- Lesson-note drafts with title, topic, class, term, content, status, and version.
- Administrator approval action for lesson notes.
- Report-card publication action.
- Missing-score warning before publication.
- Weighted average and publication confirmation.
- Revision history for corrected report cards, including version, reason, author, and timestamp.

Privacy and status design:

- Clearly distinguish draft, submitted, approved, and published content.
- Teachers see only their own drafts and assigned classes/subjects.
- Published portal results should be visually distinct from staff editing states.
- Corrections must create visible revision history rather than silently overwriting the past.

### 8. Schedule and exams — `/scheduling`

Audience: staff, students, and parents; editing controls are for scheduling administrators.

Purpose: let each user understand the timetable and exam schedule while giving authorized staff controlled editing tools.

Student/parent view:

- Weekly timetable grouped by day and period.
- Subject, time, teacher, room, and class context.
- Exam papers, dates, rooms, and seating information where available.

Staff view:

- Class, teacher, and hall filters.
- Timetable grid/list with lock and publication status.
- Edit lesson action with weekday, period, and room fields.
- Conflict explanation when a teacher, class, or room is already booked.
- Stale-version warning when another user edited the same entry.
- Publication preview showing what will change.
- Publish timetable version action.

Design the schedule as a high-information workspace with strong visual alignment by time and day. Preserve a readable card/list alternative on mobile instead of shrinking a desktop grid until it is unusable.

### 9. Fees and invoices — `/finance`

Audience: super admin, principal, accountant, student, and parent.

Purpose: show and manage fee records according to role.

Student/parent view:

- Invoice number, term, due date, total, amount paid, balance, and status.
- Clear outstanding balance and paid/partial/open/void labels.

Staff view:

- Invoice list with filtering and record-management actions.
- Payment history and received-by context where authorized.

Do not imply that an online payment has happened when this page only records payments. Use Nigerian naira formatting and display due dates clearly.

### 10. Announcements — `/announcements`

Audience: all authenticated roles with role-filtered audiences.

Purpose: publish and read school-wide or targeted notices.

Content and actions:

- Announcement title, body, audience, published date, and expiry when present.
- Staff publishing controls according to permission.
- Student/parent reading view with clear unread/read treatment.
- Empty state when there are no published announcements.

Avoid mixing announcements with private messages or draft content. If targeting is shown, explain who will receive the message before publishing.

### 11. Family portal — `/parent-portal`

Audience: linked parents only.

Purpose: provide a safe multi-child family view.

Content:

- Child switcher showing only currently linked children.
- Selected child's class and admission number.
- Attendance summary.
- Published grades only.
- Fee history and balances.
- Library loans.
- Transport route and pickup stop.
- Calendar/timetable items.
- Notification preferences for attendance, results, fees, and calendar.
- Targeted in-app family notifications.

Security states:

- Recheck the parent-child relationship on every request.
- If a link is revoked, immediately show an access-denied state and remove the child from the switcher.
- Never show an unrelated child, draft grade, private teacher note, or another family's fees.

### 12. Student practice and revision — `/practice`

Audience: students only.

Purpose: provide safe self-paced practice and timed mock learning.

Content and actions:

- Approved practice-set cards showing subject, topic, kind, version, and question count.
- Start practice or start timed mock action.
- One-question-at-a-time attempt view.
- Multiple-choice or text-answer input.
- Save answer/autosave status.
- Previous/next question controls.
- Submit attempt action.
- Resume an in-progress attempt after a connection drop.
- Post-submit score, correctness, points, and explanation.
- Approved reading passages in an accessible reading room.
- Weekly revision plan based on weak released scores and upcoming exam dates.
- Teacher-approved content and rights-confirmed indicator.

Safety and learning rules:

- Hide answer keys and explanations while an attempt is active.
- Prevent duplicate submission.
- Show timed-out state for expired mocks.
- Never show draft, unlicensed, or unapproved content.
- Make keyboard navigation and focus order obvious.

The local seed contains original exam-style demo content across 10 subjects and at least 50 questions. Labels must say “exam-style” rather than implying the questions are official JAMB or WAEC papers.

### 13. Question bank — `/practice/question-bank`

Audience: super admin, principal, and teacher.

Purpose: curate approved practice material.

Content and actions:

- Subject and topic selectors.
- Practice or timed-mock kind.
- Title, version, duration, source reference, and rights-confirmed status.
- Draft/approved/archived state.
- Question prompt, options, answer key, explanation, points, position, and license status.
- Create set, add question, and approve set actions.

Teachers must be restricted to assigned subjects. Approval should be blocked until rights are confirmed and every included question is licensed. Make that reason explicit in the UI.

### 14. Operations — `/operations`

Audience: super admin, principal, and HR.

Purpose: provide an operational overview and guarded actions.

Content:

- Staff leave requests with dates, type, reason, and status.
- Staff performance records with period, rating, reviewer, notes, and draft/final state.
- Inventory items with quantity, reorder level, unit, and SKU.
- Stock-in/stock-out action with positive-quantity validation and underflow protection.
- Library loans with return action and idempotent returned state.
- Transport assignments and route changes.
- Counts for sensitive disciplinary and medical records, without exposing details in the overview.

Sensitive records should require a deliberate protected view and should never be displayed in a generic dashboard card. Make stock conflicts, leave overlaps, unauthorized access, and duplicate returns understandable.

### 15. Not found — `*`

Audience: any visitor.

Purpose: recover from an invalid or old route.

Content:

- Friendly 404 message.
- Link back to overview for authenticated users or sign in for signed-out visitors.
- Browser-back action.

Do not show a dead end or expose internal route names in the error message.

## Shared component inventory

Create a reusable component system for:

- App shell, sidebar, mobile drawer, breadcrumbs, page header, and section header.
- Primary, secondary, text, destructive, and disabled buttons.
- Text fields, password fields, selects, date filters, segmented status filters, and search fields.
- Stat cards, balance cards, attendance progress, notice cards, result cards, and empty states.
- Responsive data table with stacked mobile row layout.
- Status badges for draft, submitted, approved, published, pending, paid, partial, overdue, returned, and denied.
- Modal or drawer for edit/approval confirmation.
- Toast/banner feedback for success, error, conflict, offline queue, and permission denial.
- Skeleton loaders and retry controls.
- Notification popover and unread indicator.
- Accessible focus ring, skip link, keyboard navigation, and reduced-motion support.

## Navigation map

```text
Signed out
├── /login
└── /signup

Authenticated
├── /dashboard
├── /my-records                 Student
├── /attendance/scanner         Staff
├── /attendance/review          Staff
├── /academics                  Teacher / Principal / Super admin
├── /scheduling                 Student / Parent / Staff
├── /finance                    Student / Parent / Accountant / Leadership
├── /announcements              All authenticated roles
├── /parent-portal              Parent
├── /practice                   Student
├── /practice/question-bank     Teacher / Principal / Super admin
└── /operations                 HR / Principal / Super admin
```

## Responsive requirements

- Design at minimum for 360px mobile, 768px tablet, and 1280px desktop widths.
- On mobile, prioritize one primary action per view and move secondary actions into a menu or drawer.
- Convert wide tables into cards or horizontally scrollable tables with preserved row labels.
- Keep critical status, save, sync, and submit actions sticky or easy to reach without hiding content.
- Do not require hover to reveal important information.
- Maintain touch targets of at least 44px and readable contrast.

## Accessibility requirements

- Use semantic landmarks, headings in order, labels, descriptions, and live regions for async feedback.
- Do not rely on color alone for status.
- Support keyboard-only navigation for forms, tables, question options, dialogs, and the notification panel.
- Provide visible focus states and meaningful button names.
- Use accessible error messages tied to the relevant field.
- Respect reduced-motion preferences.

## Google Stitch prompt

Use this brief as the source of truth. Redesign the Nagari school-management frontend as a responsive, accessible Nigerian school portal. Generate a cohesive design system and connected page flows for the signed-out login/access pages and every authenticated route listed above. Keep the role-aware navigation, student journal view, parent multi-child portal, staff data-entry workspaces, question bank, and operations dashboard distinct but visually related. Use calm editorial education styling, deep forest navigation, warm off-white surfaces, soft green success states, amber attention states, and restrained red errors. Prioritize clear hierarchy, dense-but-readable staff tables, friendly student cards, strong empty/loading/error/conflict states, and mobile-first behavior. Do not invent new permissions, expose private records, or label original demo questions as official JAMB/WAEC content.

## Handoff notes

- This is a redesign brief, not a request to change backend contracts.
- Preserve the existing route names unless a migration plan is created.
- Keep all existing role restrictions and privacy rules.
- Use synthetic/local data for screenshots and prototypes.
- Do not include passwords, tokens, production database details, or private student records in the Stitch project.
- After generating designs, review every page against the route inventory and the state requirements above before implementing the new frontend.
