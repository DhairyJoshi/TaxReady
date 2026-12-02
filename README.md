# TaxReady — Multi-Stage Tax & Compliance Filing Portal

Full-stack client-preparer tax compliance and filing portal featuring a multi-step submission wizard, strict role-based portfolio isolation, optimistic UI updates with automatic rollback, live WebSocket status synchronization, Redis-cached dashboard metrics, and Celery asynchronous batch reminders.

> Deep-dive ER diagrams, sequence diagrams, concurrency locks, and module details live in [ARCHITECTURE.md](ARCHITECTURE.md).

---

## High-Level Architecture

```mermaid
flowchart LR
    UI["React 19 + TypeScript (Vite :5173)"] -->|"REST API + JWT Refresh (:8000)"| API["Daphne ASGI (Django 6 + DRF + Channels)"]
    UI <-->|"WebSocket /ws/sync/?token=JWT"| API
    API -->|"ORM + Row Locks"| PG[("PostgreSQL 16 (:5432 / host :5434)")]
    API -->|"Metrics Cache (DB 0) & WS Layer (DB 3)"| Redis[("Redis 7 (:6379 / host :6380)")]
    API -->|"Delay Tasks (DB 1)"| Redis
    Redis -->|"Consume Queue"| Worker["Celery Worker (filings.send_batch_reminders)"]
    Worker -->|"Audit Logs & Queries"| PG
    Worker -->|"Broadcast REMINDER_SENT"| Redis
```

---

## Key Features & Portal Pages

### Roles & Capabilities
- **Tax Preparer (`PREPARER`)**:
  - Creates client filing cases (`POST /filings`) and assigns active clients.
  - Reviews submitted returns, edits reviewer notes (`PATCH /filings/{id}`), toggles per-line-item `is_verified`, transitions stages, and dispatches asynchronous batch reminders for `DRAFT` and `CHANGES_REQUESTED` cases (`POST /filings/send-reminders`).
- **Client / Taxpayer (`CLIENT`)**:
  - Views strictly assigned cases, completes the **3-step filing submission wizard** (`/filings/:id/wizard`), adds/edits/removes financial line items (`INCOME`, `DEDUCTION`, `EXPENSE`, `CREDIT`) with instant live tax preview, and receives real-time WebSocket updates without refreshing.

### Frontend Routes & Components
| Route | Page / Component | Key Capabilities |
|---|---|---|
| `/login`, `/register` | `LoginPage`, `RegisterPage` | JWT sign-in/registration, inline validation errors, quick-fill demo controls |
| `/dashboard` | `DashboardPage` | Role-adaptive KPI summary cards + skeleton states, client action strip, status/year/search filters, paginated `DataTable`, batch reminders, `CreateCaseModal` |
| `/filings/:id` | `CaseWorkspacePage` | Case header, reviewer notes editor (`PREPARER`), verification toggles with optimistic rollback, `AuditTimeline`, live update banner |
| `/filings/:id/wizard` | `SubmissionWizardPage` | 3-step `WizardStepper`, segmented category pills, inline row editing (`UpdateLineItem`), deep-blue live tax calculator, itemized Step 3 review |
| `/profile` | `ProfilePage` | Circular monogram avatar, user identity details, role capabilities list |
| `/settings` | `SettingsPage` | Portal role overview and real-time WebSocket channel status indicator |

---

## Tech Stack

| Layer | Technologies & Verified Versions |
|---|---|
| **Frontend** | React 19.3.1, TypeScript 5.9.3, Vite 8.4.1, Tailwind CSS 4.3.5 (`@tailwindcss/vite`), Redux Toolkit 2.16.0 / RTK Query, React Router 7.18.7, Lucide React 1.86.0 |
| **Backend** | Python 3.13, Django 6.1.3, Django REST Framework 3.18.3, SimpleJWT 5.5.1, Daphne 4.2.3, Django Channels 4.3.2, `channels-redis` 4.3.0 |
| **Async & Cache** | Celery 5.7.0, Redis 8.2.0 client / `redis:7-alpine`, `django-redis` 7.0.0 |
| **Database** | PostgreSQL 16 (`postgres:16-alpine`), `psycopg[binary]` 3.3.9 (local SQLite fallback when `POSTGRES_HOST` is unset) |
| **Testing & Quality** | Pytest 9.2.0 (`pytest-django`, `pytest-asyncio`), Vitest 5.1.2 (`@testing-library/react`, `jsdom`), ESLint 10, `tsc --noEmit` |

---

## Repository Structure

