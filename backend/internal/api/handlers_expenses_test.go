package api

import (
	"testing"

	"github.com/bmlp/simple-expense-divider/internal/domain"
)

func TestValidateExpenseAggregate(t *testing.T) {
	tests := []struct {
		name    string
		amount  int64
		payers  []domain.ExpensePayer
		debtors []domain.ExpenseDebtor
		wantErr bool
		errMsg  string
	}{
		{
			name:   "valid expense",
			amount: 10000,
			payers: []domain.ExpensePayer{
				{PersonID: "alice", AmountPaid: 10000},
			},
			debtors: []domain.ExpenseDebtor{
				{PersonID: "alice", AmountOwed: 3334, Source: domain.DebtorSourceDirect},
				{PersonID: "bob", AmountOwed: 3333, Source: domain.DebtorSourceDirect},
				{PersonID: "cara", AmountOwed: 3333, Source: domain.DebtorSourceDirect},
			},
			wantErr: false,
		},
		{
			name:    "zero amount rejected",
			amount:  0,
			payers:  []domain.ExpensePayer{{PersonID: "alice", AmountPaid: 0}},
			debtors: []domain.ExpenseDebtor{{PersonID: "alice", AmountOwed: 0, Source: domain.DebtorSourceDirect}},
			wantErr: true,
			errMsg:  "expense amount must be positive",
		},
		{
			name:    "negative amount rejected",
			amount:  -500,
			payers:  []domain.ExpensePayer{{PersonID: "alice", AmountPaid: -500}},
			debtors: []domain.ExpenseDebtor{{PersonID: "alice", AmountOwed: -500, Source: domain.DebtorSourceDirect}},
			wantErr: true,
			errMsg:  "expense amount must be positive",
		},
		{
			name:    "empty payers rejected",
			amount:  10000,
			payers:  []domain.ExpensePayer{},
			debtors: []domain.ExpenseDebtor{{PersonID: "alice", AmountOwed: 10000, Source: domain.DebtorSourceDirect}},
			wantErr: true,
			errMsg:  "at least one payer is required",
		},
		{
			name:    "empty debtors rejected",
			amount:  10000,
			payers:  []domain.ExpensePayer{{PersonID: "alice", AmountPaid: 10000}},
			debtors: []domain.ExpenseDebtor{},
			wantErr: true,
			errMsg:  "at least one debtor is required",
		},
		{
			name:   "payer total mismatch",
			amount: 10000,
			payers: []domain.ExpensePayer{
				{PersonID: "alice", AmountPaid: 4000},
				{PersonID: "bob", AmountPaid: 4000},
			},
			debtors: []domain.ExpenseDebtor{
				{PersonID: "alice", AmountOwed: 10000, Source: domain.DebtorSourceDirect},
			},
			wantErr: true,
			errMsg:  "payer total (8000) does not match expense amount (10000)",
		},
		{
			name:   "debtor total mismatch",
			amount: 10000,
			payers: []domain.ExpensePayer{
				{PersonID: "alice", AmountPaid: 10000},
			},
			debtors: []domain.ExpenseDebtor{
				{PersonID: "alice", AmountOwed: 6000, Source: domain.DebtorSourceDirect},
				{PersonID: "bob", AmountOwed: 3000, Source: domain.DebtorSourceDirect},
			},
			wantErr: true,
			errMsg:  "debtor total (9000) does not match expense amount (10000)",
		},
		{
			name:   "multiple payers valid",
			amount: 15000,
			payers: []domain.ExpensePayer{
				{PersonID: "alice", AmountPaid: 10000},
				{PersonID: "bob", AmountPaid: 5000},
			},
			debtors: []domain.ExpenseDebtor{
				{PersonID: "alice", AmountOwed: 5000, Source: domain.DebtorSourceDirect},
				{PersonID: "bob", AmountOwed: 5000, Source: domain.DebtorSourceDirect},
				{PersonID: "cara", AmountOwed: 5000, Source: domain.DebtorSourceDirect},
			},
			wantErr: false,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := validateExpenseAggregate(tt.amount, tt.payers, tt.debtors)
			if tt.wantErr {
				if err == nil {
					t.Fatalf("expected error, got nil")
				}
				if err.Error() != tt.errMsg {
					t.Fatalf("got error %q, want %q", err.Error(), tt.errMsg)
				}
			} else {
				if err != nil {
					t.Fatalf("unexpected error: %v", err)
				}
			}
		})
	}
}
