# Portal review for PR #45

The baseline uses main at 63fcb92. The review uses the integrated production build with synthetic network fixtures, Chrome and reduced motion. External requests were blocked, so the older remote fonts use fallbacks. The comparison covers 11 routes at two widths. Names and financial data are fictional.

| Screen | 390px baseline | 390px redesign | Desktop baseline | Desktop redesign |
|---|---|---|---|---|
| Accountant finance | [before](accountant-finance-390-before.png) | [after](accountant-finance-390-after.png) | [before](accountant-finance-1440-before.png) | [after](accountant-finance-1440-after.png) |
| Hr operations | [before](hr-operations-390-before.png) | [after](hr-operations-390-after.png) | [before](hr-operations-1440-before.png) | [after](hr-operations-1440-after.png) |
| Sign in | [before](sign-in-390-before.png) | [after](sign-in-390-after.png) | [before](sign-in-1440-before.png) | [after](sign-in-1440-after.png) |
| Parent parent portal | [before](parent-parent-portal-390-before.png) | [after](parent-parent-portal-390-after.png) | [before](parent-parent-portal-1440-before.png) | [after](parent-parent-portal-1440-after.png) |
| Principal academics | [before](principal-academics-390-before.png) | [after](principal-academics-390-after.png) | [before](principal-academics-1440-before.png) | [after](principal-academics-1440-after.png) |
| Principal admissions | [before](principal-admissions-390-before.png) | [after](principal-admissions-390-after.png) | [before](principal-admissions-1440-before.png) | [after](principal-admissions-1440-after.png) |
| Principal dashboard | [before](principal-dashboard-390-before.png) | [after](principal-dashboard-390-after.png) | [before](principal-dashboard-1440-before.png) | [after](principal-dashboard-1440-after.png) |
| Student dashboard | [before](student-dashboard-390-before.png) | [after](student-dashboard-390-after.png) | [before](student-dashboard-1440-before.png) | [after](student-dashboard-1440-after.png) |
| Student scheduling | [before](student-scheduling-390-before.png) | [after](student-scheduling-390-after.png) | [before](student-scheduling-1440-before.png) | [after](student-scheduling-1440-after.png) |
| Teacher announcements | [before](teacher-announcements-390-before.png) | [after](teacher-announcements-390-after.png) | [before](teacher-announcements-1440-before.png) | [after](teacher-announcements-1440-after.png) |
| Teacher attendance scanner | [before](teacher-attendance-scanner-390-before.png) | [after](teacher-attendance-scanner-390-after.png) | [before](teacher-attendance-scanner-1440-before.png) | [after](teacher-attendance-scanner-1440-after.png) |

## Run the regression suite

Follow the [setup guide](../README.md#reproduce) to build the frontend and install playwright-core locally. Run the following from the repository root in PowerShell with Chrome installed.

```powershell
$env:NODE_PATH="$env:TEMP/nagari-local-ui-test/node_modules"
node checks/redesign.cjs
node checks/design31.cjs
node checks/scheduleui.cjs
```

Pass a number from 32 through 43 to redesign.cjs for one scenario group. The suite intercepts API requests in the browser. It does not sign in to a real school. For the optional gate exercise, build with VITE_OFFLINE_ARRIVALS=1 locally, run node checks/gateui.cjs, then rebuild with the variable removed. Do not enable offline collection in production.

## Results and scope

- Navigation and authentication cover seven roles, keyboard activation and return focus, session expiry, unexpected routes, restricted routes, a leading-zero code and an unsuccessful sign-in followed by retry.
- The task checks cover notice retries, mock resume and failed saves, revoked family records, CSV preview, duplicate scans, disconnected collection, timetable and print layout, kobo arithmetic, moderation and stock changes.
- Chrome sampled 320, 390, 768 and 1440 CSS pixels. The announcements test doubles root text size and checks overflow. It checks heading roles and keyboard interaction. Native assistive technology, browser zoom, real scanners and printer hardware still need human review.
- With a 250 ms delay on announcements, observed layout shift on main was zero at all four widths. The integrated build measured zero at the first three widths and about 0.0007 at 1440. These are isolated local samples.
- Production JS changed from 394.31 to 393.91 kB and CSS from 59.63 to 62.33 kB uncompressed. Self-hosted Latin fonts add about 80 kB on first use, with additional subsets loaded by character coverage.
- [Token contrast](../README.md#contrast) includes 15.79 for body text on white and 10.74 for the primary button. This is not certification of every existing style.
- The staff summary shows only what the authorized endpoints return. Operations lists are limited to the recent records returned by the backend. Data entry and transactions still require server authorization.

The combined run caught a staff notice regression introduced during student changes. It also caught undersized controls and a narrow timetable overflow during development. The final automated checks passed after fixes.
