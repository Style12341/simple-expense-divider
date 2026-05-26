# Spec: Init Project & Full Architecture

> Greenfield. No existing specs to modify. All capabilities below are new.

---

## 1. Project Infrastructure

### Requirement: Monorepo Scaffold
The project SHALL be structured as a monorepo with `backend/` (Go) and `frontend/` (Vite+React+TS) directories. A `docker-compose.yml` at root MUST define the backend service with SQLite.

#### Scenario: Developer clones and starts
- GIVEN a fresh clone of the repository
- WHEN dev runs `cd backend && go run ./cmd/server`
- THEN Go module initializes using `go.mod`, compiles, and starts on `:8080`

#### Scenario: Frontend dev server starts
- GIVEN a fresh clone
- WHEN dev runs `cd frontend && pnpm install && pnpm run dev`
- THEN Vite dev server starts on `:5173` with HMR enabled

### Requirement: Git Configuration
The repository MUST use conventional commits. Commits SHALL follow the format `type(scope): message` where type is one of `feat, fix, refactor, test, docs, chore`. Branch names SHALL use `feat/<name>` or `fix/<name>`.

#### Scenario: Valid commit
- GIVEN staged changes for a new feature
- WHEN dev creates commit `feat(domain): add Person type and validation`
- THEN commit is accepted

### Requirement: Version Constraints
`frontend/package.json` SHALL depend on Vite 6, React 19, TypeScript 5.x, Tailwind CSS 4, Dexie.js, and Vite PWA plugin. `backend/go.mod` SHALL use Go 1.24 with Chi router, sqlc, Goose, and mattn/go-sqlite3.

#### Scenario: Dependency install succeeds
- GIVEN `package.json` with versioned dependencies
- WHEN dev runs `pnpm install`
- THEN all packages install without peer-dependency conflicts

#### Scenario: Go module integrity
- GIVEN `go.mod` with required packages
- WHEN dev runs `go mod tidy`
- THEN all dependencies resolve with clean checksums

---

## 2. Domain Model

### Requirement: Money as Integer Minor Units
All monetary values MUST be stored and transmitted as integers in minor units (e.g., USD 10.99 → 1099). The system MUST NOT use floating-point types for any monetary computation.

#### Scenario: Amount stored correctly
- GIVEN user enters $10.50 for an expense
- WHEN the value is stored in IndexedDB or SQLite
- THEN it is stored as integer 1050

#### Scenario: Float rejected at type level
- GIVEN a TypeScript domain type for expense amount
- WHEN the type is defined
- THEN it MUST be `number` (representing integer minor units), never a float literal or `parseFloat` in business logic

### Requirement: Client-Generated UUIDs
All entity primary keys MUST be UUID v4 strings generated on the client side. The backend SHALL NOT generate entity IDs. This allows offline creation without server round-trips.

#### Scenario: Group created offline
- GIVEN the app is offline
- WHEN user creates a new group
- THEN a UUID v4 is generated locally and assigned as the group ID

#### Scenario: No ID collisions across devices
- GIVEN two devices create entities offline
- WHEN both devices sync to the backend
- THEN all UUIDs are accepted without collision (v4 probability < 10⁻¹⁸)

### Requirement: Core Entity Types
The system SHALL define domain types in both TypeScript (`frontend/src/domain/`) and Go (`backend/internal/domain/`):

