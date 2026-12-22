# Portal authentication

The Django API owns accounts, roles, and student/staff profile links. The portal signs in through `/api/token/`; protected routes send signed-out visitors to `/login` and preserve the requested path for after sign-in. Accounts are provisioned by a school administrator. `/signup` is an access guide, not a public account creation endpoint.

## Enrollment and recovery

SUPER_ADMIN, PRINCIPAL, ACCOUNTANT and every Django staff or superuser account require a password plus a code. A missing enrollment blocks login. Nonprivileged users leave the code field empty.

1. In a private terminal install the pinned dependencies and run `python manage.py migrate`. Confirm the target database. Verify the user's identity independently with the school before provisioning or replacing a device.
2. Run `python manage.py enroll_mfa USERNAME`. Have the user enter the displayed setup key in a time-based authenticator using six digits and a 30-second period. Enter the current code at the hidden prompt. An unsuccessful verification rolls back the change.
3. Store the single-use recovery code separately. Avoid shared terminals, recorded shell output and screenshots. Use a fresh code at the next login. The portal sends `username`, `password` and `otp` to `POST /api/token/`. Invalid credentials return 401. Django admin accepts the same second factor.
4. For a lost phone, use the recovery code in the same field with the password. Then arrange verified replacement with `python manage.py enroll_mfa USERNAME --replace`. Use supervised replacement if both factors are lost. This rotates the device and recovery code. Existing privileged JWTs and admin sessions tied to the previous device stop working. Recovery alone does not rotate a lost device.

**Deployment** — Schedule an enrollment window before merging. Main deploys automatically. Ensure an operator can access the management command on the target release and arrange a private channel for enrollment. Migrate, enroll an administrator first and verify both login surfaces before enrolling the remaining privileged accounts. Existing password-only privileged sessions cannot continue. Protect database access and backups because the authenticator seed is stored in the OTP device table. Recovery codes are hashed. If enrollment fails, hold privileged traffic and correct the provisioning problem. Rolling back to the previous application restores password-only login, so keep privileged routes restricted during any rollback. Preserve the additive schema.

## Portal permissions

[Roles](../accounts/models.py) are checked against the current database user. [React routes](../frontend/src/App.tsx) control navigation. [School endpoints](../school/urls.py) enforce permissions independently. Requests below use the /api prefix.

| Role | Portal routes | Data and write limits |
| --- | --- | --- |
| SUPER_ADMIN, PRINCIPAL | Scanner, academics, scheduling, finance | School-wide attendance, student portal, grades, invoices and scheduling writes |
| TEACHER | Scanner, academics, scheduling | Current assigned classes for attendance, assigned class and term for timetables, subject/class/term for grades and exam candidates. No full student portal or invoice access |
| ACCOUNTANT | Finance | School invoices. No attendance rows, grades or scheduling writes |
| HR | Dashboard and announcements | No student records or finance |
| STUDENT | My records, scheduling, finance | Own attendance, portal, seats and invoices, own class timetable |
| PARENT | Scheduling and finance | Linked learners only for attendance, portal API, seats and invoices, linked classes for timetables |

All roles can view the dashboard, audience-filtered announcements, their own notifications and term/room reference lists. The scanner also accepts the separately provisioned hardware key for scans only. Django admin requires active staff status plus a school leadership role or Django superuser status, MFA and standard model permissions. Reserve this access for school-wide operators.

### Attendance and audit checks

Use `GET /api/attendance/` for the scoped list, `?student=ID` for one learner and `?format=csv` for student ID, date and status. A forbidden student filter returns 403. Removing a guardian link or teacher assignment changes the next request even with an existing token. The teacher's current term must cover the record date too. Test with fictional records and an unrelated class.

Audit entries use the existing details JSON field. Changes to role, active, staff, superuser and publication flags retain before and after values. Other changed fields are redacted. The request supplies the actor when available. Model signals cover individual saves and deletes on tracked models, not bulk updates or raw SQL. Audit history is read-only in admin.

## Google sign-in later

Google sign-in should exchange a Google identity token with the Django API, verify the token's issuer, audience and signature server-side, then resolve it to an existing, administrator-approved account. A Google email alone must never create a staff role or grant school access. Keep role and profile assignment in Django admin, and issue the same portal session shape used by password sign-in. Plan account linking, disabled users, and recovery before enabling the provider.

## Card lifecycle

Run migrations before opening Users → Manage cards in Django admin. Each existing nonempty barcode is backfilled unchanged. New accounts receive a code automatically. Link a staff or student profile before printing. Use Print or Reprint, then print the PNG at a size the school reader can resolve. Print counts represent generated images. Verify one sample with the actual reader before bulk issuance.

Replace invalidates the old card and issues a new one. Revoke leaves no valid code until Issue. A stale form fails and must be refreshed. Operations require an authorized school administrator and are audited without token values. Keep images private. Only Code 128 is generated. Scanner clients must report the symbology when available. Raw keyboard readers send only text and cannot distinguish the same text copied into a QR code. Keep QR disabled on readers under D01.

For rollback preserve the history table. Do not reverse the migration after issuing replacements. Earlier code can regenerate a token for a revoked user, so suspend scanning until credentials are reconciled.
