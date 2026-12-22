# Contributing to Nagari

Start with the [implementation plan](docs/IMPLEMENTATION_PLAN.md), [architecture and operations](docs/PROJECT_GUIDE.md) and [authentication guide](docs/AUTH.md). Work from the issue's dependencies. While waiting for an API, agree on a fictional request, response, error and permission example with its owner. Keep mock data out of production.

## Get a local copy

Use Git, Python 3.12 and Node 20 with npm to match CI. Read-only collaborators should fork the public repository on GitHub, then clone their fork. Replace YOUR-LOGIN below. Writers can clone the upstream URL directly and use origin wherever upstream appears.

```sh
git clone https://github.com/YOUR-LOGIN/school_management_system.git
cd school_management_system
git remote add upstream https://github.com/Nagari-School-System/school_management_system.git
git fetch upstream
git switch -c codex/123-short-description upstream/main
```

Use your issue number. Check the [issue tracker](https://github.com/Nagari-School-System/school_management_system/issues) for the current assignee and dependencies. If someone else owns the issue, coordinate before starting.

## Start Django

Use a fresh clone with no .env and no inherited DATABASE_URL or DATABASE_URL_UNPOOLED. Check core/settings.py before migrations. Use local SQLite or a disposable local PostgreSQL database. Never use hosted credentials for development.

```sh
python -m venv .venv
```

Activate with `.\.venv\Scripts\Activate.ps1` on PowerShell or `source .venv/bin/activate` on macOS/Linux. If activation is blocked, invoke .venv/Scripts/python.exe directly on Windows.

```sh
python -m pip install -r requirements-test.txt
python manage.py migrate
python manage.py createsuperuser --username localadmin
python manage.py enroll_mfa localadmin
python manage.py runserver
```

During enrollment, enter the displayed setup key in a time-based authenticator, verify the current code and store the recovery code separately. Wait for the next code to sign in. See [MFA setup and recovery](docs/AUTH.md#enrollment-and-recovery).

Visit http://localhost:8000/admin/ with the local superuser. Django admin flags and portal roles are separate. Set the local administrator's portal role to SUPER_ADMIN. Create a class, a user named test.student with role STUDENT and a local password, then a StudentProfile linked to that user and class with a unique fictional admission number. In another activated shell at the root run `python manage.py seed_sample_school` once. If it reports a missing profile, verify that exact username and link. Use separate local accounts for negative permission checks.

## Start React

```sh
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173 and sign in as the student. Check My Records and confirm staff controls are inaccessible. Leave VITE_API_URL unset for the local /api proxy. For network failures check port 8000 and restart Vite after environment changes. For 403 responses check the role and linked profile before changing permissions.

## Submit one reviewable change

1. Agree on scope in the issue. Split large items into independently tested PRs. Include migrations, API examples, permission tests and loading, empty and failure states where relevant.
2. From the repository root run the following checks against local data.

```sh
python manage.py check
python manage.py makemigrations --check --dry-run
python manage.py test
cd frontend
npm run build
cd ..
git status --short
git diff --check
```

3. Stage only intended files with `git add <paths>`, review `git diff --cached`, commit and run `git push -u origin HEAD`. Never include .env files, tokens, local databases, real school records, restricted questions or identifiable screenshots. This repository is public.
4. Open a PR to Nagari-School-System/school_management_system main. Include Refs #123 for partial work or Closes #123 for the final accepted slice. Describe changed permissions, test commands and results, fictional screenshots, migration/backfill behaviour and rollback. Request review from the dependent module owner. Wait for CI and maintainer review. Main deploys automatically, so coordinate migrations with the maintainer.

## Update an existing branch

Commit your work first. From your feature branch, run these commands before requesting final review.

```sh
git fetch upstream
git merge upstream/main
git push origin HEAD
```

If Git reports conflicts, resolve them and rerun the checks before pushing. Use `git merge --abort` to cancel an in-progress merge if you need help. In your PR, flag unresolved decisions and explain how a reviewer can reproduce the change locally.

## Rights and third-party material

Read the [license notice](LICENSE). Submit only material you have permission to contribute. Document the source and terms of third-party assets and dependencies. Use fictional questions and records for demonstrations.