| Entity | Key Fields |
|--------|-----------|
| **Group** | id, name, default_currency, share_enabled, created_at, updated_at, deleted_at? |
| **Person** | id, group_id, name, email?, created_at, updated_at, deleted_at? |
| **GroupMember** | id, group_id, display_name, linked_person_id?, device_id, created_at, last_seen_at |
| **Expense** | id, group_id, description, amount (minor units), currency, date, split_mode (expense_level\|itemized), notes?, created_at, updated_at, deleted_at? |
| **ExpensePayer** | expense_id, person_id, amount_paid (minor units) |
| **ExpenseDebtor** | expense_id, person_id, amount_owed (minor units), source (direct\|derived_from_items) |
| **ExpenseItem** | id, expense_id, description, amount (minor units), kind (regular\|rest), position |
| **ExpenseItemDebtor** | expense_item_id, person_id, amount_owed, weight?, percentage? |
| **SettlementTransaction** | id, group_id, from_person_id, to_person_id, amount (minor units), currency, status (pending\|paid) |
| **SyncOperation** | id, group_id, entity_type, entity_id, action, payload (JSON), client_created_at, device_id, member_id, base_version?, server_sequence?, server_received_at? |

#### Scenario: TypeScript and Go types match
- GIVEN the domain model is defined in both languages
- WHEN a golden test fixture is run against both implementations
- THEN serialized entities produce identical field names and value representations (snake_case JSON)

### Requirement: Soft Deletes
All entities with a `deleted_at` field SHALL use soft deletion. The system MUST NOT physically delete rows. Queries SHALL filter out entities where `deleted_at IS NOT NULL` unless explicitly requesting deleted items.

#### Scenario: Person soft-deleted
- GIVEN a group with person "Bob"
- WHEN user deletes Bob
- THEN Bob's record is updated with `deleted_at = now()` and Bob no longer appears in active person lists

#### Scenario: Historical expenses preserved
- GIVEN "Bob" contributed to expenses before deletion
- WHEN balances are computed
- THEN Bob's deleted status does not affect historical expense calculations

---

## 3. M1 — Groups & People (Local)

### Requirement: Group CRUD
The system MUST allow users to create, list, open, and soft-delete groups. All group data SHALL persist in IndexedDB.

#### Scenario: Create group
- GIVEN user is on the Home screen
- WHEN user enters "Bariloche Trip" and taps Create
- THEN a new group with a UUID appears in the group list

#### Scenario: List groups
- GIVEN 3 groups exist in IndexedDB
- WHEN Home screen loads
- THEN all 3 groups are displayed with name and creation date

#### Scenario: Open group
- GIVEN group list is displayed
- WHEN user taps a group name
- THEN the Group Dashboard loads with that group's data

#### Scenario: Soft delete group
- GIVEN user opens a group's settings
- WHEN user taps Delete Group and confirms
- THEN the group is marked `deleted_at` and removed from the Home screen list

### Requirement: Person CRUD
Within a group, users MUST be able to add, edit, and soft-delete people. Each person SHALL have a name (required) and optional email.

#### Scenario: Add person
- GIVEN a group is open
- WHEN user enters "Alice" and taps Add
- THEN "Alice" appears in the group's people list with a UUID

#### Scenario: Edit person name
- GIVEN "Alice" exists in the group
- WHEN user edits name to "Alice Smith" and saves
- THEN the person record is updated; all expense references to Alice continue to work

#### Scenario: Soft delete person
- GIVEN "Bob" exists and is not needed
- WHEN user soft-deletes Bob
- THEN Bob is removed from active people lists but expense references remain intact

#### Scenario: Empty name rejected
- GIVEN user submits person creation form
- WHEN the name field is empty or whitespace
- THEN the system SHALL reject with a validation error

#### Scenario: Duplicate name warning (SHOULD)
- GIVEN "Alice" already exists in the group
- WHEN user adds another "Alice"
- THEN the system SHOULD warn but NOT block (names are not unique keys)

### Requirement: Device Identity
The app MUST generate and persist a `device_id` (UUID v4) on first launch. This identity SHALL be stored in IndexedDB and used for sync operations.

#### Scenario: First launch identity
- GIVEN the app is launched for the first time
- WHEN the app initializes
- THEN a new UUID is generated, stored in IndexedDB under `device_identity`, and never regenerated

