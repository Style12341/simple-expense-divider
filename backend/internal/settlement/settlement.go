package settlement

import (
	"sort"
	"time"

	"github.com/bmlp/simple-expense-divider/internal/domain"
)

// GreedySettlement computes the minimum set of transactions to settle a set of balances
// using a greedy algorithm: split into creditors and debtors, sort by amount,
// match largest creditor with largest debtor, repeat until zero.
func GreedySettlement(balances map[string]int64, currency, groupID string) []domain.SettlementTransaction {
	type entry struct {
		id     string
		amount int64
	}

	var creditors, debtors []entry
	for personID, balance := range balances {
		if balance > 0 {
			creditors = append(creditors, entry{id: personID, amount: balance})
		} else if balance < 0 {
			debtors = append(debtors, entry{id: personID, amount: -balance})
		}
	}

	// Sort creditors descending, debtors descending (we'll consume from start)
	sort.Slice(creditors, func(i, j int) bool { return creditors[i].amount > creditors[j].amount })
	sort.Slice(debtors, func(i, j int) bool { return debtors[i].amount > debtors[j].amount })

	now := time.Now().UTC().Format(time.RFC3339)
	var transactions []domain.SettlementTransaction
	ci, di := 0, 0

	for ci < len(creditors) && di < len(debtors) {
		creditor := &creditors[ci]
		debtor := &debtors[di]

		amount := min(creditor.amount, debtor.amount)

		transactions = append(transactions, domain.SettlementTransaction{
			ID:           "", // caller assigns client-side UUID or we generate
			GroupID:      groupID,
			FromPersonID: debtor.id,
			ToPersonID:   creditor.id,
			Amount:       amount,
			Currency:     currency,
			Status:       "pending",
			CreatedAt:    now,
		})

		creditor.amount -= amount
		debtor.amount -= amount
		if creditor.amount == 0 {
			ci++
		}
		if debtor.amount == 0 {
			di++
		}
	}

	return transactions
}

// GreedySettlementPerCurrency runs settlement for each currency separately.
func GreedySettlementPerCurrency(balances BalanceMap, groupID string) []domain.SettlementTransaction {
	currencyBalances := make(map[string]map[string]int64)

	for personID, currencies := range balances {
		for currency, balance := range currencies {
			if currencyBalances[currency] == nil {
				currencyBalances[currency] = make(map[string]int64)
			}
			currencyBalances[currency][personID] = balance
		}
	}

	var allTransactions []domain.SettlementTransaction
	for currency, balMap := range currencyBalances {
		txs := GreedySettlement(balMap, currency, groupID)
		allTransactions = append(allTransactions, txs...)
	}

	return allTransactions
}
