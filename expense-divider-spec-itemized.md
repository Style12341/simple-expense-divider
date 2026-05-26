# Expense Divider App — Minimal Project Specification

## 1. Goal

Build a simple expense divider app that works without a paywall, supports offline usage, and focuses on one loop:

1. Add people.
2. Add an expense.
3. Define one or more payers.
4. Define one or more debtors.
5. Compute final balances.
6. Show the minimum/simplified transactions needed to settle the group.
7. Export the settlement as plain text to share in messaging apps.

The product should be minimal, fast, mobile-friendly, and useful even without creating an account.

---

## 2. Core Product Scope

### Must have

- Create a group/trip/event.
- Share a group through a link or short invite code.
- Join an existing group through a shared link/code.
- Identify yourself as an existing unclaimed person or add yourself as a new person.
- Add people by:
  - Name.
  - Optional email.
  - Claimed/unclaimed status.
- Add expenses with:
  - Description.
  - Date.
  - Amount.
  - Currency.
  - One or more payers.
  - One or more debtors.
  - Optional itemized details.
- Support split modes:
  - Expense-level equal split.
  - Expense-level manual amount split.
  - Expense-level percentage/weight split.
  - Item-level debtor assignment.
  - Item-level unequal split.
- Automatically create a default `Resto` item when item totals do not reach the expense total.
- Compute:
  - What each person paid.
  - What each person owed.
  - Net balance per person.
  - Simplified settlement transactions.
- Export settlement as text.
- Work offline on mobile and desktop.
- Sync later when online.
- Allow multiple people/devices to contribute to the same group.

### Should have

- Edit/delete people and expenses.
- Mark settlement transactions as paid.
- Multiple currencies as separate ledgers.
- CSV/JSON export for backup.
- Basic polling-based group updates.
- Later upgrade path to soft realtime using Server-Sent Events.
- Reusable split presets such as "all people", "selected people", and "same as previous item".

### Not needed for MVP

- Bank integrations.
- Payment processing.
- Complex authentication.
- Social login.
- Notifications.
- Receipt OCR.
- Multi-language support.
- Native mobile app.

---

## 3. Recommended Stack

### Frontend

Use a Progressive Web App.

Recommended stack:

- Vite
- TypeScript
- React
- Tailwind CSS
- Dexie.js over IndexedDB
- Vite PWA plugin

Reasoning:

- A PWA gives mobile-friendly behavior without building native apps.
- IndexedDB supports structured offline storage.
- Dexie makes IndexedDB easier to use.
- React + Vite is simple, fast, and common enough to avoid framework overhead.
- The app can run fully offline after the first load.

Alternative simpler frontend:

- Vite + TypeScript + plain HTML/CSS
- No React

Use this only if the UI stays extremely small.

### Backend

Use Go.

Recommended stack:

- Go standard library `net/http`
- Chi router
- SQLite
- sqlc or plain database/sql
- Goose for migrations
- Docker for deployment

Reasoning:

- Go is ideal for a small API service.
- SQLite is enough for this app and easy to self-host.
- A single binary + SQLite file keeps deployment simple.
- The backend does not need to own every interaction because the frontend is offline-first.

### Storage

Local-first model:

- Frontend stores all group data in IndexedDB.
- Backend stores a synced copy of groups and operations.
- The app can compute balances locally.
- The backend can recompute balances for validation and consistency.

---

## 4. Architecture

```text
+-----------------------------+
|        PWA Frontend         |
|-----------------------------|
| React / TypeScript          |
| IndexedDB local database    |
| Offline balance algorithm   |
| Text export                 |
+-------------+---------------+
              |
              | Sync when online
              v
+-----------------------------+
|          Go Backend         |
|-----------------------------|
| REST API                    |
| Operation sync              |
| SQLite persistence          |
| Optional server-side compute|
+-------------+---------------+
              |
              v
+-----------------------------+
|           SQLite            |
|-----------------------------|
| groups                      |
| people                      |
| expenses                    |
| expense_payers              |
| expense_debtors             |
| settlement_payments         |
| sync_operations             |
+-----------------------------+
```

The frontend is the source of interactivity.  
The backend is the source of sharing, authorization, backup, sync coordination, and optional realtime updates.

