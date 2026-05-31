package api

import (
	"context"
	"database/sql"
	"sync"

	"github.com/bmlp/simple-expense-divider/internal/domain"
)

type memoryRepo struct {
	mu sync.Mutex

	groups          map[string]domain.Group
	people          map[string]domain.Person
	expenses        map[string]domain.Expense
	expensePayers   map[string]map[string]domain.ExpensePayer
	expenseDebtors  map[string]map[string]domain.ExpenseDebtor
	manualPayments  map[string]domain.ManualPayment
	syncOps         []domain.SyncOperation
}

func newMemoryRepo() *memoryRepo {
	return &memoryRepo{
		groups:         make(map[string]domain.Group),
		people:         make(map[string]domain.Person),
		expenses:       make(map[string]domain.Expense),
		expensePayers:  make(map[string]map[string]domain.ExpensePayer),
		expenseDebtors: make(map[string]map[string]domain.ExpenseDebtor),
		manualPayments: make(map[string]domain.ManualPayment),
	}
}

func (m *memoryRepo) BeginTx(ctx context.Context) (domain.Tx, error) {
	m.mu.Lock()
	return &memoryTx{repo: m}, nil
}

type memoryTx struct {
	repo     *memoryRepo
	committed bool
}

func (t *memoryTx) Commit() error {
	t.repo.mu.Unlock()
	t.committed = true
	return nil
}

func (t *memoryTx) Rollback() error {
	if !t.committed {
		t.repo.mu.Unlock()
	}
	return nil
}

func (m *memoryRepo) HealthCheck(ctx context.Context) error {
	return nil
}

// --- Groups ---

func (m *memoryRepo) CreateGroup(ctx context.Context, id, name, currency, createdAt, updatedAt string) (domain.Group, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	g := domain.Group{
		ID:              id,
		Name:            name,
		DefaultCurrency: currency,
		CreatedAt:       createdAt,
		UpdatedAt:       updatedAt,
	}
	m.groups[id] = g
	return g, nil
}

func (m *memoryRepo) GetGroup(ctx context.Context, id string) (domain.Group, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	g, ok := m.groups[id]
	if !ok || g.DeletedAt != nil {
		return domain.Group{}, sql.ErrNoRows
	}
	return g, nil
}

func (m *memoryRepo) ListGroups(ctx context.Context) ([]domain.Group, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var result []domain.Group
	for _, g := range m.groups {
		if g.DeletedAt == nil {
			result = append(result, g)
		}
	}
	return result, nil
}

func (m *memoryRepo) UpdateGroup(ctx context.Context, id, name, currency, updatedAt string) (domain.Group, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	g, ok := m.groups[id]
	if !ok || g.DeletedAt != nil {
		return domain.Group{}, sql.ErrNoRows
	}
	g.Name = name
	g.DefaultCurrency = currency
	g.UpdatedAt = updatedAt
	m.groups[id] = g
	return g, nil
}

func (m *memoryRepo) SoftDeleteGroup(ctx context.Context, id string, deletedAt, updatedAt string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	g, ok := m.groups[id]
	if !ok || g.DeletedAt != nil {
		return sql.ErrNoRows
	}
	g.DeletedAt = &deletedAt
	g.UpdatedAt = updatedAt
	m.groups[id] = g
	return nil
}

// --- People ---

func (m *memoryRepo) CreatePerson(ctx context.Context, id, groupID, name string, email *string, createdAt, updatedAt string) (domain.Person, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p := domain.Person{
		ID:          id,
		GroupID:     groupID,
		Name:        name,
		Email:       email,
		ClaimStatus: "unclaimed",
		CreatedAt:   createdAt,
		UpdatedAt:   updatedAt,
	}
	m.people[id] = p
	return p, nil
}

func (m *memoryRepo) GetPerson(ctx context.Context, id string) (domain.Person, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.people[id]
	if !ok || p.DeletedAt != nil {
		return domain.Person{}, sql.ErrNoRows
	}
	return p, nil
}

func (m *memoryRepo) ListPeople(ctx context.Context, groupID string) ([]domain.Person, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var result []domain.Person
	for _, p := range m.people {
		if p.GroupID == groupID && p.DeletedAt == nil {
			result = append(result, p)
		}
	}
	return result, nil
}

