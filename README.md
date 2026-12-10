# RESQ AI — Emergency Response & Relief Coordination

> **Saving Time. Connecting Resources. Supporting Lives.**

RESQ AI is a simulation-first emergency coordination prototype. It connects incident intake, warehouse stock, fleet availability, explainable AI recommendations, and human-approved simulated delivery plans.

## Project layout

```text
src/
  backend/    # FastAPI API, database models, and tests
  frontend/   # React application and static assets
docs/
Dockerfile   # Single-service full-stack deployment
render.yaml
```

## What works in this prototype

- FastAPI REST API with JWT login, role checks, validation, audit records, and a SQLite development database.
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
   cd src\backend
   py -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
   ```

3. In a second terminal, install frontend dependencies and start Vite:

   ```powershell
   cd src\frontend
   npm.cmd install
   npm.cmd run dev
   ```

4. Open `http://localhost:5173`. API docs are at `http://localhost:8000/docs`.

The first backend start creates the schema and sample warehouses/fleet. Demo accounts:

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

2. To enable Gemini summaries, set `GEMINI_API_KEY` to a **newly rotated** key in the root `.env`. The key stays on the backend and is never compiled into the frontend.
3. Restart the backend. `GET /api/health` reports database connectivity. Without a Gemini key, agent analysis and database-grounded assistant answers still work deterministically.

Never paste service keys into source files, commits, frontend `VITE_*` variables, or screenshots. Do not use the exposed key again.

## Docker

With Docker Desktop installed, copy `.env.example` to `.env`, then run:

```powershell
docker compose up --build
```

The frontend is served at `http://localhost:3000` and the API at `http://localhost:8000/docs`. Docker defaults to a persistent local SQLite volume. To use Supabase, set `DATABASE_URL` in `.env` first.

## Deploy the entire app as one service

The root `Dockerfile` builds the React frontend and packages it with FastAPI. FastAPI serves both the website and `/api` endpoints from the same origin, so the project deploys as **one web service**, not as separate frontend/backend services. The same-origin UI is available at `/`; the API health check is `/api/health`.

### Deploy on Render

1. Push this repository to GitHub.
2. In Render, choose **New → Blueprint**, select this repository, and apply the root `render.yaml`. If creating a Web Service manually, select **Docker** and leave the root directory as `.`.
3. Configure the prompted environment variables:
   - `DATABASE_URL`: your Supabase PostgreSQL connection string with `sslmode=require` (URL-encode special characters in the password). Use the Supabase session pooler URL if the direct host is unreachable.
   - `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`: your initial admin login. Use a unique strong password; these credentials are used only when the database has no users.
   - `GEMINI_API_KEY`: optional, and only a newly rotated key. Keep it in Render's backend environment variables, never in the frontend.
   - Render generates `JWT_SECRET_KEY` from the blueprint. Keep `APP_ENV=production`.
4. Deploy the single `resq-ai` service. Open the service URL; `/api/health` should return `{"status":"healthy","database":"connected","mode":"simulation-first"}`.

Production mode refuses to start without a persistent PostgreSQL URL and a strong JWT secret, and it does not create public demo admin accounts. Registering through the website creates viewer accounts; use the configured bootstrap admin for operations.

### If deploying the frontend on Vercel

The root `vercel.json` installs Vite from `src/frontend` and builds to `src/frontend/dist`, which fixes `vite: command not found`. In Vercel, set the project **Root Directory** to `.` (the repository root) and let `vercel.json` provide the build settings.

Vercel serves only the static frontend in this setup. To use it with the API, set `VITE_API_BASE_URL` in Vercel to `https://<your-render-service>/api/v1`, then set the Render service's `CORS_ORIGINS` to include your Vercel domain. For a single deployment containing both frontend and API, deploy the root Docker service on Render instead.

## Tests

```powershell
cd src\backend
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pytest
```

```powershell
cd src\frontend
npm.cmd install
npm.cmd run build
```

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the module layout, data model, interface map, safety boundaries, and delivery workflow.
