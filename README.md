# TripTogether

A mobile-friendly shared workspace for a Kathmandu–Pokhara trip. The dashboard opens with an editable browser-local sample. Use the account menu to register or sign in and plan with other people. Sample edits stay in that browser. Authenticated trips are stored in the API database.

For the $0 hosted setup, free-tier limits, backup procedures, and deployment audit, see [DEPLOYMENT.md](DEPLOYMENT.md). Signed-in workspaces include the group board for polls and discussions.

## Start with Docker Compose

Start Docker Desktop on macOS. From the repository root, run:

```sh
docker compose up --build
```

Open [TripTogether](http://localhost:8080) and the [interactive FastAPI docs](http://localhost:8001/docs). The command streams all three service logs. Add `-d` to run in the background. The repository works with the local development defaults on first boot.

| Service | Host access | Inside Compose |
| --- | --- | --- |
| web | http://localhost:8080 | Vite on web:5173 |
| api | http://localhost:8001/docs | FastAPI on api:8000 |
| db | SQL shell via the command below | PostgreSQL on db:5432 |

Compose creates a private project network. Browser requests to `/api` go through Vite to `api:8000`. FastAPI connects to `db:5432`. Host ports bind to loopback. PostgreSQL stores its data in the project’s named `trip_data` volume.

### Edit and reload

Edit React components, styles, and public assets under `frontend/` or Python modules under `backend/app/`. These directories are bind-mounted. Vite serves frontend updates and Uvicorn watches Python files for changes. Node modules and Python packages live in Linux image layers, so macOS dependencies cannot shadow them. With Docker Desktop, keep the repository under a shared directory. If frontend edits are missed, set `VITE_USE_POLLING=true` in `.env` and run `docker compose up -d web`.

The database must pass its readiness check before the API starts. The API runs `alembic upgrade head` before starting Uvicorn. The frontend waits for the API health check. If you add a migration during development, apply it with `docker compose exec api alembic upgrade head`. Inspect the applied revision with `docker compose exec api alembic current`.

### Configure development

Optionally copy `.env.example` to `.env` and edit the values. Run `docker compose up -d` to apply changes.

| Variable | Default | Purpose |
| --- | --- | --- |
| WEB_PORT | 8080 | Frontend host port |
| API_PORT | 8001 | API host port |
| VITE_USE_POLLING | false | Poll frontend source files when file events are unreliable |
| POSTGRES_PASSWORD | trips_local | Local database password. Use a URL-safe value because Compose embeds it in DATABASE_URL. |
| JWT_SECRET | Development-only signing key | Stable JWT signing key across reloads |
| SEED_PASSWORD | Set when seeding | Password for the four sample accounts |

PostgreSQL reads its initial password when it creates a new data volume. For an existing database, change the role password in PostgreSQL before updating the matching environment setting.

### Stop, rebuild and debug

| Operation | Command |
| --- | --- |
| Stop the foreground stack | Ctrl+C |
| Stop background services and retain their containers | `docker compose stop` |
| Resume stopped containers | `docker compose start` |
| Remove containers and network, retaining trips | `docker compose down` |
| Recreate the stack using existing images and data | `docker compose up -d` |
| Rebuild after npm dependency or frontend Dockerfile changes | `docker compose up -d --build web` |
| Rebuild after Python dependency or backend Dockerfile changes | `docker compose up -d --build api` |
| Check service status, health and mapped ports | `docker compose ps -a` |
| Follow individual service logs | `docker compose logs --tail=100 -f api` (substitute `web` or `db`) |
| Open a shell inside a running service | `docker compose exec api sh` or `docker compose exec web sh` |
| Inspect PostgreSQL tables | `docker compose exec db psql -U trips -d trips`, then `\dt` |
| Check the API directly | `curl -fsS http://localhost:8001/openapi.json` |
| Validate Compose configuration | `docker compose config --quiet` |

If startup stalls, inspect `docker compose logs db api` for database or migration errors. For a port conflict, change WEB_PORT or API_PORT in `.env` and rerun `docker compose up -d`. Ordinary source edits require only a save.

To populate the database with the Kathmandu–Pokhara trip, export a SEED_PASSWORD of at least 12 characters and run `docker compose exec -e SEED_PASSWORD api python -m app.seed`. Sample account names are listed below.

### Production

Use the standalone `compose.production.yaml` configuration. It builds static React assets served by Nginx, runs Uvicorn with the packaged Python code, and exposes the API through Nginx. It uses a separate Compose project and database volume by default. For an existing deployment, reuse its original project name with `-p` to retain access to its volume.

Create a private `.env.production` containing POSTGRES_PASSWORD and JWT_SECRET. Generate a separate value for each with `openssl rand -hex 32`. Set WEB_PORT to a free port if development is running. Terminate HTTPS at a reverse proxy forwarding to the loopback Nginx port. Production refresh cookies require HTTPS.

```sh
docker compose --env-file .env.production -f compose.production.yaml up -d --build
docker compose --env-file .env.production -f compose.production.yaml logs -f api
docker compose --env-file .env.production -f compose.production.yaml down
```

Production applies migrations on API startup. Rebuild the affected production image when releasing source changes.

## Run without Docker

Use Node 24+, npm, and Python 3.12+. From the repository root:

```sh
npm ci
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt
cd backend
export COOKIE_SECURE=false
export JWT_SECRET="$(openssl rand -hex 32)"
../.venv/bin/alembic upgrade head
../.venv/bin/uvicorn app.main:app --port 8000
```

In a second terminal at the repository root:

```sh
npm run dev
```

Open http://localhost:5173. Vite proxies /api to port 8000. SQLite is the zero-configuration development database. Set DATABASE_URL before migration and server startup to use PostgreSQL. Example format: `postgresql+psycopg://user:password@localhost:5432/trips`.

To populate the database with the four-member sample trip, run from backend with the same database environment:

```sh
read -rs SEED_PASSWORD
export SEED_PASSWORD
../.venv/bin/python -m app.seed
```

Use a password of at least 12 characters. Sign in as aarav@example.test (owner), maya@example.test, rohan@example.test, or sita@example.test (editors) using that password. Seed only a development database. The seed can run repeatedly and schedules the sample trip 12 days from creation.

## Architecture and delivery plan

- frontend/src contains the React/TypeScript dashboard, authenticated workspace, sample data, API client and accessible native modal forms. Tailwind and a local shadcn-style Button component provide presentation primitives.
- backend/app contains FastAPI routes, Pydantic validation, authentication, SQLAlchemy models and the sample seed. backend/migrations contains versioned Alembic migrations.
- Phase 1 provides registration, profiles, rotating sessions, trip CRUD and archiving, invitation roles, daily activities with authorship and reordering, equal splits, member balances and shared or personal tasks.
- Phase 2 adds WebSocket updates, activity logs, notifications, polls and comments. Proposed relations: Poll → Trip, PollOption → Poll, Vote → PollOption and User with one vote per user per poll. Comments reference trips, authors and optional activities. Notifications reference recipients and trips. ActivityLog references the trip and actor.
- Phase 3 adds Leaflet maps, budget allocations, settlement tracking and private documents. Proposed relations: Budget → Trip with one row per category, Settlement → Trip, paying member and receiving member, Document → Trip and uploading member. Document downloads must check membership.
- Phase 4 expands browser and accessibility testing, pagination, monitoring, backup/restore verification and deployment hardening.

Each trip owns memberships, invitations, itinerary days, expenses and a checklist. Days own activities, expenses own splits, and checklists own tasks. Foreign keys cascade dependent records. Memberships, itinerary dates, split recipients and expense request IDs have scoped uniqueness constraints.

Shared workspaces refresh on active interaction or focus, throttled to once per 30 seconds. Mutations compare a trip-wide version in the same transaction as the change. This can reject simultaneous edits to different items but keeps version handling consistent. Money is stored in integer paisa. Equal splits distribute leftover paisa in member-ID order and retain the original participants when membership changes. Personal tasks are visible only to their assignee.

## API and migrations

Interactive API documentation is at http://localhost:8000/docs for local development, at http://localhost:8001/docs for development Compose, or /docs through production Nginx. The machine-readable schema is at /openapi.json.

| Method and path (prefix /api) | Operation |
| --- | --- |
| POST /auth/register, /auth/login | Return a short-lived bearer JWT and set the HTTP-only refresh cookie |
| POST /auth/refresh, /auth/logout | Rotate or invalidate the refresh session |
| PUT /profile | Update display name and HTTPS profile image URL |
| GET /trips?offset=0 | List up to 50 authorized trip workspaces |
| POST /trips | Create a trip and owner membership |
| PUT, DELETE /trips/{id} | Owner-only trip updates, archive or permanent deletion |
| POST /trips/{id}/invitations | Create a seven-day editor or viewer invitation |
| POST /invitations/{token}/accept | Join with the link's assigned role |
| POST /trips/{id}/activities, PUT /trips/{id}/activities/{item} | Add or edit an activity |
| POST /trips/{id}/reorder | Set ordered activity IDs for a day |
| POST /trips/{id}/expenses | Record an expense and equal member splits |
| POST /trips/{id}/tasks, PUT /trips/{id}/tasks/{item} | Create, assign and complete tasks |

Send Authorization: Bearer followed by the access token. Trip changes (except issuing invitations) require If-Match containing the current numeric version. A 409 indicates a version conflict or duplicate expense. Reload before retrying. Passwords use salted scrypt hashes. Refresh tokens and invitation tokens are stored as digests. Sensitive authentication routes have a per-process request limit. Deployment with multiple replicas requires a shared rate limiter.

Run migrations from backend using the same DATABASE_URL as the service:

```sh
../.venv/bin/alembic current
../.venv/bin/alembic upgrade head
```

## Verification

```sh
npm run build
.venv/bin/pip install pytest httpx
cd backend
../.venv/bin/python -m pytest -q
```

Tests migrate an isolated database and exercise registration, trip isolation, invitation acceptance, viewer and editor restrictions, stale writes, private tasks, activity ordering, exact equal splits, duplicate expense rejection, cascading deletion, refresh rotation and the repeatable seed. For PostgreSQL coverage, set TEST_DATABASE_URL to a fresh disposable database before running the suite.

### Run the local frontend with Neon Postgres

After the Neon CLI pulls credentials, install the native Python dependencies in the root virtual environment as described above. From the repository root run `npm run dev:neon-api`, then run `npm run dev` in another terminal. The API launcher loads the ignored CLI environment file, applies Alembic migrations through the direct URL, and serves FastAPI on loopback. This uses the linked Neon branch for real data, including writes. The default Docker Compose workflow uses its own local PostgreSQL database.
