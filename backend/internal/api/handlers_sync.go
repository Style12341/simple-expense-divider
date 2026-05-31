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
)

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

	tx, err := s.Repo.BeginTx(context.Background())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to start transaction")
		return
	}
	defer tx.Rollback()

	maxSeq, err := tx.GetMaxSequence(context.Background(), groupID)
	if err != nil {
		maxSeq = 0
	}

	now := time.Now().UTC().Format(time.RFC3339)
	var accepted []domain.SyncOperation

	for i, op := range req.Operations {
		seq := maxSeq + int64(i) + 1

		if op.EntityType == "expense" && (op.Action == "create_expense" || op.Action == "update_expense") {
			var agg domain.ExpenseAggregate
			if err := json.Unmarshal([]byte(op.Payload), &agg); err != nil {
				writeError(w, http.StatusBadRequest, fmt.Sprintf("invalid expense payload in operation %d", i))
				return
			}
			if err := agg.Validate(); err != nil {
				writeError(w, http.StatusBadRequest, fmt.Sprintf("invalid expense in operation %d: %s", i, err.Error()))
				return
			}
		}

		if op.Action == "update_expense" && op.BaseVersion != nil {
			currentVersion, err := tx.GetExpenseVersionTx(context.Background(), op.EntityID)
			if err == nil && currentVersion != nil && *currentVersion != *op.BaseVersion {
				writeError(w, http.StatusConflict,
					fmt.Sprintf("conflict on %s: base_version mismatch (current=%d, sent=%d)", op.EntityID, *currentVersion, *op.BaseVersion))
				return
			}
		}

		acceptedOp, err := tx.PushOperation(context.Background(),
			op.ID, groupID, op.EntityType, op.EntityID, op.Action, op.Payload, op.ClientCreatedAt,
			op.DeviceID, op.MemberID, op.BaseVersion, &seq, &now,
		)
		if err != nil {
			writeError(w, http.StatusInternalServerError, fmt.Sprintf("failed to insert operation %d", i))
			return
		}

		accepted = append(accepted, acceptedOp)
	}

	if err := tx.Commit(); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to commit")
		return
	}

	writeJSON(w, http.StatusOK, accepted)
}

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

	operations, err := s.Repo.PullOperations(context.Background(), groupID, after)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to pull operations")
		return
	}

	writeJSON(w, http.StatusOK, operations)
}

func (s *Server) SyncState(w http.ResponseWriter, r *http.Request) {
	groupID := chi.URLParam(r, "id")

	if !s.groupExists(groupID) {
		writeError(w, http.StatusNotFound, "group not found")
		return
	}

	state, err := s.Repo.GetSyncState(context.Background(), groupID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get sync state")
		return
	}

	writeJSON(w, http.StatusOK, state)
}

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

	row, err := s.Repo.ClaimPerson(context.Background(), pid, &req.MemberID, now)
	if err != nil {
		if err == sql.ErrNoRows {
			writeError(w, http.StatusConflict, "person already claimed")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to claim person")
		return
	}

	writeJSON(w, http.StatusOK, row)
}
