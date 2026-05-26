# Design: Initialize Project & Full Architecture

## Technical Approach

Monorepo with `backend/` (Go + Chi + SQLite) and `frontend/` (Vite + React 19 + TypeScript + Tailwind 4 + Dexie.js). Phased delivery: M1 (local-only) → M3 (backend) → M2 (sharing) → M4 (itemized) → M5 (settlement DP) → M6 (polling) → M7 (PWA polish). Domain types defined first in both languages, anchoring both sides. pnpm for all frontend commands.

## Architecture Decisions

| Decision | Choice | Alternatives | Rationale |
|---|---|---|---|
| State management | React Context + `useReducer` | Zustand, Redux | Minimal deps; Dexie `liveQuery` already provides reactive data. Simple context for group-scoped state. |
| IDB schema design | Dexie `stores()` with compound indexes | Raw IDB, idb library | Dexie provides versioning, transactions, liveQuery. Matches spec requirement. |
| Backend query layer | sqlc with raw SQL | GORM, sqlx | Type-safe generated code. No ORM overhead. Matches Go 1.24 patterns. |
| Split computation locale | Shared TypeScript → duplicated Go | Single language via WASM | Duplication is simpler. Golden tests ensure parity. WASM adds build complexity for no gain in MVP. |
| PWA strategy | Vite PWA plugin, precache app shell, runtime-cache API | Workbox manual | Plugin is zero-config for Vite. Meets M7 requirements. |

## Monorepo Structure

```
expense-divider/
├── docker-compose.yml
├── README.md
├── backend/
│   ├── cmd/server/main.go
│   ├── internal/
│   │   ├── api/          # Chi handlers, middleware, validation
│   │   ├── db/           # SQLite conn, sqlc queries, query files
│   │   ├── domain/       # Go structs: Group, Person, Expense...
│   │   ├── settlement/   # Balance calc, greedy + DP settlement
│   │   ├── sync/         # Push/pull, operation log, conflict detect
│   │   ├── sharing/      # Share links, join flow, person claiming
│   │   └── realtime/     # Polling controller, SSE (M6)
│   ├── migrations/       # Goose .sql files
│   └── go.mod
├── frontend/
│   ├── src/
│   │   ├── app/          # App entry, router, layout
│   │   ├── db/           # Dexie schema, query helpers
│   │   ├── domain/       # TS types, validation, split calc
│   │   ├── settlement/   # Balance + settlement algorithms
│   │   ├── sync/         # Outbox, push, pull, conflict UI
│   │   ├── sharing/      # Join flow, claiming
│   │   ├── components/   # Shared UI (ExpenseForm, ItemEditor...)
│   │   └── pages/        # Home, GroupDashboard, AddExpense, People, Export, Join
│   ├── public/           # PWA manifest, icons, sw
│   └── package.json
└── openspec/
```

## Frontend Component Tree

```
App (BrowserRouter)
├── Layout (Header + nav)
│   ├── Home                "/"            — group list, create
│   ├── GroupDashboard      "/groups/:id"  — balances, settlement, quick actions
│   │   ├── BalanceList
│   │   ├── SettlementList
│   │   └── ExpenseList
│   ├── AddExpense          "/groups/:id/expenses/new"
│   │   ├── PayerEditor
│   │   ├── DebtorEditor
│   │   └── ItemEditor (M4)
│   ├── EditExpense         "/groups/:id/expenses/:eid/edit"
│   ├── People              "/groups/:id/people"
│   ├── Export              "/groups/:id/export"
│   └── Join                "/join/:token"  (M2)
```

## Dexie.js IndexedDB Schema

| Table | Primary Key | Indexes | Notes |
|---|---|---|---|
| `groups` | `id` | `deleted_at` | soft-delete filter |
| `people` | `id` | `group_id`, `deleted_at` | |
| `group_members` | `id` | `group_id`, `device_id` | |
| `expenses` | `id` | `group_id`, `deleted_at`, `date` | |
| `expense_payers` | `[expense_id, person_id]` | `expense_id` | compound PK |
| `expense_debtors` | `[expense_id, person_id]` | `expense_id` | |
| `expense_items` | `id` | `expense_id`, `position` | |
| `expense_item_debtors` | `[expense_item_id, person_id]` | `expense_item_id` | |
| `settlement_transactions` | `id` | `group_id`, `status` | |
| `manual_payments` | `id` | `group_id`, `from_person_id`, `to_person_id` | user-entered cash transfers |
| `sync_operations` | `id` | `group_id`, `entity_id`, `action` | outbox |
| `sync_state` | `group_id` | — | `last_pulled_seq`, `last_pushed_seq` |
| `device_identity` | `id` (singleton) | — | device UUID |