Because groups can be shared, the backend cannot be treated as only a personal backup server. It must own:

- Group invite links/codes.
- Group membership.
- Participant claiming.
- Operation ordering.
- Sync cursors.
- Conflict detection.
- Optional update notifications.

The frontend still computes balances locally, but shared groups require server-mediated sync so multiple devices can safely edit the same group.

---

## 5. Main Concepts

### Shared group access

A group can be private/local-only or shared.

A shared group has:

```text
id
name
default_currency
share_code
share_token_hash
share_enabled
created_by_device_id
created_at
updated_at
```

Access model for MVP:

- Anyone with the link/code can access the group.
- The share token must be unguessable.
- A short code can be used for convenience, but the full link token should be the real secret.
- No full user account system is required for MVP.

Example link:

```text
https://app.example.com/join/{share_token}
```

### Group member identity

A person is the accounting identity.

A device/session identity is the editing identity.

This distinction matters because the same person may use multiple devices, and a group may already contain people before they join.

Person fields:

```text
id
group_id
name
email optional
claim_status: unclaimed | claimed
claimed_by_member_id optional
created_at
updated_at
deleted_at optional
```

Group member fields:

```text
id
group_id
display_name
linked_person_id optional
device_id
created_at
last_seen_at
```

Join flow:

1. User opens shared link/code.
2. App loads group metadata and unclaimed people.
3. User chooses one of:
   - "I am this person" for an unclaimed person.
   - "Add me as a new person".
   - "Continue as viewer" if allowed later.
4. Backend creates a group member.
5. If the user claims a person, that person becomes linked to the member.
6. The user can add expenses using any group person as payer/debtor, not only themselves.

Claiming rules for MVP:

- A person can only be claimed by one member.
- A member can optionally unlink/relink before adding expenses.
- Admin ownership is not required in MVP.
- Abuse control is intentionally minimal because link possession is the permission model.

### Person

A participant in a group.

Fields:

```text
id
group_id
name
email optional
created_at
updated_at
deleted_at optional
```

### Group

A container for expenses.

Fields:

```text
id
name
default_currency
share_enabled
share_code optional
share_token_hash optional
created_at
updated_at
```

### Expense

An expense paid by one or more people and owed by one or more people.

An expense can be simple or itemized.

A simple expense defines debtors directly at the expense level.

An itemized expense defines one or more items, and each item can have its own debtors and split rules. The final expense debtors are derived from the sum of all item debtor allocations.

Fields:

```text
id
group_id
description
amount
currency
date
split_mode: expense_level | itemized
notes optional
created_at
updated_at
deleted_at optional
```

### Expense item

An item is a component of an expense.

Examples:

```text
Pizza
Beer
Taxi
Service fee
Resto
```

Fields:

```text
id
expense_id
description
amount
currency
kind: regular | rest
position
created_at
updated_at
deleted_at optional
```

Rules:

- Item amount must be positive, except a computed `Resto` item can be zero or omitted.
- Regular item totals may be less than or equal to the expense total.
- Regular item totals must not exceed the expense total.
- If regular item totals are less than the expense total, the app exposes a default `Resto` item.
- `Resto` amount is computed as:

```text
expense_total - sum(regular_item_amounts)
```

- There can be at most one `Resto` item per expense.
- `Resto` is not manually priced; it is derived from the remaining amount.
- If the remainder becomes zero, the `Resto` item can be hidden or removed.

### Expense item debtor

Represents who owes part of a specific item.

Fields:

```text
expense_item_id
person_id
amount_owed
weight optional
percentage optional
```

Supported item split modes:

```text
equal
manual_amount
percentage
weight
```

Item debtor rules:

- Every item must have at least one debtor.
- The sum of item debtor amounts must equal the item amount.
- For equal splits, rounding is handled deterministically using minor units.
- For percentage splits, percentages must sum to 100%.
- For weight splits, weights must be positive.
- A button must allow assigning all active group people as debtors for an item.
- A button should allow copying debtors from the previous item.

Derived expense debtors:

