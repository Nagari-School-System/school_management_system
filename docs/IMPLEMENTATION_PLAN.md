# Nagari implementation plan

Based on the 21 December 2026 unified specification, developer brief and two browser prototypes. Baseline main at 01779fd. This guide translates the concepts into deliverable work without requiring the local source files. See [setup and contribution workflow](../CONTRIBUTING.md).

## Delivery strategy

Keep Django as the authority for permissions, validation and records. Extend the existing React portal. Preserve Django admin for support during rollout. The prototypes illustrate interactions and use sample data. They do not define API contracts. No production student records are needed to develop these flows.

The two briefs group phases differently. This sequence separates exam work from finance and keeps optional integrations out of the initial release. Start with T00. After T01, admissions and cards can progress together. Scheduling can start once enrolment is stable. Start the bank after topic approval without waiting for finance. Dependencies below govern integration. Interface design and fixture work can start earlier.

IyinoluwaDon leads platform engineering, scheduling, finance and release coordination. Silverx-code leads portal workflows, academics, practice and operations. IyinoluwaDon also owns the optional integration review. NagariSchoolSystem is the repository account.

## Rules for every phase

- Trace the existing page in frontend/src/App.tsx through frontend/src/services, school/urls.py and the view to the model. Document any reused endpoint, its allowed roles, sample payload, validation errors and response before writing a new one.
- Add nullable fields or new tables first. Test upgrades against populated fictional data, backfill in repeatable batches, compare counts and enforce constraints separately. Retain old reads until verified. Test transaction-sensitive work on PostgreSQL as well as local SQLite.
- Run the [contributor checks](../CONTRIBUTING.md). Add regression tests for an allowed action, an unrelated account, invalid input and retries. Demonstrate browser changes on phone and desktop. Check CSV, spreadsheet and PDF exports for the same access limits as the screen.
- Before each release rehearse recovery on an isolated copy. Pilot with one class or staff group. Record acceptance evidence and outstanding risks in the issue. Stop rollout for access leaks, missing records or incorrect totals. Disable the new path, return to the compatible build and reconcile writes before retrying. Never blindly reverse a data migration.
- Require school approval for sensitive data retention, external processing and child-facing features. Default to no AI, no paid messaging and no automated child release until approved.

## Phase sequence

## Phase 0 — Decisions and discovery

Use the [approved planning defaults and fictional family walkthrough](decisions.md). Production decisions remain with the school roles listed in the register.

### T00

