# Nagari School Portal

School operations API and portal maintained by Nagari. Django serves the API and admin console; React, TypeScript, and Vite serve the browser portal.

- Portal: [nagari-portal.vercel.app](https://nagari-portal.vercel.app)
- API: [school-portal-api-prod.onrender.com](https://school-portal-api-prod.onrender.com/healthz)
- Database: Nagari-owned Neon Postgres

## Available workflows

| Area | Staff / admin | Student portal |
| --- | --- | --- |
| Attendance | Scanner and records | Attendance summary |
| Academics | Assessments and grade entry | Published results in My records |
| Scheduling | Timetable generation and exam seating | Timetable and own exam seat |
| Finance | Invoices and recorded payments | Own invoices and balances |
| Communications | Published announcements and notifications | Own updates and notifications |
| Library and transport | Django admin records | Own loan and route in My records |
| HR and inventory | Django models and admin records | Staff-only; no student pages |

The student dashboard uses the authenticated student's profile for timetable, next exam, fee balance, notices, and attendance. Online checkout is disabled; recorded payments are managed by staff. This table describes the current interface, not a promise that every model has a complete workflow.

The portal's visual direction is documented in [docs/design](docs/design/README.md). The overview displays the current timetable, next exam, fee balance, notices, and attendance from the API.

Signed-out visitors to protected portal routes are redirected to `/login`, and the public Nagari website links directly to that route. `/signup` explains the current access process: existing schools provision users through an administrator; new schools contact Nagari. Self-service registration and Google sign-in are not enabled yet.

## Local development

Use Python and Node.js versions compatible with `requirements.txt` and `frontend/package-lock.json`.

```sh
python -m venv .venv
# Activate it, then:
python -m pip install -r requirements.txt
cp .env.example .env
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

In another terminal:

```sh
cd frontend
npm ci
npm run dev
```

The Vite server proxies `/api` to Django on port 8000. `frontend/.env.example` documents the optional `VITE_API_URL` override.

## Sample school records

`python manage.py seed_sample_school` populates the existing `test.student` account with clearly labelled sample records. It creates a sample session, timetable, attendance, grades, exam seating, invoice and recorded payment, announcements, notification, library loan, transport route, and admin-only HR, stock, message, incident, and medical records. It is idempotent and does not create login credentials. Use `--student <username>` for a different existing student. Sample records have `SAMPLE` prefixes; keep them separate from real school data.

Some sample modules are visible only in Django admin because the student UI has no page for them yet. The command requires at least one teaching period.

## Checks

```sh
python manage.py check
python manage.py test
cd frontend
npm run build
```

## Deployment and configuration

Vercel uses `frontend/` as its project root and `VITE_API_URL=https://school-portal-api-prod.onrender.com/api`. Render installs `requirements.txt`, collects static files, and runs migrations through the direct Neon connection during build; the runtime uses the pooled connection.

Set `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `SECRET_KEY`, `ALLOWED_HOSTS`, and `CORS_ALLOWED_ORIGINS` in Render. Keep secrets out of Git. See [logging and request IDs](docs/LOGGING.md) for production troubleshooting.