All records have `created_at`, `updated_at`, optional `deleted_at`, and `sync_status: synced | pending | conflict`.

## Backend SQLite Schema

```sql
CREATE TABLE groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    default_currency TEXT NOT NULL DEFAULT 'USD',
    share_enabled INTEGER DEFAULT 0,
    share_code TEXT,
    share_token_hash TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
);

CREATE TABLE people (
    id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id),
    name TEXT NOT NULL, email TEXT, claim_status TEXT DEFAULT 'unclaimed',
    claimed_by_member_id TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
);
CREATE INDEX idx_people_group ON people(group_id);

CREATE TABLE group_members (
    id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id),
    display_name TEXT NOT NULL, linked_person_id TEXT REFERENCES people(id),
    device_id TEXT NOT NULL,
    created_at TEXT NOT NULL, last_seen_at TEXT NOT NULL
);
CREATE INDEX idx_members_group ON group_members(group_id);

CREATE TABLE expenses (
    id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id),
    description TEXT NOT NULL, amount INTEGER NOT NULL, currency TEXT NOT NULL,
    date TEXT NOT NULL, split_mode TEXT NOT NULL CHECK(split_mode IN ('expense_level','itemized')),
    notes TEXT, base_version INTEGER DEFAULT 1,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
);
CREATE INDEX idx_expenses_group ON expenses(group_id);

CREATE TABLE expense_payers (
    expense_id TEXT NOT NULL REFERENCES expenses(id),
    person_id TEXT NOT NULL REFERENCES people(id),
    amount_paid INTEGER NOT NULL,
    PRIMARY KEY (expense_id, person_id)
);

CREATE TABLE expense_debtors (
    expense_id TEXT NOT NULL REFERENCES expenses(id),
    person_id TEXT NOT NULL REFERENCES people(id),
    amount_owed INTEGER NOT NULL,
    source TEXT NOT NULL CHECK(source IN ('direct','derived_from_items')),
    PRIMARY KEY (expense_id, person_id)
);

CREATE TABLE expense_items (
    id TEXT PRIMARY KEY, expense_id TEXT NOT NULL REFERENCES expenses(id),
    description TEXT NOT NULL, amount INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('regular','rest')),
    position INTEGER NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
);
CREATE INDEX idx_items_expense ON expense_items(expense_id);

CREATE TABLE expense_item_debtors (
    expense_item_id TEXT NOT NULL REFERENCES expense_items(id),
    person_id TEXT NOT NULL REFERENCES people(id),
    amount_owed INTEGER NOT NULL, weight REAL, percentage REAL,
    PRIMARY KEY (expense_item_id, person_id)
);

CREATE TABLE settlement_transactions (
    id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id),
    from_person_id TEXT NOT NULL, to_person_id TEXT NOT NULL,
    amount INTEGER NOT NULL, currency TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid')),
    created_at TEXT NOT NULL, paid_at TEXT
);

CREATE TABLE manual_payments (
    id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id),
    from_person_id TEXT NOT NULL, to_person_id TEXT NOT NULL,
    amount INTEGER NOT NULL, currency TEXT NOT NULL,
    date TEXT NOT NULL, notes TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
    sync_status TEXT NOT NULL DEFAULT 'pending'
);
CREATE INDEX idx_manual_payments_group ON manual_payments(group_id);

CREATE TABLE sync_operations (
    id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id),
    entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, action TEXT NOT NULL,
    payload TEXT NOT NULL, client_created_at TEXT NOT NULL,
    device_id TEXT NOT NULL, member_id TEXT,
    base_version INTEGER,
    server_sequence INTEGER, server_received_at TEXT
);
CREATE INDEX idx_sync_group_seq ON sync_operations(group_id, server_sequence);
CREATE INDEX idx_sync_entity ON sync_operations(entity_type, entity_id);

CREATE TABLE share_links (
    id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id),
    token_hash TEXT NOT NULL UNIQUE, code TEXT,
    created_at TEXT NOT NULL, expires_at TEXT
);

CREATE TABLE devices (id TEXT PRIMARY KEY, first_seen_at TEXT, last_seen_at TEXT);
```

## API Route Tree (`/api/v1`)

