# Exploration: Expense Divider — Project Initialization & Feature Breakdown

Date: 2026-05-26
Source: expense-divider-spec-itemized.md (1237 lines)
Status: Greenfield — no code exists

---

## 1. Domain Model Analysis

### Core Entities

| Entity | Purpose | Key Relationships |
|--------|---------|-------------------|
| **Group** | Container for expenses and people. Has share link/code. | Owns People, Expenses, SettlementTransactions |
| **Person** | Accounting identity. Claimed/unclaimed status. | Belongs to Group. Linked to GroupMember when claimed. |
| **GroupMember** | Device/session identity. Editing actor. | Links to Person (0..1). Scoped to a Group. |
| **Expense** | A financial event with payers and debtors. Has split_mode. | Owns ExpensePayers, ExpenseDebtors, ExpenseItems |
| **ExpenseItem** | A component of an itemized expense. Kind: regular or rest. | Owns ExpenseItemDebtors. Belongs to Expense. |
| **ExpenseItemDebtor** | Who owes for a specific item. Supports equal/manual/percentage/weight splits. | Belongs to ExpenseItem, references Person. |
| **ExpensePayer** | Who paid for an expense. | Belongs to Expense, references Person. |
| **ExpenseDebtor** | Who owes for an expense. Source: direct (expense-level) or derived_from_items. | Belongs to Expense, references Person. |
| **SettlementTransaction** | Computed or manually marked payment. Status: pending/paid. | References from_person, to_person, scoped to Group. |
| **SyncOperation** | Mutation operation in append-only log. Has server_sequence. | Scoped to Group. Tracks entity_type, action, payload. |

### Identity Model (dual identity)

Two distinct identities exist:
- **Person** — accounting identity (who owes, who paid). Can be pre-created before someone joins.
- **GroupMember** — editing identity (who did this action). Tied to a device/browser.

This separation is critical: a group can have People added by one member, then those People are claimed by other members who join later.

### Split Mode Taxonomy

```
Expense
├── expense_level (direct debtors on expense)
│   ├── equal (divide evenly)
│   ├── manual_amount (explicit amounts)
│   └── percentage/weight (proportional)
└── itemized (debtors derived from items)
    └── Item-level splits (per item)
        ├── equal
        ├── manual_amount
        ├── percentage
        └── weight
    └── Resto item (computed remainder)
```

---

## 2. Bounded Contexts & Module Boundaries

### Backend (Go)

| Package | Responsibility | Dependencies |
|---------|---------------|--------------|
| `domain` | Core models (Group, Person, Expense, etc.) | None (inner layer) |
| `db` | SQLite access, queries (sqlc), migrations | domain |
| `api` | HTTP handlers, request validation, response formatting | domain, db |
| `settlement` | Balance calc, debt simplification (greedy + exact DP) | domain |
| `sync` | Push/pull operation log, conflict detection, server_sequence | domain, db |
| `sharing` | Invite links, share codes, join flow, claiming | domain, db |
| `realtime` | Polling/SSE notification layer | sync (read-only) |

### Frontend (TypeScript/React)

| Module | Responsibility | Dependencies |
|--------|---------------|--------------|
| `domain` | TypeScript types/interfaces mirroring backend domain | None |
| `db` | IndexedDB via Dexie.js, local queries, sync_status tracking | domain |
| `settlement` | Local balance computation, debt simplification | domain |
| `sync` | Outbox management, push/pull client, conflict surfacing | db, domain |
| `sharing` | Join flow UI, claiming logic | db, domain |
| `components` | Reusable UI (expense form, item editor, debtor picker) | domain |
| `pages` | Route-level pages (Home, GroupDashboard, AddExpense, Export) | components, domain |
| `app` | Router, PWA setup, service worker registration | all modules |

### Cross-cutting concerns

- **Money**: integer minor units everywhere (no floats). Deterministic rounding for equal splits.
- **IDs**: UUID v4 generated client-side. Conflict-free by design.
- **Soft deletes**: `deleted_at` nullable timestamps, never hard-delete.
- **Sync status**: every local record tracks `sync_status: synced | pending | conflict`.

