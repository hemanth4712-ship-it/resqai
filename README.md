# RESQ AI — Emergency Response & Relief Coordination

> **Saving Time. Connecting Resources. Supporting Lives.**

RESQ AI is a simulation-first emergency coordination prototype. It connects incident intake, warehouse stock, fleet availability, explainable AI recommendations, and human-approved simulated delivery plans.

## Project layout

```text
frontend/
  backend/    # FastAPI API, database models, and tests
  src/        # React application and static assets
docs/
Dockerfile   # Single-service full-stack deployment
render.yaml
```

## What works in this prototype

- FastAPI REST API with JWT role checks, validation, audit records, and a SQLite development database. The browser starts a read-only demo session automatically; operator and admin actions remain protected.
- Optional PostgreSQL connection, including Supabase PostgreSQL via `DATABASE_URL`.
- React + TypeScript command center with responsive overview, emergency intake, agent network, warehouse inventory, fleet, Leaflet map, analytics, CSV/PDF export, notifications, and profile pages.
- Seven structured agent outputs coordinated into one plan. Deterministic analysis works without an AI key; optional Gemini summaries are server-side only.
- Human approval before inventory is deducted or a simulated vehicle is assigned.
- Simulation start, step, and reset controls. No real-world dispatch or route-safety claims.

## Run locally on Windows

Prerequisites: Python 3.11+ (the `py` launcher), Node.js 20+, and npm.

1. Copy `.env.example` to `.env`. Leave `DATABASE_URL` blank for a local SQLite database. Set a new random `JWT_SECRET_KEY`.
2. In PowerShell, install backend dependencies and start the API:

   ```powershell
   cd frontend\backend
   py -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
   ```

3. In a second terminal, install frontend dependencies and start Vite:

   ```powershell
   cd frontend
   npm.cmd install
   npm.cmd run dev
   ```

4. Open `http://localhost:5173`. API docs are at `http://localhost:8000/docs`.

The first backend start creates the schema and sample warehouses/fleet. Demo accounts:

The browser opens as **RESQ Demo Viewer** without a sign-in screen. This session can view data but cannot create or approve operations. Operator/admin accounts remain available for backend/API use.

| Role | Email | Password |
|---|---|---|
| Admin | `admin@resq.ai` | `ResqAdmin!2026` |
| Operator | `operator@resq.ai` | `ResqOps!2026` |

Change demo passwords and use a strong JWT secret before any shared or production deployment. Public registration creates viewer-only accounts.

## Connect Supabase PostgreSQL

The connection string shared in chat contains a password placeholder, so the database cannot connect until you add the actual password locally. Because the Gemini key was exposed in chat, revoke/rotate it before configuring Gemini.

1. In `.env`, set `DATABASE_URL` to a **newly copied** Supabase PostgreSQL connection string. Example format:

   ```text
   postgresql+psycopg://postgres:YOUR_NEW_DATABASE_PASSWORD@db.YOUR_PROJECT.supabase.co:5432/postgres?sslmode=require
   ```

   URL-encode special characters in the password. Use the Supabase session pooler connection string if direct database connectivity is unavailable on your network. The backend creates its tables on startup; review `docs/ARCHITECTURE.md` before applying schema changes to a shared database.

2. To enable Gemini summaries, set `GEMINI_API_KEY` to a **newly rotated** key in the root `.env` and set `GEMINI_MODEL=gemini-3.5-flash-lite` (the default). The key stays on the backend and is never compiled into the frontend.
3. Restart the backend. `GET /api/health` reports database connectivity. Without a Gemini key, agent analysis and database-grounded assistant answers still work deterministically.

Never paste service keys into source files, commits, frontend `VITE_*` variables, or screenshots. Do not use the exposed key again.

## Docker

With Docker Desktop installed, copy `.env.example` to `.env`, then run:

```powershell
docker compose up --build
```

The full app is served at `http://localhost:3000`, with API docs at `http://localhost:3000/docs`. Docker defaults to a persistent local SQLite volume. To use Supabase, set `DATABASE_URL` in `.env` first.

## Deploy the entire app as one service

The root `Dockerfile` builds the React frontend and packages it with FastAPI. FastAPI serves both the website and `/api` endpoints from the same origin, so the project deploys as **one web service**, not as separate frontend/backend services. The same-origin UI is available at `/`; the API health check is `/api/health`.

### Deploy on Render

1. Push this repository to GitHub.
2. In Render, choose **New → Blueprint**, select this repository, and apply the root `render.yaml`. If creating a Web Service manually, select **Docker** and leave the root directory as `.`.
3. Configure the prompted environment variables:
   - `DATABASE_URL`: your Supabase PostgreSQL connection string with `sslmode=require` (URL-encode special characters in the password). Use the Supabase session pooler URL if the direct host is unreachable.
   - `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`: your initial admin login. Use a unique strong password; these credentials are used only when the database has no users.
   - `GEMINI_API_KEY`: optional, and only a newly rotated key. Keep it in Render's backend environment variables, never in the frontend.
   - `GEMINI_MODEL=gemini-3.5-flash-lite`: optional model override; this is the default.
   - Render generates `JWT_SECRET_KEY` from the blueprint. Keep `APP_ENV=production`.
4. Deploy the single `resq-ai` service. Open the service URL; `/api/health` should return `{"status":"healthy","database":"connected","mode":"simulation-first"}`.

Production mode refuses to start without a persistent PostgreSQL URL and a strong JWT secret, and it does not create public demo admin accounts. Registering through the website creates viewer accounts; use the configured bootstrap admin for operations.

### Deploy the full app on Vercel

The `frontend/` directory is the Vercel project root. Its `app.py` exposes FastAPI, `requirements.txt` installs backend dependencies, and `vercel.json` builds the React application into `dist/` and includes that output in the FastAPI function bundle. FastAPI serves the built files and handles `/api/v1/*` on the same origin.

In Vercel, set **Root Directory** to `frontend` and select the FastAPI framework preset so the API is deployed with the UI. The build command is configured in `frontend/vercel.json`. Add these environment variables in **Project Settings → Environment Variables** for each deployment environment:

- `APP_ENV=production`
- `DATABASE_URL`: Supabase PostgreSQL connection string using `postgresql+psycopg://...` and `sslmode=require` (URL-encode special characters in the password; use the session pooler URL if needed).
- `JWT_SECRET_KEY`: a newly generated random secret of at least 32 characters.
- `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`: your initial admin login, with a unique strong password.
- `GEMINI_API_KEY`: optional; only configure a newly rotated key.
- `GEMINI_MODEL=gemini-3.5-flash-lite`: optional model override; this is the default.

Never put database passwords, JWT secrets, or Gemini keys in source files or `VITE_*` variables. The frontend calls `/api/v1` on its own origin; no `VITE_API_BASE_URL` or cross-origin CORS configuration is needed. Vercel's function is stateless, so use PostgreSQL rather than SQLite for production. The same root `Dockerfile` and `render.yaml` remain available for a single persistent Render service.

## Tests

```powershell
cd frontend\backend
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pytest
```

```powershell
cd frontend
npm.cmd install
npm.cmd run build
```

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the module layout, data model, interface map, safety boundaries, and delivery workflow.
