# Proposal: Initialize Project & Full Architecture

## Intent

Greenfield setup for Expense Divider — a local-first PWA for splitting expenses. No code exists. Need monorepo scaffolding, domain model, dev infrastructure, and a phased roadmap covering all 7 milestones from the spec.

## Scope

### In Scope
- Monorepo scaffold: `backend/` (Go), `frontend/` (Vite+React+TS), `docker-compose.yml`
- Dev infrastructure: vitest, go test, golangci-lint, eslint, GitHub CI template
- Domain model: 10 entities in both TypeScript (`frontend/src/domain/`) and Go (`backend/internal/domain/`)
- M1: local-only app — groups, people, simple expenses, balances, greedy settlement, text export (IndexedDB)
- M3: Go backend with SQLite, REST API (`/api/v1`), sync push/pull (needed before M2)
- M2: share links/codes, join flow, person claiming
- M4: itemized expenses, `Resto` computation, item-level debtors
- M5: exact settlement minimization (subset DP for ≤18 people), mark-as-paid
- M6: polling sync, optional SSE upgrade path
- M7: PWA installability, mobile layout, polish

### Out of Scope
- Authentication, payment processing, bank integrations, OCR, multi-language, native mobile

## Capabilities

### New Capabilities
- `domain-model`: Core data types (Group, Person, Expense, etc.), money as integer minor units, client-side UUIDs
- `local-storage`: IndexedDB via Dexie.js — schemas, transactions, sync outbox
- `expense-management`: CRUD for expenses with payers, debtors; validation invariants (payer total = debtor total = expense amount)
- `balance-settlement`: Balance calculation, greedy settlement, exact DP minimization
- `text-export`: Plain text settlement export
- `backend-api`: REST API at `/api/v1` — groups, people, expenses, balances, sync
- `sync-engine`: Operation-based push/pull, server_sequence ordering, base_version concurrency
- `sharing-join`: Share link/code generation, join flow, person claiming
- `itemized-expenses`: Items, Resto computation, item-level debtor splits
- `realtime-polling`: Polling sync controller, SSE readiness

### Modified Capabilities
- None (greenfield — no existing specs to modify)

## Approach

**Phased delivery per corrected milestone order**: M1 (local-only) → M3 (backend) → M2 (sharing) → M4 (itemized) → M5 (settlement) → M6 (realtime) → M7 (polish).

Scaffold both `backend/` and `frontend/` directories upfront with stubs. Define domain types first — they anchor both sides. M1 implements everything client-side in IndexedDB without any server dependency. M3 adds the Go backend as a sync coordinator. M2 is deferred until M3 exists because sharing requires server-mediated sync.

**Critical invariants**: integer minor units for all money, client-side UUIDs for all IDs, deterministic split rounding, soft deletes only.

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `backend/` | New | Go module, Chi router, sqlc queries, Goose migrations, Docker |
| `frontend/` | New | Vite PWA, React, TypeScript, Tailwind, Dexie.js |
| `frontend/src/domain/` | New | Shared TypeScript types matching backend domain |
| `backend/internal/domain/` | New | Go structs for all 10 entities |
| `openspec/specs/` | New | 10 capability specs created during sdd-spec phase |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Operation-based sync with base_version conflicts | High | Golden tests, validate entire expense aggregate atomically, test multi-device scenarios early |
| IndexedDB transaction failures silently corrupting state | Medium | Explicit Dexie transaction wrappers, integrity checks after writes |
| Resto rounding edge cases causing cent-level mismatches | Medium | Comprehensive golden test cases with odd remainder splits |
| Frontend/backend settlement algorithm divergence | Medium | Shared golden test fixture files, exact same algorithm in both languages |
| Scope creep delaying M1 | Low | Strict M1 boundary — simple expenses only, no items, no sharing, no backend |

## Rollback Plan

Each milestone is independently deployable. If a milestone introduces breaking issues: revert milestone commits, deploy previous milestone. M1 is fully client-side — rollback requires only reverting frontend code. Backend milestones use Docker images with versioned tags for instant rollback.

## Dependencies

- Node.js ≥20, Go ≥1.24, Docker (for backend)
- GitHub repo (existing: `simple-expense-divider`)

## Success Criteria

- [ ] M1: User creates group, adds people, adds simple expense, sees balances and settlement, exports text — fully offline in browser
- [ ] M3: Backend serves REST API, sync push/pull works end-to-end
- [ ] M2: User shares group via link, second device joins, claims person, syncs
- [ ] M4: Itemized expense creates `Resto`, item debtors sum to expense total
- [ ] M5: Exact minimization for ≤18 people matches golden test output
- [ ] M6: Polling delivers remote ops within 30 seconds
- [ ] M7: App installable as PWA, mobile layout usable on 375px viewport
