# Nagari School Management System

A Django REST backend and React/Vite/TypeScript frontend for school operations including attendance, academics, scheduling, examinations, finance, HR, library and transport.

## What is included

- JWT authentication and role-based access controls
- Student/parent data scoping and scheduling permissions
- Separate backend and frontend with database readiness endpoint
- Configurable teaching periods, breaks, teacher availability, and clash-safe timetable generation

Timetable periods and breaks are configured in Django admin under **Timetable periods**. Mark a period as a short break, long break, lunch, or other non-teaching period to keep it out of generation. Add teacher unavailable periods to block specific weekday slots. Administrators can also create lessons manually under **Timetable entries**; the same assignment, availability, and clash checks apply.

For Vercel, set the project root to `frontend`; its `vercel.json` provides the React route fallback required for refreshing paths such as `/login` while leaving `/api/...` requests alone. Set `VITE_API_URL` in Vercel to the deployed Django API base, including `/api`. The backend allows the production Nagari Vercel origin by default; preserve it if setting `CORS_ALLOWED_ORIGINS` in the backend environment. For online payments, set `FRONTEND_URL` to the deployed frontend and configure Paystack’s webhook URL as `https://<backend-host>/api/finance/paystack/webhook/`.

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

## Verify

Backend: `python manage.py test`. Frontend: `npm run typecheck` and `npm run build` from `frontend/`.

## Repository map

The canonical repository is `school_management_system/` inside the parent folder. `accounts/` and `school/` contain Django apps; `frontend/` contains the React client. `.env.example` documents configuration variables.

## Evidence and limitations

The Django test suite and system checks pass against a temporary test database. Frontend TypeScript validation and Vite production build pass. `/healthz` checks liveness; `/readyz` checks database connectivity.

Payment and messaging providers, production PostgreSQL, backups/restores and complete browser workflows have not been exercised. Set a unique `SECRET_KEY`, `DEBUG=False`, explicit hosts/CORS, and production database credentials before deployment. Do not use real student data in an unsecured demo.

The attendance scanner endpoint accepts staff JWT credentials for the web scanner. Unattended hardware can use `BARCODE_SCANNER_API_KEY` in the `X-Scanner-API-Key` header; provision a long random value in the server environment and trusted scanner devices. Use HTTPS for scanner traffic.

## License

No repository license file is included. Unless the project owner adds a license, do not assume the code, data or model artifacts may be redistributed or reused. Verify third-party data and model terms separately.
