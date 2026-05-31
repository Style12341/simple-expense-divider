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

// MaxDPPeople is the threshold for using exact DP minimization.
// Groups with ≤ MaxDPPeople non-zero balances use DP; larger groups fall back to greedy.
const MaxDPPeople = 18

// ExactDPSettlement minimizes the number of settlement transactions using
// subset DP to find the maximum number of zero-sum subsets.
//
// Algorithm matches the frontend TypeScript implementation:
// 1. Filter to non-zero balances, index 0..n-1.
// 2. For each subset, compute total sum. Zero-sum subsets can be settled with
//    (popcount(mask) - 1) internal transactions.
// 3. DP[mask] = max zero-sum disjoint subsets covering `mask`.
// 4. Min transactions = n - dp[fullMask].
// 5. Reconstruct by tracing DP and building chain transactions within each group.
func ExactDPSettlement(balances map[string]int64, currency, groupID string) []domain.SettlementTransaction {
	type entry struct {
		id      string
		balance int64
	}
	var entries []entry
	for id, bal := range balances {
		if bal != 0 {
			entries = append(entries, entry{id: id, balance: bal})
		}
	}

	n := len(entries)
	if n == 0 {
		return nil
	}
	if n > MaxDPPeople {
		return GreedySettlement(balances, currency, groupID)
	}

	totalMasks := 1 << n
	sum := make([]int64, totalMasks)

	// Precompute subset sums incrementally
	for mask := 1; mask < totalMasks; mask++ {
		lsb := mask & -mask
		bit := 0
		for t := lsb; t > 1; t >>= 1 {
			bit++
		}
		sum[mask] = sum[mask^lsb] + entries[bit].balance
	}

	// dp[mask] = max zero-sum subsets
	dp := make([]int, totalMasks)

	for mask := 1; mask < totalMasks; mask++ {
		for sub := mask; sub > 0; sub = (sub - 1) & mask {
			if sum[sub] == 0 {
				val := 1 + dp[mask^sub]
				if val > dp[mask] {
					dp[mask] = val
				}
			}
		}
	}

	fullMask := totalMasks - 1
	maxGroups := dp[fullMask]
	if maxGroups == 0 {
		return GreedySettlement(balances, currency, groupID)
	}

	// Reconstruct partition
	var groups [][]int
	remaining := fullMask
	for remaining > 0 {
		found := false
		for sub := remaining; sub > 0; sub = (sub - 1) & remaining {
			if sum[sub] == 0 && dp[remaining] == 1+dp[remaining^sub] {
				var group []int
				for i := 0; i < n; i++ {
					if sub&(1<<i) != 0 {
						group = append(group, i)
					}
				}
				groups = append(groups, group)
				remaining ^= sub
				found = true
				break
			}
		}
		if !found {
			break
		}
	}

	now := time.Now().UTC().Format(time.RFC3339)
	var transactions []domain.SettlementTransaction

	for _, group := range groups {
		if len(group) <= 1 {
			continue
		}

		type running struct {
			idx int
			bal int64
		}
		chain := make([]running, len(group))
		for j, idx := range group {
			chain[j] = running{idx: idx, bal: entries[idx].balance}
		}

		for i := 0; i < len(chain)-1; i++ {
			from := &chain[i]
			to := &chain[i+1]

			if from.bal < 0 {
				amt := min(-from.bal, max(to.bal, 0))
				if amt > 0 {
					transactions = append(transactions, domain.SettlementTransaction{
						ID:           "",
						GroupID:      groupID,
						FromPersonID: entries[from.idx].id,
						ToPersonID:   entries[to.idx].id,
						Amount:       amt,
						Currency:     currency,
						Status:       "pending",
						CreatedAt:    now,
					})
					from.bal += amt
					to.bal -= amt
				}
			}
			if from.bal > 0 {
				amt := min(from.bal, max(-to.bal, 0))
				if amt > 0 {
					transactions = append(transactions, domain.SettlementTransaction{
						ID:           "",
						GroupID:      groupID,
						FromPersonID: entries[to.idx].id,
						ToPersonID:   entries[from.idx].id,
						Amount:       amt,
						Currency:     currency,
						Status:       "pending",
						CreatedAt:    now,
					})
					from.bal -= amt
					to.bal += amt
				}
			}
		}
	}

	// Verify and fall back to greedy if incomplete
	finalBal := make(map[string]int64)
	for _, e := range entries {
		finalBal[e.id] = e.balance
	}
	for _, tx := range transactions {
		finalBal[tx.FromPersonID] += tx.Amount
		finalBal[tx.ToPersonID] -= tx.Amount
	}
	for _, bal := range finalBal {
		if bal != 0 {
			return GreedySettlement(balances, currency, groupID)
		}
	}

	return transactions
}

// GreedySettlementPerCurrency runs settlement for each currency separately,
// using DP for groups with ≤ MaxDPPeople non-zero balances.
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
		nonZeroCount := 0
		for _, bal := range balMap {
			if bal != 0 {
				nonZeroCount++
			}
		}
		var txs []domain.SettlementTransaction
		if nonZeroCount <= MaxDPPeople {
			txs = ExactDPSettlement(balMap, currency, groupID)
		} else {
			txs = GreedySettlement(balMap, currency, groupID)
		}
		allTransactions = append(allTransactions, txs...)
	}

	return allTransactions
}