- In itemized mode, `expense_debtors` are calculated from item debtors.
- The same person may appear in multiple items.
- The final amount owed by each person is the sum of their item-level owed amounts.
- The backend should store item-level detail and may also store derived expense-level debtor totals for faster reads.
- Derived totals must be recomputable from item details.

### Expense payer

Represents who paid money for an expense.

Fields:

```text
expense_id
person_id
amount_paid
```

The sum of all payer amounts must equal the expense amount.

### Expense debtor

Represents who owes part of the expense.

For simple expenses, this is entered directly.

For itemized expenses, this is derived from `expense_item_debtors`.

Fields:

```text
expense_id
person_id
amount_owed
source: direct | derived_from_items
```

Rules:

- The sum of all debtor amounts must equal the expense amount.
- In `expense_level` mode, debtor rows are directly editable.
- In `itemized` mode, debtor rows are derived and should not be manually edited.
- Switching from itemized mode to expense-level mode should warn the user that item-level split detail may be discarded or ignored.

### Settlement transaction

A computed or manually marked payment used to settle balances.

Fields:

```text
id
group_id
from_person_id
to_person_id
amount
currency
status: pending | paid
created_at
paid_at optional
```

---

## 6. Balance Calculation

For each person:

```text
net_balance = total_paid - total_owed
```

Meaning:

- Positive balance: this person should receive money.
- Negative balance: this person should pay money.
- Zero balance: this person is settled.

Example:

```text
Alice paid 100 and owed 40 => +60
Bob paid 0 and owed 30     => -30
Cara paid 0 and owed 30    => -30
```

Settlement:

```text
Bob pays Alice 30
Cara pays Alice 30
```

---

## 7. Debt Simplification Algorithm

The first step is always netting.

This removes debt cycles automatically.

Example cycle:

```text
Alice owes Bob 10
Bob owes Cara 10
Cara owes Alice 10
```

After netting:

```text
Alice: 0
Bob: 0
Cara: 0
```

No transactions are needed.

### MVP algorithm

Use a greedy algorithm:

1. Compute net balance per person.
2. Split people into creditors and debtors.
3. Sort creditors by descending amount.
4. Sort debtors by ascending amount.
5. Match the largest debtor with the largest creditor.
6. Create a transaction for the minimum absolute amount.
7. Reduce both balances.
8. Repeat until all balances are zero.

This is simple, deterministic, fast, and good enough for normal groups.

Complexity:

```text
O(n log n)
```

### Exact minimization option

For small groups, implement exact minimization.

Goal:

```text
minimize number of settlement transactions
```

Observation:

```text
minimum_transactions = non_zero_people - maximum_zero_sum_groups
```

This can be solved with dynamic programming over subsets for small groups.

Recommended rule:

- If non-zero people <= 18, use exact subset DP.
- If non-zero people > 18, use greedy.

This gives excellent results without overcomplicating the MVP.

---

## 8. API Specification

Base path:

```text
/api/v1
```

### Groups

```http
POST /groups
GET /groups
GET /groups/{group_id}
PUT /groups/{group_id}
DELETE /groups/{group_id}
POST /groups/{group_id}/share
DELETE /groups/{group_id}/share
```

### Join shared group

```http
GET /join/{share_token}
POST /join/{share_token}
```

`GET /join/{share_token}` returns safe join metadata:

```text
group name
default currency
people list
unclaimed people
```

`POST /join/{share_token}` creates or resumes a group member session.

Supported join actions:

```text
claim_existing_person
create_new_person
join_without_person optional later
```

### People

```http
POST /groups/{group_id}/people
GET /groups/{group_id}/people
PUT /groups/{group_id}/people/{person_id}
DELETE /groups/{group_id}/people/{person_id}
POST /groups/{group_id}/people/{person_id}/claim
POST /groups/{group_id}/people/{person_id}/unclaim
```

### Members

```http
GET /groups/{group_id}/members
GET /groups/{group_id}/members/me
PUT /groups/{group_id}/members/me
```

### Expenses

```http
POST /groups/{group_id}/expenses
GET /groups/{group_id}/expenses
GET /groups/{group_id}/expenses/{expense_id}
PUT /groups/{group_id}/expenses/{expense_id}
DELETE /groups/{group_id}/expenses/{expense_id}
```