#### Scenario: Identity survives refresh
- GIVEN a device_id was previously generated
- WHEN user refreshes the browser
- THEN the same device_id is loaded from IndexedDB

---

## 4. M1 — Simple Expenses (Local)

### Requirement: Expense Creation with Payers and Debtors
The system MUST allow users to create a simple expense with at least one payer and one debtor. Split modes SHALL be: equal, manual_amount, percentage, and weight.

#### Scenario: Equal split
- GIVEN expense $100 with payers: Alice ($100)
- WHEN user selects debtors: Alice, Bob, Cara with equal split
- THEN debtor amounts are $34, $33, $33 (or equivalent rounding, total = $100)

#### Scenario: Manual amount split
- GIVEN expense $100 with payers: Alice ($60), Bob ($40)
- WHEN user enters debtor amounts: Alice ($20), Bob ($50), Cara ($30)
- THEN expense is valid (payer total $100 = debtor total $100)

#### Scenario: Percentage split
- GIVEN expense $200 with payers: Alice ($200)
- WHEN user enters debtor percentages: Bob (60%), Cara (40%)
- THEN debtor amounts are $120.00 and $80.00

#### Scenario: Weight split
- GIVEN expense $100 with payers: Alice ($100)
- WHEN user enters debtor weights: Bob (3), Cara (1)
- THEN Bob owes $75 (3/4) and Cara owes $25 (1/4)

### Requirement: Expense Validation Invariants
The system MUST validate before persisting: payer total equals expense amount, debtor total equals expense amount, and amount is positive. Invalid expenses SHALL be rejected.

#### Scenario: Payer total mismatch
- GIVEN expense $100 with payers: Alice ($40), Bob ($40)
- WHEN user attempts to save
- THEN system SHALL reject: "Payer total ($80) does not match expense amount ($100)"

#### Scenario: Debtor total mismatch
- GIVEN expense $100 with debtor amounts summing to $90
- WHEN user attempts to save
- THEN system SHALL reject: "Debtor total ($90) does not match expense amount ($100)"

#### Scenario: Zero amount rejected
- GIVEN expense amount is 0
- WHEN user attempts to save
- THEN system SHALL reject: "Expense amount must be positive"

#### Scenario: Empty payers rejected
- GIVEN expense has no payers
- WHEN user attempts to save
- THEN system SHALL reject: "At least one payer is required"

#### Scenario: Empty debtors rejected
- GIVEN expense has no debtors
- WHEN user attempts to save
- THEN system SHALL reject: "At least one debtor is required"

### Requirement: Deterministic Remainder Distribution
For equal splits that do not divide evenly, the remainder SHALL be distributed deterministically: sort debtors by ID, assign one extra minor unit to the first N debtors until the total matches the expense amount exactly.

#### Scenario: 100/3 split
- GIVEN $100.00 split equally among Alice (id=a), Bob (id=b), Cara (id=c)
- WHEN the split is computed
- THEN after sorting by id, amounts are assigned as 3334, 3333, 3333 (total = 10000 minor units)

#### Scenario: Same input produces same output
- GIVEN the same expense data with the same sorted debtors
- WHEN the split is computed twice
- THEN both computations produce identical debtor amounts (deterministic)

### Requirement: Edit and Delete Expenses
Users SHALL be able to edit expense details (description, date, payers, debtors, split) and soft-delete expenses. Editing MUST re-validate all invariants.

#### Scenario: Edit expense amount
- GIVEN expense $100 with payers and debtors
- WHEN user changes amount to $150
- THEN validation requires payer/debtor totals to be updated to $150 before save

#### Scenario: Soft delete expense
- GIVEN an expense exists in a group
- WHEN user deletes it
- THEN expense is marked `deleted_at` and excluded from balance calculations

---

## 5. M1 — Balances & Settlement (Local)

### Requirement: Balance Calculation
The system MUST compute per-person net balance as `total_paid - total_owed` across all non-deleted expenses in the group. Balances SHALL be per currency.

