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
	db "github.com/bmlp/simple-expense-divider/internal/db/generated"
)

// CreateExpense handles POST /api/v1/groups/{id}/expenses.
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

	tx, err := s.DB.Begin()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to start transaction")
		return
	}
	defer tx.Rollback()

	q := s.Queries.WithTx(tx)

	row, err := q.CreateExpense(context.Background(), db.CreateExpenseParams{
		ID:          expenseID,
		GroupID:     groupID,
		Description: req.Description,
		Amount:      req.Amount,
		Currency:    req.Currency,
		Date:        req.Date,
		SplitMode:   req.SplitMode,
		Notes:       req.Notes,
		CreatedAt:   now,
		UpdatedAt:   now,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create expense")
		return
	}

	if err := insertPayers(q, expenseID, req.Payers); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to insert payers")
		return
	}

	if err := insertDebtors(q, expenseID, req.Debtors); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to insert debtors")
		return
	}

	if err := tx.Commit(); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to commit")
		return
	}

	expense := domain.Expense{
		ID:          expenseID,
		GroupID:     groupID,
		Description: req.Description,
		Amount:      req.Amount,
		Currency:    req.Currency,
		Date:        req.Date,
		SplitMode:   domain.SplitMode(req.SplitMode),
		Notes:       req.Notes,
		BaseVersion: derefInt64(row.BaseVersion),
		CreatedAt:   now,
		UpdatedAt:   now,
	}

	writeJSON(w, http.StatusCreated, domain.ExpenseAggregate{
		Expense: expense,
		Payers:  req.Payers,
		Debtors: req.Debtors,
	})
}

// ListExpenses handles GET /api/v1/groups/{id}/expenses.
func (s *Server) ListExpenses(w http.ResponseWriter, r *http.Request) {
	groupID := chi.URLParam(r, "id")

	rows, err := s.Queries.ListExpensesByGroup(context.Background(), groupID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list expenses")
		return
	}

	expenses := make([]domain.Expense, len(rows))
	for i, row := range rows {
		expenses[i] = mapExpense(row)
	}

	writeJSON(w, http.StatusOK, expenses)
}

// GetExpense handles GET /api/v1/groups/{id}/expenses/{eid}.
func (s *Server) GetExpense(w http.ResponseWriter, r *http.Request) {
	eid := chi.URLParam(r, "eid")

	row, err := s.Queries.GetExpense(context.Background(), eid)
	if err != nil {
		writeError(w, http.StatusNotFound, "expense not found")
		return
	}

	payers, err := getExpensePayers(s.Queries, eid)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get payers")
		return
	}
	debtors, err := getExpenseDebtors(s.Queries, eid)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get debtors")
		return
	}

	writeJSON(w, http.StatusOK, domain.ExpenseAggregate{
		Expense: mapExpense(row),
		Payers:  payers,
		Debtors: debtors,
	})
}

// UpdateExpense handles PUT /api/v1/groups/{id}/expenses/{eid}.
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

	tx, err := s.DB.Begin()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to start transaction")
		return
	}
	defer tx.Rollback()

	q := s.Queries.WithTx(tx)

	baseVersion := req.BaseVersion
	row, err := q.UpdateExpense(context.Background(), db.UpdateExpenseParams{
		Description: req.Description,
		Amount:      req.Amount,
		Date:        req.Date,
		SplitMode:   req.SplitMode,
		Notes:       req.Notes,
		UpdatedAt:   now,
		ID:          eid,
		BaseVersion: &baseVersion,
	})
	if err != nil {
		if err == sql.ErrNoRows {
			// Check if expense exists but version mismatch
			currentVersion, verr := s.Queries.GetExpenseVersion(context.Background(), eid)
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

	// Replace payers and debtors
	if err := q.DeleteExpensePayers(context.Background(), eid); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to clear payers")
		return
	}
	if err := q.DeleteExpenseDebtors(context.Background(), eid); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to clear debtors")
		return
	}
	if err := insertPayers(q, eid, req.Payers); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to insert payers")
		return
	}
	if err := insertDebtors(q, eid, req.Debtors); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to insert debtors")
		return
	}

	if err := tx.Commit(); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to commit")
		return
	}

	writeJSON(w, http.StatusOK, domain.ExpenseAggregate{
		Expense: mapExpense(row),
		Payers:  req.Payers,
		Debtors: req.Debtors,
	})
}

