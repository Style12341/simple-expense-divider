package api

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/bmlp/simple-expense-divider/internal/domain"
)

func TestGroupCRUD(t *testing.T) {
	db := setupTestDB(t)
	defer db.Close()
	router := NewRouter(db)

	// Create group
	createBody := `{"name":"Bariloche Trip","default_currency":"ARS"}`
	req := httptest.NewRequest(http.MethodPost, "/api/v1/groups", bytes.NewBufferString(createBody))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusCreated {
		t.Fatalf("create: expected 201, got %d: %s", rec.Code, rec.Body.String())
	}

	var group domain.Group
	if err := json.NewDecoder(rec.Body).Decode(&group); err != nil {
		t.Fatalf("decode group: %v", err)
	}
	if group.Name != "Bariloche Trip" {
		t.Fatalf("expected name 'Bariloche Trip', got %q", group.Name)
	}
	if group.DefaultCurrency != "ARS" {
		t.Fatalf("expected currency ARS, got %q", group.DefaultCurrency)
	}
	groupID := group.ID

	// List groups
	req = httptest.NewRequest(http.MethodGet, "/api/v1/groups", nil)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("list: expected 200, got %d", rec.Code)
	}

	var groups []domain.Group
	if err := json.NewDecoder(rec.Body).Decode(&groups); err != nil {
		t.Fatalf("decode groups: %v", err)
	}
	if len(groups) != 1 {
		t.Fatalf("expected 1 group, got %d", len(groups))
	}

	// Get group
	req = httptest.NewRequest(http.MethodGet, "/api/v1/groups/"+groupID, nil)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("get: expected 200, got %d", rec.Code)
	}

	// Update group
	updateBody := `{"name":"Bariloche 2025","default_currency":"USD"}`
	req = httptest.NewRequest(http.MethodPut, "/api/v1/groups/"+groupID, bytes.NewBufferString(updateBody))
	req.Header.Set("Content-Type", "application/json")
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("update: expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	var updated domain.Group
	json.NewDecoder(rec.Body).Decode(&updated)
	if updated.Name != "Bariloche 2025" {
		t.Fatalf("expected updated name, got %q", updated.Name)
	}

	// Delete group
	req = httptest.NewRequest(http.MethodDelete, "/api/v1/groups/"+groupID, nil)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusNoContent {
		t.Fatalf("delete: expected 204, got %d", rec.Code)
	}

	// Verify soft-deleted
	req = httptest.NewRequest(http.MethodGet, "/api/v1/groups/"+groupID, nil)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusNotFound {
		t.Fatalf("get after delete: expected 404, got %d", rec.Code)
	}

	// List should be empty
	req = httptest.NewRequest(http.MethodGet, "/api/v1/groups", nil)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	json.NewDecoder(rec.Body).Decode(&groups)
	if len(groups) != 0 {
		t.Fatalf("expected 0 groups after delete, got %d", len(groups))
	}
}

func TestPersonCRUD(t *testing.T) {
	db := setupTestDB(t)
	defer db.Close()
	router := NewRouter(db)

	groupID := seedTestGroup(t, db)

	// Create person
	createBody := `{"name":"Alice","email":"alice@example.com"}`
	req := httptest.NewRequest(http.MethodPost, "/api/v1/groups/"+groupID+"/people", bytes.NewBufferString(createBody))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusCreated {
		t.Fatalf("create person: expected 201, got %d: %s", rec.Code, rec.Body.String())
	}

	var person domain.Person
	json.NewDecoder(rec.Body).Decode(&person)
	if person.Name != "Alice" {
		t.Fatalf("expected name Alice, got %q", person.Name)
	}
	personID := person.ID

	// List people
	req = httptest.NewRequest(http.MethodGet, "/api/v1/groups/"+groupID+"/people", nil)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("list people: expected 200, got %d", rec.Code)
	}

	var people []domain.Person
	json.NewDecoder(rec.Body).Decode(&people)
	if len(people) != 1 {
		t.Fatalf("expected 1 person, got %d", len(people))
	}

	// Delete person
	req = httptest.NewRequest(http.MethodDelete, "/api/v1/groups/"+groupID+"/people/"+personID, nil)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusNoContent {
		t.Fatalf("delete person: expected 204, got %d", rec.Code)
	}
}

func TestPersonClaiming(t *testing.T) {
	db := setupTestDB(t)
	defer db.Close()
	router := NewRouter(db)

	groupID := seedTestGroup(t, db)
	seedTestPerson(t, db, groupID, "alice", "Alice")

	// First claim succeeds
	claimBody := `{"member_id":"member-1"}`
	req := httptest.NewRequest(http.MethodPost, "/api/v1/groups/"+groupID+"/people/alice/claim", bytes.NewBufferString(claimBody))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("first claim: expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	var person domain.Person
	json.NewDecoder(rec.Body).Decode(&person)
	if person.ClaimStatus != "claimed" {
		t.Fatalf("expected claimed status, got %q", person.ClaimStatus)
	}

	// Second claim rejected with 409
	claimBody2 := `{"member_id":"member-2"}`
	req = httptest.NewRequest(http.MethodPost, "/api/v1/groups/"+groupID+"/people/alice/claim", bytes.NewBufferString(claimBody2))
	req.Header.Set("Content-Type", "application/json")
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusConflict {
		t.Fatalf("second claim: expected 409, got %d: %s", rec.Code, rec.Body.String())
	}
}
