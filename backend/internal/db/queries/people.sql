-- People CRUD queries.

-- name: CreatePerson :one
INSERT INTO people (id, group_id, name, email, claim_status, created_at, updated_at)
VALUES (?, ?, ?, ?, 'unclaimed', ?, ?)
RETURNING id, group_id, name, email, claim_status, claimed_by_member_id, created_at, updated_at, deleted_at;

-- name: GetPerson :one
SELECT id, group_id, name, email, claim_status, claimed_by_member_id, created_at, updated_at, deleted_at
FROM people
WHERE id = ? AND deleted_at IS NULL;

-- name: ListPeople :many
SELECT id, group_id, name, email, claim_status, claimed_by_member_id, created_at, updated_at, deleted_at
FROM people
WHERE group_id = ? AND deleted_at IS NULL
ORDER BY name ASC;

-- name: UpdatePerson :one
UPDATE people SET name = ?, email = ?, updated_at = ?
WHERE id = ? AND deleted_at IS NULL
RETURNING id, group_id, name, email, claim_status, claimed_by_member_id, created_at, updated_at, deleted_at;

-- name: SoftDeletePerson :exec
UPDATE people SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL;

-- name: ClaimPerson :one
UPDATE people
SET claim_status = 'claimed', claimed_by_member_id = ?, updated_at = ?
WHERE id = ? AND claim_status = 'unclaimed' AND deleted_at IS NULL
RETURNING id, group_id, name, email, claim_status, claimed_by_member_id, created_at, updated_at, deleted_at;

-- name: GetPersonForClaim :one
SELECT id, group_id, name, email, claim_status, claimed_by_member_id, created_at, updated_at, deleted_at
FROM people
WHERE id = ? AND deleted_at IS NULL;
