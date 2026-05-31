package api

import (
	"context"
	"testing"

	"github.com/bmlp/simple-expense-divider/internal/domain"
)

func setupTestDB(t *testing.T) domain.Repository {
	t.Helper()
	return newMemoryRepo()
}

func seedTestGroup(t *testing.T, repo domain.Repository) string {
	t.Helper()
	id := "test-group-1"
	_, err := repo.CreateGroup(context.Background(), id, "Test", "USD", "2025-01-01T00:00:00Z", "2025-01-01T00:00:00Z")
	if err != nil {
		t.Fatalf("seed group: %v", err)
	}
	return id
}

func seedTestPerson(t *testing.T, repo domain.Repository, groupID, personID, name string) {
	t.Helper()
	_, err := repo.CreatePerson(context.Background(), personID, groupID, name, nil, "2025-01-01T00:00:00Z", "2025-01-01T00:00:00Z")
	if err != nil {
		t.Fatalf("seed person: %v", err)
	}
}
