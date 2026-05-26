-- Manual payment queries.

-- name: CreateManualPayment :one
INSERT INTO manual_payments (id, group_id, from_person_id, to_person_id, amount, currency, date, notes, created_at, updated_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
RETURNING id, group_id, from_person_id, to_person_id, amount, currency, date, notes, created_at, updated_at, deleted_at;

-- name: ListManualPayments :many
SELECT id, group_id, from_person_id, to_person_id, amount, currency, date, notes, created_at, updated_at, deleted_at
FROM manual_payments WHERE group_id = ? AND deleted_at IS NULL ORDER BY created_at DESC;

-- name: SoftDeleteManualPayment :exec
UPDATE manual_payments SET deleted_at = ?, updated_at = ? WHERE id = ?;
