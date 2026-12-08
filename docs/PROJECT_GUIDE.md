# Nagari project guide

**Scope:** the public website, the school enquiry API, and the school management backend and portal. **Last checked:** 8 December 2026. This is the shared architecture and operations reference; the three repository READMEs are quick-start guides.

## System at a glance

| Repository | Responsibility | Production | Data and integrations |
| --- | --- | --- | --- |
| [`nagari`](https://github.com/Nagari-School-System/nagari) | Public website and school enquiry form | [nagari-schools.vercel.app](https://nagari-schools.vercel.app) | Calls the enquiry API; no school database |
| [`nagari-backend-api`](https://github.com/Nagari-School-System/nagari-backend-api) | FastAPI enquiry validation, storage, status review and notification | [nagari-api-prod.onrender.com](https://nagari-api-prod.onrender.com/health) | Neon Postgres and Resend |
| [`school_management_system`](https://github.com/Nagari-School-System/school_management_system) | Django school API, admin and React portal | [nagari-portal.vercel.app](https://nagari-portal.vercel.app/login) and [school-portal-api-prod.onrender.com](https://school-portal-api-prod.onrender.com/healthz) | Separate Neon Postgres project |

The website, enquiry API and school portal are separate deployments. The website cannot read school records directly; the school portal does not call the enquiry API.

```mermaid
flowchart LR
  Visitor["Prospective school"] --> Website["Next.js website<br/>Vercel"]
  Website -->|POST enquiry| Enquiry["FastAPI enquiry API<br/>Render"]
  Enquiry --> EnquiryDB[("Neon: enquiry data")]
  Enquiry -->|notification| Resend["Resend"]
  SchoolUser["Student or staff"] --> Portal["React portal<br/>Vercel"]
  Portal -->|JWT API calls| SchoolAPI["Django API and admin<br/>Render"]
  SchoolAPI --> SchoolDB[("Neon: school data")]
```

## Ownership and source of truth

The three Git remotes point to [Nagari-School-System](https://github.com/Nagari-School-System). Both Vercel projects are in the `nagari2` team. Render lists both API services in the workspace associated with `nagarischoolsystem@gmail.com`. Neon lists both projects under organization `org-solitary-lab-79611694`. The Resend account was established with the Nagari email during handover; verify its current sender and member permissions in Resend when changing mail configuration.

| System | Operational role | Where to inspect |
| --- | --- | --- |
| GitHub organization | Source, history, branch access and reviews | Repository Settings, Access, Actions and branch rules |
| Vercel `nagari2` | Website and portal builds, domains, frontend variables | Projects `nagari` and `school-management-system` |
| Render Nagari workspace | Enquiry API, school API, secrets and logs | Services `nagari-api-prod` and `school-portal-api-prod` |
| Neon organization | Two distinct production Postgres projects | `sparkling-wave-77361681` for enquiries; `blue-bar-71395711` for school data |
| Resend | Enquiry notification email | Sender verification, keys and delivery logs |
| Supabase | Legacy project reported transferred during handover; outside this three-app runtime | Nagari Supabase dashboard; ownership and contents need a separate check |
| Paystack | Account exists, no active application integration | No payment gateway in the current code |

Repository ownership is independent of hosting, databases, sender domains and secrets. Keep a Nagari-controlled administrator in each provider. This guide does not store passwords, recovery codes, database URLs or API keys.

## Repository and request flows

### Public website

`nagari` is a Next.js 16, React 19 and TypeScript app. `app/` contains routes and metadata, `components/` reusable sections, and `public/` static assets. `app/contact/page.tsx` submits JSON to the separate FastAPI service using `NEXT_PUBLIC_API_URL`. Sign-in links go to the portal's `/login` route. This repo has no database connection and cannot create school accounts.

The form calls `POST /api/demo-requests`. “Demo request” is a retained technical name for a real school enquiry, not a test environment. The browser does not store the submission.

### Enquiry API

In `nagari-backend-api`, `backend/app/main.py` defines FastAPI routes. `schemas.py` validates contact data. The hidden `website` field is a honeypot; a populated value returns a harmless success without saving. `rate_limit.py` limits submissions. `models.py` defines the `demo_requests` table and `New`, `Contacted` and `Completed` statuses. `email_service.py` sends a Resend notification when configured, with SMTP as an optional fallback.

The API commits the record before attempting email in a background task. Email failure leaves the record in Postgres with `email_sent=false`. Operators review or update requests with the `X-Admin-Key` protected GET and PATCH endpoints. There is no browser admin console for enquiries. `/health` checks the process; `/docs` exposes OpenAPI. Local SQLite is a development default; Render's `DATABASE_URL` points to Neon. `backend/neon.ts` does not replace that Render variable.

### School management

`accounts/` defines the custom user, roles, JWT login and identity endpoints. `school/models.py` defines school records; `school/admin.py` exposes administrative records. `school/views.py`, `academic_views.py` and `finance_views.py` serve APIs. `school/scheduling.py` and related services handle school operations. `core/` holds Django settings, URLs, logging and health routes. `frontend/src/` contains the React portal; `frontend/vercel.json` rewrites browser routes to the SPA entry.

The roles are `SUPER_ADMIN`, `PRINCIPAL`, `TEACHER`, `ACCOUNTANT`, `HR`, `STUDENT` and `PARENT`. Django enforces record access. Frontend role guards improve navigation but are not the authorization boundary. A student can read their own student record; a parent can read linked students' records where an endpoint supports parents. Finance results are scoped by role and relationship.

The portal provides overview, student records, staff attendance scanner, academics, scheduling, fees and announcements. Login calls `/api/token/`. Signed-out users are redirected to `/login`, preserving the requested path. `/signup` explains administrator-issued access; it does not register users. Google sign-in is not enabled. See [AUTH.md](AUTH.md).

## School data and process map

| Domain | Core process | Current interface |
| --- | --- | --- |
| Academic structure | Session, term, class, subject, enrollment, teacher assignment | Django admin; term/class API data |
| Attendance | Student/staff records and barcode scanning | Staff scanner; student summary and records |
| Teaching/results | Assessments, grades and published results | Staff academics; student My records |
| Timetable | Periods, rooms, availability, generated or manual entries | Staff scheduling; student timetable |
| Exams | Examinations, papers, candidates and seat allocation | Staff scheduling; student's own seat |
| Finance | Fee structures, invoices, invoice items and recorded payments | Staff finance; student/parent invoice view |
| Communications | Announcements, notifications and messages | Notices/notifications; some admin-only records |
| Library/transport | Books, loans, vehicles, routes and assignments | Django admin; student's own loan and route |
| HR/operations | Leave, payroll, inventory, incidents, medical and audit records | Mostly Django admin |

There is no browser checkout or Paystack code. A `Payment` model represents a staff-recorded payment against an invoice, not an online transaction. The student overview reads term, own profile, today's timetable, next exam and seat, invoices, attendance and notices from Django. Empty sections may mean the school has not entered or published corresponding records.

## Route reference

The public website uses `/` for the product page and `/contact` for enquiries. Its sign-in link opens the separate portal. The portal has public `/login` and `/signup` pages; `/dashboard`, `/my-records`, `/attendance/scanner`, `/academics`, `/scheduling`, `/finance` and `/announcements` require an authenticated session. `/my-records` is student-only; staff-only routes include the scanner and academics. The server independently checks each API action.

| School API prefix or route | Purpose |
| --- | --- |
| `/api/token/`, `/api/token/refresh/`, `/api/auth/me/` | JWT login, refresh and current account |
| `/api/students/{id}/portal/`, `/api/attendance/`, `/api/attendance/scan/` | Student record and attendance; scan accepts staff JWT or a configured device key |
| `/api/terms/`, `/api/classes/`, `/api/rooms/`, `/api/timetable/{term_id}/` | Academic structure and timetable reads |
| `/api/timetable/entries/`, `/api/scheduling/generate-timetable/` | Manual or generated timetable changes |
| `/api/exams/papers/`, `/api/scheduling/generate-seating/`, `/api/scheduling/seating/{paper_id}/` | Exam papers and seating |
| `/api/academics/assessments/`, `/api/academics/roster/{assessment_id}/`, `/api/academics/grades/bulk-save/` | Assessment and grade work |
| `/api/finance/invoices/` | Role-scoped invoice listing |
| `/api/announcements/`, `/api/notifications/`, `/api/notifications/{id}/read/` | School communications |

The Django admin is at `/admin/` on the school API host. The enquiry API has `GET/POST /api/demo-requests` and `PATCH /api/demo-requests/{id}/status` on its own host. The two `/api` prefixes are unrelated; configure frontend URLs for the correct service.

## Data stores and legacy services

The enquiry and school APIs use **different Neon projects**. Never point both production `DATABASE_URL` variables at the same database. The school service uses a pooled URL for runtime requests and a direct `DATABASE_URL_UNPOOLED` for build-time migrations. The enquiry service uses SQLAlchemy and creates its current tables at startup. School schema changes are Django migrations in `school/migrations/` and `accounts/migrations/`.

The owner reported transferring a Supabase project during the ownership cleanup. The Supabase connection available for this review did not expose that Nagari project, so its ownership and contents could not be independently checked here. None of these three repositories imports a Supabase client or uses a Supabase URL at runtime. Inspect the Nagari Supabase dashboard and any external consumers before archiving or deleting it. A transfer does not change a Render connection string automatically.

Database URLs, JWT secrets, review keys, email credentials and scanner keys belong in provider settings or ignored local files. No production data or credentials belong in Git or documentation.

## Local development

Clone each repository from the organization. Local directory names can differ from GitHub repository names; moving a remote does not alter local files. Check `git remote -v` when working from an older clone. Use JavaScript lockfiles and each backend's Python requirements.

### Website

```sh
git clone https://github.com/Nagari-School-System/nagari.git
cd nagari
npm ci
cp .env.local.example .env.local
npm run dev
```

Set `NEXT_PUBLIC_API_URL` to the enquiry API origin, such as `http://localhost:8000`. Open `http://localhost:3000`. To submit the form locally, start the enquiry API and include this website origin in `CORS_ORIGINS`.

### Enquiry API

```sh
git clone https://github.com/Nagari-School-System/nagari-backend-api.git
cd nagari-backend-api/backend
python -m venv .venv
# Activate the environment.
python -m pip install -r requirements.txt
cp .env.example .env
python -m uvicorn app.main:app --reload --port 8000
```

The template uses a local SQLite file. Inspect request schemas at `http://localhost:8000/docs`. A saved request and a delivered notification are separate outcomes; an email test needs Resend and a verified sender.

### School API and portal

```sh
git clone https://github.com/Nagari-School-System/school_management_system.git
cd school_management_system
python -m venv .venv
# Activate the environment.
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

With no `DATABASE_URL` and no copied `.env`, Django uses local SQLite. The root `.env.example` instead selects local Postgres; configure that server before migrating if you use the template. In another terminal:

```sh
cd frontend
npm ci
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` to Django on port 8000. `VITE_API_URL`, if set, must include `/api`; the website's `NEXT_PUBLIC_API_URL` must not. In PowerShell, use `Copy-Item` for template copying and `.venv\Scripts\Activate.ps1` for virtual environment activation.

## Production configuration

| Deployment | Build and start | Important environment variables |
| --- | --- | --- |
| Vercel `nagari` | Next.js build from repo root | `NEXT_PUBLIC_API_URL` = enquiry API origin |
| Render `nagari-api-prod` | `cd backend && pip install -r requirements.txt`; Uvicorn | `DATABASE_URL`, `CORS_ORIGINS`, `RESEND_API_KEY`, `RESEND_FROM`, `NOTIFY_EMAIL`, `ADMIN_API_KEY`, `RATE_LIMIT_PER_HOUR` |
| Vercel `school-management-system` | Vite build with `frontend/` as root | `VITE_API_URL` = school API URL ending in `/api` |
| Render `school-portal-api-prod` | Python install, collectstatic, direct-URL migration; Gunicorn | `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `SECRET_KEY`, `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`; optional `BARCODE_SCANNER_API_KEY` |

Both Render services and both Vercel projects track `main` with automatic deployment on commits. Frontend environment values are compiled into browser assets, so changing them requires a new build. The school API allows the canonical portal origin in code and accepts additional origins through `CORS_ALLOWED_ORIGINS`. The enquiry API uses its separate `CORS_ORIGINS` setting.

The school Render build command observed in the dashboard is:

```sh
pip install -r requirements.txt && python manage.py collectstatic --no-input && DATABASE_URL=$DATABASE_URL_UNPOOLED python manage.py migrate
```

It starts with `gunicorn core.wsgi:application --bind 0.0.0.0:$PORT`. The repository also contains `build.sh` with a general build sequence; the current Render service uses the dashboard command above. Update both deliberately if that arrangement changes.

## Release and verification process

1. Make a branch in the relevant repository. Coordinate API-contract changes with the calling frontend.
2. Review `git status` and `git diff --check` for credentials, generated files, database URLs and accidental sample data.
3. Run checks: `npm run lint` and `npm run build` for the website; `python -m pytest` from enquiry API `backend/`; `python manage.py check`, `python manage.py test` and `npm run build` in school `frontend/`.
4. Merge or push the intended commit to `main`. Confirm that exact commit reaches a ready/live Vercel or Render deployment.
5. Verify the relevant flow: website contact form for enquiry changes; portal sign in, authorized API response and affected role screen for school changes. Check desktop and phone widths for UI changes.
6. If a deployment fails, inspect its build log before retrying. A green frontend build does not prove the API or database is healthy.

Useful read-only endpoints:

- Enquiry process: [`/health`](https://nagari-api-prod.onrender.com/health).
- School process liveness: [`/healthz`](https://school-portal-api-prod.onrender.com/healthz).
- School database readiness: [`/readyz`](https://school-portal-api-prod.onrender.com/readyz), which runs `SELECT 1` and returns HTTP 503 when the database is unavailable.
- School API route: [`/api/health/`](https://school-portal-api-prod.onrender.com/api/health/).
- Portal entry: [`/login`](https://nagari-portal.vercel.app/login); [`/signup`](https://nagari-portal.vercel.app/signup) explains administrator-issued access.

A successful `/healthz` does not establish database connectivity; use `/readyz` for that distinction. Render's free instances may take time to wake.

## Administration and access

Create school users and assign roles in [Django admin](https://school-portal-api-prod.onrender.com/admin/). Link each student or staff account to its profile before expecting records to appear. Role changes belong server-side. Browser route guards do not replace Django authorization.

The enquiry API has a separate `ADMIN_API_KEY` in the `X-Admin-Key` header. Keep it out of the public website and all `NEXT_PUBLIC_` variables. Resend manages sender verification and delivery; the presence of an API key does not prove the sender address is verified.

Review membership separately in GitHub, Vercel, Render, Neon, Supabase and Resend during access handover. Remove old personal access only after the Nagari identity can administer the relevant live resource. Rotate shared credentials when access changes, update provider settings and redeploy the dependent service.

## Sample data and data handling

`school/management/commands/seed_sample_school.py` creates idempotent **labelled sample records** for an existing student. It defaults to `test.student` and accepts `--student <username>`. It requires a student profile and teaching period, creates `SAMPLE`-prefixed records, and does not create a usable login password. Production deployment does not invoke it. Some generated modules are visible only in Django admin.

Do not run the command for a live school as an ordinary release step. If sample records are no longer wanted, inspect their `SAMPLE` markers and relationships before deletion; do not delete real student or finance records by a broad table or date filter.

The enquiry database stores prospective schools' contact details. The school database stores student, attendance, academic and financial records. Handle exports and backups accordingly. Browser and application logs omit tokens and request bodies where documented.

## Logs and troubleshooting

The portal logs compact `api_error` JSON in the browser console. Django writes `http_request` JSON to Render stdout. Both use `X-Request-ID` so a browser error can be matched to a backend request. See [LOGGING.md](LOGGING.md) for the field list and investigation process. The static Vercel portal has build logs, not a server application log.

| Symptom | First checks |
| --- | --- |
| Website form cannot submit | Browser network status, `NEXT_PUBLIC_API_URL`, enquiry `/health`, `CORS_ORIGINS` and Render logs |
| Form saved but no email | `email_sent`, Resend sender verification and delivery logs, Render `RESEND_*` settings |
| Portal sign in fails | Django `/readyz`, account active state, token response and Render logs |
| Portal school sections are empty | Role/profile link, term, class/enrollment, published grades, invoices and notices |
| Browser shows a CORS error | Exact deployed origin in the correct API setting: `CORS_ORIGINS` versus `CORS_ALLOWED_ORIGINS` |
| School migration fails | Direct `DATABASE_URL_UNPOOLED`, Neon project and connection permissions; Render build log |
| Site builds but old UI remains | Intended commit, Vercel production alias and a rebuild after frontend variable changes |
| Staff sees a missing feature | Check if it is a Django-admin-only model or a portal/API route |

## Known boundaries and maintenance

- The enquiry route and table retain “demo” in their names. Renaming requires a coordinated website, API and database migration.
- The enquiry rate limit is held in API process memory. It resets on restart and is not shared across multiple instances; use a shared limiter if traffic or abuse protection requirements grow.
- The enquiry API currently creates tables at startup with SQLAlchemy. Future schema changes need a reviewed migration process; `create_all` does not migrate existing columns.
- Public sign up and Google sign in are not implemented. School access is currently administrator provisioned.
- Paystack is not wired into these applications. Do not describe a staff-recorded payment as online checkout.
- Supabase is not a runtime dependency of these three repositories. Inventory its transferred project separately before deletion.
- Django admin covers more models than the React portal. Add a portal workflow only with an authorized API route and relevant tests.
- Update this guide, the three READMEs and provider settings together when URLs, providers, database projects, variable names or deployment commands change.