---

## 3. Feature Breakdown by Milestone

### M1 — Local-only App (Foundation)

**Goal**: Fully functional offline expense divider. No backend. All data in IndexedDB.

| ID | Feature | Description | Effort |
|----|---------|-------------|--------|
| M1.1 | Project scaffolding | Vite + React + TS + Tailwind + Dexie.js + PWA plugin init | S |
| M1.2 | Domain types | TypeScript interfaces for all core entities | S |
| M1.3 | IndexedDB schema | Dexie.js schema: groups, people, expenses, items, payers, debtors, settlements | M |
| M1.4 | Device identity | Generate and persist device_id + member identity locally | S |
| M1.5 | Group CRUD | Create/list/open/delete groups (local only) | S |
| M1.6 | People CRUD | Add/edit/soft-delete people within a group | S |
| M1.7 | Expense creation (simple) | Add expense with payers + direct debtors (equal/manual/percentage) | L |
| M1.8 | Expense creation (itemized) | Add expense with items, item debtors, per-item splits | L |
| M1.9 | Resto computation | Auto-compute remainder item when item totals < expense total | M |
| M1.10 | Balance calculation | Compute net balance per person (total_paid - total_owed) | M |
| M1.11 | Settlement algorithm | Greedy debt simplification. Produce minimal transaction list. | M |
| M1.12 | Export settlement | Plain text export, copy to clipboard | S |
| M1.13 | Sync outbox | Record all local mutations as SyncOperations (even without backend) | S |
| M1.14 | Edit/delete expenses | Edit existing expenses and people (soft delete) | M |
| **Total M1** | | | **~L (13 small/medium + 2 large)** |

### M2 — Shared Group Foundation

**Goal**: Share groups via links/codes. Join flow with claiming.

| ID | Feature | Description | Effort |
|----|---------|-------------|--------|
| M2.1 | Share link generation | Generate share_token, share_code. Toggle share on/off. | M |
| M2.2 | Join page (GET /join/:token) | Load group metadata, show unclaimed people | M |
| M2.3 | Claim existing person | User selects "I am this person" from unclaimed list | M |
| M2.4 | Add self as new person | User creates new person when joining | S |
| M2.5 | Member identity management | Create GroupMember, link to Person | M |
| M2.6 | Multi-member expense editing | Allow any member to add/edit expenses using any group person | S |
| **Total M2** | | | **~M (requires M1 local foundation + M3 backend)** |

Note: M2 is listed before M3 in the spec, but M2.1-M2.5 require backend endpoints. See dependency analysis below.

### M3 — Go Backend Sync

**Goal**: REST API + SQLite + operation-based sync protocol.

| ID | Feature | Description | Effort |
|----|---------|-------------|--------|
| M3.1 | Go project scaffolding | Chi router, SQLite, Goose migrations, sqlc setup, Docker | M |
| M3.2 | Backend domain models | Go structs mirroring domain entities | S |
| M3.3 | DB migrations | SQLite tables: groups, people, members, expenses, items, item_debtors, payers, debtors, settlements, sync_ops, devices, share_links | M |
| M3.4 | Group CRUD API | POST/GET/PUT/DELETE /groups, share endpoints | M |
| M3.5 | People CRUD API | POST/GET/PUT/DELETE /groups/:gid/people, claim/unclaim | M |
| M3.6 | Expense CRUD API | Full aggregate create/update with payers, items, debtors | L |
| M3.7 | Balance & settlement API | GET /balances, GET /settlement (server-side compute) | M |
| M3.8 | Sync push endpoint | POST /sync/push — validate, assign server_sequence, append to log | L |
| M3.9 | Sync pull endpoint | GET /sync/pull?after={seq} — return operations after cursor | M |
| M3.10 | Conflict detection | base_version check on expense edits. Reject stale edits. | M |
| M3.11 | Atomic claiming | Server-side atomic claim. First accepted operation wins. | M |
| M3.12 | Invariant validation | Expense total = payer total = debtor total. Item totals consistency. | M |
| M3.13 | Docker setup | Dockerfile + docker-compose.yml for Go + SQLite service | S |
| **Total M3** | | | **~L (the critical path milestone)** |