#### Scenario: Simple balance
- GIVEN Alice paid $100 (owed $33.33), Bob paid $0 (owed $33.33), Cara paid $0 (owed $33.34)
- WHEN balances are computed
- THEN Alice = +$66.67, Bob = -$33.33, Cara = -$33.34 (sum of all balances = 0)

#### Scenario: Multi-expense balance
- GIVEN Alice paid $100 in Expense A and Bob paid $50 in Expense B (both split equally among 3)
- WHEN balances are computed
- THEN net balances reflect all expenses correctly and sum to zero

#### Scenario: Multi-currency separation
- GIVEN group has expenses in USD and ARS
- WHEN balances are computed
- THEN USD balances and ARS balances are separate; no conversion is applied

### Requirement: Greedy Settlement Algorithm
The system SHALL implement a greedy settlement algorithm: split people into creditors/debtors, sort by amount descending/ascending, match largest creditor with largest debtor, repeat until all balances are zero.

#### Scenario: Standard settlement
- GIVEN Alice (+$66.67), Bob (-$33.33), Cara (-$33.34)
- WHEN settlement is computed
- THEN transactions minimize transfers: Bob→Alice $33.33, Cara→Alice $33.34

#### Scenario: Zero-sum group (all settled)
- GIVEN all people have zero balance
- WHEN settlement is computed
- THEN no transactions are generated

#### Scenario: Single transaction case
- GIVEN Alice (+$50), Bob (-$50), Cara (0)
- WHEN settlement is computed
- THEN exactly one transaction: Bob→Alice $50

### Requirement: Settlement Transaction Status
Each settlement transaction SHALL have a status of `pending` by default. Users MAY mark transactions as `paid`.

#### Scenario: Mark transaction paid
- GIVEN settlement transaction Bob→Alice $33.33 (pending)
- WHEN user marks it as paid
- THEN status changes to `paid` and `paid_at` is set to now

---

## 6. M1 — Text Export (Local)

### Requirement: Plain Text Export
The system MUST generate a plain text settlement summary with group name, per-person balances, and settlement transactions. The text SHALL be copyable to clipboard.

#### Scenario: Export with balances and transactions
- GIVEN group "Bariloche Trip" with Alice (+$60), Bob (-$30), Cara (-$30)
- WHEN user exports settlement
- THEN generated text contains:
```
Settlement for Bariloche Trip

Balances:
Alice receives $60.00
Bob pays $30.00
Cara pays $30.00

Transactions:
Bob -> Alice: $30.00
Cara -> Alice: $30.00
```

#### Scenario: No expenses → empty export
- GIVEN group has no expenses
- WHEN user exports settlement
- THEN generated text states "No expenses in this group."

---

## 7. M1 — Offline-First

### Requirement: IndexedDB Persistence
The frontend SHALL use Dexie.js over IndexedDB for all local data. The schema MUST include tables: `groups`, `people`, `group_members`, `expenses`, `expense_items`, `expense_item_debtors`, `expense_payers`, `expense_debtors`, `settlement_transactions`, `sync_operations`, `sync_state`, and `device_identity`.

#### Scenario: Data survives browser refresh
- GIVEN user created a group with 3 people and 2 expenses
- WHEN user closes and reopens the browser
- THEN all data is loaded from IndexedDB and the group state is restored

#### Scenario: Offline CRUD
- GIVEN the app has no network connectivity
- WHEN user creates a group, adds people, and adds expenses
- THEN all operations succeed and persist in IndexedDB

### Requirement: Sync Outbox Preparation
Every local mutation (create, update, delete) SHALL create a `SyncOperation` record in the outbox table with `entity_type`, `entity_id`, `action`, `payload` (JSON), `device_id`, and `client_created_at`.

#### Scenario: Expense creation generates operation
- GIVEN user creates an expense offline
- WHEN the expense is saved to IndexedDB
- THEN a SyncOperation is created with action "create_expense" and the full expense aggregate as payload

