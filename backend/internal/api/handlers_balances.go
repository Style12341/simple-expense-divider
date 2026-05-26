package api

import (
	"context"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/bmlp/simple-expense-divider/internal/domain"
	db "github.com/bmlp/simple-expense-divider/internal/db/generated"
	"github.com/bmlp/simple-expense-divider/internal/settlement"
)

// GetBalances handles GET /api/v1/groups/{id}/balances.
func (s *Server) GetBalances(w http.ResponseWriter, r *http.Request) {
	groupID := chi.URLParam(r, "id")

	if !s.groupExists(groupID) {
		writeError(w, http.StatusNotFound, "group not found")
		return
	}

	expenses, err := loadExpensesWithParticipants(s.Queries, groupID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load expenses")
		return
	}

	manualPayments, err := loadManualPayments(s.Queries, groupID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load manual payments")
		return
	}

	balances := settlement.ComputeBalances(expenses, manualPayments)

	type balanceEntry struct {
		PersonID string `json:"person_id"`
		Currency string `json:"currency"`
		Balance  int64  `json:"balance"`
	}
	result := make([]balanceEntry, 0)
	for personID, currencies := range balances {
		for currency, balance := range currencies {
			if balance != 0 {
				result = append(result, balanceEntry{
					PersonID: personID,
					Currency: currency,
					Balance:  balance,
				})
			}
		}
	}

	writeJSON(w, http.StatusOK, result)
}

// GetSettlement handles GET /api/v1/groups/{id}/settlement.
func (s *Server) GetSettlement(w http.ResponseWriter, r *http.Request) {
	groupID := chi.URLParam(r, "id")

	if !s.groupExists(groupID) {
		writeError(w, http.StatusNotFound, "group not found")
		return
	}

	expenses, err := loadExpensesWithParticipants(s.Queries, groupID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load expenses")
		return
	}

	manualPayments, err := loadManualPayments(s.Queries, groupID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load manual payments")
		return
	}

	balances := settlement.ComputeBalances(expenses, manualPayments)
	transactions := settlement.GreedySettlementPerCurrency(balances, groupID)

	writeJSON(w, http.StatusOK, transactions)
}

// loadExpensesWithParticipants reads all non-deleted expenses with payers and debtors.
func loadExpensesWithParticipants(q *db.Queries, groupID string) ([]settlement.ExpenseWithParticipants, error) {
	rows, err := q.ListExpensesByGroup(context.Background(), groupID)
	if err != nil {
		return nil, err
	}

	var result []settlement.ExpenseWithParticipants
	for _, row := range rows {
		expense := domain.Expense{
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

		payerRows, err := q.ListExpensePayers(context.Background(), row.ID)
		if err != nil {
			return nil, err
		}
		payers := make([]domain.ExpensePayer, len(payerRows))
		for i, p := range payerRows {
			payers[i] = domain.ExpensePayer{
				ExpenseID:  p.ExpenseID,
				PersonID:   p.PersonID,
				AmountPaid: p.AmountPaid,
			}
		}

		debtorRows, err := q.ListExpenseDebtors(context.Background(), row.ID)
		if err != nil {
			return nil, err
		}
		debtors := make([]domain.ExpenseDebtor, len(debtorRows))
		for i, d := range debtorRows {
			debtors[i] = domain.ExpenseDebtor{
				ExpenseID:  d.ExpenseID,
				PersonID:   d.PersonID,
				AmountOwed: d.AmountOwed,
				Source:     domain.DebtorSource(d.Source),
			}
		}

		result = append(result, settlement.ExpenseWithParticipants{
			Expense: expense,
			Payers:  payers,
			Debtors: debtors,
		})
	}
	return result, nil
}

// loadManualPayments reads non-deleted manual payments for a group.
func loadManualPayments(q *db.Queries, groupID string) ([]domain.ManualPayment, error) {
	rows, err := q.ListManualPayments(context.Background(), groupID)
	if err != nil {
		return nil, err
	}

	payments := make([]domain.ManualPayment, len(rows))
	for i, row := range rows {
		payments[i] = domain.ManualPayment{
			ID:           row.ID,
			GroupID:      row.GroupID,
			FromPersonID: row.FromPersonID,
			ToPersonID:   row.ToPersonID,
			Amount:       row.Amount,
			Currency:     row.Currency,
			Date:         row.Date,
			Notes:        row.Notes,
			CreatedAt:    row.CreatedAt,
			UpdatedAt:    row.UpdatedAt,
			DeletedAt:    row.DeletedAt,
			SyncStatus:   "",
		}
	}
	return payments, nil
}
