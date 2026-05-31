package api

import (
	"context"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/bmlp/simple-expense-divider/internal/domain"
	"github.com/bmlp/simple-expense-divider/internal/settlement"
)

func (s *Server) GetBalances(w http.ResponseWriter, r *http.Request) {
	groupID := chi.URLParam(r, "id")

	if !s.groupExists(groupID) {
		writeError(w, http.StatusNotFound, "group not found")
		return
	}

	expenses, err := loadExpensesWithParticipants(s.Repo, groupID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load expenses")
		return
	}

	manualPayments, err := s.Repo.ListManualPayments(context.Background(), groupID)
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

func (s *Server) GetSettlement(w http.ResponseWriter, r *http.Request) {
	groupID := chi.URLParam(r, "id")

	if !s.groupExists(groupID) {
		writeError(w, http.StatusNotFound, "group not found")
		return
	}

	expenses, err := loadExpensesWithParticipants(s.Repo, groupID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load expenses")
		return
	}

	manualPayments, err := s.Repo.ListManualPayments(context.Background(), groupID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load manual payments")
		return
	}

	balances := settlement.ComputeBalances(expenses, manualPayments)
	transactions := settlement.GreedySettlementPerCurrency(balances, groupID)

	writeJSON(w, http.StatusOK, transactions)
}

func loadExpensesWithParticipants(repo domain.Repository, groupID string) ([]settlement.ExpenseWithParticipants, error) {
	expenses, err := repo.ListExpensesByGroup(context.Background(), groupID)
	if err != nil {
		return nil, err
	}

	if len(expenses) == 0 {
		return nil, nil
	}

	expenseIDs := make([]string, len(expenses))
	for i, e := range expenses {
		expenseIDs[i] = e.ID
	}

	allPayers, err := repo.ListPayersByExpenseIDs(context.Background(), expenseIDs)
	if err != nil {
		return nil, err
	}
	allDebtors, err := repo.ListDebtorsByExpenseIDs(context.Background(), expenseIDs)
	if err != nil {
		return nil, err
	}

	payerMap := make(map[string][]domain.ExpensePayer)
	for _, p := range allPayers {
		payerMap[p.ExpenseID] = append(payerMap[p.ExpenseID], p)
	}
	debtorMap := make(map[string][]domain.ExpenseDebtor)
	for _, d := range allDebtors {
		debtorMap[d.ExpenseID] = append(debtorMap[d.ExpenseID], d)
	}

	var result []settlement.ExpenseWithParticipants
	for _, expense := range expenses {
		result = append(result, settlement.ExpenseWithParticipants{
			Expense: expense,
			Payers:  payerMap[expense.ID],
			Debtors: debtorMap[expense.ID],
		})
	}
	return result, nil
}