```text
TaxReady/
├── .env.example                 # Environment defaults (Postgres, Django, Redis/Celery, Vite URLs)
├── .gitignore                   # Ignores .env, .venv, node_modules, dist, db.sqlite3, caches
├── ARCHITECTURE.md              # Detailed architecture, ER schema, state & sequence Mermaid diagrams
├── README.md                    # Setup guide, API reference, stack overview
├── docker-compose.yml           # 5-service stack: postgres, redis, backend, worker, frontend
├── backend/
│   ├── accounts/                # Custom User model, JWT claim serializer, WS token auth, auth endpoints & tests
│   ├── common/                  # Domain exceptions & unified {code, message, details} error handler
│   ├── config/                  # Django settings, ASGI/WSGI routing, Celery app, root URL routing
│   ├── filings/                 # Models, state machine, RBAC services, Redis cache, Channels WS, Celery tasks, seed_data
│   ├── Dockerfile
│   ├── entrypoint.sh            # Runs Django migrations on backend startup when RUN_MIGRATIONS=1
│   ├── pytest.ini
│   └── requirements.txt
└── frontend/
    ├── public/favicon.svg       # TaxReady geometric SVG brand mark
    └── src/
        ├── __tests__/           # Vitest suites (optimistic rollback & WS, wizard/dashboard, workspace, shell, components, tax)
        ├── components/          # layout/AppShell, filings (AuditTimeline, CreateCaseModal), ui (DataTable, StatusBadge, CategoryBadge, WizardStepper, TaxReadyLogo, ErrorBanner, ToastViewport)
        ├── pages/               # DashboardPage, SubmissionWizardPage, CaseWorkspacePage, ProfilePage, SettingsPage, LoginPage, RegisterPage
        ├── store/               # Redux store, authSlice, notificationsSlice, wsMiddleware, api/baseApi & api/filingsApi
        └── utils/               # errors.ts (parseApiError), tax.ts (calculateTaxBreakdown), user.ts (getUserInitials)
```

---

## Workflow State Machine & Tax Formula

```mermaid
stateDiagram-v2
    [*] --> DRAFT : PREPARER creates case
    DRAFT --> SUBMITTED : CLIENT submits wizard
    DRAFT --> IN_REVIEW : PREPARER starts review
    SUBMITTED --> IN_REVIEW : PREPARER starts review
    IN_REVIEW --> CHANGES_REQUESTED : PREPARER requests changes
    IN_REVIEW --> FILED : PREPARER finalizes filing
    CHANGES_REQUESTED --> SUBMITTED : CLIENT resubmits wizard
    CHANGES_REQUESTED --> IN_REVIEW : PREPARER resumes review
    FILED --> [*]
```

- **Role Isolation**: A `CLIENT` can access and update only cases where `client_id == user.id` (and may modify details/items only in `DRAFT` or `CHANGES_REQUESTED`). A `PREPARER` can manage cases where `preparer_id == user.id`, edit `reviewer_notes`, toggle `is_verified`, and trigger batch reminders.
- **Shared Tax Calculation** (mirrored cleanly between backend `Decimal` in `backend/filings/state_machine.py` and frontend integer-cent math in `frontend/src/utils/tax.ts`):
  - `net_taxable = max(0, INCOME - DEDUCTION - EXPENSE)`
  - `estimated_tax = max(0, round(net_taxable * 0.22 - CREDIT, 2))`

---

## Frontend State & Real-Time Sync

1. **Authentication & Single-Flight 401 Mutex** (`frontend/src/store/api/baseApi.ts`, `authSlice.ts`):
   - Persists `{ user, accessToken, refreshToken }` in `localStorage` (`taxready_auth_v1`) and attaches `Authorization: Bearer <access>` headers.
   - Concurrent `401` responses share one in-flight `/auth/refresh` promise; refresh failure logs the user out and resets RTK Query state.
2. **Optimistic UI & Automatic Rollback** (`frontend/src/store/api/filingsApi.ts`):
   - `updateLineItem` and `updateFilingStatus` optimistically patch cached `getFilingById` (and active `getFilings` queries) in `onQueryStarted`.
   - Rejected API responses execute `.undo()` across all optimistic patches and display a structured error `Toast`; tag invalidation occurs only on success.
3. **WebSocket Live Sync** (`frontend/src/store/wsMiddleware.ts`):
   - Connects to `/ws/sync/?token=<jwt>` with exponential backoff (`min(15000, 1000 * 2^attempts)`) and a socket-reference guard (`socket !== ws`) during token refreshes.
   - Incoming `FILING_UPDATED` frames invalidate `[{ type: "Filing", id: case_id }, "FilingList", "DashboardMetrics"]`, update header notification badges, show a case live-update banner, and push `Toast` alerts for remote changes.
4. **Responsive Layout & Overflow Containment** (`frontend/src/index.css`):
   - Uses a clean blue light theme (`--brand-deep: #0a2e5c`, `--accent: #0c54b8`, `--bg-canvas: #f4f7fb`).
   - Tables adapt into single-DOM stacked cards on mobile viewports, and multi-row lists/tables, audit logs, reviewer notes, modals, and notification popovers use `.scroll-region` internal scrolling (`max-h-* overflow-y-auto`) with sticky headers.

---

## Core API Endpoints & Structured Errors

