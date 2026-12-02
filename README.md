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

Create an empty PostgreSQL database and a user authorized to use it. Set POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_HOST and POSTGRES_PORT for the backend. Use a unique DJANGO_SECRET_KEY. For loopback development set DJANGO_DEBUG=1.

In backend/ using a Python virtual environment:

    python -m pip install -r requirements.txt
    python manage.py migrate

For a fictional evaluation workspace, set WADIA_DEMO_PASSWORD to a local password at least eight characters long and run:

    python manage.py seed_wadia
    python manage.py runserver 127.0.0.1:8012

Sample account IDs are admin, FAC-101 and NSU-25-08421. They use the password set at seed time. The command is for an empty evaluation workspace. It preserves existing rows on a repeat invocation. Accounts created from ERP administration can have their password set with Django's changepassword command.

In frontend/ with Node 22.13+ or Node 24:

    npm ci
    npm run dev -- --host 127.0.0.1 --port 5173

Open http://127.0.0.1:5173/education/erp/. Vite proxies API requests to 127.0.0.1:8012. The DJANGO_API_URL and DJANGO_CSRF_TRUSTED_ORIGINS environment variables configure other local addresses. Serve or proxy /api/ and the built React app on the same origin in deployment.

## Verification

Run python manage.py test and python manage.py makemigrations --check in backend/, and npm test and npm run build in frontend/. The Django tests use PostgreSQL.

The source archive is on codex/wadia-erp-source-backup. Only source and fictional fixture data are included. Browser-local and live institutional databases are separate from this code transfer. Container packaging is deferred.
