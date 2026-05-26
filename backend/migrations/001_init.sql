-- +goose Up
CREATE TABLE groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    default_currency TEXT NOT NULL DEFAULT 'USD',
    share_enabled INTEGER DEFAULT 0,
    share_code TEXT,
    share_token_hash TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
);

CREATE TABLE people (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups(id),
    name TEXT NOT NULL,
    email TEXT,
    claim_status TEXT DEFAULT 'unclaimed',
    claimed_by_member_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
);
CREATE INDEX idx_people_group ON people(group_id);

CREATE TABLE group_members (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups(id),
    display_name TEXT NOT NULL,
    linked_person_id TEXT REFERENCES people(id),
    device_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL
);
CREATE INDEX idx_members_group ON group_members(group_id);

CREATE TABLE expenses (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups(id),
    description TEXT NOT NULL,
    amount INTEGER NOT NULL,
    currency TEXT NOT NULL,
    date TEXT NOT NULL,
    split_mode TEXT NOT NULL CHECK(split_mode IN ('expense_level','itemized')),
    notes TEXT,
    base_version INTEGER DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
);
CREATE INDEX idx_expenses_group ON expenses(group_id);

CREATE TABLE expense_payers (
    expense_id TEXT NOT NULL REFERENCES expenses(id),
    person_id TEXT NOT NULL REFERENCES people(id),
    amount_paid INTEGER NOT NULL,
    PRIMARY KEY (expense_id, person_id)
);

CREATE TABLE expense_debtors (
    expense_id TEXT NOT NULL REFERENCES expenses(id),
    person_id TEXT NOT NULL REFERENCES people(id),
    amount_owed INTEGER NOT NULL,
    source TEXT NOT NULL CHECK(source IN ('direct','derived_from_items')),
    PRIMARY KEY (expense_id, person_id)
);

CREATE TABLE expense_items (
    id TEXT PRIMARY KEY,
    expense_id TEXT NOT NULL REFERENCES expenses(id),
    description TEXT NOT NULL,
    amount INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('regular','rest')),
    position INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
);
CREATE INDEX idx_items_expense ON expense_items(expense_id);

CREATE TABLE expense_item_debtors (
    expense_item_id TEXT NOT NULL REFERENCES expense_items(id),
    person_id TEXT NOT NULL REFERENCES people(id),
    amount_owed INTEGER NOT NULL,
    weight REAL,
    percentage REAL,
    PRIMARY KEY (expense_item_id, person_id)
);

CREATE TABLE settlement_transactions (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups(id),
    from_person_id TEXT NOT NULL,
    to_person_id TEXT NOT NULL,
    amount INTEGER NOT NULL,
    currency TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid')),
    created_at TEXT NOT NULL,
    paid_at TEXT
);

CREATE TABLE sync_operations (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups(id),
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    action TEXT NOT NULL,
    payload TEXT NOT NULL,
    client_created_at TEXT NOT NULL,
    device_id TEXT NOT NULL,
    member_id TEXT,
    base_version INTEGER,
    server_sequence INTEGER,
    server_received_at TEXT
);
CREATE INDEX idx_sync_group_seq ON sync_operations(group_id, server_sequence);
CREATE INDEX idx_sync_entity ON sync_operations(entity_type, entity_id);

CREATE TABLE share_links (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups(id),
    token_hash TEXT NOT NULL UNIQUE,
    code TEXT,
    created_at TEXT NOT NULL,
    expires_at TEXT
);

CREATE TABLE devices (
    id TEXT PRIMARY KEY,
    first_seen_at TEXT,
    last_seen_at TEXT
);

-- +goose Down
DROP TABLE IF EXISTS devices;
DROP TABLE IF EXISTS share_links;
DROP TABLE IF EXISTS sync_operations;
DROP TABLE IF EXISTS settlement_transactions;
DROP TABLE IF EXISTS expense_item_debtors;
DROP TABLE IF EXISTS expense_items;
DROP TABLE IF EXISTS expense_debtors;
DROP TABLE IF EXISTS expense_payers;
DROP TABLE IF EXISTS expenses;
DROP TABLE IF EXISTS group_members;
DROP TABLE IF EXISTS people;
DROP TABLE IF EXISTS groups;
