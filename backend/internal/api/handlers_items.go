package api

import (
	"context"
	"encoding/json"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/bmlp/simple-expense-divider/internal/domain"
)

func (s *Server) CreateItem(w http.ResponseWriter, r *http.Request) {
	groupID := chi.URLParam(r, "id")
	eid := chi.URLParam(r, "eid")

	if !s.groupExists(groupID) {
		writeError(w, http.StatusNotFound, "group not found")
		return
	}
	if _, err := s.Repo.GetExpense(context.Background(), eid); err != nil {
		writeError(w, http.StatusNotFound, "expense not found")
		return
	}

	var req domain.CreateExpenseItemRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	now := time.Now().UTC().Format(time.RFC3339)
	itemID := uuid.New().String()

	adapter, ok := s.Repo.(interface {
		CreateItemDebtorDirect(ctx context.Context, itemID, personID string, amountOwed int64, weight, percentage *float64) error
	})
	if !ok {
		writeError(w, http.StatusInternalServerError, "adapter does not support item debtors")
		return
	}

	item, err := s.Repo.CreateExpenseItem(context.Background(), itemID, eid, req.Description, req.Amount, req.Kind, req.Position, now, now)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create item")
		return
	}

	for _, d := range req.Debtors {
		if err := adapter.CreateItemDebtorDirect(context.Background(), itemID, d.PersonID, d.AmountOwed, d.Weight, d.Percentage); err != nil {
			writeError(w, http.StatusInternalServerError, "failed to create item debtor")
			return
		}
	}

	writeJSON(w, http.StatusCreated, item)
}

func (s *Server) ListItems(w http.ResponseWriter, r *http.Request) {
	eid := chi.URLParam(r, "eid")

	items, err := s.Repo.ListExpenseItems(context.Background(), eid)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list items")
		return
	}

	adapter, ok := s.Repo.(interface {
		ListItemDebtorsDirect(ctx context.Context, itemID string) ([]domain.ExpenseItemDebtor, error)
	})
	if !ok {
		writeError(w, http.StatusInternalServerError, "adapter does not support item debtors")
		return
	}

	type ItemWithDebtors struct {
		domain.ExpenseItem
		Debtors []domain.ExpenseItemDebtor `json:"debtors"`
	}

	result := make([]ItemWithDebtors, len(items))
	for i, item := range items {
		debtors, err := adapter.ListItemDebtorsDirect(context.Background(), item.ID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to list item debtors")
			return
		}
		if debtors == nil {
			debtors = []domain.ExpenseItemDebtor{}
		}
		result[i] = ItemWithDebtors{ExpenseItem: item, Debtors: debtors}
	}

	writeJSON(w, http.StatusOK, result)
}

func (s *Server) DeleteItem(w http.ResponseWriter, r *http.Request) {
	groupID := chi.URLParam(r, "id")
	eid := chi.URLParam(r, "eid")
	iid := chi.URLParam(r, "iid")

	if !s.groupExists(groupID) {
		writeError(w, http.StatusNotFound, "group not found")
		return
	}
	if _, err := s.Repo.GetExpense(context.Background(), eid); err != nil {
		writeError(w, http.StatusNotFound, "expense not found")
		return
	}

	now := time.Now().UTC().Format(time.RFC3339)
	if err := s.Repo.SoftDeleteExpenseItem(context.Background(), iid, now, now); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete item")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}
