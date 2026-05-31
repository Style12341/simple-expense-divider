package api

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/bmlp/simple-expense-divider/internal/domain"
)

func (s *Server) CreateExpense(w http.ResponseWriter, r *http.Request) {
	groupID := chi.URLParam(r, "id")

	if !s.groupExists(groupID) {
		writeError(w, http.StatusNotFound, "group not found")
		return
	}

	var req domain.CreateExpenseRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	if err := validateExpenseAggregate(req.Amount, req.Payers, req.Debtors); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	now := time.Now().UTC().Format(time.RFC3339)
	expenseID := uuid.New().String()

	tx, err := s.Repo.BeginTx(context.Background())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to start transaction")
		return
	}
	defer tx.Rollback()

	expense, err := tx.CreateExpense(context.Background(), expenseID, groupID, req.Description, req.Currency, req.Date, req.SplitMode, req.Amount, req.Notes, now, now)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create expense")
		return
	}

	if err := insertPayersTx(tx, expenseID, req.Payers); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to insert payers")
		return
	}

	if err := insertDebtorsTx(tx, expenseID, req.Debtors); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to insert debtors")
		return
	}

	if err := tx.Commit(); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to commit")
		return
	}

	writeJSON(w, http.StatusCreated, domain.ExpenseAggregate{
		Expense: expense,
		Payers:  req.Payers,
		Debtors: req.Debtors,
	})
}

func (s *Server) ListExpenses(w http.ResponseWriter, r *http.Request) {
	groupID := chi.URLParam(r, "id")

	expenses, err := s.Repo.ListExpensesByGroup(context.Background(), groupID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list expenses")
		return
	}

	writeJSON(w, http.StatusOK, expenses)
}

func (s *Server) GetExpense(w http.ResponseWriter, r *http.Request) {
	eid := chi.URLParam(r, "eid")

	expense, err := s.Repo.GetExpense(context.Background(), eid)
	if err != nil {
		writeError(w, http.StatusNotFound, "expense not found")
		return
	}

	payers, err := s.Repo.ListExpensePayers(context.Background(), eid)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get payers")
		return
	}
	debtors, err := s.Repo.ListExpenseDebtors(context.Background(), eid)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get debtors")
		return
	}

	writeJSON(w, http.StatusOK, domain.ExpenseAggregate{
		Expense: expense,
		Payers:  payers,
		Debtors: debtors,
	})
}

func (s *Server) UpdateExpense(w http.ResponseWriter, r *http.Request) {
	eid := chi.URLParam(r, "eid")

	var req domain.UpdateExpenseRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	if err := validateExpenseAggregate(req.Amount, req.Payers, req.Debtors); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	now := time.Now().UTC().Format(time.RFC3339)

	tx, err := s.Repo.BeginTx(context.Background())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to start transaction")
		return
	}
	defer tx.Rollback()

	expense, err := tx.UpdateExpense(context.Background(), eid, req.Description, req.Date, req.SplitMode, req.Amount, req.Notes, req.BaseVersion, now)
	if err != nil {
		if err == sql.ErrNoRows {
			currentVersion, verr := s.Repo.GetExpenseVersion(context.Background(), eid)
			if verr == nil && currentVersion != nil {
				writeError(w, http.StatusConflict, fmt.Sprintf("conflict: expense version mismatch (expected %d, got %d)", *currentVersion, req.BaseVersion))
				return
			}
			writeError(w, http.StatusNotFound, "expense not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to update expense")
		return
	}

	if err := tx.DeleteExpensePayers(context.Background(), eid); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to clear payers")
		return
	}
	if err := tx.DeleteExpenseDebtors(context.Background(), eid); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to clear debtors")
		return
	}
	if err := insertPayersTx(tx, eid, req.Payers); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to insert payers")
		return
	}
	if err := insertDebtorsTx(tx, eid, req.Debtors); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to insert debtors")
		return
	}

	if err := tx.Commit(); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to commit")
		return
	}

	writeJSON(w, http.StatusOK, domain.ExpenseAggregate{
		Expense: expense,
		Payers:  req.Payers,
		Debtors: req.Debtors,
	})
}

func (s *Server) DeleteExpense(w http.ResponseWriter, r *http.Request) {
	eid := chi.URLParam(r, "eid")

	_, err := s.Repo.GetExpense(context.Background(), eid)
	if err != nil {
		writeError(w, http.StatusNotFound, "expense not found")
		return
	}

	now := time.Now().UTC().Format(time.RFC3339)
	err = s.Repo.SoftDeleteExpense(context.Background(), eid, now, now)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete expense")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

var validateExpenseAggregate = func(amount int64, payers []domain.ExpensePayer, debtors []domain.ExpenseDebtor) error {
	agg := domain.ExpenseAggregate{
		Expense: domain.Expense{Amount: amount},
		Payers:  payers,
		Debtors: debtors,
	}
	return agg.Validate()
}

func insertPayersTx(tx domain.Tx, expenseID string, payers []domain.ExpensePayer) error {
	for _, p := range payers {
		if err := tx.CreateExpensePayer(context.Background(), expenseID, p.PersonID, p.AmountPaid); err != nil {
			return err
		}
	}
	return nil
}

func insertDebtorsTx(tx domain.Tx, expenseID string, debtors []domain.ExpenseDebtor) error {
	for _, d := range debtors {
		if err := tx.CreateExpenseDebtor(context.Background(), expenseID, d.PersonID, d.AmountOwed, string(d.Source)); err != nil {
			return err
		}
	}
	return nil
}