### M4 — Itemized Expense Refinement

**Goal**: Polish the itemized expense UX.

| ID | Feature | Description | Effort |
|----|---------|-------------|--------|
| M4.1 | "Add all people" button | One-click assign all group people as item debtors | S |
| M4.2 | "Copy previous item" shortcut | Copy debtors from previous item in same expense | S |
| M4.3 | Derived debtor totals display | Show aggregated expense-level totals from items | S |
| M4.4 | Validation enhancements | Better validation messages for item totals, Resto, rounding | S |
| M4.5 | Item-level tests | Golden tests for item totals, Resto edge cases, rounding | M |
| **Total M4** | | | **~S (pure UI refinements)** |

### M5 — Settlement Improvements

**Goal**: Exact minimization algorithm + paid marking.

| ID | Feature | Description | Effort |
|----|---------|-------------|--------|
| M5.1 | Exact minimization (DP) | Subset-sum DP for groups ≤18 people. Fallback to greedy. | M |
| M5.2 | Mark transactions as paid | Toggle settlement_transaction.status: pending/paid | S |
| M5.3 | Paid/pending in export | Include status markers in plain text export | S |
| M5.4 | Deterministic recomputation | Ensure frontend and backend produce identical settlements | M |
| **Total M5** | | | **~M** |

### M6 — Soft Realtime

**Goal**: Polling-based group updates, SSE foundation.

| ID | Feature | Description | Effort |
|----|---------|-------------|--------|
| M6.1 | Polling client | Poll /sync/pull every 10-30s while group page open | M |
| M6.2 | Smart polling | Poll after tab focus, after push, slow while background | S |
| M6.3 | SSE endpoint (optional) | GET /groups/:gid/events — announce new operations | M |
| M6.4 | SSE client | EventSource listener, trigger pull on notification | S |
| **Total M6** | | | **~M** |

### M7 — Polish

**Goal**: PWA installability, mobile UX, backup.

| ID | Feature | Description | Effort |
|----|---------|-------------|--------|
| M7.1 | PWA installability | Service worker, manifest, offline caching strategy | M |
| M7.2 | Mobile-friendly layout | Responsive Tailwind layout, touch targets | M |
| M7.3 | CSV/JSON backup | Import/export group data | S |
| M7.4 | Share management screen | View/manage share links, revoke sharing | S |
| M7.5 | Validation polish | User-friendly error messages, inline validation | S |
| **Total M7** | | | **~M** |

---

## 4. Dependency Graph

```
M1 (Local PWA)
 │
 ├── M1.1-1.4 (Scaffolding + domain + db + identity) ← NO DEPENDENCIES, start here
 │    │
 │    ├── M1.5 (Group CRUD)
 │    │    └── M1.6 (People CRUD)
 │    │         ├── M1.7 (Simple expenses)
 │    │         │    └── M1.10 (Balance calc)
 │    │         │         └── M1.11 (Settlement)
 │    │         │              └── M1.12 (Export)
 │    │         ├── M1.8 (Itemized expenses) ← depends on M1.7 (expense form patterns)
 │    │         │    └── M1.9 (Resto)
 │    │         ├── M1.13 (Sync outbox) ← can run parallel
 │    │         └── M1.14 (Edit/delete) ← after CRUD foundations
 │    │
 │    └── M1 COMPLETE ← local app works standalone
 │
 ├── M3 (Backend) ← can start in parallel with M1 frontend work
 │    │
 │    ├── M3.1-3.3 (Scaffolding + domain + migrations) ← parallel to M1.1-1.4
 │    │    ├── M3.4 (Group API)
 │    │    ├── M3.5 (People API)
 │    │    ├── M3.6 (Expense API) ← most complex
 │    │    ├── M3.7 (Balance/Settlement API)
 │    │    ├── M3.8-3.9 (Sync push/pull) ← critical path
 │    │    ├── M3.10 (Conflict detection)
 │    │    ├── M3.11 (Atomic claiming)
 │    │    └── M3.12-3.13 (Validation + Docker)
 │    │
 │    └── M3 COMPLETE
 │
 ├── M2 (Shared groups) ← depends on M1 + M3
 │    │
 │    ├── M2.1 (Share links) ← needs M3.4
 │    ├── M2.2 (Join page) ← needs M3.4 + M3.5
 │    ├── M2.3 (Claim person) ← needs M3.11
 │    ├── M2.4 (Add self) ← needs M3.5
 │    ├── M2.5 (Member identity) ← needs M3.5
 │    └── M2.6 (Multi-member editing) ← needs M3.10
 │
 ├── M4 (Itemized refinement) ← depends on M1 (frontend) + M3 (backend validation)
 ├── M5 (Settlement improvements) ← depends on M1.11 + M3.7
 ├── M6 (Realtime) ← depends on M3 (sync is prerequisite)
 └── M7 (Polish) ← depends on all core features existing
```

