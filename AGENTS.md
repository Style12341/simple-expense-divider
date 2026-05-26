# AGENTS.md — Expense Divider

## Project Overview

Expense Divider is a local-first Progressive Web App for splitting expenses between people. Users create groups, add expenses with multiple payers and debtors, optionally break expenses into items with per-item debtor splits, compute balances offline, simplify debts into settlement transactions, and export results as plain text. Groups can be shared through links or codes so multiple people can contribute from their own devices. A Go backend provides sync coordination, authorization, and optional realtime updates for shared groups, while the frontend remains fully usable offline through IndexedDB. Zero accounts required for MVP.

## Tech Stack

| Layer     | Technology                           |
|-----------|--------------------------------------|
| Frontend  | Vite 6, React 19, TypeScript 5.x, Tailwind CSS 4, Dexie.js, Vite PWA plugin |
| Backend   | Go 1.24, Chi router, SQLite, sqlc, Goose migrations, Docker |
| Storage   | IndexedDB via Dexie (frontend), SQLite (backend) |
| Testing   | vitest + @testing-library/react (frontend), go test (backend) |

## Architecture

**Local-first PWA with server-mediated sync for shared groups.**

- The frontend stores all group data in IndexedDB and can operate fully offline.
- The backend stores synced copies of groups and an append-only operation log in SQLite.
- Shared groups require server-mediated sync so multiple devices can safely edit the same group.
- The frontend computes balances and settlement locally. The backend can recompute for validation.
- Sync uses push/pull of operations with a server-assigned monotonically increasing `server_sequence`.
- Realtime: polling-based first (10-30 second intervals), optional Server-Sent Events later.

## Key Conventions

### Money Handling

- All monetary values are stored as **integer minor units**. Never use floats.
  - USD 10.99 -> `1099`
  - ARS 100.50 -> `10050`
- Equal splits that do not divide evenly use deterministic remainder distribution:
  - Sort debtors by name or id, assign one extra minor unit to the first people in order.
  - Total must always match the expense amount exactly.

### Identifiers

- All entity IDs are **UUIDs** generated client-side (frontend).
- This allows offline creation without server round-trips and prevents ID collisions during sync.

### Sync Model

- Every local mutation creates an **operation** stored in an outbox.
- Operations include: `entity_type`, `entity_id`, `action`, `payload`, `base_version`, `device_id`, `member_id`.
- On sync, clients push pending operations. The server assigns a monotonically increasing `server_sequence`.
- Clients pull operations after their last known sequence and apply them to IndexedDB.
- Expense edits use **optimistic concurrency**: the client sends `base_version`. If stale, the server rejects as a conflict.
- Creates are safe (UUIDs). Deletes are soft deletes (set `deleted_at`). Person claiming is atomic server-side (first accepted wins).

### Validation Invariants

- **Payer total must equal the expense amount.**
- **Debtor total must equal the expense amount.**
- In itemized mode, **each item's debtor allocations must sum to the item amount.**
- **Regular item totals must not exceed the expense total.**
- Derived debtor totals from all items plus `Resto` must equal the expense amount.
- `Resto` is computed as: `expense_total - sum(regular_item_amounts)`. At most one `Resto` per expense.
- The backend must validate the **entire expense aggregate** before accepting any sync operation to prevent partially invalid state.

### Balance and Settlement

- `net_balance = total_paid - total_owed` per person, per currency.
- Settlement algorithm: netting first (neutralizes cycles), then greedy matching of largest creditor to largest debtor.
- Exact minimization via subset DP for groups with <= 18 non-zero people; greedy for larger groups.

## File Structure Conventions

```
backend/
  cmd/server/main.go         # Entry point
  internal/
    api/                      # HTTP handlers (Chi), request validation, response formatting
    db/                       # SQLite connection, sqlc-generated queries, Goose migrations
    domain/                   # Core models: Group, Person, Expense, ExpensePayer, ExpenseDebtor
    settlement/               # Balance calculation, debt minimization algorithms
    sync/                     # Push/pull operation log, server_sequence assignment, conflict detection
    sharing/                  # Share links/codes, join flow, person claiming
    realtime/                 # Polling controller, SSE handler (future)
  migrations/                 # Goose .sql files

frontend/
  src/
    app/                      # App entry, routing (React Router), layout
    db/                       # Dexie database definition, table schemas, query helpers
    domain/                   # TypeScript types, validation functions, business logic
    settlement/               # Balance and settlement algorithms (shared with backend logic)
    sync/                     # Sync engine: outbox, push, pull, conflict resolution UI hooks
    sharing/                  # Join flow, claiming, share link management
    components/               # Reusable UI components (ExpenseForm, ItemEditor, DebtorSelect, etc.)
    pages/                    # Route-level page components (Home, Group, AddExpense, Export, etc.)
  public/                     # PWA icons, manifest.json, service worker
```

## API Conventions

- All API paths under `/api/v1`.
- JSON request/response bodies. Snake_case field names.
- Standard HTTP status codes: 200, 201, 204, 400, 404, 409 (conflict).
- Sync endpoints per group: `POST /api/v1/groups/{id}/sync/push`, `GET /api/v1/groups/{id}/sync/pull?after={seq}`.
- Share join: `GET /api/v1/join/{share_token}` (metadata), `POST /api/v1/join/{share_token}` (join with action).

## Testing Conventions

- **Backend**: `go test ./...` with standard `testing` package. Use table-driven tests, golden files for settlement.
- **Frontend**: `vitest` with `@testing-library/react`. Test user flows, not implementation details.
- **Golden tests**: Keep fixed JSON test cases in `tests/fixtures/` and validate both frontend and backend against them.
- Test boundary: settlement algorithm, split rounding, expense validation, sync push/pull, conflict handling.

## Git Conventions

- **Conventional Commits**: `feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`.
- Branch naming: `feat/<name>`, `fix/<name>`.
- Keep commits focused. No unrelated changes in one commit.
- No AI attribution in commit messages.

## Important Rules

1. **Never store money as floats.** Integer minor units everywhere.
2. **Always validate expense invariants.** Payer total = debtor total = expense amount. Reject invalid expenses at both client and server.
3. **Soft deletes only.** Set `deleted_at`; never delete rows.
4. **UUID generation on client side.** The backend never generates entity IDs.
5. **All API paths under `/api/v1`.**
6. **Optimistic concurrency for expense edits.** Every edit carries `base_version`. Stale edits are rejected.
7. **Itemized expense updates are submitted as full expense aggregates.** No partial item sync that could leave expenses temporarily invalid.
8. **Deterministic split rounding.** Sort consistently, distribute remainder deterministically so all clients agree.
9. **Backend validates full aggregate before accepting sync operations.** Never trust client-side validation alone for shared groups.

## SDD Workflow

This project uses the **Spec-Driven Development (SDD)** workflow. All changes go through:

1. **Explore** — Understand the problem space.
2. **Propose** — Define intent, scope, and approach.
3. **Spec** — Write delta specs with Given/When/Then scenarios and RFC 2119 keywords (MUST, SHALL, SHOULD, MAY).
4. **Design** — Create technical design with architecture decisions, sequence diagrams for complex flows.
5. **Tasks** — Break into phases with hierarchical numbering. Each task completable in one session.
6. **Apply** — Implement following the specs and design.
7. **Verify** — Run tests, validate against specs.
8. **Archive** — Sync delta specs into mainline specs.

SDD artifacts live in `openspec/`. See `openspec/config.yaml` for project-specific SDD rules.

Current target: **Milestone 1 — Local-only app** (pre-M1; no code exists yet).
