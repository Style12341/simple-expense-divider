package api

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/bmlp/simple-expense-divider/internal/domain"
	db "github.com/bmlp/simple-expense-divider/internal/db/generated"
)

// SyncPush handles POST /api/v1/groups/{id}/sync/push.
func (s *Server) SyncPush(w http.ResponseWriter, r *http.Request) {
	groupID := chi.URLParam(r, "id")

	if !s.groupExists(groupID) {
		writeError(w, http.StatusNotFound, "group not found")
		return
	}

	var req domain.SyncPushRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	if len(req.Operations) == 0 {
		writeJSON(w, http.StatusOK, []domain.SyncOperation{})
		return
	}

	tx, err := s.DB.Begin()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to start transaction")
		return
	}
	defer tx.Rollback()

	q := s.Queries.WithTx(tx)

	// Get current max sequence atomically within the transaction
	maxSeq := getMaxSequence(q, groupID)

	now := time.Now().UTC().Format(time.RFC3339)
	var accepted []domain.SyncOperation

	for i, op := range req.Operations {
		seq := maxSeq + int64(i) + 1

		// Validate expense aggregate if this is an expense operation
		if op.EntityType == "expense" && (op.Action == "create_expense" || op.Action == "update_expense") {
			var agg domain.ExpenseAggregate
			if err := json.Unmarshal([]byte(op.Payload), &agg); err != nil {
				writeError(w, http.StatusBadRequest, fmt.Sprintf("invalid expense payload in operation %d", i))
				return
			}
			if err := validateExpenseAggregate(agg.Expense.Amount, agg.Payers, agg.Debtors); err != nil {
				writeError(w, http.StatusBadRequest, fmt.Sprintf("invalid expense in operation %d: %s", i, err.Error()))
				return
			}
		}

		// Check base_version conflict for expense updates
		if op.Action == "update_expense" && op.BaseVersion != nil {
			currentVersion, err := q.GetExpenseVersion(context.Background(), op.EntityID)
			if err == nil && currentVersion != nil && *currentVersion != *op.BaseVersion {
				writeError(w, http.StatusConflict,
					fmt.Sprintf("conflict on %s: base_version mismatch (current=%d, sent=%d)", op.EntityID, *currentVersion, *op.BaseVersion))
				return
			}
		}

		acceptedOp, err := q.PushOperation(context.Background(), db.PushOperationParams{
			ID:               op.ID,
			GroupID:          groupID,
			EntityType:       op.EntityType,
			EntityID:         op.EntityID,
			Action:           op.Action,
			Payload:          op.Payload,
			ClientCreatedAt:  op.ClientCreatedAt,
			DeviceID:         op.DeviceID,
			MemberID:         op.MemberID,
			BaseVersion:      op.BaseVersion,
			ServerSequence:   &seq,
			ServerReceivedAt: &now,
		})
		if err != nil {
			writeError(w, http.StatusInternalServerError, fmt.Sprintf("failed to insert operation %d", i))
			return
		}

		accepted = append(accepted, domain.SyncOperation{
			ID:               acceptedOp.ID,
			GroupID:          acceptedOp.GroupID,
			EntityType:       acceptedOp.EntityType,
			EntityID:         acceptedOp.EntityID,
			Action:           acceptedOp.Action,
			Payload:          acceptedOp.Payload,
			ClientCreatedAt:  acceptedOp.ClientCreatedAt,
			DeviceID:         acceptedOp.DeviceID,
			MemberID:         acceptedOp.MemberID,
			BaseVersion:      acceptedOp.BaseVersion,
			ServerSequence:   acceptedOp.ServerSequence,
			ServerReceivedAt: acceptedOp.ServerReceivedAt,
		})
	}

	if err := tx.Commit(); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to commit")
		return
	}

	writeJSON(w, http.StatusOK, accepted)
}

// SyncPull handles GET /api/v1/groups/{id}/sync/pull?after={seq}.
func (s *Server) SyncPull(w http.ResponseWriter, r *http.Request) {
	groupID := chi.URLParam(r, "id")

	afterStr := r.URL.Query().Get("after")
	after := int64(0)
	if afterStr != "" {
		var err error
		after, err = strconv.ParseInt(afterStr, 10, 64)
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid 'after' parameter")
			return
		}
	}

	rows, err := s.Queries.PullOperations(context.Background(), db.PullOperationsParams{
		GroupID:        groupID,
		ServerSequence: &after,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to pull operations")
		return
	}

	operations := make([]domain.SyncOperation, len(rows))
	for i, row := range rows {
		operations[i] = domain.SyncOperation{
			ID:               row.ID,
			GroupID:          row.GroupID,
			EntityType:       row.EntityType,
			EntityID:         row.EntityID,
			Action:           row.Action,
			Payload:          row.Payload,
			ClientCreatedAt:  row.ClientCreatedAt,
			DeviceID:         row.DeviceID,
			MemberID:         row.MemberID,
			BaseVersion:      row.BaseVersion,
			ServerSequence:   row.ServerSequence,
			ServerReceivedAt: row.ServerReceivedAt,
		}
	}

	writeJSON(w, http.StatusOK, operations)
}

// ClaimPerson handles POST /api/v1/groups/{id}/people/{pid}/claim.
func (s *Server) ClaimPerson(w http.ResponseWriter, r *http.Request) {
	pid := chi.URLParam(r, "pid")

	var req struct {
		MemberID string `json:"member_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if req.MemberID == "" {
		writeError(w, http.StatusBadRequest, "member_id is required")
		return
	}

	now := time.Now().UTC().Format(time.RFC3339)

	// Atomic claim via generated query (checks claim_status = 'unclaimed' atomically)
	row, err := s.Queries.ClaimPerson(context.Background(), db.ClaimPersonParams{
		ClaimedByMemberID: &req.MemberID,
		UpdatedAt:         now,
		ID:                pid,
	})
	if err != nil {
		if err == sql.ErrNoRows {
			writeError(w, http.StatusConflict, "person already claimed")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to claim person")
		return
	}

	person := domain.Person{
		ID:                row.ID,
		GroupID:           row.GroupID,
		Name:              row.Name,
		Email:             row.Email,
		ClaimStatus:       derefString(row.ClaimStatus),
		ClaimedByMemberID: row.ClaimedByMemberID,
		CreatedAt:         row.CreatedAt,
		UpdatedAt:         row.UpdatedAt,
		DeletedAt:         row.DeletedAt,
	}

	writeJSON(w, http.StatusOK, person)
}

// getMaxSequence returns the maximum server_sequence for a group.
func getMaxSequence(q *db.Queries, groupID string) int64 {
	val, err := q.GetMaxSequence(context.Background(), groupID)
	if err != nil {
		return 0
	}
	switch v := val.(type) {
	case int64:
		return v
	case float64:
		return int64(v)
	default:
		return 0
	}
}