| Endpoint | Method | Role | Description |
|---|---|---|---|
| `/auth/register` | `POST` | Public | Register `CLIENT` or `PREPARER`, returning user summary + JWT pair |
| `/auth/login` | `POST` | Public | Authenticate email/password, returning user + JWT pair (`role`, `name`, `email` claims) |
| `/auth/refresh` | `POST` | Public | Exchange refresh token for a fresh access token |
| `/auth/clients` | `GET` | `PREPARER` | List active `CLIENT` users for case creation |
| `/filings` | `GET` | Both | Role-scoped, paginated filings (`status`, `tax_year`, `search`, `page`, `page_size`) |
| `/filings` | `POST` | `PREPARER` | Create a new `DRAFT` filing case and log `CASE_CREATED` |
| `/filings/{id}` | `GET`/`PATCH` | Both | Fetch case detail (with nested `line_items` & `audit_logs`) or update metadata/notes |
| `/filings/{id}/items` | `POST` | Both | Add a line item and recalculate `estimated_tax` |
| `/filings/{id}/items/{item_id}` | `PATCH`/`DELETE` | Both | Update fields, toggle `is_verified` (`PREPARER` only), or delete item |
| `/filings/{id}/status` | `PATCH` | Both | Validate transition via state machine, record `AuditActivityLog`, invalidate cache & broadcast WS |
| `/dashboard/metrics` | `GET` | Both | Return Redis-cached metrics (`total_cases`, `counts_by_status`, `total_verified_deductions`, `pending_review_count`) |
| `/filings/send-reminders` | `POST` | `PREPARER` | Enqueue Celery `filings.send_batch_reminders` task (`202 Accepted`) for `DRAFT` / `CHANGES_REQUESTED` cases |
| `/ws/sync/?token=<jwt>` | `WS` | Both | Persistent live update channel (`FILING_UPDATED`) |

### Error Envelope
All API errors normalize to:
```json
{
  "code": "INVALID_STATUS_TRANSITION | UNAUTHORIZED_CASE_ACCESS | VALIDATION_ERROR | CASE_NOT_FOUND | AUTHENTICATION_FAILED",
  "message": "Human-readable explanation",
  "details": {}
}
```

---

## Environment Variables (`.env.example`)

| Variable | Default (`.env.example` / Compose) | Purpose |
|---|---|---|
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | `taxready` / `taxready` / `taxready_secret` | PostgreSQL database credentials |
| `POSTGRES_HOST` / `POSTGRES_PORT` | `postgres` / `5432` (`5434` on host) | Database host & internal container port |
| `DJANGO_SECRET_KEY` | `dev-only-change-in-production-taxready-secret-key` | Django cryptographic & JWT signing key |
| `DJANGO_DEBUG` / `DJANGO_ALLOWED_HOSTS` | `True` / `localhost,127.0.0.1,backend` | Debug flag and allowed hostnames |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Allowed frontend origins |
| `REDIS_URL` | `redis://redis:6379/0` | Dashboard metrics cache (`6380` on host) |
| `CELERY_BROKER_URL` / `CELERY_RESULT_BACKEND` | `redis://redis:6379/1` / `redis://redis:6379/2` | Celery broker & result store |
| `CHANNELS_REDIS_URL` | `redis://redis:6379/3` | Django Channels layer URL |
| `VITE_API_URL` / `VITE_WS_URL` | `http://localhost:8000` / `ws://localhost:8000` | Browser-reachable API & WebSocket base URLs |

---

## Seeded Demo Accounts (Password: `TaxReady123!`)

Created idempotently via `python manage.py seed_data`:

- **Preparer 1:** `preparer@taxready.demo` — Elena Vance, CPA
- **Preparer 2:** `marcus.prep@taxready.demo` — Marcus Sterling, EA
- **Client 1:** `client@taxready.demo` — Jordan Rivera
- **Client 2:** `maya.client@taxready.demo` — Maya Lin
- **Client 3:** `devon.client@taxready.demo` — Devon Brooks

---

## Setup & Running

### Option A: Docker Compose (Recommended Full Stack)

1. Optionally copy `.env.example` to `.env` to customize ports or credentials (Docker defaults expose Postgres on host `5434` and Redis on host `6380` to avoid clashes with local `5432`/`6379` services).
2. Build and start PostgreSQL, Redis, Daphne Backend, Celery Worker, and Vite Frontend:
   ```powershell
   docker compose up --build -d
   docker compose exec backend python manage.py seed_data
   ```
   *(The `backend` entrypoint automatically runs `python manage.py migrate --noinput` when `RUN_MIGRATIONS=1`.)*
3. Access the portal at `http://localhost:5173` (Backend API & WebSocket at `http://localhost:8000`).

### Option B: Local Development & Verification

**Backend:**
```powershell
cd backend
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python manage.py migrate
python manage.py seed_data
pytest -v
```
*(In Docker, run `docker compose exec -T backend pytest -v` to verify against live PostgreSQL + Redis — all 21 backend tests covering auth, RBAC isolation, status transitions, line-item verification, metrics cache invalidation, Celery reminders, and WebSocket updates.)*

**Frontend:**
```powershell
cd frontend
npm install
npm test
npm run typecheck
npm run lint
npm run build
npm run dev
```
- `npm test` executes **14 Vitest tests across 6 test files** (`tax`, `optimistic` + WS lifecycle, `components`, `workspace`, `appShell`, and `wizardAndDashboard`).
