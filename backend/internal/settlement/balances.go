// Package settlement provides balance calculation and debt settlement algorithms,
// matching the frontend TypeScript implementation for cross-validation.
package settlement

import (
	"github.com/bmlp/simple-expense-divider/internal/domain"
)

// BalanceMap maps person_id -> currency -> net balance (integer minor units).
type BalanceMap map[string]map[string]int64

// ComputeBalances calculates per-person per-currency net balances from expenses and manual payments.
// net_balance = sum(amounts_paid) - sum(amounts_owed) + received_payments - sent_payments
func ComputeBalances(expenses []ExpenseWithParticipants, manualPayments []domain.ManualPayment) BalanceMap {
	balances := make(BalanceMap)

	for _, ewp := range expenses {
		currency := ewp.Expense.Currency

		for _, payer := range ewp.Payers {
			ensureCurrency(balances, payer.PersonID, currency)
			balances[payer.PersonID][currency] += payer.AmountPaid
		}

		for _, debtor := range ewp.Debtors {
			ensureCurrency(balances, debtor.PersonID, currency)
			balances[debtor.PersonID][currency] -= debtor.AmountOwed
		}
	}

	for _, mp := range manualPayments {
		ensureCurrency(balances, mp.FromPersonID, mp.Currency)
		balances[mp.FromPersonID][mp.Currency] += mp.Amount

		ensureCurrency(balances, mp.ToPersonID, mp.Currency)
		balances[mp.ToPersonID][mp.Currency] -= mp.Amount
	}

	return balances
}

// ExpenseWithParticipants bundles an expense with its payers and debtors.
type ExpenseWithParticipants struct {
	Expense domain.Expense
	Payers  []domain.ExpensePayer
	Debtors []domain.ExpenseDebtor
}

func ensureCurrency(balances BalanceMap, personID, currency string) {
	if _, ok := balances[personID]; !ok {
		balances[personID] = make(map[string]int64)
	}
	if _, ok := balances[personID][currency]; !ok {
		balances[personID][currency] = 0
	}
}
