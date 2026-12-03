# Nagari School Management System

A full-stack school operations platform with a Django REST API and a React/Vite/TypeScript frontend. Modules cover attendance, academics, scheduling, examinations, finance, HR, library, and transport. JWT authentication and role-based permissions scope student and parent records across the API.

## Scheduling workflows

Administrators configure teaching periods, breaks, lunch, and teacher unavailability in Django admin. Timetable generation excludes non-teaching periods and unavailable slots. Manual timetable entries enforce the same teacher assignment, availability, and clash checks.

Attendance supports the web scanner with staff JWT credentials. Trusted unattended scanner devices can use `BARCODE_SCANNER_API_KEY` in the `X-Scanner-API-Key` header; the backend also provides `/healthz` and `/readyz` endpoints for process and database status.

## Run locally

```sh
# Backend, from school_management_system/
python -m venv .venv
# Activate .venv, then:
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver

# Frontend, in a second terminal
cd frontend
npm ci
npm run dev
```

The canonical source is this directory. `accounts/` and `school/` contain Django apps; `frontend/` contains the React client; `.env.example` documents configuration. Backend checks run with `python manage.py test`; frontend type checking and build commands are in its package scripts.

Production log locations, fields, and request-ID lookup are documented in [docs/LOGGING.md](docs/LOGGING.md).

## Deployment

For Vercel, set the project root to `frontend` and `VITE_API_URL` to the deployed API base including `/api`. Configure `SECRET_KEY`, `DEBUG=False`, allowed hosts/CORS origins, and database credentials in the backend environment.

The Nagari-owned API is `https://school-portal-api-prod.onrender.com`, backed by
the `nagari-school-portal` Neon project. Its Render build command installs
`requirements.txt`, collects static files, then runs Django migrations with the
direct `DATABASE_URL_UNPOOLED` connection. At runtime, `DATABASE_URL` uses the
pooled connection. Keep both URLs and `SECRET_KEY` in Render environment
settings, never in Git. The production portal is
`https://nagari-portal.vercel.app`; set its Vercel `VITE_API_URL` to
`https://school-portal-api-prod.onrender.com/api`.
Online checkout is currently disabled. Invoices and recorded payments remain available in the school system.
