-- +goose Up
CREATE TABLE IF NOT EXISTS manual_payments (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups(id),
    from_person_id TEXT NOT NULL,
    to_person_id TEXT NOT NULL,
    amount INTEGER NOT NULL,
    currency TEXT NOT NULL,
    date TEXT NOT NULL,
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    sync_status TEXT NOT NULL DEFAULT 'pending'
);
CREATE INDEX IF NOT EXISTS idx_manual_payments_group ON manual_payments(group_id);

-- +goose Down
DROP TABLE IF EXISTS manual_payments;
