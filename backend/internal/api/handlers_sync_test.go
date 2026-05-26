package api

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/bmlp/simple-expense-divider/internal/domain"
)

func TestSyncPushPull(t *testing.T) {
	db := setupTestDB(t)
	defer db.Close()
	router := NewRouter(db)

	groupID := seedTestGroup(t, db)
	seedTestPerson(t, db, groupID, "alice", "Alice")

	// Push operations
	pushBody := fmt.Sprintf(`{
		"operations": [
			{
				"id": "op-1",
				"group_id": "%s",
				"entity_type": "expense",
				"entity_id": "exp-1",
				"action": "create_expense",
				"payload": "{\"expense\":{\"id\":\"exp-1\",\"group_id\":\"%s\",\"description\":\"Pizza\",\"amount\":1000,\"currency\":\"USD\",\"date\":\"2025-01-01\",\"split_mode\":\"expense_level\",\"base_version\":1,\"created_at\":\"2025-01-01T00:00:00Z\",\"updated_at\":\"2025-01-01T00:00:00Z\"},\"payers\":[{\"expense_id\":\"exp-1\",\"person_id\":\"alice\",\"amount_paid\":1000}],\"debtors\":[{\"expense_id\":\"exp-1\",\"person_id\":\"alice\",\"amount_owed\":1000,\"source\":\"direct\"}]}",
				"client_created_at": "2025-01-01T00:00:00Z",
				"device_id": "dev-1"
			}
		]
	}`, groupID, groupID)

	req := httptest.NewRequest(http.MethodPost, "/api/v1/groups/"+groupID+"/sync/push",
		bytes.NewBufferString(pushBody))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("push: expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	var accepted []domain.SyncOperation
	if err := json.NewDecoder(rec.Body).Decode(&accepted); err != nil {
		t.Fatalf("decode push response: %v", err)
	}
	if len(accepted) != 1 {
		t.Fatalf("expected 1 accepted op, got %d", len(accepted))
	}
	if accepted[0].ServerSequence == nil || *accepted[0].ServerSequence != 1 {
		t.Fatalf("expected server_sequence=1, got %v", accepted[0].ServerSequence)
	}

	// Pull from seq=0
	req = httptest.NewRequest(http.MethodGet, "/api/v1/groups/"+groupID+"/sync/pull?after=0", nil)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("pull: expected 200, got %d", rec.Code)
	}

	var pulled []domain.SyncOperation
	json.NewDecoder(rec.Body).Decode(&pulled)
	if len(pulled) != 1 {
		t.Fatalf("pull from 0: expected 1 op, got %d", len(pulled))
	}

	// Pull from after last known
	req = httptest.NewRequest(http.MethodGet, "/api/v1/groups/"+groupID+"/sync/pull?after=1", nil)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	json.NewDecoder(rec.Body).Decode(&pulled)
	if len(pulled) != 0 {
		t.Fatalf("pull from 1: expected 0 ops, got %d", len(pulled))
	}
}

func TestSyncInvalidExpenseRejected(t *testing.T) {
	db := setupTestDB(t)
	defer db.Close()
	router := NewRouter(db)

	groupID := seedTestGroup(t, db)
	seedTestPerson(t, db, groupID, "alice", "Alice")

	// Push invalid expense (payer total doesn't match)
	pushBody := fmt.Sprintf(`{
		"operations": [
			{
				"id": "op-bad",
				"group_id": "%s",
				"entity_type": "expense",
				"entity_id": "exp-bad",
				"action": "create_expense",
				"payload": "{\"expense\":{\"id\":\"exp-bad\",\"group_id\":\"%s\",\"description\":\"Bad\",\"amount\":1000,\"currency\":\"USD\",\"date\":\"2025-01-01\",\"split_mode\":\"expense_level\",\"base_version\":1,\"created_at\":\"2025-01-01T00:00:00Z\",\"updated_at\":\"2025-01-01T00:00:00Z\"},\"payers\":[{\"expense_id\":\"exp-bad\",\"person_id\":\"alice\",\"amount_paid\":500}],\"debtors\":[{\"expense_id\":\"exp-bad\",\"person_id\":\"alice\",\"amount_owed\":1000,\"source\":\"direct\"}]}",
				"client_created_at": "2025-01-01T00:00:00Z",
				"device_id": "dev-1"
			}
		]
	}`, groupID, groupID)

	req := httptest.NewRequest(http.MethodPost, "/api/v1/groups/"+groupID+"/sync/push",
		bytes.NewBufferString(pushBody))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("invalid push: expected 400, got %d: %s", rec.Code, rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), "payer total") {
		t.Fatalf("expected payer total error, got %s", rec.Body.String())
	}
}

func TestSyncPushMultipleSequences(t *testing.T) {
	db := setupTestDB(t)
	defer db.Close()
	router := NewRouter(db)

	groupID := seedTestGroup(t, db)
	seedTestPerson(t, db, groupID, "alice", "Alice")

	// Push 3 operations
	payload := `{"expense":{"id":"%s","group_id":"%s","description":"X","amount":1000,"currency":"USD","date":"2025-01-01","split_mode":"expense_level","base_version":1,"created_at":"2025-01-01T00:00:00Z","updated_at":"2025-01-01T00:00:00Z"},"payers":[{"expense_id":"%s","person_id":"alice","amount_paid":1000}],"debtors":[{"expense_id":"%s","person_id":"alice","amount_owed":1000,"source":"direct"}]}`

	ops := make([]map[string]interface{}, 3)
	for i := 0; i < 3; i++ {
		eid := fmt.Sprintf("exp-%d", i+1)
		p := fmt.Sprintf(payload, eid, groupID, eid, eid)
		ops[i] = map[string]interface{}{
			"id":               fmt.Sprintf("op-%d", i+1),
			"group_id":         groupID,
			"entity_type":      "expense",
			"entity_id":        eid,
			"action":           "create_expense",
			"payload":          p,
			"client_created_at": "2025-01-01T00:00:00Z",
			"device_id":        "dev-1",
		}
	}

	body, _ := json.Marshal(map[string]interface{}{"operations": ops})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/groups/"+groupID+"/sync/push",
		bytes.NewBuffer(body))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("push 3: expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	var accepted []domain.SyncOperation
	json.NewDecoder(rec.Body).Decode(&accepted)
	if len(accepted) != 3 {
		t.Fatalf("expected 3 accepted, got %d", len(accepted))
	}

	// Verify sequences are 1, 2, 3
	for i, op := range accepted {
		expectedSeq := int64(i + 1)
		if op.ServerSequence == nil || *op.ServerSequence != expectedSeq {
			t.Fatalf("op %d: expected seq=%d, got %v", i, expectedSeq, op.ServerSequence)
		}
	}
}
