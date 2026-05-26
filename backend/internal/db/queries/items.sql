-- Item CRUD queries.

-- name: CreateExpenseItem :one
INSERT INTO expense_items (id, expense_id, description, amount, kind, position, created_at, updated_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?)
RETURNING id, expense_id, description, amount, kind, position, created_at, updated_at, deleted_at;

-- name: ListExpenseItems :many
SELECT id, expense_id, description, amount, kind, position, created_at, updated_at, deleted_at
FROM expense_items WHERE expense_id = ? AND deleted_at IS NULL ORDER BY position;

-- name: UpdateExpenseItem :one
UPDATE expense_items SET description = ?, amount = ?, kind = ?, position = ?, updated_at = ?
WHERE id = ? AND deleted_at IS NULL
RETURNING id, expense_id, description, amount, kind, position, created_at, updated_at, deleted_at;

-- name: SoftDeleteExpenseItem :exec
UPDATE expense_items SET deleted_at = ?, updated_at = ? WHERE id = ?;

-- name: DeleteExpenseItems :exec
DELETE FROM expense_items WHERE expense_id = ?;

-- Item debtors

-- name: CreateItemDebtor :exec
INSERT INTO expense_item_debtors (expense_item_id, person_id, amount_owed, weight, percentage)
VALUES (?, ?, ?, ?, ?);

-- name: ListItemDebtors :many
SELECT expense_item_id, person_id, amount_owed, weight, percentage
FROM expense_item_debtors WHERE expense_item_id = ?;

-- name: DeleteItemDebtors :exec
DELETE FROM expense_item_debtors WHERE expense_item_id = ?;

-- name: ListAllItemDebtorsForExpense :many
SELECT eid.expense_item_id, eid.person_id, eid.amount_owed, eid.weight, eid.percentage
FROM expense_item_debtors eid
JOIN expense_items ei ON eid.expense_item_id = ei.id
WHERE ei.expense_id = ? AND ei.deleted_at IS NULL;
