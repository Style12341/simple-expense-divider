package settlement

import (
	"fmt"
	"testing"

	"github.com/bmlp/simple-expense-divider/internal/domain"
)

func TestComputeBalances(t *testing.T) {
	expenses := []ExpenseWithParticipants{
		{
			Expense: domain.Expense{
				Amount:   10000,
				Currency: "USD",
			},
			Payers: []domain.ExpensePayer{
				{PersonID: "alice", AmountPaid: 10000},
			},
			Debtors: []domain.ExpenseDebtor{
				{PersonID: "alice", AmountOwed: 3334},
				{PersonID: "bob", AmountOwed: 3333},
				{PersonID: "cara", AmountOwed: 3333},
			},
		},
	}

	balances := ComputeBalances(expenses, nil)

	// Alice paid 10000, owed 3334 → net +6666
	if alice := balances["alice"]["USD"]; alice != 6666 {
		t.Fatalf("alice balance: expected 6666, got %d", alice)
	}
	// Bob owed 3333 → net -3333
	if bob := balances["bob"]["USD"]; bob != -3333 {
		t.Fatalf("bob balance: expected -3333, got %d", bob)
	}
	// Cara owed 3333 → net -3333
	if cara := balances["cara"]["USD"]; cara != -3333 {
		t.Fatalf("cara balance: expected -3333, got %d", cara)
	}
}

func TestComputeBalancesSumToZero(t *testing.T) {
	expenses := []ExpenseWithParticipants{
		{
			Expense: domain.Expense{Amount: 5000, Currency: "USD"},
			Payers:  []domain.ExpensePayer{{PersonID: "alice", AmountPaid: 5000}},
			Debtors: []domain.ExpenseDebtor{
				{PersonID: "alice", AmountOwed: 2500},
				{PersonID: "bob", AmountOwed: 2500},
			},
		},
		{
			Expense: domain.Expense{Amount: 3000, Currency: "USD"},
			Payers:  []domain.ExpensePayer{{PersonID: "bob", AmountPaid: 3000}},
			Debtors: []domain.ExpenseDebtor{
				{PersonID: "alice", AmountOwed: 1500},
				{PersonID: "bob", AmountOwed: 1500},
			},
		},
	}

	balances := ComputeBalances(expenses, nil)

	var sum int64
	for _, currencies := range balances {
		for _, bal := range currencies {
			sum += bal
		}
	}
	if sum != 0 {
		t.Fatalf("balance sum should be 0, got %d", sum)
	}
}

func TestComputeBalancesWithManualPayments(t *testing.T) {
	expenses := []ExpenseWithParticipants{
		{
			Expense: domain.Expense{Amount: 6000, Currency: "USD"},
			Payers:  []domain.ExpensePayer{{PersonID: "alice", AmountPaid: 6000}},
			Debtors: []domain.ExpenseDebtor{
				{PersonID: "alice", AmountOwed: 3000},
				{PersonID: "bob", AmountOwed: 3000},
			},
		},
	}

	manualPayments := []domain.ManualPayment{
		{FromPersonID: "bob", ToPersonID: "alice", Amount: 2000, Currency: "USD"},
	}

	balances := ComputeBalances(expenses, manualPayments)

	// Alice: +6000 (paid) - 3000 (owed) - 2000 (received from bob = alice's claim decreased) = +1000
	// Wait, let me reconsider the logic:
	// In the settlement code, manual payments work as:
	//   from person balance += amount (payer's position improves)
	//   to person balance -= amount (receiver's claim decreases)
	// So Bob sent 2000 to Alice:
	//   Bob's balance += 2000 (Bob's debt is reduced) → Bob: 0 - 3000 + 2000 = -1000
	//   Alice's balance -= 2000 (Alice's claim is reduced) → Alice: +6000 - 3000 - 2000 = +1000
	// Sum = 0

	if alice := balances["alice"]["USD"]; alice != 1000 {
		t.Fatalf("alice balance with payment: expected 1000, got %d", alice)
	}
	if bob := balances["bob"]["USD"]; bob != -1000 {
		t.Fatalf("bob balance with payment: expected -1000, got %d", bob)
	}
}

func TestGreedySettlement(t *testing.T) {
	balances := map[string]int64{
		"alice": 6666,
		"bob":   -3333,
		"cara":  -3333,
	}

	txs := GreedySettlement(balances, "USD", "g1")

	// Alice (+6666) should receive from bob and cara
	totalFromAlice := int64(0)
	for _, tx := range txs {
		if tx.ToPersonID == "alice" {
			totalFromAlice += tx.Amount
		}
	}
	if totalFromAlice != 6666 {
		t.Fatalf("expected alice to receive 6666, got %d (in %d txs)", totalFromAlice, len(txs))
	}

	// Bob should send 3333
	totalFromBob := int64(0)
	for _, tx := range txs {
		if tx.FromPersonID == "bob" {
			totalFromBob += tx.Amount
		}
	}
	if totalFromBob != 3333 {
		t.Fatalf("expected bob to send 3333, got %d", totalFromBob)
	}

	// Cara should send 3333
	totalFromCara := int64(0)
	for _, tx := range txs {
		if tx.FromPersonID == "cara" {
			totalFromCara += tx.Amount
		}
	}
	if totalFromCara != 3333 {
		t.Fatalf("expected cara to send 3333, got %d", totalFromCara)
	}

	// All txs should be in USD for group g1
	for _, tx := range txs {
		if tx.Currency != "USD" {
			t.Fatalf("expected USD currency, got %s", tx.Currency)
		}
		if tx.GroupID != "g1" {
			t.Fatalf("expected group g1, got %s", tx.GroupID)
		}
	}
}

