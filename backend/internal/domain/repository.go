package domain

import (
	"context"
)

type Repository interface {
	BeginTx(ctx context.Context) (Tx, error)

	HealthCheck(ctx context.Context) error

	CreateGroup(ctx context.Context, id, name, currency, createdAt, updatedAt string) (Group, error)
	GetGroup(ctx context.Context, id string) (Group, error)
	ListGroups(ctx context.Context) ([]Group, error)
	UpdateGroup(ctx context.Context, id, name, currency, updatedAt string) (Group, error)
	SoftDeleteGroup(ctx context.Context, id string, deletedAt, updatedAt string) error

	CreatePerson(ctx context.Context, id, groupID, name string, email *string, createdAt, updatedAt string) (Person, error)
	GetPerson(ctx context.Context, id string) (Person, error)
	ListPeople(ctx context.Context, groupID string) ([]Person, error)
	UpdatePerson(ctx context.Context, id, name string, email *string, updatedAt string) (Person, error)
	SoftDeletePerson(ctx context.Context, id string, deletedAt, updatedAt string) error
	ClaimPerson(ctx context.Context, id string, claimedByMemberID *string, updatedAt string) (Person, error)
	UnclaimPerson(ctx context.Context, id string, updatedAt string) (Person, error)

	GetExpense(ctx context.Context, id string) (Expense, error)
	ListExpensesByGroup(ctx context.Context, groupID string) ([]Expense, error)
	SoftDeleteExpense(ctx context.Context, id string, deletedAt, updatedAt string) error
	GetExpenseVersion(ctx context.Context, id string) (*int64, error)

	ListExpensePayers(ctx context.Context, expenseID string) ([]ExpensePayer, error)
	ListExpenseDebtors(ctx context.Context, expenseID string) ([]ExpenseDebtor, error)
	ListPayersByExpenseIDs(ctx context.Context, expenseIDs []string) ([]ExpensePayer, error)
	ListDebtorsByExpenseIDs(ctx context.Context, expenseIDs []string) ([]ExpenseDebtor, error)

	ListManualPayments(ctx context.Context, groupID string) ([]ManualPayment, error)

	PullOperations(ctx context.Context, groupID string, after int64) ([]SyncOperation, error)
	GetSyncState(ctx context.Context, groupID string) (*SyncState, error)

	// Sharing
	EnableShare(ctx context.Context, groupID string, shareCode, shareTokenHash *string, updatedAt string) (Group, error)
	DisableShare(ctx context.Context, groupID string, updatedAt string) (Group, error)
	CreateShareLink(ctx context.Context, groupID, tokenHash string, code *string, createdAt string) (ShareLink, error)
	GetShareLinkByTokenHash(ctx context.Context, tokenHash string) (*ShareLinkJoinInfo, error)
	DeleteShareLinks(ctx context.Context, groupID string) error
	CreateGroupMember(ctx context.Context, id, groupID, displayName string, linkedPersonID *string, deviceID, createdAt, lastSeenAt string) (GroupMember, error)

	// Items
	CreateExpenseItem(ctx context.Context, id, expenseID, description string, amount int64, kind string, position int64, createdAt, updatedAt string) (ExpenseItem, error)
	ListExpenseItems(ctx context.Context, expenseID string) ([]ExpenseItem, error)
	SoftDeleteExpenseItem(ctx context.Context, id string, deletedAt, updatedAt string) error
	DeleteExpenseItemsByExpenseID(ctx context.Context, expenseID string) error
}

type Tx interface {
	Commit() error
	Rollback() error

	CreateExpense(ctx context.Context, id, groupID, description, currency, date, splitMode string, amount int64, notes *string, createdAt, updatedAt string) (Expense, error)
	CreateExpensePayer(ctx context.Context, expenseID, personID string, amountPaid int64) error
	CreateExpenseDebtor(ctx context.Context, expenseID, personID string, amountOwed int64, source string) error
	UpdateExpense(ctx context.Context, id, description, date, splitMode string, amount int64, notes *string, baseVersion int64, updatedAt string) (Expense, error)
	DeleteExpensePayers(ctx context.Context, expenseID string) error
	DeleteExpenseDebtors(ctx context.Context, expenseID string) error

	PushOperation(ctx context.Context, id, groupID, entityType, entityID, action, payload, clientCreatedAt, deviceID string, memberID *string, baseVersion, serverSequence *int64, serverReceivedAt *string) (SyncOperation, error)
	GetMaxSequence(ctx context.Context, groupID string) (int64, error)
	GetExpenseVersionTx(ctx context.Context, id string) (*int64, error)
}