func (m *memoryRepo) UpdatePerson(ctx context.Context, id, name string, email *string, updatedAt string) (domain.Person, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.people[id]
	if !ok || p.DeletedAt != nil {
		return domain.Person{}, sql.ErrNoRows
	}
	p.Name = name
	p.Email = email
	p.UpdatedAt = updatedAt
	m.people[id] = p
	return p, nil
}

func (m *memoryRepo) SoftDeletePerson(ctx context.Context, id string, deletedAt, updatedAt string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.people[id]
	if !ok || p.DeletedAt != nil {
		return sql.ErrNoRows
	}
	p.DeletedAt = &deletedAt
	p.UpdatedAt = updatedAt
	m.people[id] = p
	return nil
}

func (m *memoryRepo) ClaimPerson(ctx context.Context, id string, claimedByMemberID *string, updatedAt string) (domain.Person, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.people[id]
	if !ok || p.DeletedAt != nil || p.ClaimStatus != "unclaimed" {
		return domain.Person{}, sql.ErrNoRows
	}
	p.ClaimStatus = "claimed"
	p.ClaimedByMemberID = claimedByMemberID
	p.UpdatedAt = updatedAt
	m.people[id] = p
	return p, nil
}

// --- Expenses ---

func (m *memoryRepo) GetExpense(ctx context.Context, id string) (domain.Expense, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	e, ok := m.expenses[id]
	if !ok || e.DeletedAt != nil {
		return domain.Expense{}, sql.ErrNoRows
	}
	return e, nil
}

func (m *memoryRepo) ListExpensesByGroup(ctx context.Context, groupID string) ([]domain.Expense, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var result []domain.Expense
	for _, e := range m.expenses {
		if e.GroupID == groupID && e.DeletedAt == nil {
			result = append(result, e)
		}
	}
	return result, nil
}

func (m *memoryRepo) SoftDeleteExpense(ctx context.Context, id string, deletedAt, updatedAt string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	e, ok := m.expenses[id]
	if !ok || e.DeletedAt != nil {
		return sql.ErrNoRows
	}
	e.DeletedAt = &deletedAt
	e.UpdatedAt = updatedAt
	m.expenses[id] = e
	return nil
}

func (m *memoryRepo) GetExpenseVersion(ctx context.Context, id string) (*int64, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	e, ok := m.expenses[id]
	if !ok {
		return nil, sql.ErrNoRows
	}
	v := e.BaseVersion
	return &v, nil
}

// --- Payers/Debtors ---

func (m *memoryRepo) ListExpensePayers(ctx context.Context, expenseID string) ([]domain.ExpensePayer, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	payerMap := m.expensePayers[expenseID]
	result := make([]domain.ExpensePayer, 0, len(payerMap))
	for _, p := range payerMap {
		result = append(result, p)
	}
	return result, nil
}

func (m *memoryRepo) ListExpenseDebtors(ctx context.Context, expenseID string) ([]domain.ExpenseDebtor, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	debtorMap := m.expenseDebtors[expenseID]
	result := make([]domain.ExpenseDebtor, 0, len(debtorMap))
	for _, d := range debtorMap {
		result = append(result, d)
	}
	return result, nil
}

func (m *memoryRepo) ListPayersByExpenseIDs(ctx context.Context, expenseIDs []string) ([]domain.ExpensePayer, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var result []domain.ExpensePayer
	for _, eid := range expenseIDs {
		for _, p := range m.expensePayers[eid] {
			result = append(result, p)
		}
	}
	return result, nil
}

func (m *memoryRepo) ListDebtorsByExpenseIDs(ctx context.Context, expenseIDs []string) ([]domain.ExpenseDebtor, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var result []domain.ExpenseDebtor
	for _, eid := range expenseIDs {
		for _, d := range m.expenseDebtors[eid] {
			result = append(result, d)
		}
	}
	return result, nil
}

// --- Manual Payments ---

func (m *memoryRepo) ListManualPayments(ctx context.Context, groupID string) ([]domain.ManualPayment, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var result []domain.ManualPayment
	for _, mp := range m.manualPayments {
		if mp.GroupID == groupID && mp.DeletedAt == nil {
			result = append(result, mp)
		}
	}
	return result, nil
}

// --- Sync ---