func TestGreedySettlementZeroSum(t *testing.T) {
	balances := map[string]int64{
		"alice": 0,
		"bob":   0,
	}

	txs := GreedySettlement(balances, "USD", "g1")
	if len(txs) != 0 {
		t.Fatalf("expected 0 transactions for zero-sum, got %d", len(txs))
	}
}

func TestGreedySettlementSinglePair(t *testing.T) {
	balances := map[string]int64{
		"alice": 5000,
		"bob":   -5000,
	}

	txs := GreedySettlement(balances, "USD", "g1")
	if len(txs) != 1 {
		t.Fatalf("expected 1 transaction, got %d", len(txs))
	}
	if txs[0].FromPersonID != "bob" || txs[0].ToPersonID != "alice" || txs[0].Amount != 5000 {
		t.Fatalf("unexpected transaction: %+v", txs[0])
	}
}

func TestGreedySettlementPerCurrency(t *testing.T) {
	balances := BalanceMap{
		"alice": {"USD": 6000, "ARS": 20000},
		"bob":   {"USD": -3000, "ARS": -10000},
		"cara":  {"USD": -3000, "ARS": -10000},
	}

	txs := GreedySettlementPerCurrency(balances, "g1")

	// Should have transactions in both currencies
	usdCount := 0
	arsCount := 0
	for _, tx := range txs {
		switch tx.Currency {
		case "USD":
			usdCount++
		case "ARS":
			arsCount++
		}
	}
	if usdCount == 0 {
		t.Fatal("expected USD transactions")
	}
	if arsCount == 0 {
		t.Fatal("expected ARS transactions")
	}
}

func TestExactDPSettlement(t *testing.T) {
	balances := map[string]int64{
		"a": 6667,
		"b": -3333,
		"c": -3334,
	}

	txs := ExactDPSettlement(balances, "USD", "g1")

	// Verify all balances clear
	cleared := make(map[string]int64)
	for id, bal := range balances {
		cleared[id] = bal
	}
	for _, tx := range txs {
		cleared[tx.FromPersonID] += tx.Amount
		cleared[tx.ToPersonID] -= tx.Amount
	}
	for id, bal := range cleared {
		if bal != 0 {
			t.Fatalf("balance for %s not cleared: %d", id, bal)
		}
	}

	if len(txs) > 2 {
		t.Fatalf("DP should produce ≤ 2 transactions, got %d", len(txs))
	}
}

func TestExactDPSettlementZeroSum(t *testing.T) {
	balances := map[string]int64{
		"a": 0,
		"b": 0,
	}

	txs := ExactDPSettlement(balances, "USD", "g1")
	if len(txs) != 0 {
		t.Fatalf("expected 0 transactions for zero-sum, got %d", len(txs))
	}
}

func TestExactDPSettlementOptimalSubgroup(t *testing.T) {
	// a:3000, b:-1000, c:-2000 → zero-sum subgroup
	// d:5000,  e:-5000 → zero-sum pair
	// DP should find 2 groups → max 3 transactions
	balances := map[string]int64{
		"a": 3000,
		"b": -1000,
		"c": -2000,
		"d": 5000,
		"e": -5000,
	}

	txs := ExactDPSettlement(balances, "USD", "g1")

	// Verify all balances clear
	cleared := make(map[string]int64)
	for id, bal := range balances {
		cleared[id] = bal
	}
	for _, tx := range txs {
		cleared[tx.FromPersonID] += tx.Amount
		cleared[tx.ToPersonID] -= tx.Amount
	}
	for id, bal := range cleared {
		if bal != 0 {
			t.Fatalf("balance for %s not cleared: %d", id, bal)
		}
	}

	if len(txs) > 3 {
		t.Fatalf("DP should produce ≤ 3 transactions, got %d", len(txs))
	}
}

func TestExactDPSettlementFallsBackToGreedy(t *testing.T) {
	// 20 non-zero people → should fall back to greedy
	balances := make(map[string]int64)
	for i := 0; i < 10; i++ {
		cid := fmt.Sprintf("c%d", i)
		did := fmt.Sprintf("d%d", i)
		balances[cid] = 1000
		balances[did] = -1000
	}

	txs := ExactDPSettlement(balances, "USD", "g1")
	if len(txs) == 0 {
		t.Fatal("expected transactions for 20-person group")
	}
}
