# TaxReady — System Architecture

This document details the runtime topology, relational data model, role-gated state machine, optimistic UI & WebSocket sync flows, caching strategy, and background job architecture of **TaxReady**.

---

## 1. System Topology & Containers

```mermaid
flowchart TB
    Browser["Browser Client (React 19 + TypeScript + Redux Toolkit)"]

    subgraph DockerCompose["Docker Compose Stack"]
        Frontend["Vite Dev Server (frontend:5173)"]
        Backend["Daphne ASGI Server (backend:8000 — Django 6 + DRF + Channels)"]
        Worker["Celery Worker (worker — filings.send_batch_reminders)"]
        Postgres[("PostgreSQL 16 (postgres:5432 -> host 5434)")]

        subgraph Redis["Redis 7 (redis:6379 -> host 6380)"]
            RedisCache["DB 0: Dashboard Metrics Cache (TTL 300s)"]
            RedisBroker["DB 1: Celery Broker"]
            RedisResults["DB 2: Celery Result Backend"]
            RedisChannels["DB 3: Channels Layer (socket_timeout 15s)"]
        end
    end

    Browser -->|"Static & HMR (HTTP :5173)"| Frontend
    Browser -->|"REST API + JWT Refresh (HTTP :8000)"| Backend
    Browser <-->|"WebSocket /ws/sync/?token=JWT"| Backend

    Backend -->|"ORM + select_for_update()"| Postgres
    Backend -->|"Cache Read / Delete"| RedisCache
    Backend -->|"Queue Task (.delay)"| RedisBroker
    Backend <-->|"Publish / Subscribe"| RedisChannels

    Worker -->|"Consume Tasks"| RedisBroker
    Worker -->|"Store Results"| RedisResults
    Worker -->|"Query Cases & Bulk Audit Log"| Postgres
    Worker -->|"Broadcast REMINDER_SENT"| RedisChannels
```

---

## 2. Relational Database Schema (PostgreSQL)

All tables use UUID primary keys and timezone-aware UTC timestamps.

```mermaid
erDiagram
    users ||--o{ filing_cases : "preparer_id (PROTECT)"
    users ||--o{ filing_cases : "client_id (PROTECT)"
    users ||--o{ audit_activity_logs : "actor_id (PROTECT)"
    filing_cases ||--o{ filing_line_items : "filing_case_id (CASCADE)"
    filing_cases ||--o{ audit_activity_logs : "filing_case_id (CASCADE)"

    users {
        uuid id PK
        varchar name
        email email UK
        varchar password
        varchar role "PREPARER | CLIENT"
        boolean is_active
        boolean is_staff
        timestamptz created_at
    }

    filing_cases {
        uuid id PK
        uuid preparer_id FK
        uuid client_id FK
        smallint tax_year "2000..2035 (indexed)"
        varchar title
        varchar status "DRAFT | SUBMITTED | IN_REVIEW | CHANGES_REQUESTED | FILED"
        numeric estimated_tax "Decimal(12,2)"
        text reviewer_notes
        timestamptz updated_at
        timestamptz created_at
    }

    filing_line_items {
        uuid id PK
        uuid filing_case_id FK
        varchar category "INCOME | DEDUCTION | EXPENSE | CREDIT"
        varchar description
        numeric amount "Decimal(12,2) >= 0.01"
        boolean is_verified
        timestamptz created_at
    }

    audit_activity_logs {
        uuid id PK
        uuid filing_case_id FK
        uuid actor_id FK
        varchar action "CASE_CREATED | CASE_UPDATED | LINE_ITEM_* | STATUS_CHANGED | REMINDER_SENT"
        varchar previous_status
        varchar new_status
        timestamptz created_at
    }
```

### Shared Tax Calculation Formula

Both backend (`backend/filings/state_machine.py` using `Decimal`) and frontend (`frontend/src/utils/tax.ts` using exact integer-cent arithmetic) compute identical figures:

```text
net_taxable   = max(0, sum(INCOME) - sum(DEDUCTION) - sum(EXPENSE))
estimated_tax = max(0, round(net_taxable * 0.22 - sum(CREDIT), 2))
```

---

## 3. Role-Gated Workflow State Machine

