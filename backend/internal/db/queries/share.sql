-- Share link and join queries.

-- name: CreateShareLink :one
INSERT INTO share_links (id, group_id, token_hash, code, created_at)
VALUES (?, ?, ?, ?, ?)
RETURNING id, group_id, token_hash, code, created_at, expires_at;

-- name: GetShareLinkByTokenHash :one
SELECT sl.id, sl.group_id, sl.token_hash, sl.code, sl.created_at, sl.expires_at,
       g.name as group_name, g.default_currency as group_currency
FROM share_links sl
JOIN groups g ON sl.group_id = g.id
WHERE sl.token_hash = ? AND g.deleted_at IS NULL;

-- name: DisableShareLinks :exec
DELETE FROM share_links WHERE group_id = ?;

-- name: GetGroupForShare :one
SELECT id, name, default_currency, share_enabled, share_code, share_token_hash, created_at, updated_at, deleted_at
FROM groups WHERE id = ? AND deleted_at IS NULL AND share_enabled = 1;