[Issue #1](https://github.com/Nagari-School-System/school_management_system/issues/1) · **Confirm school policies and acceptance scenarios** · @IyinoluwaDon · Start here

Maintain the [decision register](decisions.md). Cover barcode and QR, late cut-off and timezone, class ranking, payroll scope, collection proof, retention, AI age and consent, content licences and operating budget.

**Acceptance** — Give each pending decision a safe default and a blocked release. Walk through one fictional family from admission through results. Record sign-off without personal information.

## Phase 1 — Access, admissions and identity

A newly admitted learner can sign in, receive a card and see only their own records.

### T01

[Issue #2](https://github.com/Nagari-School-System/school_management_system/issues/2) · **Enforce role boundaries and privileged sign-in** · @IyinoluwaDon · Requires T00

Map accounts/models.py roles to school/urls.py and frontend/src/App.tsx. Scope queries by staff assignment, student and guardian link. Add administrator and finance MFA with recovery. Extend AuditLog with redacted changes.

**Acceptance** — Test own, unrelated and revoked access across list, detail and export. Prove privileged login requires the second factor and ordinary users cannot alter audit history.

### T02

[Issue #3](https://github.com/Nagari-School-System/school_management_system/issues/3) · **Build admissions and school setup workflows** · @Silverx-code · Requires T01

Reuse AcademicSession, Term, SchoolClass, Subject, Enrollment, StudentProfile and ParentStudent. Add validated spreadsheet preview, admission approval, guardian linking, transfers and archival. Expose staff forms in frontend/src/features.

**Acceptance** — Reject duplicate admissions and inconsistent terms with row errors. Retry imports without duplicates. Show prior enrolment after transfer and deny archived access.

### T03

[Issue #4](https://github.com/Nagari-School-System/school_management_system/issues/4) · **Deliver card issuance and replacement** · @IyinoluwaDon · Requires T01

Extend User.digital_token with card history and a single active credential. Backfill existing codes. Add print, reprint, replacement and revocation actions for students and staff. Connect barcode_scan_api to active cards.

**Acceptance** — Print a sample barcode, scan it, replace it and reject the old code. Test concurrent replacements and preserve historical attendance. Gate QR on school approval.

## Phase 2 — Attendance and academics

Staff can reconcile attendance and publish checked results for the pilot class.

### T04

[Issue #5](https://github.com/Nagari-School-System/school_management_system/issues/5) · **Implement offline attendance and safe departure** · @IyinoluwaDon · Requires T02, T03

Extend AttendanceConfig, AttendanceRecord and StaffAttendance with device event IDs, arrival and exit times, corrections and authorised collectors. Validate collection approval on the server. Queue minimal offline arrival events with expiry and replay protection.

**Acceptance** — Test 07:45 and 07:46 local time, repeat scans, two devices and reconnect. Require live verification for release. Reject revoked collectors, audit early departure and send one guardian event.

### T05

[Issue #6](https://github.com/Nagari-School-System/school_management_system/issues/6) · **Build the scanner and attendance review screens** · @Silverx-code · Requires T04

Extend frontend/src/features and the scanner route with identity confirmation, sync status, absence reasons, collector verification and staff approval. Show conflicts and retry actions. Restrict photo visibility.

**Acceptance** — Demonstrate an offline arrival followed by successful sync, a conflict and a denied collection. Clear identity details between scans. Verify staff and student views on mobile.

### T06

[Issue #7](https://github.com/Nagari-School-System/school_management_system/issues/7) · **Connect lesson topics to results and publication** · @Silverx-code · Requires T02

Extend SubjectAssignment, Assessment, Grade and ReportCard. Add topic, scheme and lesson note approvals, configurable weights, moderation, publication and corrected versions. Reuse school/academic_services.py for PDFs.

**Acceptance** — Test totals, missing scores, optional rank and amendments. Keep drafts private. Match released portal scores to PDF and log every correction.

## Phase 3 — Schedules and examinations

Publish a conflict-free week and an exam sitting from the same roster.

### T07

[Issue #8](https://github.com/Nagari-School-System/school_management_system/issues/8) · **Extend timetable generation and protect locked lessons** · @IyinoluwaDon · Requires T02

Trace school/views.py to school/scheduling.py and school/services.py. Benchmark existing generation before choosing a solver. Add room types, double periods, load limits, preferences, locked entries and a validated edit endpoint.

**Acceptance** — Run feasible and impossible fixtures. Enforce no class, room or teacher collisions. Return unmet constraints and preserve the published schedule on failure.

### T08

[Issue #9](https://github.com/Nagari-School-System/school_management_system/issues/9) · **Schedule exams, invigilators and seating** · @IyinoluwaDon · Requires T07

Extend Examination, ExamPaper, ExamCandidate and allocate_exam_seating with exam windows, candidate conflicts, hall capacity, seating separation and invigilator availability. Version published allocations.

**Acceptance** — Test overlapping subjects, insufficient seats, absent invigilators and regeneration. Export hall lists and duty rosters. Students see only their own published seat.

### T09

[Issue #10](https://github.com/Nagari-School-System/school_management_system/issues/10) · **Add schedule editing and publication previews** · @Silverx-code · Requires T07, T08

Extend the scheduling page with class, teacher and hall filters, keyboard and drag editing, locks, conflict explanations, print previews and version-aware publication.

**Acceptance** — Show rejected edits without losing the original. Test stale versions, locked lessons, mobile layout and consistency between staff previews and student records.

## Phase 4 — Finance and families

A guardian can reconcile a child's balance and receive a relevant alert.

### T10

[Issue #11](https://github.com/Nagari-School-System/school_management_system/issues/11) · **Extend fee plans and reconcile payments** · @IyinoluwaDon · Requires T01, T02

Reuse Invoice, InvoiceItem, FeeStructure, Payment and school/finance_views.py. Add instalments, sibling discounts, scholarship approvals, numbered receipts, reversals and arrears reports. Update the finance page.

**Acceptance** — Reconcile totals after partial payments and reversal. Test duplicate submissions, rounding and concurrent posting. Restrict exports and audit adjustments. Defer online checkout.

### T11

[Issue #12](https://github.com/Nagari-School-System/school_management_system/issues/12) · **Deliver parent access and targeted notifications** · @Silverx-code · Requires T04, T06, T10

Use ParentStudent, Announcement, Notification and Message. Add a guardian route, child switcher, attendance, published grades, fee history, calendar and notification preferences. Start with in-app delivery.

**Acceptance** — Test two siblings and an unrelated student. Revoke a link mid-session and verify immediate denial. Deduplicate alerts and exclude draft grades and private notes.

## Phase 5 — Practice and coaching

Release approved practice independently. Run the AI pilot only after content and consent review.

### T12

[Issue #13](https://github.com/Nagari-School-System/school_management_system/issues/13) · **Build the approved question bank and mock exams** · @Silverx-code · Requires T06

Create a learning app linked to subjects and topics. Version question sources, rights, marking keys and teacher approvals. Add filters, timed attempts, autosave, server scoring and topic summaries.

**Acceptance** — Exclude unlicensed and draft items. Hide answers until permitted. Test resume, timeout, duplicate submission and stable historic scores after edits.

### T13

[Issue #14](https://github.com/Nagari-School-System/school_management_system/issues/14) · **Build practice, reading and revision screens** · @Silverx-code · Requires T12, T08

Add student practice and timed mock routes, reading passages, accessible feedback and a weekly plan based on weak topics and exam dates. Add teacher class summaries scoped by assignment.

**Acceptance** — Show an attempt from selection to review, resume after disconnection and handle empty history. Verify keyboard navigation and that mock mode suppresses hints.

### T14

[Issue #15](https://github.com/Nagari-School-System/school_management_system/issues/15) · **Pilot a consent-controlled AI study coach** · @IyinoluwaDon · Requires T00, T12, T13

Use approved notes and question explanations behind a server provider interface. Start with a fake provider. Require eligibility and consent, redact identifiers, limit spend, offer hints before solutions and disable assistance in exams.

**Acceptance** — Test consent withdrawal, unsupported questions, unsafe responses, provider outage and budget exhaustion. Preserve non-AI practice. Require teacher approval of sample outputs before enabling.

## Phase 6 — Operations and handover

Prove recovery and train operators before widening access.

### T15

[Issue #16](https://github.com/Nagari-School-System/school_management_system/issues/16) · **Expose HR and operational records safely** · @Silverx-code · Requires T01, T02

Build separate reviewed increments for leave and performance, library loans, inventory transactions, transport assignments, then discipline and medical records. Reuse school/models.py and existing admin data. Keep payroll preparatory.

**Acceptance** — Test leave conflicts, book returns, stock underflow and route changes. Deny sensitive notes to unrelated staff. Reconcile each portal list against admin fixtures before enabling it.

### T16

[Issue #17](https://github.com/Nagari-School-System/school_management_system/issues/17) · **Run acceptance, restore rehearsal and handover** · @IyinoluwaDon · Requires T05, T09, T11, T14, T15

Coordinate a staging walkthrough by role. Document encrypted off-site backup ownership, restore steps, monitoring, support contacts by role, training and release rollback in docs. Use synthetic records.

**Acceptance** — Restore into an isolated database and compare counts and sample reports. Record recovery time, unresolved defects, phase approvals and go/no-go decision. Publish no secrets or student data.

## Phase 7 — Optional extensions

Only approved, costed pilots proceed to separate implementation plans.

### T17

[Issue #18](https://github.com/Nagari-School-System/school_management_system/issues/18) · **Prioritise optional integrations after pilot feedback** · @IyinoluwaDon · Requires T16. See the [integration review](INTEGRATIONS.md).

Review online payments, SMS and WhatsApp, biometrics, GPS, e-learning, analytics, alumni and multi-campus needs. Record benefits, costs, privacy review and support ownership for each.

**Acceptance** — Record defer or investigate decisions and measurable pilot criteria. Create a separate approved scope before vendor onboarding or data sharing.