func (m *memoryRepo) PullOperations(ctx context.Context, groupID string, after int64) ([]domain.SyncOperation, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var result []domain.SyncOperation
	for _, op := range m.syncOps {
		if op.GroupID == groupID && op.ServerSequence != nil && *op.ServerSequence > after {
			result = append(result, op)
		}
	}
	return result, nil
}

func (m *memoryRepo) GetSyncState(ctx context.Context, groupID string) (*domain.SyncState, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var maxSeq int64
	var count int64
	for _, op := range m.syncOps {
		if op.GroupID == groupID {
			count++
			if op.ServerSequence != nil && *op.ServerSequence > maxSeq {
				maxSeq = *op.ServerSequence
			}
		}
	}
	return &domain.SyncState{LatestSequence: maxSeq, OperationCount: count}, nil
}

// --- Tx methods ---

func (t *memoryTx) CreateExpense(ctx context.Context, id, groupID, description, currency, date, splitMode string, amount int64, notes *string, createdAt, updatedAt string) (domain.Expense, error) {
	e := domain.Expense{
		ID:          id,
		GroupID:     groupID,
		Description: description,
		Amount:      amount,
		Currency:    currency,
		Date:        date,
		SplitMode:   domain.SplitMode(splitMode),
		Notes:       notes,
		BaseVersion: 1,
		CreatedAt:   createdAt,
		UpdatedAt:   updatedAt,
	}
	t.repo.expenses[id] = e
	return e, nil
}

func (t *memoryTx) CreateExpensePayer(ctx context.Context, expenseID, personID string, amountPaid int64) error {
	if t.repo.expensePayers[expenseID] == nil {
		t.repo.expensePayers[expenseID] = make(map[string]domain.ExpensePayer)
	}
	t.repo.expensePayers[expenseID][personID] = domain.ExpensePayer{
		ExpenseID:  expenseID,
		PersonID:   personID,
		AmountPaid: amountPaid,
	}
	return nil
}

func (t *memoryTx) CreateExpenseDebtor(ctx context.Context, expenseID, personID string, amountOwed int64, source string) error {
	if t.repo.expenseDebtors[expenseID] == nil {
		t.repo.expenseDebtors[expenseID] = make(map[string]domain.ExpenseDebtor)
	}
	t.repo.expenseDebtors[expenseID][personID] = domain.ExpenseDebtor{
		ExpenseID:  expenseID,
		PersonID:   personID,
		AmountOwed: amountOwed,
		Source:     domain.DebtorSource(source),
	}
	return nil
}

func (t *memoryTx) UpdateExpense(ctx context.Context, id, description, date, splitMode string, amount int64, notes *string, baseVersion int64, updatedAt string) (domain.Expense, error) {
	e, ok := t.repo.expenses[id]
	if !ok || e.DeletedAt != nil || e.BaseVersion != baseVersion {
		return domain.Expense{}, sql.ErrNoRows
	}
	e.Description = description
	e.Amount = amount
	e.Date = date
	e.SplitMode = domain.SplitMode(splitMode)
	e.Notes = notes
	e.BaseVersion++
	e.UpdatedAt = updatedAt
	t.repo.expenses[id] = e
	return e, nil
}

func (t *memoryTx) DeleteExpensePayers(ctx context.Context, expenseID string) error {
	t.repo.expensePayers[expenseID] = make(map[string]domain.ExpensePayer)
	return nil
}

func (t *memoryTx) DeleteExpenseDebtors(ctx context.Context, expenseID string) error {
	t.repo.expenseDebtors[expenseID] = make(map[string]domain.ExpenseDebtor)
	return nil
}

func (t *memoryTx) PushOperation(ctx context.Context, id, groupID, entityType, entityID, action, payload, clientCreatedAt, deviceID string, memberID *string, baseVersion, serverSequence *int64, serverReceivedAt *string) (domain.SyncOperation, error) {
	op := domain.SyncOperation{
		ID:               id,
		GroupID:          groupID,
		EntityType:       entityType,
		EntityID:         entityID,
		Action:           action,
		Payload:          payload,
		ClientCreatedAt:  clientCreatedAt,
		DeviceID:         deviceID,
		MemberID:         memberID,
		BaseVersion:      baseVersion,
		ServerSequence:   serverSequence,
		ServerReceivedAt: serverReceivedAt,
	}
	t.repo.syncOps = append(t.repo.syncOps, op)
	return op, nil
}

