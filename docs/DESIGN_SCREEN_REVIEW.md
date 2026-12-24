# Nagari design screen review

Reviewed: 24 December 2026
Source: [`design-screens/`](design-screens/) and [`FRONTEND_REDESIGN_README.md`](FRONTEND_REDESIGN_README.md)
Purpose: resolve design and behavior gaps before implementing the prototypes in the React portal.

## Summary

The folder contains 22 HTML files and 26 PNG files. Eleven HTML files are complete page prototypes; the others are small companion/reference fragments. The full prototypes cover the student dashboard, student records, parent portal, principal dashboard, accountant/bursar dashboard, sign in, request access, practice and revision, plus dashboard loading and mobile variants.

These are useful visual references, not implementation-ready specifications. The currently routed React app has 13 authenticated routes plus login, signup and not found. The prototypes show only 8 of those routes, and several flows and required states are not represented. Keep Django permissions and existing route names authoritative while filling the gaps below.

## Prototype inventory

| Prototype | Existing app route | Review |
| --- | --- | --- |
| `code (46) (2).html` | `/login` | Useful signed-out direction. Preserve requested-page return, invalid-credential and network errors, loading, password visibility, and keyboard feedback in the real form. |
| `code (56) (2).html` | `/signup` | Correctly informational. Keep admin-created accounts clear and provide the school setup contact action. |
| `code (10) (2).html` | `/dashboard` student | Good student summary and navigation reference. Verify date is Africa/Lagos and sections fail independently. |
| `code (31) (2).html`, `code (34) (2).html` | `/dashboard` loading | Two loading variants appear redundant. Decide whether they are distinct partial-loading states; use skeletons with stable layout and a non-blocking failure state. |
| `code (62) (2).html` | `/dashboard` mobile | Useful responsive reference. Confirm drawer, notification popover, focus order and touch targets at 360px. |
| `code (16) (2).html` | `/my-records` | Covers student record concept. Verify it contains attendance counts, released results, library due dates and transport stop without private comments. |
| `code (22) (2).html` | `/parent-portal` | Covers family overview. Verify only linked children are selectable and revoked links immediately deny access. |
| `code (28) (2).html` | No matching route | Principal dashboard links to `/principal`, which is not registered. Integrate its work areas into `/dashboard` or propose a route migration before building. Keep all actions server-authorized. |
| `code (40) (2).html` | `/finance` | Bursar view is a useful staff variant. Align it with student/parent finance and the brief’s role-filtered route. Ensure payment recording does not imply online checkout. |
| `code (68) (2).html` | `/practice` | Useful landing page reference. Missing attempt flow details in this capture: autosave, reconnect/resume, timeout, duplicate-submit prevention and post-submit explanation. |

## Route coverage still needed

| Route | Before implementation, add or settle |
| --- | --- |
| `/attendance/scanner` | Scan and typed token, identity reset between scans, recorded/already-recorded/invalid/denied/network states, offline queue and server-confirmed sync. |
| `/attendance/review` | Date/status filters, responsive roster, editable absence reason, save confirmation, stale/conflict and permission errors. |
| `/academics` | Assessment roster and score validation, lesson-note draft/approval states, missing-score warning, publish confirmation and correction history. |
| `/scheduling` | Student/parent weekly view and staff edit view, filters, locks, collision reasons, stale version, publish preview and mobile list alternative. |
| `/finance` student/parent | Invoice details, Naira totals, paid/partial/open/void status, due dates and payment history according to role. |
| `/announcements` | Published-only reader view, read/unread state, audience preview and permission-scoped publishing. |
| `/practice/question-bank` | Rights/source status, assigned-subject scope and explicit approval blockers for unlicensed questions. |
| `/operations` | Leave, performance, inventory and library workflows; guarded sensitive-record counts without record details. |
| `*` not found | Signed-in and signed-out recovery actions, browser-back action and friendly copy. |

## Cross-cutting findings

- The full prototypes load Tailwind from `cdn.tailwindcss.com`; the app already uses React, local styles and `lucide-react`. Translate the visual system into reusable local React/CSS components instead of shipping standalone prototype HTML or adding a runtime CDN dependency.
- Several dashboard and principal prototypes declare a dark class/theme while the redesign brief asks for warm off-white surfaces and deep forest navigation. Confirm one light-first token set and use dark mode only if explicitly approved as an additional supported theme.
- The prototype routes must match `frontend/src/App.tsx`. `/principal` is currently invalid; preserve `/dashboard` and render role-specific dashboard content there unless a migration is approved.
- Demo names and school data are synthetic-looking, but replace them with clearly fictional fixtures for screenshots and avoid carrying prototype data into production.
- The brief requires accessible labels, live async feedback, visible focus, keyboard operation, reduced motion and status text beyond color. Verify these in each real React flow, including dialogs and popovers.
- Loading and mobile screenshots do not cover error, empty, success, conflict, permission-denied or offline states consistently. Treat those as implementation acceptance criteria, not optional polish.
- PNGs are not named by route. Pair each screenshot with its same-numbered `code` file where possible and create a route-named index or rename copies before implementation so reviewers can identify references without guessing.

## Suggested implementation order

1. Agree on shared tokens and shell (light-first palette, navigation, responsive drawer, notification behavior, focus and status components).
2. Bring login/access and student dashboard/records into alignment, including the loading, empty and error states.
3. Build parent and staff workflows by existing route and role, beginning with attendance and academics, then scheduling and finance.
4. Complete announcements, practice attempt/question-bank and operations states.
5. Review every route at 360px, 768px and 1280px. Validate role-specific visibility and privacy against the backend before release.

## Readiness

The route mismatch is resolved by keeping `/dashboard` as the role-aware home for principals; the prototype-only `/principal` route is not adopted. The implemented shell is light-first, following the redesign brief. For uncovered routes, use the redesign brief as the source of truth and add their missing states to the implementation review checklist. Backend permissions remain authoritative.
