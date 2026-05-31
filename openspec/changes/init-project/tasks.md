# Tasks: Init Project & Full Architecture

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | 4500–5500 |
| 400-line budget risk | High |
| Chained PRs recommended | Yes |
| Suggested split | PR1: M1 (P0-P4) → PR2: M3 backend (P5-P6) → PR3: M2+M4 (P7-P8) → PR4: M5-M7 (P9-P11) |
| Delivery strategy | single-pr-default |
| Chain strategy | size-exception |

Decision needed before apply: Yes
Chained PRs recommended: Yes
Chain strategy: size-exception
400-line budget risk: High

### Suggested Work Units

| Unit | Goal | Likely PR | Notes |
|------|------|-----------|-------|
| 1 | M1 local-only app (Phases 0-4) | PR 1 | Groups, people, expenses, settlement, export, PWA — fully offline |
| 2 | M3 backend + sync (Phases 5-6) | PR 2 | Go server, SQLite, REST API, push/pull sync |
| 3 | M2 sharing + M4 items (Phases 7-8) | PR 3 | Share links, join flow, Resto, derived debtors |
| 4 | M5-M7 polish (Phases 9-11) | PR 4 | DP settlement, polling, mobile layout, export formats |

## Phase 0: Project Setup (prerequisite)

- [x] 0.1 Create monorepo scaffold: `backend/cmd/server/main.go`, `frontend/` dirs, `docker-compose.yml`
- [x] 0.2 Init `frontend/package.json` (pnpm, Vite 6, React 19, TS 5, Tailwind 4, Dexie.js) + vite/ts/tailwind/eslint configs
- [x] 0.3 Init `backend/go.mod` (Go 1.24, Chi, sqlc, goose) + `sqlc.yaml` + migration `001_init.sql` with full schema

## Phase 1: M1 — Domain + Groups + People (local)

- [x] 1.1 Define TS domain types in `frontend/src/domain/types.ts`: all 10 entities, snake_case JSON, integer money
- [x] 1.2 Define validation in `frontend/src/domain/validation.ts`: validateMoneyInteger, validatePerson, validateGroup
- [x] 1.3 Set up Dexie DB: 12 tables in `frontend/src/db/database.ts`, compound indexes, sync_status tracking
- [x] 1.4 Create React app shell: `main.tsx`, `App.tsx` (BrowserRouter), `Layout.tsx`, device identity UUID on launch
- [x] 1.5 Build Home page: list groups via liveQuery, create/delete group, navigate to group dashboard
- [x] 1.6 Build GroupDashboard + People page: group detail, people CRUD, duplicate name warning, soft-delete

## Phase 2: M1 — Simple Expenses (local)

- [x] 2.1 Implement split functions in `frontend/src/domain/splits.ts`: equal+remainder, manual, percentage, weight
- [x] 2.2 Build PayerEditor + DebtorEditor: person select, split mode pick, auto-compute amounts
- [x] 2.3 Build AddExpense + EditExpense pages: full form, validate invariants, SyncOperation outbox on save
- [x] 2.4 Wire expense CRUD through Dexie: create/update/delete transactions, soft-delete, sync_status=pending

## Phase 3: M1 — Balances + Settlement + Export (local)

- [x] 3.1 Implement `computeBalances()` in `frontend/src/settlement/balances.ts`: per-person per-currency net
- [x] 3.2 Implement greedy settlement: largest creditor→debtor matching, mark-as-paid in `settlement.ts`
- [x] 3.3 Implement text export + Export page: group summary, balances, transactions → clipboard, empty state
- [x] 3.4 Wire SettlementList into GroupDashboard: compute on load, show pending/paid status

## Phase 4: M1 — Offline + PWA

- [x] 4.1 Configure Vite PWA plugin: manifest strategies, precache app shell, service worker
- [x] 4.2 Add `manifest.json`, PWA icons (192/512), register SW in `main.tsx`
- [x] 4.3 Verify offline: network off → groups, people, expenses all persist via IndexedDB

## Phase 5: M3 — Backend Foundation

- [x] 5.1 Wire Go server: Chi router, middleware chain (ID/Logger/Recover/CORS), listen :8080, GET /health
- [x] 5.2 Set up SQLite + goose: connection in `backend/internal/db/database.go`, run migrations on startup
- [x] 5.3 Define Go domain types + sqlc queries: all entities, snake_case JSON tags, run `sqlc generate`
- [x] 5.4 Implement group + people CRUD handlers: POST/GET/PUT/DELETE, soft-delete filter
- [x] 5.5 Implement expense CRUD handlers: full aggregate validation, payer/debtor invariant checks

## Phase 6: M3 — Sync Protocol

- [x] 6.1 Implement push handler: atomic server_sequence increment, append operation_log, validate aggregate
- [x] 6.2 Implement pull handler: ops > after ascending, base_version conflict → 409
- [x] 6.3 Implement person claiming atomicity: first claim wins, subsequent → 409
- [x] 6.4 Implement balances endpoint: GET /api/v1/groups/:id/balances with server-side compute
- [x] 6.5 Implement settlement endpoint: GET /api/v1/groups/:id/settlement with greedy algorithm

## Phase 7: M2 — Sharing

- [x] 7.1 Implement share backend: generate token/code/hash, POST/DELETE share, GET/POST /join/:token
- [x] 7.2 Implement person claiming API: POST claim/unclaim, atomic first-wins
- [x] 7.3 Wire share UI: toggle share in GroupDashboard, copy link, Join page at `frontend/src/pages/Join.tsx`

## Phase 8: M4 — Itemized Expenses

- [x] 8.1 Define ExpenseItem + ExpenseItemDebtor types in TS and Go, extend Dexie schema
- [x] 8.2 Build ItemEditor: add/remove items, per-item debtor splits, position ordering
- [x] 8.3 Implement Resto: compute as expense_total - sum(regular), enforce ≤1, derive debtors from items
- [x] 8.4 Update AddExpense/EditExpense with split_mode toggle, conditional ItemEditor, extended validation

## Phase 9: M5 — Settlement Improvements

- [ ] 9.1 Implement exact DP settlement in TS + Go: ≤18 non-zero balances, minimize transaction count
- [ ] 9.2 Create golden fixtures in `tests/fixtures/settlement/`: equal, remainder, multi-currency, DP cases
- [ ] 9.3 Wire mark-as-paid persistence, update Export to show paid/pending status
- [ ] 9.4 Add ManualPayment entity: TypeScript types, Dexie table, Go domain type, SQLite migration. Fields: id, group_id, from_person_id, to_person_id, amount (integer minor units), currency, date, notes, created_at, updated_at, sync_status
- [ ] 9.5 Factor manual payments into balance calculation: `net_balance = expense_balance + received_payments - sent_payments`. Update `computeBalances()` in both TS and Go. Add ManualPaymentForm component. Show manual payments in GroupDashboard settlement section.

## Phase 10: M6 — Soft Realtime

- [ ] 10.1 Implement polling controller: setInterval pull at 30s, exponential backoff, wire into app lifecycle
- [ ] 10.2 Add polling endpoint: ops since last seq, SSE-ready response headers

## Phase 11: M7 — Polish

- [ ] 11.1 Mobile-responsive: 375px min viewport, 44px touch targets, stacked forms, Tailwind responsive
- [ ] 11.2 Validation messages + JSON/CSV export: inline errors, format selector on Export page
- [ ] 11.3 Share management screen + e2e verification: list/revoke links, full M1-M7 flow test