// DeleteExpense handles DELETE /api/v1/groups/{id}/expenses/{eid}.
func (s *Server) DeleteExpense(w http.ResponseWriter, r *http.Request) {
	eid := chi.URLParam(r, "eid")

	// Check expense exists and is not deleted
	_, err := s.Queries.GetExpense(context.Background(), eid)
	if err != nil {
		writeError(w, http.StatusNotFound, "expense not found")
		return
	}

	now := time.Now().UTC().Format(time.RFC3339)
	err = s.Queries.SoftDeleteExpense(context.Background(), db.SoftDeleteExpenseParams{
		DeletedAt: &now,
		UpdatedAt: now,
		ID:        eid,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete expense")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

// validateExpenseAggregate checks all expense invariants.
func validateExpenseAggregate(amount int64, payers []domain.ExpensePayer, debtors []domain.ExpenseDebtor) error {
	if amount <= 0 {
		return fmt.Errorf("expense amount must be positive")
	}
	if len(payers) == 0 {
		return fmt.Errorf("at least one payer is required")
	}
	if len(debtors) == 0 {
		return fmt.Errorf("at least one debtor is required")
	}

	var payerTotal int64
	for _, p := range payers {
		payerTotal += p.AmountPaid
	}
	if payerTotal != amount {
		return fmt.Errorf("payer total (%d) does not match expense amount (%d)", payerTotal, amount)
	}

	var debtorTotal int64
	for _, d := range debtors {
		debtorTotal += d.AmountOwed
	}
	if debtorTotal != amount {
		return fmt.Errorf("debtor total (%d) does not match expense amount (%d)", debtorTotal, amount)
	}

	return nil
}

func insertPayers(q *db.Queries, expenseID string, payers []domain.ExpensePayer) error {
	for _, p := range payers {
		if err := q.CreateExpensePayer(context.Background(), db.CreateExpensePayerParams{
			ExpenseID:  expenseID,
			PersonID:   p.PersonID,
			AmountPaid: p.AmountPaid,
		}); err != nil {
			return err
		}
	}
	return nil
}

func insertDebtors(q *db.Queries, expenseID string, debtors []domain.ExpenseDebtor) error {
	for _, d := range debtors {
		if err := q.CreateExpenseDebtor(context.Background(), db.CreateExpenseDebtorParams{
			ExpenseID:  expenseID,
			PersonID:   d.PersonID,
			AmountOwed: d.AmountOwed,
			Source:     string(d.Source),
		}); err != nil {
			return err
		}
	}
	return nil
}

func getExpensePayers(q *db.Queries, expenseID string) ([]domain.ExpensePayer, error) {
	rows, err := q.ListExpensePayers(context.Background(), expenseID)
	if err != nil {
		return nil, err
	}
	payers := make([]domain.ExpensePayer, len(rows))
	for i, row := range rows {
		payers[i] = domain.ExpensePayer{
			ExpenseID:  row.ExpenseID,
			PersonID:   row.PersonID,
			AmountPaid: row.AmountPaid,
		}
	}
	return payers, nil
}

func getExpenseDebtors(q *db.Queries, expenseID string) ([]domain.ExpenseDebtor, error) {
	rows, err := q.ListExpenseDebtors(context.Background(), expenseID)
	if err != nil {
		return nil, err
	}
	debtors := make([]domain.ExpenseDebtor, len(rows))
	for i, row := range rows {
		debtors[i] = domain.ExpenseDebtor{
			ExpenseID:  row.ExpenseID,
			PersonID:   row.PersonID,
			AmountOwed: row.AmountOwed,
			Source:     domain.DebtorSource(row.Source),
		}
	}
	return debtors, nil
}

// mapExpense converts a db.Expense to a domain.Expense.
func mapExpense(row db.Expense) domain.Expense {
	return domain.Expense{
		ID:          row.ID,
		GroupID:     row.GroupID,
		Description: row.Description,
		Amount:      row.Amount,
		Currency:    row.Currency,
		Date:        row.Date,
		SplitMode:   domain.SplitMode(row.SplitMode),
		Notes:       row.Notes,
		BaseVersion: derefInt64(row.BaseVersion),
		CreatedAt:   row.CreatedAt,
		UpdatedAt:   row.UpdatedAt,
		DeletedAt:   row.DeletedAt,
	}
}

func derefInt64(v *int64) int64 {
	if v == nil {
		return 0
	}
	return *v
}
