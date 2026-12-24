# Student workflow and role password guide

This guide walks through the student portal and explains how to set or reset local passwords for each portal role. Accounts and permissions are managed by Django; there is no shared password per role.

## Student workflow

1. **Sign in** at `/login` with the school-issued username and password. The first successful sign-in opens the student walkthrough. It introduces the student areas and can be reopened with **Role guide** above the sidebar links.
2. **Overview** (`/dashboard`) is the daily starting point. Check today's lessons, upcoming exam details, attendance, fee balance and recent notices. Sections may load independently; a missing section does not mean the rest failed.
3. **My records** (`/my-records`) contains the signed-in student's attendance counts, published results, library loans and transport information. It should not show another student's records or unpublished grades.
4. **Practice** (`/practice`) contains approved exam-style practice sets and reading material. Start or resume an attempt, answer one question at a time, and submit when ready. Answers and explanations stay hidden during an active attempt; submitted feedback is shown afterward.
5. **Schedule & exams** (`/scheduling`) shows the weekly timetable and published exam information. Student accounts have a read-only view.
6. **Fees** (`/finance`) lists the student's invoices, due dates, payments recorded by the school and remaining balances. The page does not itself collect online payments.
7. **Announcements** (`/announcements`) contains notices available to the student account.
8. Use **Role guide** whenever you want to revisit the walkthrough. Use the profile control in the sidebar to sign out.

On phones, the sidebar becomes the navigation drawer and the student shortcuts also appear in the bottom navigation. The server checks access on every protected API request; hiding a link is not the security boundary.

## Passwords and role accounts

Passwords belong to individual accounts, not roles. Two users with the same role should have separate usernames and passwords. The role controls which areas the account can use; changing a role does not automatically change its password.

The repository documents a local `test.student` demo account in [the screen guide](NEW_SCREENS_GUIDE.md). Treat that credential as local demo data only. Do not use it in production or copy it into new handoff notes. The sample-data command creates records for that student; it does not provision new usable role logins. In particular, its `sample.teacher` helper account is assigned an unusable password.

No verified local passwords are listed here for Parent, Teacher, Principal, Super Admin, Accountant or HR. Create or reset each account individually rather than trying a guessed common password.

| Portal role | Account to reset | Local password reset command |
| --- | --- | --- |
| Student | `test.student` or the actual student username | `python manage.py changepassword <student-username>` |
| Parent | Actual parent username | `python manage.py changepassword <parent-username>` |
| Teacher | Actual teacher username | `python manage.py changepassword <teacher-username>` |
| Principal | Actual principal username | `python manage.py changepassword <principal-username>` |
| Super Admin | Actual super-admin username | `python manage.py changepassword <admin-username>` |
| Accountant | Actual accountant username | `python manage.py changepassword <accountant-username>` |
| HR | Actual HR username | `python manage.py changepassword <hr-username>` |

Run the command from the repository root with the virtual environment active. Django prompts for the new password without placing it in the command history. Repeat it for each account that needs a change. In Django admin, an administrator can also open the user record and use its password-change link. Do not edit the stored password hash directly.

Before testing a role, confirm that its user account has the correct role and an active, linked student/staff/parent profile where required. Then sign in with that user's own username and newly assigned password. If the login fails, reset that exact account and verify it is active; do not change another account's password as a workaround.

## Safe local role testing

- Use synthetic school records and separate accounts for each role.
- Keep demo passwords in local setup notes or a private password manager, not in committed README files, screenshots or Git history.
- Verify the visible navigation and the server response for each role. A hidden link alone does not prove permission enforcement.
- Never use a real student's password or production account to test this local workflow.