#### Scenario: Person deletion generates operation
- GIVEN user soft-deletes a person
- WHEN the person is updated in IndexedDB
- THEN a SyncOperation is created with action "delete_person" and entity_id

### Requirement: Sync Status Tracking
Each record in IndexedDB SHALL track `sync_status` with one of: `synced`, `pending`, or `conflict`.

#### Scenario: Newly created entity is pending
- GIVEN a new expense is created offline
- WHEN the expense is stored
- THEN `sync_status` is `pending`

#### Scenario: Synced entity updates to synced
- GIVEN a pending entity's operation was successfully pushed and acked
- WHEN the response is processed
- THEN `sync_status` changes to `synced` and `server_sequence` is recorded

---

## 8. M1 — UI Shell

### Requirement: React App Shell with Routing
The app SHALL use React Router with page-level components: Home (group list), GroupDashboard, AddExpense, EditExpense, People, Export, and Join (placeholder for M2). The app shell SHALL include a header with navigation.

#### Scenario: Navigate to group
- GIVEN user is on Home screen with groups listed
- WHEN user clicks a group
- THEN the route changes to `/groups/:groupId` and GroupDashboard renders

#### Scenario: Navigate to add expense
- GIVEN user is on GroupDashboard
- WHEN user clicks "Add Expense"
- THEN the route changes to `/groups/:groupId/expenses/new` and AddExpense form renders

### Requirement: Tailwind CSS with Mobile-Responsive Layout
The UI SHALL use Tailwind CSS 4. The layout MUST be mobile-responsive, targeting a minimum viewport width of 375px. Touch targets SHOULD be at least 44x44px.

#### Scenario: Mobile viewport works
- GIVEN a 375px wide viewport
- WHEN the app renders
- THEN all content is visible without horizontal scrolling, forms are stacked vertically

#### Scenario: Desktop layout
- GIVEN a 1024px+ wide viewport
- WHEN the app renders
- THEN content uses a centered max-width container and group dashboard shows side-by-side layout where appropriate

### Requirement: PWA Configuration (Foundation for M7)
The Vite PWA plugin SHALL be installed and configured with a `manifest.json` and service worker registration. Offline caching of app shell assets SHOULD be enabled.

#### Scenario: Manifest served
- GIVEN the app is deployed
- WHEN browser loads `manifest.json`
- THEN app name, icons, and `display: standalone` are present

---

## 9. M3 — Backend Foundation

### Requirement: Go HTTP Server with Chi Router
The backend MUST expose a REST API at `/api/v1`. The server SHALL use Chi router with JSON request/response bodies using snake_case field names.

#### Scenario: Health check
- GIVEN the Go server is running
- WHEN GET /health is requested
- THEN server responds 200 OK

#### Scenario: API version prefix
- GIVEN a request to `/api/v1/groups`
- WHEN the route is matched
- THEN Chi router dispatches to the groups handler

### Requirement: SQLite with Goose Migrations
The backend MUST persist data in SQLite. Database migrations SHALL use Goose. Tables MUST include all domain entities (groups, people, group_members, expenses, expense_items, expense_item_debtors, expense_payers, expense_debtors, settlement_transactions, sync_operations, devices, share_links).

#### Scenario: Migration runs successfully
- GIVEN an empty SQLite database
- WHEN `goose up` is executed
- THEN all tables are created with correct schemas

#### Scenario: Money stored as integer
- GIVEN an expense of $10.50
- WHEN the expense row is inserted
- THEN the amount column stores `1050` (INTEGER, not FLOAT)

### Requirement: Group CRUD API
The backend SHALL expose endpoints for creating, listing, getting, updating, and soft-deleting groups.

#### Scenario: Create group
- GIVEN POST /api/v1/groups with `{name: "Trip", default_currency: "USD"}`
- WHEN the request is processed
- THEN a group is created and returned with a UUID and 201 Created

