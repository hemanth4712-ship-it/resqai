# RESQ AI architecture

## System boundaries

- **React + TypeScript + Vite** owns the operator command center, charts, forms, and OpenStreetMap/Leaflet visualization.
- **FastAPI** is the sole authority for authentication, role checks, validation, resource allocation, audit entries, simulation state, and Gemini requests.
- **SQLAlchemy** persists application data. Local development uses SQLite; `DATABASE_URL` selects PostgreSQL/Supabase.
- **Agent modules** return structured deterministic outputs. Gemini is an optional language synthesis layer and cannot allocate stock, change status, or dispatch a vehicle.
- **OpenStreetMap** provides map tiles. Coordinates, vehicle positions, and routes in this prototype are sample/simulated; no live road-safety claim is made.

## Project layout

```text
frontend/
  app.py           # Vercel FastAPI entrypoint
  requirements.txt # Backend dependencies for Vercel
  backend/
    app/
      agents.py     # Seven-agent workflow and explainable deterministic decisions
      database.py   # SQLite/PostgreSQL engine and request-scoped sessions
      main.py       # REST endpoints, authentication, approvals, simulation
      models.py     # SQLAlchemy entities and relationships
      schemas.py    # Pydantic request validation
      security.py   # Password hashing and signed JWTs
    tests/          # API and approval-gate tests
  src/
    api.ts          # API client
    App.tsx         # Navigation and functional module pages
    types.ts        # Shared API response types
    index.css       # Responsive dark command-center design system
  dist/             # Production frontend build
docs/
  ARCHITECTURE.md
Dockerfile          # Single-service frontend + API deployment
```

## Database entities

`users` stores a hashed password and role (`admin`, `operator`, `viewer`). `emergencies` stores validated location, affected population, requested food/water/medicine quantities, priority, lifecycle status, and a simulation marker. `warehouses` own `inventory` rows keyed by warehouse and category. `vehicles` store capacity, location, and availability. `agent_executions` persist structured agent output and approval state. `deliveries` record approved allocations and their simulated progress. `notifications` support the activity feed; `audit_logs` record privileged changes.

## Human approval transaction

1. An admin/operator runs analysis for an emergency.
2. The seven agent outputs are persisted as a proposal; analysis itself does not reserve stock.
3. An admin/operator explicitly approves. The API conditionally decrements each inventory row only when sufficient stock remains and conditionally assigns an available vehicle.
4. If any row or vehicle is no longer available, the transaction is rolled back and the operator must rerun analysis.
5. Delivery advancement is simulation-only. Reset restores allocations made by simulated deliveries.

Viewers can read and use the database-grounded assistant but cannot mutate or approve operational records. Emergency deletion and audit-log access are admin-only.

## Page structure

The sidebar separates Command (overview, emergencies), Intelligence (agent network), Logistics (inventory, warehouses, fleet, route map), Insights (analytics and notifications), and System (profile/settings). The dashboard and charts read the API; CSV export is generated from fetched records and PDF export uses the browser print dialog.

## Integrations and secrets

`DATABASE_URL`, `JWT_SECRET_KEY`, and `GEMINI_API_KEY` are backend-only environment variables. Gemini is contacted only by the backend. No key is placed in browser storage or a `VITE_*` variable. If no Gemini key exists, deterministic analysis and database facts remain available. When Gemini is configured but returns an error, the API reports an explicit upstream error rather than disguising it as a successful AI response.

## Current prototype scope

Weather and road conditions are explicitly unverified; maps show stored sample coordinates. There is no live dispatch integration, real-time vehicle telemetry, image upload, or live weather feed. These must be added behind independently verified providers and explicit safety review before any production use.
