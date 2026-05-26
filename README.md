# Expense Divider

A local-first Progressive Web App for splitting expenses between people. Offline-first, shareable via links, with optional Go sync backend.

## What It Does

Tracking who owes what in a group trip or shared event is tedious. Most apps require accounts, subscriptions, or an internet connection just to split a dinner bill.

Expense Divider solves this:

- Create a group, add people, add expenses with multiple payers and debtors.
- Split expenses equally, manually, by percentage, or by weight.
- Break expenses into items (pizza, beer, taxi) and assign different debtors per item.
- Compute balances offline. No account, no internet, no paywall.
- Get simplified settlement transactions: who pays whom, and how much.
- Export as plain text to paste into any messaging app.
- Share groups through links/codes so multiple people can contribute from their own devices.
- Sync through a lightweight Go backend when online. Keep working offline when not.

## Tech Stack

| Layer    | Technology |
|----------|-----------|
| Frontend | Vite 6, React 19, TypeScript 5.x, Tailwind CSS 4, Dexie.js, Vite PWA |
| Backend  | Go 1.24, Chi router, SQLite, sqlc, Goose migrations, Docker |
| Storage  | IndexedDB (frontend), SQLite (backend) |
| Sync     | Operation-based push/pull with server-assigned sequence numbers |

## Architecture

```
+-----------------------------+
|        PWA Frontend         |
|-----------------------------|
| React / TypeScript          |
| IndexedDB (Dexie)           |
| Offline balance algorithm   |
| Text export                 |
+-------------+---------------+
              |
              | Sync when online (push/pull operations)
              v
+-----------------------------+
|          Go Backend         |
|-----------------------------|
| REST API (/api/v1)          |
| Operation-based sync        |
| SQLite persistence          |
| Optional SSE notifications  |
+-------------+---------------+
              |
              v
+-----------------------------+
|           SQLite            |
| groups, people, expenses,   |
| expense_items, sync_ops,    |
| settlement_transactions     |
+-----------------------------+
```

The frontend is the source of interactivity and balance computation. The backend is the source of sharing, authorization, sync coordination, and optional realtime updates.

Groups can be local-only (stored entirely in IndexedDB) or shared (synced through the backend). Shared groups require server-mediated sync so multiple devices can safely edit the same group.

## Quick Start

### Prerequisites

- Node.js 20+ and pnpm
- Go 1.24+
- Docker (for backend, optional)

### Frontend

```bash
cd frontend
pnpm install
pnpm run dev
```

The PWA runs at `http://localhost:5173` and works offline after the first load.

### Backend

```bash
cd backend
go run cmd/server/main.go
```

Or with Docker Compose:

```bash
docker compose up
```

The API is available at `http://localhost:8080/api/v1`.

## Development Setup

```bash
# Clone and enter the project
git clone <repo-url> expense-divider
cd expense-divider

# Frontend
cd frontend
pnpm install
pnpm run dev          # Development server
pnpm run build        # Production build
pnpm run preview      # Preview production build

# Backend
cd backend
cp .env.example .env # Configure as needed
go mod download
go run cmd/server/main.go

# Run backend tests
cd backend
go test ./...

# Run frontend tests
cd frontend
pnpm test
```

## Project Structure

```
simple-expense-divider/
├── backend/
│   ├── cmd/server/main.go       # Entry point
│   ├── internal/
│   │   ├── api/                 # HTTP handlers, request validation
│   │   ├── db/                  # SQLite access, migrations
│   │   ├── domain/              # Core models (Group, Person, Expense)
│   │   ├── settlement/          # Balance calculation, debt minimization
│   │   ├── sync/                # Push/pull operation log
│   │   ├── sharing/             # Invite links, join flow, claiming
│   │   └── realtime/            # Polling/SSE notification layer
│   ├── migrations/              # Goose SQL migrations
│   ├── go.mod
│   └── go.sum
├── frontend/
│   ├── src/
│   │   ├── app/                 # App entry, routing, layout
│   │   ├── db/                  # Dexie schema, queries
│   │   ├── domain/              # Types, validation, business logic
│   │   ├── settlement/          # Balance and transaction algorithms
│   │   ├── sync/                # Sync engine, outbox, pull/push
│   │   ├── sharing/             # Join flow, claiming logic
│   │   ├── components/          # Reusable UI components
│   │   └── pages/               # Route-level page components
│   ├── public/                  # Static assets, icons, manifest
│   ├── package.json
│   ├── tsconfig.json
│   └── vite.config.ts
├── docker-compose.yml
├── README.md
├── AGENTS.md
├── expense-divider-spec-itemized.md
└── openspec/                    # SDD artifacts
```

## MVP Milestones

| Milestone | Focus | Status |
|-----------|-------|--------|
| M1 | Local-only app: groups, people, expenses, itemized splits, balances, offline, export | Planned |
| M2 | Shared groups: invite links, join flow, person claiming, multi-member editing | Planned |
| M3 | Go backend sync: SQLite, REST API, operation log, push/pull, conflict detection | Planned |
| M4 | Itemized expense refinement: improved editor, bulk debtor assignment, derived totals | Planned |
| M5 | Settlement improvements: exact minimization, paid tracking, export with status | Planned |
| M6 | Soft realtime: polling, optional SSE notifications for shared groups | Planned |
| M7 | Polish: mobile layout, PWA installability, validation UX, import/export | Planned |

## Key Design Decisions

- **Money as integer minor units**: Never use floats. USD 10.99 is stored as 1099.
- **UUIDs for all IDs**: Generated client-side, safe for offline creation.
- **Soft deletes**: Entities have `deleted_at`; no hard deletes.
- **Operation-based sync**: Every mutation is an operation in an append-only log.
- **Optimistic concurrency**: Expense edits use `base_version`; stale edits are rejected as conflicts.
- **Deterministic splits**: Equal splits distribute remainder in sorted order so all clients produce identical results.

## License

MIT