Transitions are validated strictly in `backend/filings/state_machine.py` (`ALLOWED_TRANSITIONS`) inside `@transaction.atomic` + `select_for_update()` row locks (`backend/filings/services.py`). Invalid transitions return HTTP `400` with `{ "code": "INVALID_STATUS_TRANSITION" }`.

```mermaid
stateDiagram-v2
    [*] --> DRAFT : PREPARER creates case (POST /filings)

    DRAFT --> SUBMITTED : CLIENT submits wizard
    DRAFT --> IN_REVIEW : PREPARER starts review

    SUBMITTED --> IN_REVIEW : PREPARER opens review

    IN_REVIEW --> CHANGES_REQUESTED : PREPARER requests changes
    IN_REVIEW --> FILED : PREPARER finalizes return

    CHANGES_REQUESTED --> SUBMITTED : CLIENT resubmits wizard
    CHANGES_REQUESTED --> IN_REVIEW : PREPARER resumes review

    FILED --> [*] : Terminal locked state
```

### Mutation & Verification Guards

- **Filing Creation (`POST /filings`)**: `PREPARER` only (`403 UNAUTHORIZED_CASE_ACCESS` for `CLIENT`).
- **Case Access (`GET/PATCH /filings/{id}`)**: Strict ownership check (`case.preparer_id == user.id` for `PREPARER`, `case.client_id == user.id` for `CLIENT`; mismatch raises `403 UNAUTHORIZED_CASE_ACCESS`, missing/malformed ID raises `404 CASE_NOT_FOUND`).
- **Reviewer Notes (`reviewer_notes`)**: Only `PREPARER` can set or modify notes (`403 UNAUTHORIZED_CASE_ACCESS` for `CLIENT`).
- **Line Item Verification (`is_verified`)**: Only `PREPARER` can toggle `is_verified`, except when the case is locked in `FILED` (`400 INVALID_STATUS_TRANSITION`).
- **Client Editing Window**: Clients may update case metadata and add/edit/delete line items only while status is `DRAFT` or `CHANGES_REQUESTED`.

---

## 4. Optimistic UI, Cache Invalidation & Real-Time WebSocket Sync

All post-commit side effects (Redis metrics cache invalidation and Channels WebSocket broadcasts) run inside `transaction.on_commit()` (`_schedule_commit_effects` in `backend/filings/services.py`) so subscribers never observe uncommitted database state or stale cache values.

```mermaid
sequenceDiagram
    actor Preparer as Preparer Browser
    participant API as Daphne DRF + Services
    participant DB as PostgreSQL
    participant Cache as Redis Metrics Cache DB 0
    participant Channels as Redis Channels Layer DB 3
    actor Client as Client Browser

    Preparer->>Preparer: onQueryStarted patches getFilingById and getFilings caches immediately
    Preparer->>API: PATCH /filings/{id}/status or /items/{item_id}
    API->>DB: Acquire row lock, validate RBAC + state machine, persist + insert AuditActivityLog

    alt Validation or Transition Error (4xx)
        DB--xAPI: Rollback transaction
        API-->>Preparer: Structured JSON error (e.g. INVALID_STATUS_TRANSITION)
        Preparer->>Preparer: Execute .undo() patches + push error Toast
    else Transaction Committed
        DB-->>API: Commit succeeded -> fire transaction.on_commit()
        API->>Cache: delete_many(metrics keys for preparer & client)
        API->>Channels: group_send to user_client, user_preparer, and case_id
        API-->>Preparer: 200 OK FilingCaseDetail
        Preparer->>Preparer: Invalidate FilingList & DashboardMetrics tags
        Channels-->>Client: WS frame FILING_UPDATED (STATUS_CHANGED / LINE_ITEM_*)
        Client->>Client: Invalidate Filing, FilingList & DashboardMetrics tags
        Client->>Client: Increment unread badge, show banner + Live Status Sync toast
    end
```

### Frontend Authentication & WebSocket Lifecycle

1. **Single-Flight 401 Mutex (`frontend/src/store/api/baseApi.ts`)**:
   - Auth tokens persist under `taxready_auth_v1` in `localStorage`.
   - Concurrent `401` responses share one in-flight `refreshPromise` calling `POST /auth/refresh`.
   - On success, `updateAccessToken` updates Redux + `localStorage`, triggers `wsMiddleware` socket rotation, and replays pending queries. On failure, `logout()` clears credentials and resets RTK Query cache.
