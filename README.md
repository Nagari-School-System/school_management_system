# Nagari school management system

[Interface guide and before-and-after screenshots](docs/design/README.md)

Nagari helps school staff record attendance, publish results, schedule classes and exams, and manage fees. Students sign in to view their own records, timetables and notices.

[Local setup](#local-setup) · [Contributor guide](CONTRIBUTING.md) · [Implementation plan](docs/IMPLEMENTATION_PLAN.md) · [Open issues](https://github.com/Nagari-School-System/school_management_system/issues) · [License](LICENSE)

## How the portal works

Django owns accounts, authorization, school records and the admin console. React, TypeScript and Vite provide the portal for students and staff. The public [Nagari website](https://github.com/Nagari-School-System/nagari) and its [enquiry API](https://github.com/Nagari-School-System/nagari-backend-api) are separate services.

**Portal:** [nagari-portal.vercel.app](https://nagari-portal.vercel.app/login) · **Django API:** [school-portal-api-prod.onrender.com](https://school-portal-api-prod.onrender.com/healthz) · **Admin:** [Django admin](https://school-portal-api-prod.onrender.com/admin/) · **Database:** Nagari Neon project `blue-bar-71395711`.

## Available features

| Area | Staff and admin | Student portal |
| --- | --- | --- |
| Accounts | Create users, assign roles and link profiles in Django admin | Sign in with an assigned username and password |
| Attendance | Scanner and attendance records | Attendance summary and My records |
| Academics | Assessments and grade entry | Published results in My records |
| Scheduling | Timetable generation, manual entries and exam seating | Timetable and own exam seat |
| Finance | Invoices and recorded payments | Own invoice balances and history |
| Communications | Announcements and notifications | Notices and notifications |
| Library and transport | Manage records in Django admin | Own loans and route in My records |
| HR, inventory and other models | Django admin records | No dedicated student pages |

This table reflects implemented screens and API routes. Many Django models are administered through Django admin and do not yet have full portal workflows. Payments are recorded by staff; there is no online checkout or Paystack integration.

Signed-out visitors to protected routes go to `/login`. `/signup` explains how a school administrator grants access; it does not register users. Google sign-in is not enabled. See [authentication](docs/AUTH.md) for the current model and future integration notes.

## Repository map

- `accounts/` — custom user, roles, JWT endpoints and profile links.
- `school/` — models, admin, API views, scheduling logic, migrations and tests.
- `core/` — Django settings, URL routing, request logging and health endpoints.
- `frontend/` — Vite portal and Vercel rewrite configuration.
- `docs/` — [project guide](docs/PROJECT_GUIDE.md), [logging](docs/LOGGING.md), [authentication](docs/AUTH.md) and [design](docs/design/README.md).

## Local setup

Install Git, Python 3.12 and Node.js 20 with npm. Use a fresh checkout with no hosted database variables. For a pull request, follow the [fork instructions](CONTRIBUTING.md#get-a-local-copy) first.

```sh
git clone https://github.com/Nagari-School-System/school_management_system.git
cd school_management_system
python -m venv .venv
```

Activate the environment with `.\.venv\Scripts\Activate.ps1` in PowerShell or `source .venv/bin/activate` on macOS or Linux. Start Django from the repository root.

```sh
python -m pip install -r requirements-test.txt
python manage.py migrate
python manage.py createsuperuser --username localadmin
python manage.py enroll_mfa localadmin
python manage.py runserver
```

For upgrades, follow the [privileged account transition and preflight](docs/AUTH.md#upgrade-from-password-only-accounts) before deploying.

During enrollment, enter the displayed setup key in a time-based authenticator, verify the current code and store the recovery code separately. Wait for the next code to sign in. See [MFA setup and recovery](docs/AUTH.md#enrollment-and-recovery).

Without `DATABASE_URL` or a copied `.env`, local development defaults to SQLite. The supplied `.env.example` instead shows how to use a local Postgres server; if you copy it, configure that database before running migrations. Keep a local `SECRET_KEY` in `.env` for any environment with `DEBUG=False`.

In a second terminal:

```sh
cd frontend
npm ci
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` to Django on port 8000 unless `VITE_API_URL` is set. `frontend/.env.example` shows the explicit API URL option. On PowerShell, activate the Python environment with `.venv\Scripts\Activate.ps1`.

## Validate and deploy

```sh
python manage.py check
python manage.py test
cd frontend
npm ci
npm run build
```

The Nagari Vercel team (`nagari2`) deploys the `frontend/` root from `main` as project `school-management-system`. Production uses `VITE_API_URL=https://school-portal-api-prod.onrender.com/api`. Render service `school-portal-api-prod` builds the same branch, installs Python requirements, collects static files, runs migrations using `DATABASE_URL_UNPOOLED`, then serves Django with Gunicorn using the pooled `DATABASE_URL`.

Render needs `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `SECRET_KEY` and appropriate `ALLOWED_HOSTS` and `CORS_ALLOWED_ORIGINS`. `BARCODE_SCANNER_API_KEY` is only needed for an unattended scanner. Do not commit environment files or credentials.

An idempotent `python manage.py seed_sample_school` command exists for the `test.student` account and creates clearly labelled `SAMPLE` records. It is a deliberate test-data operation, not a deployment step. See the [project guide](docs/PROJECT_GUIDE.md#sample-data-and-data-handling) before using it.

For architecture, all three repositories, deployment flows, ownership, operations and troubleshooting, read the **[Nagari project guide](docs/PROJECT_GUIDE.md)**.

For the complete page-by-page frontend redesign brief, see [Frontend redesign README](docs/FRONTEND_REDESIGN_README.md). It is structured for Google Stitch and includes roles, page content, workflows, states, responsive requirements, and accessibility requirements.

## Contributing

1. Pick an [assigned issue](https://github.com/Nagari-School-System/school_management_system/issues) and check its dependencies in the [implementation plan](docs/IMPLEMENTATION_PLAN.md). The plan includes future features.
2. Follow the [contributor guide](CONTRIBUTING.md) to create a branch, set up fictional student records and test access by role.
3. Run the checks above and open a pull request against main with the issue number and test results. Keep credentials and school records out of commits, logs and screenshots.

## License

All rights reserved. See the [license notice](LICENSE) for terms and exceptions.

## Release rehearsal

Read the [acceptance record and recovery runbook](docs/HANDOVER.md) before enabling new workflows. Run `python rehearse_restore.py` after installing test requirements for the disposable synthetic restore check.

### Moderating results

Use authenticated POST requests under /api/academics/. Assigned teachers create topics at topics/ and submit lesson-notes/ with topic_id, term_id, class_id, scheme_week (1–52), title and content. A different principal or administrator checks the weekly scheme and approves the topic and content together at lesson-notes/{id}/approve/. Configure Assessment weights, maximum scores and topic links in Django admin. Relative weights apply across the term.

Leadership reviews report-cards/publish/ with student_id, term_id and preview set to true. Check each mark and weighted average before repeating without preview to sign off. Recheck after concurrent changes. Position is off unless include_rank is true and counts higher released class averages at that moment. Corrections require correction_reason. Leadership can inspect report-cards/{student_id}/{term_id}/revisions/. The learner, linked guardians and leadership can GET report-cards/{student_id}/{term_id}/pdf/ with the same bearer authentication. PDF generation requires WeasyPrint native libraries. Older reports without frozen scores need a reviewed reissue.