func (t *memoryTx) GetMaxSequence(ctx context.Context, groupID string) (int64, error) {
	var maxSeq int64
	for _, op := range t.repo.syncOps {
		if op.GroupID == groupID && op.ServerSequence != nil && *op.ServerSequence > maxSeq {
			maxSeq = *op.ServerSequence
		}
	}
	return maxSeq, nil
}

func (t *memoryTx) GetExpenseVersionTx(ctx context.Context, id string) (*int64, error) {
	e, ok := t.repo.expenses[id]
	if !ok {
		return nil, sql.ErrNoRows
	}
	v := e.BaseVersion
	return &v, nil
}

// --- MemoryRepo stubs for new Repository methods ---

func (m *memoryRepo) UnclaimPerson(ctx context.Context, id string, updatedAt string) (domain.Person, error) {
	p, ok := m.people[id]
	if !ok {
		return domain.Person{}, sql.ErrNoRows
	}
	p.ClaimStatus = "unclaimed"
	p.ClaimedByMemberID = nil
	p.UpdatedAt = updatedAt
	m.people[id] = p
	return p, nil
}

func (m *memoryRepo) EnableShare(ctx context.Context, groupID string, shareCode, shareTokenHash *string, updatedAt string) (domain.Group, error) {
	g, ok := m.groups[groupID]
	if !ok {
		return domain.Group{}, sql.ErrNoRows
	}
	g.ShareEnabled = true
	g.ShareCode = shareCode
	g.ShareTokenHash = shareTokenHash
	g.UpdatedAt = updatedAt
	m.groups[groupID] = g
	return g, nil
}

func (m *memoryRepo) DisableShare(ctx context.Context, groupID string, updatedAt string) (domain.Group, error) {
	g, ok := m.groups[groupID]
	if !ok {
		return domain.Group{}, sql.ErrNoRows
	}
	g.ShareEnabled = false
	g.ShareCode = nil
	g.ShareTokenHash = nil
	g.UpdatedAt = updatedAt
	m.groups[groupID] = g
	return g, nil
}

func (m *memoryRepo) CreateShareLink(ctx context.Context, groupID, tokenHash string, code *string, createdAt string) (domain.ShareLink, error) {
	return domain.ShareLink{
		ID:        groupID,
		GroupID:   groupID,
		TokenHash: tokenHash,
		Code:      code,
		CreatedAt: createdAt,
	}, nil
}

func (m *memoryRepo) GetShareLinkByTokenHash(ctx context.Context, tokenHash string) (*domain.ShareLinkJoinInfo, error) {
	return nil, sql.ErrNoRows
}

func (m *memoryRepo) DeleteShareLinks(ctx context.Context, groupID string) error {
	return nil
}

func (m *memoryRepo) CreateGroupMember(ctx context.Context, id, groupID, displayName string, linkedPersonID *string, deviceID, createdAt, lastSeenAt string) (domain.GroupMember, error) {
	return domain.GroupMember{
		ID:             id,
		GroupID:        groupID,
		DisplayName:    displayName,
		LinkedPersonID: linkedPersonID,
		DeviceID:       deviceID,
		CreatedAt:      createdAt,
		LastSeenAt:     lastSeenAt,
	}, nil
}

func (m *memoryRepo) CreateExpenseItem(ctx context.Context, id, expenseID, description string, amount int64, kind string, position int64, createdAt, updatedAt string) (domain.ExpenseItem, error) {
	return domain.ExpenseItem{
		ID:          id,
		ExpenseID:   expenseID,
		Description: description,
		Amount:      amount,
		Kind:        kind,
		Position:    position,
		CreatedAt:   createdAt,
		UpdatedAt:   updatedAt,
	}, nil
}

func (m *memoryRepo) ListExpenseItems(ctx context.Context, expenseID string) ([]domain.ExpenseItem, error) {
	return nil, nil
}

func (m *memoryRepo) SoftDeleteExpenseItem(ctx context.Context, id string, deletedAt, updatedAt string) error {
	return nil
}

func (m *memoryRepo) DeleteExpenseItemsByExpenseID(ctx context.Context, expenseID string) error {
	return nil
}

// Ensure memoryRepo implements domain.Repository
var _ domain.Repository = (*memoryRepo)(nil)

// Ensure memoryTx implements domain.Tx
var _ domain.Tx = (*memoryTx)(nil)
