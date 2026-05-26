-- Groups CRUD queries.

-- name: CreateGroup :one
INSERT INTO groups (id, name, default_currency, share_enabled, created_at, updated_at)
VALUES (?, ?, ?, 0, ?, ?)
RETURNING id, name, default_currency, share_enabled, share_code, share_token_hash, created_at, updated_at, deleted_at;

-- name: GetGroup :one
SELECT id, name, default_currency, share_enabled, share_code, share_token_hash, created_at, updated_at, deleted_at
FROM groups
WHERE id = ? AND deleted_at IS NULL;

-- name: ListGroups :many
SELECT id, name, default_currency, share_enabled, share_code, share_token_hash, created_at, updated_at, deleted_at
FROM groups
WHERE deleted_at IS NULL
ORDER BY created_at DESC;

-- name: UpdateGroup :one
UPDATE groups SET name = ?, default_currency = ?, updated_at = ?
WHERE id = ? AND deleted_at IS NULL
RETURNING id, name, default_currency, share_enabled, share_code, share_token_hash, created_at, updated_at, deleted_at;

-- name: SoftDeleteGroup :exec
UPDATE groups SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL;
