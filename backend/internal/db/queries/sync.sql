-- Sync operation queries.

-- name: PushOperation :one
INSERT INTO sync_operations (id, group_id, entity_type, entity_id, action, payload, client_created_at, device_id, member_id, base_version, server_sequence, server_received_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
RETURNING id, group_id, entity_type, entity_id, action, payload, client_created_at, device_id, member_id, base_version, server_sequence, server_received_at;

-- name: PullOperations :many
SELECT id, group_id, entity_type, entity_id, action, payload, client_created_at, device_id, member_id, base_version, server_sequence, server_received_at
FROM sync_operations
WHERE group_id = ? AND server_sequence > ? ORDER BY server_sequence ASC;

-- name: GetMaxSequence :one
SELECT COALESCE(MAX(server_sequence), 0) as max_seq FROM sync_operations WHERE group_id = ?;

-- name: GetEntityVersion :one
SELECT MAX(base_version) as version
FROM sync_operations
WHERE group_id = ? AND entity_type = ? AND entity_id = ? AND action LIKE '%create%' OR action LIKE '%update%';