```
GET    /health
POST   /groups
GET    /groups
GET    /groups/:id
PUT    /groups/:id
DELETE /groups/:id
POST   /groups/:id/share
DELETE /groups/:id/share
GET    /join/:token
POST   /join/:token
POST   /groups/:id/people
GET    /groups/:id/people
PUT    /groups/:id/people/:pid
DELETE /groups/:id/people/:pid
POST   /groups/:id/people/:pid/claim
POST   /groups/:id/people/:pid/unclaim
GET    /groups/:id/members
GET    /groups/:id/members/me
POST   /groups/:id/expenses
GET    /groups/:id/expenses
GET    /groups/:id/expenses/:eid
PUT    /groups/:id/expenses/:eid
DELETE /groups/:id/expenses/:eid
GET    /groups/:id/balances
GET    /groups/:id/settlement
POST   /groups/:id/manual-payments
GET    /groups/:id/manual-payments
DELETE /groups/:id/manual-payments/:mid
POST   /groups/:id/sync/push
GET    /groups/:id/sync/pull?after={seq}
GET    /groups/:id/sync/state
```

## Middleware Chain

```
Request → RequestID → Logger → Recoverer → CORS → Chi Router → Handler
```

- **RequestID**: inject UUID per request for tracing
- **Logger**: structured log with method, path, status, duration
- **Recoverer**: catch panics, return 500
- **CORS**: allow PWA origin, permissive for dev

## Data Flows

### Local Expense Creation (M1)

```
User fills form → React state → validation (domain/)
  → Dexie transaction: insert expense + payers + debtors
  → outbox: create SyncOperation (action: "create_expense", payload: full aggregate)
  → IndexedDB commit → UI refreshes via Dexie liveQuery
```

### Sync Push/Pull Sequence

```
Client                          Server
  |                               |
  |-- POST /sync/push [{op}] ---->|
  |                               |-- validate aggregate
  |                               |-- assign server_sequence (atomic increment)
  |                               |-- append to operation_log
  |<-- 200 [{op + server_seq}] ---|
  |                               |
  |-- GET /sync/pull?after=5 ---->|
  |                               |-- SELECT * FROM sync_operations WHERE group_id=? AND server_sequence > 5 ORDER BY seq
  |<-- 200 [ops with seq > 5] ----|
  |                               |
  |-- apply ops to IndexedDB -----|  (client-side: upsert entities, update sync_state)
```

### Conflict Resolution

```
Device A edits expense (base_version=2)
Device B edits expense (base_version=2) — same base
  |
  A pushes first → server accepts, version becomes 3
  B pushes with base_version=2 → server detects mismatch (current=3)
  → 409 Conflict returned
  → Client B: shows conflict dialog, offers "reload remote" or "force reapply"
```

## Key Algorithms

### Deterministic Equals Split

```
function equalSplit(amount: MinorUnits, debtors: Person[]): Map<PersonId, MinorUnits>
  base = floor(amount / debtors.length)
  remainder = amount - (base * debtors.length)
  sorted = debtors.sortBy(id)
  result = sorted.map((p, i) => i < remainder ? base + 1 : base)
  // invariant: sum(result) === amount
```

### Greedy Settlement

```
function settlement(balances: Map<PersonId, number>): Transaction[]
  creditors = balances.filter(b > 0).sortDesc()
  debtors = balances.filter(b < 0).sortAsc()  // most negative first
  result = []
  while (creditors.length && debtors.length) {
    amount = min(creditors[0].balance, -debtors[0].balance)
    result.push({ from: debtors[0].id, to: creditors[0].id, amount })
    update balances; remove zeroed; re-sort
  }
  return result
```

## Testing Strategy

| Layer | Scope | Tool | Approach |
|---|---|---|---|
| TS domain | Split calc, validation, settlement | vitest | Pure functions, no DOM needed |
| React components | Form behavior, rendering | vitest + @testing-library/react | User-flow tests: fill form, submit, verify |
| Go domain | Same algorithms as TS | go test | Shared golden fixture files |
| Go API | Handlers, validation, sync | go test + httptest | Table-driven, mock sqlc store |
| Golden fixtures | Cross-language parity | JSON files in `tests/fixtures/` | Same inputs → same outputs for both impls |
| E2E | M1 flows | playwright (M7) | Deferred; M1-M3 covered by unit + integration |

Golden fixture format:
```json
{
  "name": "100 split 3 ways",
  "expense": { "amount": 10000, "currency": "USD" },
  "debtors": [{"id": "a", "name": "Alice"}, {"id": "b", "name": "Bob"}, {"id": "c", "name": "Cara"}],
  "expected_splits": { "a": 3334, "b": 3333, "c": 3333 },
  "expected_settlement": [{"from": "b", "to": "a", "amount": 3333}, {"from": "c", "to": "a", "amount": 3333}]
}
```

## Open Questions

- [ ] Dexie `liveQuery` subscription granularity — per-group or per-table?
- [ ] Sync polling interval: 10s or 30s default?
