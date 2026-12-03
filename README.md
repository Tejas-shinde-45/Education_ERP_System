# MES Wadia Education ERP

React JS (Vite) frontend, Django Python backend and PostgreSQL. The latest Wadia interface is served at /education/erp/. The React app signs in through a Django session and sends CSRF-protected changes to /api/workspace/.

## Project layout

- frontend/ contains the React pages, branded assets, timetable editor, attendance rings and PDF exports.
- backend/apps/accounts/ manages Django sessions, identities and access.
- backend/apps/timetable/ stores timetable boards and lesson placements and checks collisions before committing.
- backend/apps/academics/ provides subject-scoped study material, previews and bookmarks.
- backend/apps/students/ provides the SIS, notice feed, notifications and protected attachments.
- backend/apps/clubs/ and backend/apps/activities/ provide event review, club permissions, calendar, PRN attendance, certificates and append-only activity audit.
- backend/apps/quality/ provides the Wadia UI's collection API. Existing register-oriented screens use versioned compatibility collections in PostgreSQL. The destination application's original Django models and migrations remain in place.

## Local setup

On Windows, run run-local.ps1 from the repository folder. It initializes the local demo database and starts both services; open http://127.0.0.1:5173/education/erp/. Run stop-local.ps1 to stop the services started by the script.

Local development uses SQLite by default, so no database server or credentials are required. Set DJANGO_DEBUG=1 for local development. To use PostgreSQL locally, set DJANGO_DB_ENGINE=postgresql and configure POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_HOST and POSTGRES_PORT, or provide DATABASE_URL. Hosted deployments use PostgreSQL and must not use SQLite.

### Frontend-only preview

To run the frontend without Django or PostgreSQL, set `VITE_FRONTEND_PREVIEW=true` in `frontend/.env.local` (copy `frontend/.env.example`), then run `npm run dev -- --host 127.0.0.1 --port 5173` from `frontend/`. Preview records are fictional and edits are saved in this browser's local storage; they are not sent to Django or PostgreSQL. Remove or set the variable to `false` to use backend-integrated mode.

In backend/ using a Python virtual environment:

    python -m pip install -r requirements.txt
    python manage.py migrate

For a fictional evaluation workspace with DJANGO_DEBUG=1, run:

    python manage.py seed_wadia
    python manage.py runserver 127.0.0.1:8012

The local demo opens without a password. Use the **Demo account** dropdown in the sidebar to switch between Super Admin, Faculty/HOD and Student. The switcher works on loopback with Django debug enabled. Set WADIA_DEMO_ACCOUNT_SWITCHER=0 to use password sign-in in development. For password testing, set WADIA_DEMO_PASSWORD before seeding or use Django's changepassword command for existing accounts. Sample account IDs are admin, FAC-101 and NSU-25-08421. The seed command preserves existing rows on a repeat invocation.

In frontend/ with Node 22.13+ or Node 24:

    npm ci
    npm run dev -- --host 127.0.0.1 --port 5173

Open http://127.0.0.1:5173/education/erp/. Vite proxies API requests to 127.0.0.1:8012. The DJANGO_API_URL and DJANGO_CSRF_TRUSTED_ORIGINS environment variables configure other local addresses. Serve or proxy /api/ and the built React app on the same origin in deployment.

## Verification

Run python manage.py test and python manage.py makemigrations --check in backend/, and npm test and npm run build in frontend/. Local Django commands work with SQLite; hosted deployments use PostgreSQL.

The source archive is on codex/wadia-erp-source-backup. Only source and fictional fixture data are included. Browser-local and live institutional databases are separate from this code transfer. Container packaging is deferred.

## Hosted testing

### Vercel frontend preview

Use the repository root as the Vercel Root Directory. The root `vercel.ts` installs dependencies in `frontend/`, builds the Vite app into `dist/education/erp/`, redirects `/` to `/education/erp/`, and sends nested ERP paths to the SPA entry point. In the Vercel project settings, add `VITE_FRONTEND_PREVIEW=true` for the environments where you want the frontend-only preview. No Django URL or database is needed for that deployment. The existing backend-integrated mode remains available by setting the variable to `false`; to connect it on Vercel, also set `ERP_DJANGO_ORIGIN` to the Django service's HTTPS origin and allow the Vercel origin in Django's CSRF settings.

[Deploy the Django test API and its own PostgreSQL database on Render](https://render.com/deploy?repo=https%3A%2F%2Fgithub.com%2FTejas-shinde-45%2FEducation_ERP_System).

The blueprint creates free test resources, applies migrations and seeds fictional records once. Render's free PostgreSQL instances expire after 30 days. Use the generated service's HTTPS origin, without a path, as `ERP_DJANGO_ORIGIN` in Vercel's project Environment Variables, then redeploy the frontend. The Render setting `DJANGO_CSRF_TRUSTED_ORIGINS` must include the frontend's exact HTTPS origin. The blueprint trusts the existing Kohl Vercel URL.

The Vercel ERP opens directly to the **Demo account** dropdown. This public test mode requires a dedicated database initialized with fictional records. Anyone with the demo link can edit shared test records. The Django service reports fixture and database readiness at `/healthz`.