#### Scenario: Get group
- GIVEN group exists with id `g1`
- WHEN GET /api/v1/groups/g1 is requested
- THEN group details are returned with 200 OK

### Requirement: Expense CRUD API with Validation
The backend MUST validate expense invariants before accepting create/update requests: payer total = expense amount, debtor total = expense amount, amount > 0, at least one payer and debtor.

#### Scenario: Valid expense accepted
- GIVEN group `g1` with people Alice, Bob
- WHEN POST /api/v1/groups/g1/expenses with valid payer/debtor totals
- THEN 201 Created with the expense aggregate

#### Scenario: Invalid expense rejected
- GIVEN payer total ($80) ≠ expense amount ($100)
- WHEN POST expense is submitted
- THEN 400 Bad Request with validation error message

### Requirement: Docker Compose
A `docker-compose.yml` at project root SHALL define the backend service using the Go Docker image with SQLite data volume mounted.

#### Scenario: Docker Compose up
- GIVEN Docker is running
- WHEN `docker compose up` is executed from project root
- THEN the backend starts, SQLite database is initialized, and API is reachable on `:8080`

---

## 10. M3 — Sync Protocol

### Requirement: Sync Push Endpoint
The backend SHALL expose `POST /api/v1/groups/{id}/sync/push` accepting an array of SyncOperations. Each accepted operation MUST receive a monotonically increasing `server_sequence`.

#### Scenario: Push single operation
- GIVEN a SyncOperation with action "create_expense" and full expense payload
- WHEN POST /sync/push is called
- THEN server validates, assigns server_sequence=1, and returns the accepted operation

#### Scenario: Push multiple operations
- GIVEN 3 pending operations in sequence
- WHEN all 3 are pushed in one request
- THEN server assigns server_sequence=1, 2, 3 in order

### Requirement: Sync Pull Endpoint
The backend SHALL expose `GET /api/v1/groups/{id}/sync/pull?after={seq}` returning all operations with server_sequence > `after` in ascending order.

#### Scenario: Pull new operations
- GIVEN operations with server_sequence 1, 2, 3 exist
- WHEN client calls GET /sync/pull?after=1
- THEN operations 2 and 3 are returned

#### Scenario: No new operations
- GIVEN client's last sequence is 5 and no new operations exist
- WHEN client calls GET /sync/pull?after=5
- THEN an empty array is returned with 200 OK

### Requirement: base_version Conflict Detection
Expense edits MUST carry a `base_version`. If the submitted `base_version` does not match the current version in the operation log, the server SHALL reject the edit with HTTP 409 Conflict.

#### Scenario: Stale edit rejected
- GIVEN expense was edited by Device A (version=2)
- WHEN Device B pushes an edit with base_version=1
- THEN server rejects with 409 Conflict

#### Scenario: Current edit accepted
- GIVEN expense version is 2
- WHEN a push carries base_version=2
- THEN server accepts and assigns new server_sequence

### Requirement: Atomic Person Claiming
Person claiming operations SHALL be processed atomically. If two members attempt to claim the same unclaimed person, the first accepted operation wins. Subsequent claims SHALL be rejected.

#### Scenario: First claim succeeds
- GIVEN person "Alice" is unclaimed
- WHEN member1 pushes action "claim_person" for Alice
- THEN Alice is claimed by member1, operation accepted

#### Scenario: Second claim rejected
- GIVEN Alice was claimed by member1
- WHEN member2 pushes action "claim_person" for Alice
- THEN server rejects with 409 Conflict ("Person already claimed")

### Requirement: Full Aggregate Validation
For expense create/update operations, the server MUST validate the entire expense aggregate atomically (payer total = debtor total = expense amount; for itemized: item totals + Resto = expense total). Partial or invalid expenses SHALL be rejected.

