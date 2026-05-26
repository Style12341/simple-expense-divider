-- Expense CRUD queries.

-- name: CreateExpense :one
INSERT INTO expenses (id, group_id, description, amount, currency, date, split_mode, notes, base_version, created_at, updated_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
RETURNING id, group_id, description, amount, currency, date, split_mode, notes, base_version, created_at, updated_at, deleted_at;

-- name: GetExpense :one
SELECT id, group_id, description, amount, currency, date, split_mode, notes, base_version, created_at, updated_at, deleted_at
FROM expenses WHERE id = ? AND deleted_at IS NULL;

-- name: ListExpensesByGroup :many
SELECT id, group_id, description, amount, currency, date, split_mode, notes, base_version, created_at, updated_at, deleted_at
FROM expenses WHERE group_id = ? AND deleted_at IS NULL ORDER BY date DESC;

-- name: UpdateExpense :one
UPDATE expenses SET description = ?, amount = ?, date = ?, split_mode = ?, notes = ?, base_version = base_version + 1, updated_at = ?
WHERE id = ? AND deleted_at IS NULL AND base_version = ?
RETURNING id, group_id, description, amount, currency, date, split_mode, notes, base_version, created_at, updated_at, deleted_at;

-- name: SoftDeleteExpense :exec
UPDATE expenses SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL;

-- name: GetExpenseVersion :one
SELECT base_version FROM expenses WHERE id = ?;

-- Payers

-- name: CreateExpensePayer :exec
INSERT INTO expense_payers (expense_id, person_id, amount_paid) VALUES (?, ?, ?);

-- name: ListExpensePayers :many
SELECT expense_id, person_id, amount_paid FROM expense_payers WHERE expense_id = ?;

-- name: DeleteExpensePayers :exec
DELETE FROM expense_payers WHERE expense_id = ?;

-- Debtors

-- name: CreateExpenseDebtor :exec
INSERT INTO expense_debtors (expense_id, person_id, amount_owed, source) VALUES (?, ?, ?, ?);

-- name: ListExpenseDebtors :many
SELECT expense_id, person_id, amount_owed, source FROM expense_debtors WHERE expense_id = ?;

-- name: DeleteExpenseDebtors :exec
DELETE FROM expense_debtors WHERE expense_id = ?;