### Expense items

```http
POST /groups/{group_id}/expenses/{expense_id}/items
PUT /groups/{group_id}/expenses/{expense_id}/items/{item_id}
DELETE /groups/{group_id}/expenses/{expense_id}/items/{item_id}
POST /groups/{group_id}/expenses/{expense_id}/items/{item_id}/debtors
PUT /groups/{group_id}/expenses/{expense_id}/items/{item_id}/debtors
```

In practice, expense creation/update should usually accept the full expense payload including payers, items, and item debtors in one request/operation. This avoids partially valid expenses during sync.

### Balances

```http
GET /groups/{group_id}/balances
GET /groups/{group_id}/settlement
```

The frontend should also be able to compute this locally.

### Sync

```http
POST /groups/{group_id}/sync/push
GET /groups/{group_id}/sync/pull?after={server_sequence}
GET /groups/{group_id}/sync/state
```

Shared groups require sync to be group-scoped and server-ordered.

Every local mutation creates an operation.

Operation fields:

```text
id
group_id
entity_type
entity_id
action
payload
client_created_at
device_id
member_id
base_version
server_sequence optional
server_received_at optional
```

Sync rules:

- Clients generate UUIDs locally.
- Clients can edit offline.
- Unsynced local operations remain in an outbox.
- On reconnect, the client pushes pending operations.
- The server validates and appends accepted operations to the group operation log.
- The server assigns a monotonically increasing `server_sequence`.
- Clients pull operations after their last known `server_sequence`.
- Clients apply remote operations to IndexedDB.
- The frontend recomputes balances after applying operations.

Server responsibilities:

- Validate operation permissions.
- Validate expense invariants.
- Reject malformed operations.
- Assign operation order.
- Preserve an append-only operation history.
- Return conflicts explicitly.

Conflict policy for MVP:

- Creates are safe because IDs are UUIDs.
- Deletes are soft deletes.
- Expense edits use optimistic concurrency through `base_version`.
- If `base_version` is stale, reject the edit as a conflict.
- The client shows the conflict and asks the user to reload or manually reapply the change.
- Person claiming is atomic server-side.
- If two members try to claim the same person, the first accepted operation wins.
- Expense amount, payer total, debtor total, item totals, and item debtor totals must be valid at server acceptance time.
- Itemized expense updates should be submitted as a full expense aggregate operation.
- Avoid syncing partial item updates that could leave an expense temporarily invalid.
- The server should validate the entire expense aggregate before accepting the operation.

Do not use naive last-write-wins for shared expense edits. It is acceptable for a private local-only group, but it is risky once multiple people can modify the same group.

### Soft realtime update path

Realtime is not required for MVP, but the architecture should support it.

Start with polling:

```http
GET /groups/{group_id}/sync/pull?after={server_sequence}
```

Polling behavior:

- Poll every 10 to 30 seconds while the group page is open.
- Poll immediately after tab focus.
- Poll immediately after pushing local operations.
- Stop or slow polling when the app is in the background.

Later upgrade to Server-Sent Events:

```http
GET /groups/{group_id}/events?after={server_sequence}
```

SSE event payload:

```text
group_id
latest_server_sequence
operation_count
```

The SSE channel should only notify that new operations exist.  
Clients still fetch operations through the normal pull endpoint.

This keeps the sync model simple and avoids duplicating business logic inside the realtime layer.

---

## 9. Frontend Screens

### Home

- List groups.
- Create group.
- Open group.

### Group dashboard

- Current simplified status.
- Total spent.
- Balance list.
- Pending settlement transactions.
- Button: Add expense.
- Button: Add person.
- Button: Export settlement.

### Add/edit expense

Fields:

- Description.
- Amount.
- Currency.
- Date.
- Payers.
- Split mode:
  - Expense-level equal.
  - Expense-level manual amount.
  - Expense-level percentage/weight.
  - Itemized.
- Debtors, either:
  - Directly at expense level.
  - Derived from item-level debtors.
- Optional item list.

Itemized expense UI:

- Add item.
- Edit item description.
- Edit item amount.
- Assign item debtors.
- Split item equally, manually, by percentage, or by weight.
- Button: add all people to this item.
- Button: copy debtors from previous item.
- Show computed `Resto` item when item totals are lower than the expense total.
- Allow assigning debtors to `Resto`.
- Highlight when regular item totals exceed the expense total.
- Show derived debtor totals for the full expense before saving.

Validation:

- Amount must be positive.
- Payer total must equal expense amount.
- Debtor total must equal expense amount.
- Currency must be selected.
- At least one payer and one debtor are required.
- In itemized mode, each item must have at least one debtor.
- In itemized mode, each item debtor allocation must equal the item amount.
- Regular item totals must not exceed the expense amount.
- If regular item totals are less than the expense amount, `Resto` must either:
  - Have assigned debtors, or
  - Be explicitly ignored only if its amount is zero.
- Derived debtor totals from all items plus `Resto` must equal the expense amount.

### People screen

- Add person.
- Edit name/email.
- Soft delete person if they are not needed anymore.
- Prevent deleting if it would break historical expenses unless soft delete is used.

### Export screen

Shows plain text like:

```text
Settlement for Bariloche Trip

Balances:
Alice receives $60.00
Bob pays $30.00
Cara pays $30.00

Transactions:
Bob -> Alice: $30.00
Cara -> Alice: $30.00
```

---

## 10. Local Database Schema

IndexedDB stores:

```text
groups
people
group_members
expenses
expense_items
expense_item_debtors
expense_payers
expense_debtors
settlement_transactions
sync_operations
sync_state
device_identity
```

Each record should include:

```text
id
created_at
updated_at
deleted_at optional
sync_status: synced | pending | conflict
```

Use UUIDs generated on the client.

---

## 11. Backend Database Schema

SQLite tables:

```text
groups
people
group_members
expenses
expense_items
expense_item_debtors
expense_payers
expense_debtors
settlement_transactions
sync_operations
devices
share_links
```

Use UUID text primary keys.

Money should be stored as integers in minor units.

Example:

```text
$10.50 => 1050
```

Never store money as floating point values.

---

## 12. Money Rules

Use integer minor units everywhere.

Examples:

```text
ARS 100.50 => 10050
USD 10.99  => 1099
```

For equal splits that do not divide evenly:

```text
100 / 3 = 33, 33, 34
```

Use deterministic remainder distribution:

1. Sort debtors by name or id.
2. Assign one extra minor unit to the first people in order.
3. Ensure the total always matches the expense amount exactly.

The same rule applies to item-level splits.

For itemized expenses:

```text
expense_total = sum(regular_items) + resto
```

`Resto` is also stored and computed in minor units, never using floating point values.

---

## 13. Project Structure

```text
expense-divider/
  backend/
    cmd/server/main.go
    internal/
      api/
      db/
      domain/
      settlement/
      sync/
      sharing/
      realtime/
    migrations/
    go.mod

  frontend/
    src/
      app/
      db/
      domain/
      settlement/
      sync/
      sharing/
      components/
      pages/
    public/
    package.json

  docs/
    api.md
    algorithm.md

  docker-compose.yml
  README.md
```

---

## 14. Backend Internal Packages

### api

HTTP handlers, request validation, response formatting.

### db

SQLite access and migrations.

### domain

Core models:

```text
Group
Person
Expense
ExpensePayer
ExpenseDebtor
SettlementTransaction
```

### settlement

Balance calculation and transaction minimization.

### sync

Group-scoped push/pull operation log handling.

### sharing

Invite links, share codes, group join flow, and participant claiming.

### realtime

Optional polling/SSE notification layer. It should not own business logic; it only tells clients that new group operations are available.

---

## 15. Testing Strategy

### Backend tests

- Expense validation.
- Itemized expense validation.
- `Resto` calculation.
- Equal split rounding.
- Item-level equal split rounding.
- Manual split validation.
- Balance calculation.
- Greedy settlement.
- Exact settlement for small groups.
- Sync push/pull behavior.
- Shared group join flow.
- Person claiming race condition.
- Stale edit conflict rejection.
- Operation ordering by server sequence.
- Polling/SSE notification compatibility.

### Frontend tests

