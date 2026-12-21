# Nagari school management system

The school operations backend and browser portal for Nagari. Django owns accounts, authorization, school records and the admin console. React, TypeScript and Vite provide the portal for students and staff. The public [Nagari website](https://github.com/Nagari-School-System/nagari) and its [enquiry API](https://github.com/Nagari-School-System/nagari-backend-api) are separate services.

**Portal:** [nagari-portal.vercel.app](https://nagari-portal.vercel.app/login) · **Django API:** [school-portal-api-prod.onrender.com](https://school-portal-api-prod.onrender.com/healthz) · **Admin:** [Django admin](https://school-portal-api-prod.onrender.com/admin/) · **Database:** Nagari Neon project `blue-bar-71395711`.

## Current product surface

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

## Run locally

Use Python compatible with the pinned Django version, Node.js and npm. From the repository root:

```sh
python -m venv .venv
# Activate .venv for your shell.
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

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

## Contributor resources

See the [phased implementation plan](docs/IMPLEMENTATION_PLAN.md) and [local setup and PR guide](CONTRIBUTING.md).
