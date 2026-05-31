# CONTEXT.md — Expense Divider

## Domain

- **Group** — A collection of people sharing expenses. Has a name, default currency, and optional share configuration.
- **Person** — A named participant in a group. May be claimed by a member (linking a device to a real identity).
- **Member** — A device+identity pair that belongs to a group. Can be linked to a Person via claiming.
- **Expense** — A monetary transaction in a group. Has an amount (integer minor units), description, date, currency, split mode (expense_level | itemized), payers, and debtors.
- **ExpenseAggregate** — An expense plus all its payers and debtors. The unit of validation and persistence. Must be saved atomically.
- **Payer** — A person who contributed money to an expense. Has an amount_paid.
- **Debtor** — A person who owes money for an expense. Has an amount_owed and a source (direct | derived_from_items).
- **Item** — A sub-division of an itemized expense. Has a kind (regular | rest), amount, and position. Resto items compute their amount from the remainder.
- **Balance** — net_balance = total_paid - total_owed, per person, per currency.
- **Settlement Transaction** — A payment direction (from → to) with an amount. Computed from balances. Not persisted (computed on-the-fly).
- **Manual Payment** — A user-recorded cash transfer between two people. Reduces balances.
- **Sync Operation** — An append-only record of a mutation. Has entity_type, entity_id, action, payload, base_version, device_id, member_id.
- **Operation Log** — The ordered sequence of SyncOperations for a group. Clients replay operations to reconstruct state.

## Architecture terms

- **Repository** — The interface between handlers and data access. Exposes aggregate save methods (SaveExpense writes expense + payers + debtors atomically) and `WithTx` for ad-hoc transactional composition. Lives in `internal/domain/repository.go` alongside domain types.
- **Seam** — The Repository interface is the seam. Two adapters: SQLite (prod) and in-memory map stub (tests).
- **CRUD module** — A frontend module that wraps Dexie writes with validation, sync_op generation, and transaction boundaries. Pattern established by expense-crud.ts. Groups and people need their own.

## Frontend conventions

- **Form management** — Tanstack Form. Replaces inline form state in pages.
- **Validation** — Zod schemas co-located with domain types. Replaces manual validation.ts functions.
- **UI components** — shadcn/ui (Radix primitives + Tailwind CSS). Button, Input, Dialog, Select, etc.
- **Data fetching** — Tanstack Query wrapping Dexie queries. Custom hooks: useGroup(id), usePeople(groupId), useExpenses(groupId).
- **Component data flow** — Components receive data as props. Pages own the data fetching (Tanstack Query hooks). Components never import `db` directly.