### Critical dependency insight

**M2 requires M3**. The spec lists M2 before M3, but the sharing flow (join, claim, member identity) needs backend endpoints. M3 must be built before M2 can be completed. However, M2's frontend UI scaffolding can start in parallel with M3 backend work.

**Recommended real ordering**: M1 → M3 → M2 → M4 → M5 → M6 → M7

---

## 5. Technical Risks & Unknowns

### High Risk

| Risk | Impact | Mitigation |
|------|--------|------------|
| **Sync protocol complexity** | If operation-based sync with conflict detection is buggy, multi-device groups corrupt data. | Model after CRDT-lite patterns. Golden tests for every sync scenario. Start with single-device local-only (M1) to validate domain logic first. |
| **Itemized expense aggregate validation** | Partial item updates via sync could leave expense in inconsistent state (item totals ≠ expense total ≠ payer total). | Server MUST validate the complete expense aggregate atomically on accept. Client MUST send full expense payload, not partial diffs. |
| **Resto edge cases** | Rounding in minor units when items + resto must equal expense total. | Integer-only math. Deterministic remainder distribution by sorted person ID. Golden tests for every edge case. |

### Medium Risk

| Risk | Impact | Mitigation |
|------|--------|------------|
| **Offline-first IndexedDB transactions** | Dexie.js transactions can fail silently. Data loss if not handled. | Wrap all writes in explicit transactions. Track sync_status on every record. Implement retry logic for failed sync pushes. |
| **UUID collision** | Although v4 collision is astronomically low, offline-generated UUIDs on multiple devices could theoretically collide. | Accept the risk for MVP. UUID v4 is sufficient. Server can reject duplicates on push. |
| **Deterministic settlement** | Greedy algorithm on frontend and backend must produce identical results with same input. | Implement algorithm once in TypeScript, port to Go with identical logic. Golden test files shared between both. |
| **Conflict UX** | Non-technical users won't understand "base_version conflict — reload and reapply". | Surface conflicts as simple messages: "Someone else edited this expense. Please refresh and try again." No merge UI in MVP. |
| **Service worker caching** | Stale app cache prevents users from getting updates. | Use Workbox or Vite PWA plugin with proper cache invalidation strategy. Versioned precache manifest. |

### Low Risk

| Risk | Impact | Mitigation |
|------|--------|------------|
| **Multi-currency complexity** | Separate ledgers per currency adds query complexity. | Spec says "separate balances per currency" — no conversion needed in MVP. Keep it simple. |
| **PWA installability on iOS** | iOS has limited PWA support (no background sync, limited storage). | Accept limitation. Core flow works in Safari. No native app planned. |

### Unknowns

- **Real-world group sizes**: Algorithm choice (greedy vs DP at ≤18) assumes small groups. Validate with target users.
- **Sync frequency in practice**: Polling every 10-30s may be too aggressive for battery. Tune after real usage.
- **IndexedDB storage limits**: Browsers cap at ~50MB-2GB depending on platform. Track storage usage for large groups.

---

## 6. Recommended First Sprint Scope (M1 Core)

For the very first sprint, focus on the minimum to validate the domain model works:

### Sprint 1 Goal
**Local-only expense divider with simple (non-itemized) expenses, balance calculation, settlement, and text export.**

### Sprint 1 Tasks

1. **Project scaffolding** — Vite + React + TS + Tailwind + Dexie.js + Vite PWA plugin
2. **TypeScript domain types** — All core interfaces (Group, Person, Expense, Payer, Debtor, etc.)
3. **IndexedDB schema + Dexie.js setup** — Tables: groups, people, expenses, payers, debtors, settlements
4. **Device identity** — Generate and persist device_id locally
5. **Group CRUD page** — Create, list, open groups
6. **People CRUD page** — Add, edit, soft-delete people in a group
7. **Simple expense form** — Add expense with payers + equal-split debtors
8. **Manual/percentage expense splits** — Extend expense form with manual amount and percentage modes
9. **Balance calculation** — Compute per-person net balance
10. **Greedy settlement** — Simplify debts into transactions
11. **Export page** — Plain text settlement summary, copy to clipboard
12. **Sync outbox** — Record all mutations as operations (prepare for M3)

### Deferred to Sprint 2
- Itemized expenses (M1.8, M1.9)
- Edit/delete (M1.14)
- Backend scaffolding (M3.1-3.3)

### Sprint 1 Verification
- Create a group with 3 people
- Add expense: Alice paid $100, split equally among Alice, Bob, Cara
- Add expense: Bob paid $50, split equally among all three
- View balances: Alice +$66.67, Bob -$16.67, Cara -$50.00 (or per rounding rules)
- View settlement: Bob → Alice $16.67, Cara → Alice $50.00
- Export matches expected text
- Refresh browser → all data persists in IndexedDB

---

## 7. Architecture Decision Records (Pre-Decisions)

These decisions are implied by the spec but should be formalized in the design phase:

1. **ADR-1**: Integer minor units for all money. No floats anywhere.
2. **ADR-2**: UUID v4 for all primary keys. Client-generated, server-accepted.
3. **ADR-3**: Operation-based sync (not state-based). Append-only log with server_sequence.
4. **ADR-4**: Optimistic concurrency via base_version for expense edits.
5. **ADR-5**: Greedy settlement as default. Exact DP for groups ≤18.
6. **ADR-6**: Soft deletes only. `deleted_at` timestamps, never hard-delete.
7. **ADR-7**: No global authentication for MVP. Share link possession = access.
8. **ADR-8**: Frontend is primary compute engine. Backend validates and re-computes for consistency.

---

## 8. Module Interaction — Key Flows

### Expense Creation Flow (Local M1)

```
User fills form → Validate client-side (payer total = amount, debtor total = amount)
  → Create Expense + ExpensePayers + ExpenseDebtors in IndexedDB
  → Create SyncOperation in outbox (action: "create_expense")
  → Recompute balances → Recompute settlement → Update UI
```

### Expense Creation Flow (Synced M3)

```
User fills form → Validate client-side
  → Create locally in IndexedDB (sync_status: pending)
  → Create SyncOperation in outbox
  → On online: POST /sync/push with full expense aggregate
  → Server validates aggregate invariants, assigns server_sequence
  → Returns accepted operation with sequence
  → Client updates sync_status: synced, records server_sequence
```

### Join & Claim Flow (M2)

```
User opens share link → GET /join/:token → sees group name + unclaimed people
  → Selects "I am Alice" → POST /join/:token {action: claim_existing_person, person_id}
  → Server atomically claims person (checks not already claimed)
  → Creates GroupMember, links to Person
  → Returns member_id + auth token (cookie or header)
  → Client stores member identity locally
```

---

## Summary

The Expense Divider is well-specified and decomposes cleanly into 7 milestones. The critical path is M1 (local PWA) → M3 (backend sync) → M2 (sharing). M4-M7 are progressive refinements.

**Recommended immediate action**: Scaffold the frontend project (M1.1-M1.4) and prove the domain model with simple expenses, balances, and settlement before tackling the sync protocol. The settlement algorithm and money rounding are the trickiest algorithmic pieces; get those right first.