2. **Stale-Socket Guard (`frontend/src/store/wsMiddleware.ts`)**:
   - Connects to `/ws/sync/?token=<access>` (`JWTAuthMiddleware` in `backend/accounts/ws_auth.py`).
   - Socket handlers check `if (socket !== ws) return;` and detach callbacks during `closeSocket()`, preventing async `onclose` from an older socket from clobbering a newly refreshed connection.
   - Exponential backoff retries (`min(15000, 1000 * 2^attempts)`) except on intentional logout or auth rejection close code `4001`.

---

## 5. Celery Batch Reminders & Redis Dashboard Metrics Caching

```mermaid
sequenceDiagram
    actor Preparer as Preparer Browser
    participant API as SendRemindersView
    participant Broker as Redis Celery Broker DB 1
    participant Worker as Celery Worker
    participant DB as PostgreSQL
    participant Channels as Redis Channels Layer DB 3
    actor Client as Connected Client Browser

    Preparer->>API: POST /filings/send-reminders
    API->>API: Verify PREPARER role and count DRAFT & CHANGES_REQUESTED cases
    API->>Broker: send_batch_reminders_task.delay(preparer_id)
    API-->>Preparer: 202 Accepted (task_id, queued_count, status QUEUED)

    Worker->>Broker: Consume filings.send_batch_reminders
    Worker->>DB: Query DRAFT/CHANGES_REQUESTED cases for preparer
    Worker->>Worker: Log JSON event MOCK_REMINDER_DISPATCHED per case
    Worker->>DB: AuditActivityLog.objects.bulk_create(REMINDER_SENT entries)
    Worker->>Channels: broadcast_case_update(event=REMINDER_SENT)
    Channels-->>Client: WS frame REMINDER_SENT -> update timeline & notification badge
    Worker->>Worker: Log JSON event BATCH_REMINDER_COMPLETED
```

### Redis Metrics Caching (`backend/filings/cache.py`)

- Cache key pattern: `dashboard:metrics:<ROLE>:<USER_UUID>` with `METRICS_CACHE_TTL_SECONDS = 300`.
- Aggregates per-status case counts (`total_cases`, `counts_by_status`, `pending_review_count`, `changes_requested_count`, `filed_count`), `total_verified_deductions`, and `cached_at`.
- Automatically invalidated on commit for **both** the assigned preparer and client whenever cases are created/updated, line items are added/modified/deleted, or case statuses transition.

---

## 6. Frontend Module & Routing Map

```mermaid
flowchart LR
    App["App.tsx Routes"] --> Auth["Public: /login, /register"]
    App --> Shell["ProtectedRoute + AppShell (Sidebar, Search Ctrl+K, Bell, Avatar Menu)"]

    Shell --> Dash["/dashboard -> DashboardPage (KPI Cards + DataTable + CreateCaseModal)"]
    Shell --> Workspace["/filings/:id -> CaseWorkspacePage (Line Items + Verification + AuditTimeline)"]
    Shell --> Wizard["/filings/:id/wizard -> SubmissionWizardPage (3-Step Stepper + Inline Edit + Calculator)"]
    Shell --> Profile["/profile -> ProfilePage (Identity + Role Capabilities)"]
    Shell --> Settings["/settings -> SettingsPage (Role Overview + WebSocket Channel Status)"]
```

- **Styling & Containment (`frontend/src/index.css`)**:
  - Tailwind CSS v4 (`@tailwindcss/vite`) design tokens (`--brand-deep: #0a2e5c`, `--accent: #0c54b8`, `--bg-canvas: #f4f7fb`, `--radius-card: 16px`, `--radius-pill: 9999px`).
  - Responsive single-DOM tables turn into stacked cards on `<md`/`<sm` screens (`DataTable.tsx`, `CaseWorkspacePage.tsx`, `SubmissionWizardPage.tsx`), with `.scroll-region` bounded internal vertical/horizontal scrolling (`max-h-96`/`104`/`112`/`128`), sticky opaque table headers, and `wrap-break-word` guards.