- Add expense flow.
- Itemized expense flow.
- Add all people to item.
- Assign debtors to `Resto`.
- Offline creation.
- Balance rendering.
- Export text generation.
- Sync conflict display.
- Join group from link/code.
- Claim existing person.
- Add self as new person.
- Multi-device sync behavior.

### Golden test cases

Keep fixed examples in JSON and test both frontend and backend against them.

Example:

```text
Input:
Alice paid 100
Alice, Bob, Cara split equally

Expected:
Alice receives 66.66 or 66.67 depending on rounding
Bob pays Alice
Cara pays Alice
Total settlement equals total debt
```

---

## 16. MVP Milestones

### Milestone 1 — Local-only app

- Create groups.
- Add people.
- Add expenses.
- Add itemized expenses.
- Assign debtors per item.
- Compute `Resto` for unmatched expense amount.
- Compute balances locally.
- Export settlement text.
- Works offline.
- Use client-generated UUIDs.
- Store local operations in an outbox even before backend sync exists.

### Milestone 2 — Shared group foundation

- Generate share links/codes.
- Join group through link/code.
- Show existing unclaimed people.
- Claim an existing person.
- Add yourself as a new person.
- Create group member/device identity.
- Allow joined members to add expenses, payers, and debtors.
- Keep permission model simple: possession of the share link grants access.

### Milestone 3 — Go backend sync

- SQLite persistence.
- REST API.
- Group-scoped sync endpoints.
- Server-side operation log.
- Monotonic `server_sequence`.
- Push/pull sync.
- Conflict detection through `base_version`.
- Atomic person claiming.
- Docker Compose.

### Milestone 4 — Itemized expense refinement

- Improve itemized expense editor.
- Add "all people" button for item debtors.
- Add "copy previous item debtors" shortcut.
- Show item-level owed amounts clearly.
- Show derived expense-level debtor totals.
- Add tests for item totals, `Resto`, and rounding.

### Milestone 5 — Settlement improvements

- Exact minimization for small groups.
- Mark transactions as paid.
- Export paid/pending status.
- Keep settlement recomputation deterministic across frontend and backend.

### Milestone 6 — Soft realtime

- Start with polling.
- Poll group sync state while a shared group is open.
- Add optional Server-Sent Events later.
- SSE only announces that new operations exist.
- Clients still pull operations through the regular sync endpoint.

### Milestone 7 — Polish

- Mobile-friendly layout.
- Installable PWA.
- Better validation messages.
- Import/export backup.
- Basic share management screen.

---

## 17. Recommended MVP Decisions

Use these defaults to keep the first version small:

```text
Authentication: no global accounts for MVP
Sharing: group link/code with unguessable token
Backend: required for shared groups, optional for local-only groups
Currency conversion: none
Multi-currency: separate balances per currency
Itemized expenses: supported
Default unmatched item: `Resto`
Offline: required
Native mobile app: no
Realtime: polling first, SSE later
PWA installability: yes
Database: SQLite backend, IndexedDB frontend
Money type: integer minor units
IDs: UUID
```

---

## 18. Success Criteria

The MVP is successful when:

- A user can open the app on a phone.
- Create a group.
- Add people.
- Add expenses with multiple payers and debtors.
- Add itemized expenses where each item can have its own debtors.
- Assign all people to an item with one button.
- Assign debtors to a computed `Resto` item when item totals do not match the expense total.
- Go offline and continue using the app.
- See accurate balances.
- See simplified settlement transactions.
- Copy/share a plain text settlement summary.
- Share a group through a link/code.
- Join a shared group from another device.
- Claim an existing person or add themselves as a new person.
- Add expenses from multiple devices.
- Sync later without losing local data.
- Resolve or surface conflicts safely.

---

## 19. Minimal README Summary

Expense Divider is a local-first PWA for splitting expenses between people. It allows users to create groups, share them through links/codes, join as an existing or new participant, add expenses with multiple payers and debtors, optionally break expenses into items with item-level debtor splits, compute balances offline, simplify debts into settlement transactions, and export the result as plain text. The backend is a small Go service with SQLite used for shared group access, operation-based sync, backup, and optional polling/SSE updates, while the frontend remains usable offline through IndexedDB.
