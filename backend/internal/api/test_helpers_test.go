package api

import (
	"database/sql"
	"testing"

	_ "github.com/mattn/go-sqlite3"
)

// setupTestDB creates an in-memory SQLite database with schema matching migrations.
func setupTestDB(t *testing.T) *sql.DB {
	t.Helper()

	db, err := sql.Open("sqlite3", ":memory:?_journal_mode=WAL&_foreign_keys=on")
	if err != nil {
		t.Fatalf("open test db: %v", err)
	}

	schema := `
	CREATE TABLE groups (
		id TEXT PRIMARY KEY, name TEXT NOT NULL, default_currency TEXT NOT NULL DEFAULT 'USD',
		share_enabled INTEGER DEFAULT 0, share_code TEXT, share_token_hash TEXT,
		created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
	);
	CREATE TABLE people (
		id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id),
		name TEXT NOT NULL, email TEXT, claim_status TEXT DEFAULT 'unclaimed',
		claimed_by_member_id TEXT,
		created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
	);
	CREATE TABLE expenses (
		id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id),
		description TEXT NOT NULL, amount INTEGER NOT NULL, currency TEXT NOT NULL,
		date TEXT NOT NULL, split_mode TEXT NOT NULL CHECK(split_mode IN ('expense_level','itemized')),
		notes TEXT, base_version INTEGER DEFAULT 1,
		created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
	);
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
	CREATE TABLE settlement_transactions (
		id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id),
		from_person_id TEXT NOT NULL, to_person_id TEXT NOT NULL,
		amount INTEGER NOT NULL, currency TEXT NOT NULL,
		status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid')),
		created_at TEXT NOT NULL, paid_at TEXT
	);
	CREATE TABLE sync_operations (
		id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id),
		entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, action TEXT NOT NULL,
		payload TEXT NOT NULL, client_created_at TEXT NOT NULL,
		device_id TEXT NOT NULL, member_id TEXT,
		base_version INTEGER, server_sequence INTEGER, server_received_at TEXT
	);
	CREATE TABLE manual_payments (
		id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id),
		from_person_id TEXT NOT NULL, to_person_id TEXT NOT NULL,
		amount INTEGER NOT NULL, currency TEXT NOT NULL, date TEXT NOT NULL,
		notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
		deleted_at TEXT, sync_status TEXT NOT NULL DEFAULT 'pending'
	);
	`

	if _, err := db.Exec(schema); err != nil {
		db.Close()
		t.Fatalf("create test schema: %v", err)
	}

	return db
}

// seedTestGroup inserts a group into the test DB and returns the group ID.
func seedTestGroup(t *testing.T, db *sql.DB) string {
	t.Helper()
	id := "test-group-1"
	_, err := db.Exec(`INSERT INTO groups (id, name, default_currency, created_at, updated_at) VALUES (?, 'Test', 'USD', '2025-01-01T00:00:00Z', '2025-01-01T00:00:00Z')`, id)
	if err != nil {
		t.Fatalf("seed group: %v", err)
	}
	return id
}

// seedTestPerson inserts a person into the test DB.
func seedTestPerson(t *testing.T, db *sql.DB, groupID, personID, name string) {
	t.Helper()
	_, err := db.Exec(`INSERT INTO people (id, group_id, name, claim_status, created_at, updated_at) VALUES (?, ?, ?, 'unclaimed', '2025-01-01T00:00:00Z', '2025-01-01T00:00:00Z')`, personID, groupID, name)
	if err != nil {
		t.Fatalf("seed person: %v", err)
	}
}
