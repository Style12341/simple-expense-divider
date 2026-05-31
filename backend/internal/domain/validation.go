package domain

import "fmt"

func (ea *ExpenseAggregate) Validate() error {
	if ea.Expense.Amount <= 0 {
		return fmt.Errorf("expense amount must be positive")
	}
	if len(ea.Payers) == 0 {
		return fmt.Errorf("at least one payer is required")
	}
	if len(ea.Debtors) == 0 {
		return fmt.Errorf("at least one debtor is required")
	}

	var payerTotal int64
	for _, p := range ea.Payers {
		payerTotal += p.AmountPaid
	}
	if payerTotal != ea.Expense.Amount {
		return fmt.Errorf("payer total (%d) does not match expense amount (%d)", payerTotal, ea.Expense.Amount)
	}

	var debtorTotal int64
	for _, d := range ea.Debtors {
		debtorTotal += d.AmountOwed
	}
	if debtorTotal != ea.Expense.Amount {
		return fmt.Errorf("debtor total (%d) does not match expense amount (%d)", debtorTotal, ea.Expense.Amount)
	}

	return nil
}