#### Scenario: Partial update rejected
- GIVEN an expense update that adds an item but has mismatched debtor totals
- WHEN the operation is pushed
- THEN server validates full aggregate and rejects with 400

### Requirement: Append-Only Operation Log
The sync operation log SHALL be append-only. Server SHALL NOT modify or delete accepted operations. This provides an audit trail for all group mutations.

#### Scenario: Operations cannot be deleted
- GIVEN accepted operations with server_sequence 1-10
- WHEN an attempt is made to delete operation 5
- THEN the system SHALL reject (append-only) or the delete itself creates a new operation in the log

---

## Capability 11: M5 — Manual Payments

### Requirement: Manual Payment CRUD
The system MUST allow users to record arbitrary cash transfers between group members that are not tied to specific expenses. A manual payment records a real-world payment (cash, bank transfer) and SHALL affect balance calculation.

#### Scenario: Create manual payment
- GIVEN a group with people Alice and Bob
- WHEN user records "Bob paid Alice $50" as a manual payment
- THEN a `manual_payment` record is created with from_person_id=Bob, to_person_id=Alice, amount=5000, currency=USD
- AND the record is stored in IndexedDB with sync_status=pending

#### Scenario: List manual payments
- GIVEN a group with 2 manual payments
- WHEN the group dashboard loads
- THEN both payments are visible with from/to names and amounts
- AND payments are sorted by date descending

#### Scenario: Delete manual payment
- GIVEN an existing manual payment
- WHEN user deletes it
- THEN the record is soft-deleted (deleted_at set)
- AND balances are recalculated without this payment

### Requirement: Balance Calculation with Manual Payments
The `computeBalances()` function MUST factor in manual payments. Net balance SHALL be computed as:

```
net_balance = sum(expense_amounts_paid) - sum(expense_amounts_owed)
            + sum(manual_payments_received) - sum(manual_payments_sent)
```

#### Scenario: Manual payment reduces debt
- GIVEN expense-based balances: Alice +$60, Bob -$30, Cara -$30
- AND a manual payment: Bob paid Alice $20
- WHEN balances are computed
- THEN Alice net = +$40, Bob net = -$10, Cara net = -$30
- AND settlement shows Bob pays Alice $10 (not $30)

#### Scenario: Manual payment creates net positive
- GIVEN expense-based balances: Bob -$30
- AND a manual payment: Alice paid Bob $50
- WHEN balances are computed
- THEN Bob net = +$20 (receives money overall)
- AND settlement shows Alice pays Bob $20

#### Scenario: Manual payment in different currency
- GIVEN expenses in USD and a manual payment in ARS
- WHEN balances are computed
- THEN balances are tracked per currency separately
- AND the ARS payment only affects ARS balances

### Requirement: Manual Payment Form
The UI MUST provide a form to record manual payments with fields: from person, to person, amount, currency, date, and optional notes.

#### Scenario: Form validation
- GIVEN the manual payment form
- WHEN user tries to submit with from_person = to_person
- THEN form shows error "Sender and receiver must be different"

#### Scenario: Amount must be positive
- GIVEN the manual payment form
- WHEN user enters amount 0 or negative
- THEN form shows error "Amount must be positive"

### Requirement: Manual Payment in Settlement View
The settlement section of GroupDashboard SHALL show both computed settlement transactions and manual payments, clearly distinguished.

#### Scenario: Both computed and manual shown
- GIVEN a computed settlement: Bob owes Alice $30
- AND a manual payment: Bob paid Alice $30
- WHEN balances are computed
- THEN net balance is zero (debt is settled)
- AND the manual payment is shown with a label "Manual payment"

#### Scenario: Settlement recalculates after manual payment
- GIVEN a manual payment is added
- WHEN the settlement is recalculated
- THEN settlement transactions reflect the updated net balances
- AND previously marked-as-paid transactions are preserved if their from/to/currency key still matches
